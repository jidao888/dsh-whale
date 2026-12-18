/**
 * 模型池自测 —— 按"只认网络免费源"的新设计重写。
 *
 * 不依赖 DSH 进程，也不真的打网络：用假 fetch 复刻
 * 「第一个候选限流 → 自动换下一个 → 第二个能出字」的轮换。
 *
 * 关键断言：
 *   - 本地 provider 名字（custom-api-… / deepseek-account）一律进不了池
 *   - 老数据里的本地条目会被 purgeNonNetwork 清掉
 *   - 429/402 这类可恢复失败不判死；404 才累计判死
 *   - next() 以 model 认当前项（池对外是虚拟 provider whale-pool）
 *   - 轮换只在没吐过字时发生；吐过字再断不会重来
 */
import { ModelPool } from '../src/models.js'
import { runWithFailover } from '../src/discover.js'
import { readFileSync } from 'node:fs'

const out = []
let failed = 0
const check = (label, condition, detail) => {
  out.push(`${condition ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`)
  if (!condition) failed += 1
  return condition
}

function fakeStore() {
  return {
    value: { pool: { entries: [], nextId: 1, updatedAt: 0 } },
    schedule() {},
    dispose() {},
  }
}

const NETWORK_SOURCES = ['pollinations', 'llm7']
const isValidSource = (id) => NETWORK_SOURCES.includes(id)

// ---- 1. 本地 provider 进不来 ----
{
  const store = fakeStore()
  const pool = new ModelPool(store, { maxFails: 2, minAvailable: 1, isValidSource })
  const added = pool.mergeDiscovered({
    'custom-api-inference-modelscope': ['deepseek-ai/DeepSeek-V4-Pro'],
    'deepseek-account': ['deepseek-flash'],
    'pollinations': ['openai'],
  })
  check('只收网络源的模型', added === 1, `added=${added}`)
  check('池里没有本地 provider', pool.entries.every((e) => NETWORK_SOURCES.includes(e.source)),
    JSON.stringify(pool.entries.map((e) => e.source)))

  const rejected = pool.add('deepseek-account', 'deepseek-flash')
  check('手动 add 本地 provider 被拒', rejected === false)
}

// ---- 2. 老数据里的本地条目会被清掉 ----
{
  const store = fakeStore()
  store.value.pool.entries = [
    { provider: 'deepseek-account', model: 'deepseek-flash', status: 'ok' },
    { provider: 'custom-api-inference-modelscope', model: 'x', status: 'ok' },
    { source: 'pollinations', model: 'openai', status: 'ok' },
  ]
  const pool = new ModelPool(store, { maxFails: 2, minAvailable: 1, isValidSource })
  const purged = pool.purgeNonNetwork()
  check('purge 清掉本地条目', purged.removed === 2, `removed=${purged.removed}`)
  check('purge 留下网络条目', pool.entries.length === 1 && pool.entries[0].source === 'pollinations')
  check('purge 报出被清的来源', purged.providers.includes('deepseek-account'), JSON.stringify(purged.providers))
}

// ---- 3. 失败记账：可恢复的限流不判死，404 才判死 ----
{
  const store = fakeStore()
  const pool = new ModelPool(store, { maxFails: 2, minAvailable: 2, isValidSource })
  pool.mergeDiscovered({ pollinations: ['a', 'b'] })

  pool.markFail('pollinations', 'a', 'HTTP 429 too many requests', true)
  pool.markFail('pollinations', 'a', 'HTTP 429 too many requests', true)
  const a1 = pool.entries.find((e) => e.model === 'a')
  check('限流不判死', a1.status !== 'dead', `status=${a1.status}`)

  pool.markFail('pollinations', 'b', 'HTTP 404 not found')
  const b1 = pool.entries.find((e) => e.model === 'b')
  check('一次 404 还不死（阈值 2）', b1.status !== 'dead', `status=${b1.status}`)
  pool.markFail('pollinations', 'b', 'HTTP 404 not found')
  const b2 = pool.entries.find((e) => e.model === 'b')
  check('两次 404 判死', b2.status === 'dead', `status=${b2.status}`)

  // 关键行为：dead 只是"暂时摘除"，不是永久删除 —— 免费源太少，删光就没了
  const removedNow = pool.prune()
  check('刚判死的不会被立刻删掉', removedNow === 0 && pool.entries.length === 2, `removed=${removedNow} left=${pool.entries.length}`)
  check('dead 条目暂时不在候选里', pool.available().every((e) => e.model !== 'b'), JSON.stringify(pool.available().map((e) => e.model)))
  check('dead 条目仍在池里留痕', pool.entries.some((e) => e.model === 'b' && e.status === 'dead'))

  // 模拟时间过去：把 lastFailAt 往回拨，available() 应让它复活
  b2.lastFailAt = Date.now() - 11 * 60 * 1000
  const revived = pool.available().filter((e) => e.model === 'b')
  check('到期自动复活', revived.length === 1 && revived[0].status === 'unknown', `status=${b2.status}`)

  // 可恢复失败（限流/超时）：模型本身没坏，不该从聊天框下拉里消失，
  // 否则一次 429 就把列表清空。它只加冷却，状态仍是 ok。
  const c = new ModelPool(fakeStore(), { maxFails: 3, minAvailable: 1, isValidSource })
  c.mergeDiscovered({ pollinations: ['x'] })
  c.markOk('pollinations', 'x')
  check('成功后是 ok', c.entries[0].status === 'ok')
  c.markFail('pollinations', 'x', '请求超时', true)
  check('限流/超时后状态仍是 ok（不从下拉消失）', c.entries[0].status === 'ok', `status=${c.entries[0].status}`)
  check('限流/超时后进了冷却', Number(c.entries[0].cooldownUntil) > Date.now(), `cooldownUntil=${c.entries[0].cooldownUntil}`)
  check('冷却中也会被 available() 返回（只是排后面）', c.available().some((e) => e.model === 'x'))
  check('nextCooldownWaitMs 给出还需等多久', c.nextCooldownWaitMs() > 0, `${c.nextCooldownWaitMs()}ms`)

  // 确定性失败（404/鉴权）：立刻退出 ok，不再被选。
  const d = new ModelPool(fakeStore(), { maxFails: 3, minAvailable: 1, isValidSource })
  d.mergeDiscovered({ pollinations: ['y'] })
  d.markOk('pollinations', 'y')
  d.markFail('pollinations', 'y', 'HTTP 404 model not found', false)
  check('404 失败立刻退出 ok', d.entries[0].status === 'unknown', `status=${d.entries[0].status}`)

  // 冷却中的模型在有别的可用时排后面
  const e = new ModelPool(fakeStore(), { maxFails: 3, minAvailable: 1, isValidSource })
  e.mergeDiscovered({ pollinations: ['hot', 'cold'] })
  e.markOk('pollinations', 'hot')
  e.markOk('pollinations', 'cold')
  e.markFail('pollinations', 'hot', 'HTTP 429 too many requests', true)
  check('冷却中的排在后面', e.available()[0].model === 'cold', JSON.stringify(e.available().map((x) => x.model)))

  // 回归：曾经成功过、但状态已被旧逻辑降成 unknown 的条目，
  // 遇到限流类失败时必须回到 ok —— 否则池子会慢慢全变 unknown、下拉清空。
  const f = new ModelPool(fakeStore(), { maxFails: 3, minAvailable: 1, isValidSource })
  f.mergeDiscovered({ pollinations: ['z'] })
  f.markOk('pollinations', 'z')
  f.entries[0].status = 'unknown'      // 模拟遗留的降级状态
  f.markFail('pollinations', 'z', 'HTTP 429 too many requests', true)
  check('成功过的条目限流后回到 ok', f.entries[0].status === 'ok', `status=${f.entries[0].status}`)

  // 反例：从没成功过的条目，限流失败后不能谎称 ok
  const g = new ModelPool(fakeStore(), { maxFails: 3, minAvailable: 1, isValidSource })
  g.mergeDiscovered({ pollinations: ['never-ok'] })
  g.markFail('pollinations', 'never-ok', 'HTTP 429 too many requests', true)
  check('没成功过的限流后仍是 unknown', g.entries[0].status === 'unknown', `status=${g.entries[0].status}`)
}

// ---- 4. next()：按 model 认当前项，优先 ok ----
{
  const store = fakeStore()
  const pool = new ModelPool(store, { maxFails: 3, minAvailable: 1, isValidSource })
  pool.mergeDiscovered({ pollinations: ['m1', 'm2'], llm7: ['m3'] })
  pool.markOk('llm7', 'm3')

  // 外面的 current 是 whale-pool 这个虚拟 provider，没有真实 source
  const next = pool.next({ provider: 'whale-pool', model: 'm1' })
  check('next 排除当前项', next && next.model !== 'm1', JSON.stringify(next))
  check('next 优先已确认可用的', next && next.model === 'm3', `picked=${next && next.model}`)

  // 全部只有当前一个可用时，next 必须给 null（不能把当前项再选一次）
  const solo = new ModelPool(fakeStore(), { maxFails: 3, minAvailable: 1, isValidSource })
  solo.mergeDiscovered({ pollinations: ['only'] })
  solo.markOk('pollinations', 'only')
  check('只剩当前项时 next 返回 null', solo.next({ provider: 'whale-pool', model: 'only' }) === null)
}

// ---- 4b. unknown 必须能被复探，不能在「够数」时永远停住 ----
{
  // 复刻 index.js 的 maybeRefill 判断：needsRefill() 为 false 但有 unknown 时也要补货。
  const store = fakeStore()
  const pool = new ModelPool(store, { maxFails: 3, minAvailable: 2, isValidSource })
  pool.mergeDiscovered({ pollinations: ['a', 'b'] })
  pool.markOk('pollinations', 'a')
  // b 还是 unknown：available() 算 2 条（含 unknown），所以 needsRefill()==false
  check('available 把 unknown 也算进可用', pool.available().length === 2, `available=${pool.available().length}`)
  check('够数时 needsRefill=false', pool.needsRefill() === false)
  const hasUnknown = pool.entries.some((e) => e.status === 'unknown')
  check('存在 unknown 条目', hasUnknown === true)
  check('unknown 在够数时仍应触发复探', (pool.needsRefill() || hasUnknown) === true)
  // 复探成功后 unknown 变 ok
  pool.recordProbe({ source: 'pollinations', model: 'b' }, { ok: true })
  check('复探成功会变 ok', pool.entries.find((e) => e.model === 'b').status === 'ok')
}

// ---- 5. 轮换主体：429 后自动换到能用的源 ----
{
  const originalFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body)
    calls.push(`${body.model}`)
    if (body.model === 'bad-model') {
      return new Response('{"error":{"message":"rate limited"}}', { status: 429 })
    }
    // 成功：SSE 流，两块增量
    const sse = [
      'data: {"choices":[{"delta":{"content":"hel"}}]}',
      'data: {"choices":[{"delta":{"content":"lo"}}]}',
      'data: [DONE]',
      '',
    ].join('\n\n')
    return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } })
  }

  try {
    const store = fakeStore()
    const pool = new ModelPool(store, { maxFails: 3, minAvailable: 1, isValidSource })
    pool.mergeDiscovered({ pollinations: ['bad-model'], llm7: ['good-model'] })
    pool.markOk('pollinations', 'bad-model')
    pool.markOk('llm7', 'good-model')

    const events = []
    try {
      for await (const ev of runWithFailover({
        candidates: pool.available(),
        messages: [{ role: 'user', content: 'hi' }],
        maxAttempts: 3,
      })) {
        events.push(ev)
      }
    } catch (error) {
      out.push(`FAIL  轮换后仍然抛错: ${error.message}`)
      failed += 1
    }

    const texts = events.filter((e) => e.type === 'text').map((e) => e.text).join('')
    const started = events.find((e) => e.type === 'start')
    const failEvent = events.find((e) => e.type === 'fail')
    check('失败后自动轮换（打了 2 个候选）', calls.length === 2, `calls=${calls.join(' -> ')}`)
    check('第二个候选是能用的那个', calls[1] === 'good-model', `second=${calls[1]}`)
    check('失败事件标为可恢复', failEvent && failEvent.transient === true, JSON.stringify(failEvent))
    check('最终拿到完整文本', texts === 'hello', JSON.stringify(texts))
    check('start 事件指向赢家', started && started.model === 'good-model', JSON.stringify(started))
  } finally {
    globalThis.fetch = originalFetch
  }
}

// ---- 5b. 用户选中的模型必须最先尝试，即使它上次成功时间更早 ----
{
  const originalFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body)
    calls.push(body.model)
    const sse = 'data: {"choices":[{"delta":{"content":"from-"' + '}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"' + body.model + '"}}]}\n\ndata: [DONE]\n\n'
    return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } })
  }
  try {
    // chosen: lastOkAt 很旧（说明以前失败过），other: 刚刚成功
    const candidates = [
      { source: 'llm7', model: 'other', lastOkAt: Date.now(), fails: 0 },
      { source: 'pollinations', model: 'chosen', lastOkAt: 1000, fails: 2 },
    ]
    const events = []
    for await (const ev of runWithFailover({
      candidates,
      messages: [{ role: 'user', content: 'hi' }],
      maxAttempts: 2,
      preferred: { source: 'pollinations', model: 'chosen' },
    })) events.push(ev)
    const text = events.filter((e) => e.type === 'text').map((e) => e.text).join('')
    check('用户选中的模型先被尝试', calls[0] === 'chosen', `calls=${calls.join(' -> ')}`)
    check('只打了用户选中的那个就成功', calls.length === 1, `calls=${calls.length}`)
    check('回复来自用户选中的模型', text === 'from-chosen', JSON.stringify(text))
  } finally {
    globalThis.fetch = originalFetch
  }
}

// ---- 6. 全部失败必须抛真实错误 ----
{
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response('{"error":"down"}', { status: 503 })
  try {
    let threw = null
    try {
      for await (const _ of runWithFailover({
        candidates: [{ source: 'pollinations', model: 'a' }, { source: 'llm7', model: 'b' }],
        messages: [{ role: 'user', content: 'hi' }],
        maxAttempts: 2,
      })) { /* 不该有内容 */ }
    } catch (error) {
      threw = error
    }
    check('全部不可用时抛真实错误', threw !== null, threw ? threw.message.slice(0, 60) : 'no throw')
    check('错误里带每个候选的原因', Boolean(threw) && threw.message.includes('pollinations') && threw.message.includes('llm7'),
      threw ? threw.message.slice(0, 100) : '')
  } finally {
    globalThis.fetch = originalFetch
  }
}

// ---- 7. 吐过字之后中断：不能换源重来（否则文本重复） ----
{
  const originalFetch = globalThis.fetch
  let callCount = 0
  globalThis.fetch = async () => {
    callCount += 1
    return new Response('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n', { status: 200 })
  }
  try {
    const events = []
    let threw = null
    try {
      for await (const ev of runWithFailover({
        candidates: [{ source: 'pollinations', model: 'a' }, { source: 'llm7', model: 'b' }],
        messages: [{ role: 'user', content: 'hi' }],
        maxAttempts: 2,
      })) {
        events.push(ev)
      }
    } catch (error) {
      threw = error
    }
    check('吐过字后不再换源', callCount === 1, `callCount=${callCount}`)
    check('已有文本被保留', events.some((e) => e.type === 'text' && e.text === 'partial'))
    check('吐过字后正常结束不抛错', threw === null, threw ? threw.message.slice(0, 60) : '')
  } finally {
    globalThis.fetch = originalFetch
  }
}

// ---- 8. 200 但没有任何文本：必须判失败，不能当成功 ----
{
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response('data: [DONE]\n\n', { status: 200 })
  try {
    let threw = null
    try {
      for await (const _ of runWithFailover({
        candidates: [{ source: 'pollinations', model: 'a' }],
        messages: [{ role: 'user', content: 'hi' }],
        maxAttempts: 1,
      })) { /* 不该有内容 */ }
    } catch (error) {
      threw = error
    }
    check('200 但无文本时抛错', threw !== null, threw ? threw.message.slice(0, 80) : 'no throw')
  } finally {
    globalThis.fetch = originalFetch
  }
}

// ---- stale-ok：transient 失败后 status=ok、cooldown 过期却没人复探 ----
{
  // 实测 llm7/gemma4:31b 额度耗尽（429）→ recordProbe transient → status 保持 ok，
  // cooldownUntil 过期 2.5 小时没人复探 → 仍显示 ok，调用却 429。
  const store = fakeStore()
  const pool = new ModelPool(store, { maxFails: 3, minAvailable: 2, isValidSource })
  pool.mergeDiscovered({ pollinations: ['openai'] })
  // 伪造一条上次成功、随后 transient 失败的条目（即 llm7 那种）
  const entry = pool.entries[0]
  entry.status = 'ok'
  entry.lastOkAt = Date.now() - 3600 * 1000
  entry.lastProbeAt = Date.now() - 3600 * 1000
  entry.cooldownUntil = Date.now() - 60 * 1000   // cooldown 已过期
  // 代码里判定 stale 的条件（与 index.js 里 maybeRefill 的条件一致）
  const now = Date.now()
  const RECHECK_MS = 5 * 60 * 1000
  const stale = entry.status === 'ok'
    && Number(entry.cooldownUntil) > 0 && Number(entry.cooldownUntil) < now
    && now - (Number(entry.lastProbeAt) || 0) > RECHECK_MS
  check('cooldown 过期的 ok 条目要被识别为 stale', stale === true)
  // 反例：还没过期的 cooldown 不算 stale
  entry.cooldownUntil = now + 60 * 1000
  const stale2 = entry.status === 'ok'
    && Number(entry.cooldownUntil) > 0 && Number(entry.cooldownUntil) < now
    && now - (Number(entry.lastProbeAt) || 0) > RECHECK_MS
  check('cooldown 未过期的 ok 条目不算 stale', stale2 === false)
  // 源码里确实有这一段逻辑
  const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  check('maybeRefill 有 hasStaleOk 逻辑', /const hasStaleOk = pool\.entries\.some/.test(src))
  // 回归：refillCooldownSeconds 的全局冷却会挡掉 stale-ok 复探 → 要单独探
  check('有 probeStaleOkEntries 轻量复探', /const probeStaleOkEntries = async/.test(src))
  check('refill 被 cooldown 挡住时调 probeStaleOkEntries', /skipped === 'cooldown' && hasStaleOk/.test(src))
}

// ---- 额度类失败：冷却要跟着 retry 时间走（别再 90 秒后撞 429）----
{
  const store = fakeStore()
  const pool = new ModelPool(store, { maxFails: 3, minAvailable: 2, isValidSource })
  pool.mergeDiscovered({ llm7: ['gemma4:31b'] })
  const entry = pool.entries[0]
  entry.lastOkAt = Date.now() - 3600 * 1000     // 以前成功过 → transient 后 status 仍 ok
  const before = Date.now()
  pool.recordProbe({ source: 'llm7', model: 'gemma4:31b' }, {
    ok: false,
    error: 'HTTP 429：{"error":{"message":"Your free token allowance has been reached. Please retry in 18501 seconds."}}',
    transient: true,
  })
  const cdMs = Number(entry.cooldownUntil) - before
  check('llm7 额度失败：冷却跟着 retry in 18501 seconds（≈18501s）', cdMs >= 18000 * 1000 && cdMs <= 18600 * 1000, `cd=${Math.round(cdMs/1000)}s`)
  check('额度失败后 status 仍是 ok（曾成功过）', entry.status === 'ok')
  // 短限流仍走短退避（别把 45 秒窗口也拉到 5 小时）
  const store2 = fakeStore()
  const pool2 = new ModelPool(store2, { maxFails: 3, minAvailable: 2, isValidSource })
  pool2.mergeDiscovered({ pollinations: ['openai'] })
  const e2 = pool2.entries[0]
  e2.lastOkAt = Date.now() - 3600 * 1000
  const b2 = Date.now()
  pool2.recordProbe({ source: 'pollinations', model: 'openai' }, {
    ok: false, error: 'HTTP 402：{"error":{"code":"FREE_LIMIT","message":"Free limit reached: 1 reply every 45 seconds. Retry after 44s"}}', transient: true,
  })
  check('pollinations 402 短限流仍用短冷却（≤90s）', Number(e2.cooldownUntil) - b2 <= 90000)
}

// ---- 免费额度源的 Key 从哪来：AMD AI 开发者计划邀请链接 ----
{
  const clientSrc = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const indexSrc = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  const invite = 'https://developer.amd.com.cn/register?invite=pp3kt4wwhk2s'
  check('设置页含 AMD 邀请链接', clientSrc.includes(invite))
  check('whale_pool providers 输出含 AMD 邀请链接', indexSrc.includes(invite))
  check('链接标了带邀请码（affiliate）', /affiliate:\s*true/.test(indexSrc))
  check('页面上明确说这是用户给的邀请链接', /amdInviteNoAffiliate/.test(clientSrc))
}

console.log(out.join('\n'))
console.log(failed === 0 ? '\n全部通过' : `\n有 ${failed} 个失败项`)
if (failed > 0) process.exit(1)
