/**
 * 兜底自测：失败账本、退避重试、失败归类、心跳、说清「为什么安静」。
 */
import { readFileSync } from 'node:fs'
import {
  FAIL, FAIL_POLICY, classifyError, recordFail, shouldRetry, clearFail, failureSummary, beat, heartbeatSummary, explainQuiet, quotaResetAt,
} from '../src/reliability.js'

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail) => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) } }
const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
const S = 1000
const T0 = new Date(2026, 11, 20, 20, 0, 0).getTime()

console.log('=== 1. 每种失败都说得出「怎么办」 ===')
{
  const keys = Object.keys(FAIL_POLICY)
  check('覆盖 12 种情况（新增 模型额度用完 / 模型太忙）', keys.length === 12 && !!FAIL_POLICY['model-quota'] && !!FAIL_POLICY['model-busy'], String(keys.length))
  check('每种都有中文名/下一步/是否可重试', keys.every((k) => FAIL_POLICY[k].label && FAIL_POLICY[k].next && typeof FAIL_POLICY[k].retryable === 'boolean'))
  check('quota 不是坏了（不可重试、不报错）', FAIL_POLICY.quota.retryable === false && FAIL_POLICY.quota.next.includes('规矩'))
  check('nothing-to-say 是正常（闭嘴是对的）', FAIL_POLICY['nothing-to-say'].next.includes('闭嘴是对的'))
  check('no-net 下一步是「承认没查到」', FAIL_POLICY['no-net'].next.includes('没查到'))
  check('timeout 下一步是「别占着队列」', FAIL_POLICY.timeout.next.includes('队列'))
  check('send-failed 下一步是「查 NapCat」', FAIL_POLICY['send-failed'].next.includes('NapCat'))
}

console.log('')
console.log('=== 2. 错误归类 ===')
{
  check('超时 → timeout', classifyError(new Error('模型 60 秒没返回')) === 'timeout')
  check('abort → timeout', classifyError(new Error('The operation was aborted')) === 'timeout')
  check('断网 → no-net', classifyError(new Error('fetch failed')) === 'no-net')
  check('空回复 → empty', classifyError(new Error('模型空回复（finish=stop）')) === 'empty')
  // 429：以前一律归成 empty（「模型空回复，下一轮换个问法再试」），真正原因是额度/忙。
  const limitText = '模型空回复（finish=429: {"message":"Daily usage limit exceeded: at most 5 pts per day (Beijing time) for this key. It resets at 2026-12-23 16:00 UTC (2026-12-24 00:00 Beijing time)."})'
  check('免费额度用完（Daily usage limit）→ model-quota，不是 empty', classifyError(new Error(limitText)) === 'model-quota')
  check('429 at capacity → model-busy', classifyError(new Error('模型空回复（finish=429 {"detail":{"error":{"message":"Model is at capacity; please retry in 7 seconds"}}}')) === 'model-busy')
  const reset = quotaResetAt(limitText, T0)
  check('从服务端原话读出恢复时间：2026-12-23 16:00 UTC + 缓冲', new Date(reset).toISOString().slice(0, 16) === '2026-12-23T16:00' || new Date(reset).toISOString().slice(0, 16) === '2026-12-23T16:01', new Date(reset).toISOString())
  check('读不出恢复时间 → 0（不瞎猜）', quotaResetAt('quota exceeded', T0) === 0 && quotaResetAt(limitText, Date.parse('2026-12-24T00:00:00Z')) === 0)
  // 真机 12-25：askModel 已经把 429 原话改写成中文（「…北京时间 2026-12-26 00:00 恢复…」）再抛出，
  // 原来的 UTC 原话没了；quotaResetAt 只认 UTC → 返回 0 → 退避退回 30 分钟，界面一边说「期间不再请求模型」一边每半小时撞墙。
  {
    const cn = '模型额度用完（今天的免费额度）：北京时间 2026-12-26 00:00 恢复，期间不再请求模型。'
    const at = quotaResetAt(cn, T0)
    check('中文改写后的额度话也读得出恢复点（2026-12-26 00:00 北京 = 12-25 16:00 UTC，+缓冲）', new Date(at).toISOString().slice(0, 16) === '2026-12-25T16:00' || new Date(at).toISOString().slice(0, 16) === '2026-12-25T16:01', new Date(at).toISOString())
    check('和 UTC 原话算出来是同一个恢复点', Math.abs(quotaResetAt('It resets at 2026-12-25 16:00 UTC', T0) - at) < 1000, `${quotaResetAt('It resets at 2026-12-25 16:00 UTC', T0)} vs ${at}`)
    check('中文恢复时间已过 → 0', quotaResetAt(cn, Date.parse('2026-12-25T16:01:00Z')) === 0)
    let q2 = recordFail({ events: [], counts: {} }, { where: 'think', reason: 'model-quota', detail: cn, retryAt: at }, T0)
    check('记中文额度失败后，半小时后仍不让试（不再每 30 分钟撞一次）', shouldRetry(q2, 'model-quota', T0 + 1800 * S).ok === false)
    check('记中文额度失败后，到恢复点才放行', shouldRetry(q2, 'model-quota', at + 1000).ok === true)
  }
  {
    // 额度失败记进账本后，冷却要一直到服务端说的恢复时间，不能 30 分钟后就再撞
    let q = recordFail({ events: [], counts: {} }, { where: 'think', reason: 'model-quota', detail: limitText, retryAt: reset }, T0)
    check('记额度失败：retryAt 用服务端恢复时间', q.events[0].retryAt === reset)
    check('恢复前一直冷却（离恢复还有 1 分钟时仍不让试，等 60 秒）', shouldRetry(q, 'model-quota', reset - 60 * 1000).ok === false && shouldRetry(q, 'model-quota', reset - 60 * 1000).waitSec === 60, JSON.stringify(shouldRetry(q, 'model-quota', reset - 60 * 1000)))
    check('过了恢复时间可以再试', shouldRetry(q, 'model-quota', reset + 1000).ok === true)
    const msg = explainQuiet(q, reset - 60 * 1000)
    check('「为什么安静」说人话：额度用完、不是插件坏了、看恢复时间', msg.includes('模型额度用完了') && msg.includes('不是插件坏了'))
  }
  {
    // 只认 429 里的 429，不把普通空回复拖下水
    check('普通空回复（finish=stop）仍归 empty 且不冷却很久', shouldRetry(recordFail({ events: [], counts: {} }, { where: 'think', reason: 'empty' }, T0), 'empty', T0 + 301 * S).ok === true)
  }
  check('没 llm → no-llm', classifyError(new Error('llm 不可用')) === 'no-llm')
  check('乱码错误 → unknown', classifyError(new Error('什么鬼')) === 'unknown')
  check('空 → unknown', classifyError('') === 'unknown')
}

console.log('')
console.log('=== 3. 失败账本：记下来、有界、能看 ===')
{
  let l = { events: [], counts: {} }
  l = recordFail(l, { where: 'think', reason: FAIL.TIMEOUT, detail: '模型 60 秒没返回' }, T0)
  check('记了一条', l.events.length === 1 && l.events[0].where === 'think' && l.events[0].reason === 'timeout')
  check('有下次重试时间', l.events[0].retryAt > T0)
  check('counts 有计数', l.counts.timeout === 1)
  for (let i = 0; i < 60; i++) l = recordFail(l, { where: 'think', reason: 'unknown', detail: 'x' + i }, T0 + i)
  check('最多留 40 条', l.events.length === 40)
  const s = failureSummary(l, T0)
  check('摘要 counts/last/total', s.counts.timeout === 1 && s.last.length === 5 && s.total === 40)
  check('冷却中会列出来', Array.isArray(s.cooling))
  check('空账本也安全', failureSummary(null, T0).total === 0)
}

console.log('')
console.log('=== 4. 退避：失败不狂刷；成功清零 ===')
{
  let l = { events: [], counts: {} }
  check('第一次可以重试', shouldRetry(l, FAIL.TIMEOUT, T0).ok === true)
  l = recordFail(l, { where: 'think', reason: FAIL.TIMEOUT }, T0)
  check('刚失败要等', shouldRetry(l, FAIL.TIMEOUT, T0 + 1 * S).ok === false && shouldRetry(l, FAIL.TIMEOUT, T0 + 1 * S).waitSec > 0)
  check('等够了可以再试', shouldRetry(l, FAIL.TIMEOUT, T0 + 400 * S).ok === true)
  // 连续失败 → 等更久
  l = recordFail(l, { where: 'think', reason: FAIL.TIMEOUT }, T0 + 400 * S)
  const w2 = shouldRetry(l, FAIL.TIMEOUT, T0 + 401 * S).waitSec
  l = recordFail(l, { where: 'think', reason: FAIL.TIMEOUT }, T0 + 400 * S + 1)
  const w3 = shouldRetry(l, FAIL.TIMEOUT, T0 + 400 * S + 2).waitSec
  check('连续失败等更久（退避）', w3 > w2, `${w2} → ${w3}`)
  check('退避有上限（<=3600 秒）', w3 <= 3600)
  check('不可重试的永远 ok=false', shouldRetry(l, 'quota', T0).ok === false && shouldRetry(l, 'nothing-to-say', T0).ok === false)
  check('不同类失败互不干扰', shouldRetry(l, FAIL.NO_NET, T0).ok === true)
  const before = l.events.length
  clearFail(l, FAIL.TIMEOUT, T0 + 402 * S)
  check('clearFail 清计数', l.counts.timeout === undefined)
  check('clearFail 不清历史（events 还在，界面要看最近失败）', l.events.length === before)
  // 真机 12-25 13:05 探到：clearFail 只删 counts，shouldRetry 仍数着成功前的失败链 →
  // 成功一次后再摔一跤，退避按老账算（3 次失败后等了 1200 秒，而不是 300 秒）。现在清连续链。
  check('成功后立刻可以再试（不再按成功前的失败链退避）', shouldRetry(l, FAIL.TIMEOUT, T0 + 402 * S).ok === true, JSON.stringify(shouldRetry(l, FAIL.TIMEOUT, T0 + 402 * S)))
  l = recordFail(l, { where: 'think', reason: FAIL.TIMEOUT }, T0 + 900 * S)
  const wAfter = shouldRetry(l, FAIL.TIMEOUT, T0 + 901 * S).waitSec
  check('成功后再失败：退避从头算（约 300 秒，不是 1200）', wAfter > 250 && wAfter <= 300, String(wAfter))
  check('别的失败原因不受影响', shouldRetry(l, FAIL.NO_NET, T0 + 901 * S).ok === true)
  check('clearFail 传空/怪参数不炸', (() => { try { clearFail(null, FAIL.TIMEOUT); clearFail({}, 'x'); return true } catch { return false } })())
}

console.log('')
console.log('=== 5. 心跳：看得出它活着、哪儿停了 ===')
{
  let h = {}
  h = beat(h, 'autonomy', T0)
  h = beat(h, 'maintain', T0 + 5 * S)
  const s = heartbeatSummary(h, T0 + 30 * S)
  check('两个来源都有时间', s.beats.autonomy.agoSec === 30 && s.beats.maintain.agoSec === 25)
  check('总心跳', s.at === T0 + 5 * S)
  check('空心跳安全', heartbeatSummary(null, T0).at === 0)
  check('beat 不改原对象', typeof beat(null, 'x', T0).beats.x === 'number')
}

console.log('')
console.log('=== 6. 说清「为什么安静」 ===')
{
  const l = recordFail({ events: [], counts: {} }, { where: 'think', reason: FAIL.NO_MODEL, detail: '读不到默认模型' }, T0)
  const q = explainQuiet(l, T0)
  check('说得出是哪一步/为什么/怎么办', q.includes('think') && q.includes('读不到当前模型') && q.includes('模型'))
  check('没失败就不说', explainQuiet({ events: [] }, T0) === '')
  // 真机 13:25：12:58 已经正常说话，卡片里还拿 11:48 那句「模型额度用完了」当现在的事。
  {
    let l2 = recordFail({ events: [], counts: {} }, { where: 'speak', reason: 'model-quota', detail: '模型额度用完了' }, T0)
    check('失败着的时候照旧说', explainQuiet(l2, T0 + 1000).includes('模型额度用完了'))
    clearFail(l2, 'model-quota', T0 + 5000)
    check('那一次后来成功了 → 不再说「这次没成」', explainQuiet(l2, T0 + 6000) === '', explainQuiet(l2, T0 + 6000))
    l2 = recordFail(l2, { where: 'think', reason: 'timeout', detail: '模型 60 秒没返回' }, T0 + 7000)
    check('成功后又真失败了：照实说新的那次', explainQuiet(l2, T0 + 8000).includes('模型超时'), explainQuiet(l2, T0 + 8000))
    const other = recordFail({ events: [], counts: {} }, { where: 'speak', reason: 'model-busy', detail: '太忙' }, T0)
    other.cleared = { 'model-quota': T0 + 9999 }
    check('只清过别的原因、这类没成功过 → 照样说', explainQuiet(other, T0 + 1000).includes('模型太忙'))
  }
}

console.log('')
console.log('=== 7. index.js 接线 ===')
{
  check('import reliability', (src.includes("from './src/reliability.js'") || src.includes("loadSrc('reliability.js')")))
  check('state 初始化 failures/heartbeat/voiceAudit', /failures: \{ events: \[\], counts: \{\} \},\n\s+heartbeat: \{\},\n\s+voiceAudit: \[\],/.test(src))
  check('noteFail 记失败', /const noteFail = \(where, reasonOrError/.test(src) && /recordFail\(stateStore\.value\.failures/.test(src))
  check('退避：冷却中不产生念头', /shouldRetry\(stateStore\.value\.failures, reason, Date\.now\(\)\)\.ok/.test(src) && /skipped: reason/.test(src))
  check('想/说失败都会 noteFail', /noteFail\('think', error\)/.test(src) && /noteFail\('speak', error\)/.test(src))
  check('QQ 回复失败也记账', /where: 'qq-reply', reason: FAIL\.NO_MODEL/.test(src) && /where: 'qq-reply', reason: FAIL\.EMPTY/.test(src) && /where: 'qq-reply', reason: FAIL\.SEND/.test(src))
  check('成功清失败计数', /clearFail\(stateStore\.value\.failures, FAIL\.NO_MODEL\)/.test(src) && /okClear\('timeout'\); okClear\('empty'\)/.test(src))
  check('心跳：自主/维护/QQ', /beat\(stateStore\.value\.heartbeat, 'autonomy'/.test(src) && /beat\(stateStore\.value\.heartbeat, 'maintain'/.test(src) && /beat\(stateStore\.value\.heartbeat, 'qq'/.test(src))
  check('/state 有 failures/heartbeat/quietReason', /failures: (?:safeCall\(\(\) => )?failureSummary\(stateStore\.value\.failures\)/.test(src) && /heartbeat: (?:safeCall\(\(\) => )?heartbeatSummary\(stateStore\.value\.heartbeat\)/.test(src) && /quietReason: (?:safeCall\(\(\) => )?explainQuiet\(stateStore\.value\.failures\)/.test(src))
  // 额度用完要真接线：noteFail 把服务端恢复时间写进 retryAt；自主节拍在冷却里就不动
  check('noteFail 对额度失败读服务端恢复时间并写 retryAt', /quotaResetAt\(rawText, Date\.now\(\)\)/.test(src) && /\.\.\.\(resetAt \? \{ retryAt: resetAt \} : \{\}\)/.test(src))
  check('自主节拍的冷却包含 model-quota / model-busy', /\[FAIL\.NO_MODEL, FAIL\.TIMEOUT, FAIL\.EMPTY, FAIL\.MODEL_QUOTA, 'model-busy'\]/.test(src))
  check('成功时清掉 model-quota / model-busy', (src.match(/okClear\('model-quota'\)/g) || []).length >= 2 && /FAIL\.MODEL_QUOTA, 'model-busy'\]\) clearFail/.test(src))
  check('QQ 回复的模型错误也读恢复时间', /\(why === 'model-quota'\) \? quotaResetAt\(msg, Date\.now\(\)\) : 0/.test(src))
}

console.log('')
if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f); process.exit(1) }
console.log(`通过 ${pass}，失败 0`)
