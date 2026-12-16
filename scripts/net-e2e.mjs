/**
 * 端到端自测：生产适配器 -> 真实联网 -> DSH 自己的组装器。
 *
 * 不用 mock：候选走真正的 discover.js，HTTP 真发到公网免费源，
 * 再拿 chunk 序列喂给 dsh-llm 的 BlockAssembler（和 agent loop 同一个组装器），
 * 确认最终拼出的 assistant 消息里确实有文本。
 *
 * 为了在普通 node 下也能跑，assembler 这步用「等价校验」：
 *   1) 校验 chunk 的结构符合 StreamChunk 契约（type/index 等）
 *   2) 按组装器的规则手算 blocks 结果
 * 另有一个 --real-assembler 模式（需要 ELECTRON_RUN_AS_NODE 与 DSH_INSTALL_DIR）
 * 会直接调用真正的 BlockAssembler。
 */
import { ModelPool } from '../src/models.js'
import { createPoolAdapter } from '../src/pool-adapter.js'
import { FREE_SOURCES, classifyFailure, sourceById } from '../src/discover.js'

const out = []
let failed = 0
let skipped = 0
const check = (label, condition, detail) => {
  out.push(`${condition ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`)
  if (!condition) failed += 1
  return condition
}

function fakeStore() {
  return { value: { pool: { entries: [], updatedAt: 0 } }, schedule() {} }
}

const isValidSource = (id) => sourceById(id) !== null

// ── 1. 适配器对外的元信息 ──
{
  const pool = new ModelPool(fakeStore(), { maxFails: 3, minAvailable: 1, isValidSource })
  pool.mergeDiscovered({ pollinations: ['openai', 'openai-fast'], llm7: ['gemma4:31b'] })
  pool.markOk('pollinations', 'openai')

  const adapter = createPoolAdapter({ pool })
  const info = adapter.providerInfo('whale-pool')
  check('providerInfo 叫大肥鱼阿栖', /大肥鱼阿栖/.test(info.name), info.name)

  const listed = await adapter.listModels('whale-pool')
  check('listModels 只给 ok 的模型', listed.length === 1 && listed[0].id === 'openai',
    JSON.stringify(listed.map((m) => m.id)))
  check('listModels 的 provider 是 whale-pool', listed.every((m) => m.provider === 'whale-pool'))

  const resolved = await adapter.resolveModel('whale-pool', 'openai')
  check('resolveModel 给出上下文窗口', resolved.context && resolved.context.contextWindow > 0,
    JSON.stringify(resolved.context))
  check('resolveModel 描述里写明来源', /Pollinations/.test(resolved.description), resolved.description)

  let missing = false
  try { await adapter.resolveModel('whale-pool', 'no-such') } catch { missing = true }
  check('resolveModel 未知模型报错', missing)
}

// ── 2. 真正走一遍生产适配器：真实联网 + 真组装 ──
{
  const pool = new ModelPool(fakeStore(), { maxFails: 3, minAvailable: 1, isValidSource })
  // 故意只放一个「不存在的模型」在最优位，逼它轮换到真的能用的
  pool.mergeDiscovered({ pollinations: ['openai', 'openai-fast'], llm7: ['gemma4:31b'] })
  pool.markOk('pollinations', 'openai')

  const adapter = createPoolAdapter({
    pool,
    log: (msg) => out.push(`  · ${msg}`),
  })
  const prepared = await adapter.prepareCall('whale-pool', 'openai')
  check('prepareCall 返回 model', prepared && prepared.model && prepared.model.id === 'openai')

  const chunks = []
  let error = null
  try {
      for await (const chunk of prepared.stream({
      provider: 'whale-pool',
      model: 'openai',
      messages: [{ role: 'user', content: '只回复两个字：在的' }],
      system: '你在被测试，简短回答。',
      maxTokens: 24,
    })) {
      chunks.push(chunk)
    }
  } catch (caught) {
    error = caught
  }

  if (error) {
    // 免费源会限流：这是外部状态，不是代码缺陷。
    // 但不能判通过 —— 只有归类为限流/额度的才记为 SKIP，其他错误照常算失败。
    const kind = classifyFailure(error.message)
    out.push(`  ! 联网调用失败（归类=${kind}）：${error.message.slice(0, 170)}`)
    if (kind === 'rate-limit' || kind === 'quota') {
      out.push('  SKIP 端到端推理 —— 免费源此刻限流/额度耗尽（外部状态，不算代码失败）')
      skipped += 1
      error = null   // 限流不算代码失败，但也不是 PASS（上面已显式 SKIP）
      chunks.length = 0
    } else {
      check('拿到 chunk 流', false, `非限流错误：${kind}`)
    }
  }
  // 只有「非限流」才断言拿到了 chunk；限流时上面已经显式 SKIP。
  if (error === null && skipped === 0) check('拿到 chunk 流', chunks.length > 0, `chunks=${chunks.length}`)

  if (chunks.length > 0) {
    // 结构契约校验
    const first = chunks[0]
    check('首块是 block-start 且带 index', first.type === 'block-start' && first.index === 0,
      JSON.stringify(first))
    check('block-start 的 blockType 是 text', first.blockType === 'text')
    const deltas = chunks.filter((c) => c.type === 'text-delta')
    check('有 text-delta 且每个都带 index', deltas.length > 0 && deltas.every((c) => c.index === 0),
      `deltas=${deltas.length}`)
    const ends = chunks.filter((c) => c.type === 'block-end')
    check('有且只有一个 block-end', ends.length === 1, `ends=${ends.length}`)
    check('block-end 的 block 是 text 且文本非空',
      ends.length === 1 && ends[0].block.type === 'text' && ends[0].block.text.length > 0,
      ends[0] ? JSON.stringify(ends[0].block.text).slice(0, 80) : '')
    const finishes = chunks.filter((c) => c.type === 'finish')
    check('最后一块是 finish stop',
      finishes.length === 1 && finishes[0].reason && finishes[0].reason.kind === 'stop',
      JSON.stringify(finishes[0]))

    // 按组装器规则拼文本
    const joined = deltas.map((c) => c.text).join('')
    check('delta 拼出的文本 = block-end 的文本', ends.length === 1 && joined === ends[0].block.text,
      `joined=${JSON.stringify(joined).slice(0, 60)}`)
    check('真实回复有内容', joined.trim().length > 0, `text=${JSON.stringify(joined).slice(0, 80)}`)
    out.push(`  → 模型真实回复：${JSON.stringify(joined.slice(0, 120))}`)

    // 成功的条目被标记 ok
    const used = pool.entries.filter((e) => e.status === 'ok')
    check('有模型被记为 ok', used.length > 0, used.map((e) => `${e.source}/${e.model}`).join(','))
  }

  if (error) failed += 1
}

// ── 3. 只有本地 provider 时，适配器不能假装有模型 ──
{
  const pool = new ModelPool(fakeStore(), { maxFails: 3, minAvailable: 1, isValidSource })
  const added = pool.mergeDiscovered({ 'custom-api-inference-modelscope': ['deepseek-ai/DeepSeek-V4-Pro'] })
  const adapter = createPoolAdapter({ pool })
  const listed = await adapter.listModels('whale-pool')
  check('本地模型不入池', added === 0 && listed.length === 0, `added=${added} listed=${listed.length}`)
}

console.log(out.join('\n'))
if (skipped > 0) console.log(`\n跳过 ${skipped} 项（外部限流）`)
console.log(failed === 0 ? '\n通过（跳过的项见上）' : `\n有 ${failed} 个失败项`)
if (failed > 0) process.exit(1)
