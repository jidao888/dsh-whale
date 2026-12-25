/**
 * 兜底（各类情况都要有配套设施）：
 *   - 失败账本：每一次失败都留下「什么没成、为什么、什么时候、下次什么时候再试」
 *   - 退避重试：失败不狂刷，等一会儿、多重试几次；成功清零
 *   - 兜底动作表：没网/没模型/没配额/卡住 时，明确该怎么办（而不是装死或演）
 *   - 心跳：让 /state 一眼看出「它现在是不是活着、哪里卡了」
 *
 * 纯函数 + 小存储，便于自测。
 *
 * @module src/reliability
 */

/** 统一失败原因（越具体越好，给设置页/日志看）。 */
export const FAIL = {
  NO_MODEL: 'no-model',
  NO_NET: 'no-net',
  TIMEOUT: 'timeout',
  EMPTY: 'empty',
  QUOTA: 'quota',
  MODEL_QUOTA: 'model-quota',
  NOTHING: 'nothing-to-say',
  SEND: 'send-failed',
  NO_LLM: 'no-llm',
  UNKNOWN: 'unknown',
}

/** 每种失败：意思是啥、下一步怎么办、要不要自动重试（等多久）。 */
export const FAIL_POLICY = {
  // 429 里最常见的是「今天的免费额度用完了」（不是插件坏了、也不是模型吐空字）。
  // 以前它跟「空回复」混在一起，界面说「换个问法再试」，结果每 15 分钟又去撞一次墙。
  'model-quota': { label: '模型额度用完了（今天的免费额度）', next: '不是插件坏了。等额度恢复再用（看下面写的恢复时间）；这期间不再反复请求模型，只做不用模型的事。', retryAfterSec: 1800, retryable: true },
  'model-busy': { label: '模型太忙（429）', next: '不是插件坏了。等一会儿再试，别连着刷。', retryAfterSec: 60, retryable: true },
  'no-model': { label: '读不到当前模型', next: '在 DSH 的「模型」里选一个能用的；选之前先别开口。', retryAfterSec: 600, retryable: true },
  'no-llm': { label: '模型服务不可用', next: '等 DSH 的 llm 服务恢复；期间只做不需要模型的事（睡觉/记账）。', retryAfterSec: 300, retryable: true },
  'no-net': { label: '查不到网', next: '这一轮就承认没查到，先靠自己的记忆；下个节拍再试。', retryAfterSec: 900, retryable: true },
  timeout: { label: '模型超时', next: '已经中止这一次，别让它占着队列；下一轮再试，连续超时就歇一会。', retryAfterSec: 300, retryable: true },
  empty: { label: '模型空回复', next: '记下来，不当作「没话」；下一轮换个问法再试，连续两次空就停手。', retryAfterSec: 300, retryable: true },
  quota: { label: '主动联系的配额用完了', next: '不是坏了，是规矩；等窗口过了就能说。这时不该装沉默，如实记 skipped。', retryAfterSec: 0, retryable: false },
  'nothing-to-say': { label: '没话说（没到/写不出）', next: '闭嘴是对的，不是失败；等真有想说的再说。', retryAfterSec: 0, retryable: false },
  'nothing-happened': { label: '没有由头（最近没聊也没想）', next: '先去过自己的日子：想点事、查点东西，有话了再说。', retryAfterSec: 0, retryable: false },
  'send-failed': { label: '发到 QQ 失败', next: '查 NapCat/OneBot 连接；这条内容留住，下一轮重发。', retryAfterSec: 300, retryable: true },
  unknown: { label: '未知原因', next: '留日志，别自己编原因。', retryAfterSec: 600, retryable: true },
}

/** 把任意错误归类成上面的 key。 */
export function classifyError(error) {
  const m = String(error?.message ?? error ?? '').toLowerCase()
  if (!m) return 'unknown'
  // 先认 429：额度用完 / 太忙。留着原话里的「空回复（finish=429…）」也照样归这两类。
  if (m.includes('额度用完') || m.includes('daily usage limit') || m.includes('insufficient_quota') || m.includes('quota exceeded')) return 'model-quota'
  if (m.includes('at capacity') || m.includes('model is busy') || m.includes('overloaded') || m.includes('rate limit') || m.includes('太忙') || /finish=429\b/.test(m)) return 'model-busy'
  if (m.includes('timeout') || m.includes('没返回') || m.includes('aborted') || m.includes('abort')) return 'timeout'
  if (m.includes('fetch failed') || m.includes('enotfound') || m.includes('econnrefused') || m.includes('network') || m.includes('没有 fetch')) return 'no-net'
  if (m.includes('空回复')) return 'empty'
  if (m.includes('llm 不可用')) return 'no-llm'
  return 'unknown'
}

/**
 * 服务端 429 的「几点恢复」：能读出来就用它（比固定退避准），读不出返回 0。
 * 例：It resets at 2026-12-23 16:00 UTC (2026-12-24 00:00 Beijing time).
 */
export function quotaResetAt(text, now = Date.now()) {
  const s = String(text ?? '')
  const m = s.match(/resets? at (\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}) UTC/i)
  if (m) {
    const at = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]))
    if (!Number.isFinite(at) || at <= now) return 0
    return at + 30 * 1000 // 留半分钟，别卡在整点上又撞一次
  }
  // askModel 会把 429 原话改写成「…北京时间 2026-12-26 00:00 恢复…」再抛出；那串中文里已经
  // 标着恢复点，但 UTC 原话没了。只认 UTC 的话这里就返回 0，退避退回 30 分钟一撞——
  // 界面一边写「期间不再请求模型」，一边每半小时去敲一次墙。两种写法都得认。
  const c = s.match(/北京时间\s*(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})\s*恢复/)
  if (c) {
    const at = Date.UTC(Number(c[1]), Number(c[2]) - 1, Number(c[3]), Number(c[4]) - 8, Number(c[5]))
    if (!Number.isFinite(at) || at <= now) return 0
    return at + 30 * 1000
  }
  return 0
}

/**
 * 记一次失败（有界历史）。返回 record。
 * @param {object} ledger { events:[], counts:{}, lastAt }
 */
export function recordFail(ledger, { where = '', reason = 'unknown', detail = '', retryAt = 0 } = {}, now = Date.now()) {
  const l = ledger && typeof ledger === 'object' ? ledger : { events: [], counts: {} }
  if (!Array.isArray(l.events)) l.events = []
  if (!l.counts || typeof l.counts !== 'object') l.counts = {}
  const policy = FAIL_POLICY[reason] ?? FAIL_POLICY.unknown
  // 服务端说得出具体恢复时间（额度 429）就用它，比固定退避准；说不出还是按策略退避。
  const nextAt = Number(retryAt) > now ? Number(retryAt) : (policy.retryAfterSec > 0 ? now + policy.retryAfterSec * 1000 : 0)
  const rec = { at: now, where: String(where).slice(0, 40), reason, detail: String(detail).replace(/\s+/g, ' ').slice(0, 160), retryAt: nextAt }
  l.events.push(rec)
  if (l.events.length > 40) l.events.splice(0, l.events.length - 40)
  l.counts[reason] = (Number(l.counts[reason]) || 0) + 1
  l.lastAt = now
  return l
}

/** 这次失败现在该不该重试？（退避：连续失败越多等越久） */
export function shouldRetry(ledger, reason, now = Date.now()) {
  const policy = FAIL_POLICY[reason] ?? FAIL_POLICY.unknown
  if (!policy.retryable) return { ok: false, waitSec: 0, because: '不可重试' }
  const l = ledger && typeof ledger === 'object' ? ledger : { events: [] }
  // 只看「上次成功之后」的失败。以前只清 counts 不清连续链，成功一次后再摔一跤，
  // 照样按成功前那串失败算退避 —— 摔得越久，好起来之后也恢复越慢。
  const since = Number(l.cleared?.[reason]) || 0
  const recent = (l.events ?? []).filter((e) => e.reason === reason && e.at > since)
  const last = recent.slice().reverse().find(Boolean)
  if (!last) return { ok: true, waitSec: 0, because: '第一次' }
  const count = recent.filter((e) => e.at >= last.at - 3600 * 1000).length
  const wait = Math.min(3600, policy.retryAfterSec * Math.max(1, Math.pow(2, Math.min(3, count - 1))))
  // 服务端明确说了几点恢复（recordFail 把它写进 retryAt）就听它的，别在恢复前又去撞。
  const until = Math.max(last.at + wait * 1000, Number(last.retryAt) || 0)
  const waitSec = Math.max(0, Math.ceil((until - now) / 1000))
  return { ok: waitSec <= 0, waitSec, because: waitSec > 0 ? `退避中，还要等 ${waitSec} 秒` : '可以再试', until: waitSec > 0 ? until : 0 }
}

/** 成功后把某类失败的连续计数清掉（避免一直退避）。 */
export function clearFail(ledger, reason, now = Date.now()) {
  if (!ledger || typeof ledger !== 'object') return
  if (ledger.counts) delete ledger.counts[reason]
  // events 留着（界面要看「最近失败」）；另记一个时间点，shouldRetry 只数这之后的。
  ledger.cleared = { ...(ledger.cleared && typeof ledger.cleared === 'object' ? ledger.cleared : {}), [reason]: Number(now) || Date.now() }
}

/** 给 /state 看的摘要：最近失败 + 现在在退避什么。 */
export function failureSummary(ledger, now = Date.now()) {
  const l = ledger && typeof ledger === 'object' ? ledger : { events: [], counts: {} }
  const events = Array.isArray(l.events) ? l.events : []
  const cooling = []
  for (const reason of Object.keys(FAIL_POLICY)) {
    const r = shouldRetry(l, reason, now)
    if (r.waitSec > 0) cooling.push({ reason, waitSec: r.waitSec, label: FAIL_POLICY[reason].label })
  }
  return { counts: { ...(l.counts ?? {}) }, last: events.slice(-5).map((e) => ({ at: e.at, where: e.where, reason: e.reason, label: (FAIL_POLICY[e.reason] ?? FAIL_POLICY.unknown).label, detail: e.detail })), cooling, total: events.length }
}

/**
 * 心跳：每个节拍打点；看出它是不是活着、上次动是什么时候。
 * @param {object} state store.value
 * @param {string} source 'autonomy' | 'maintain' | 'qq' ...
 */
export function beat(heartbeat, source, now = Date.now()) {
  const h = heartbeat && typeof heartbeat === 'object' ? heartbeat : {}
  h.at = now
  if (!h.beats || typeof h.beats !== 'object') h.beats = {}
  h.beats[source] = now
  return h
}

/** 给 /state 看的心跳：每个来源距今多久 + 是否很久没动。 */
export function heartbeatSummary(heartbeat, now = Date.now()) {
  const h = heartbeat && typeof heartbeat === 'object' ? heartbeat : {}
  const beats = {}
  for (const [k, v] of Object.entries(h.beats ?? {})) beats[k] = { at: v, agoSec: Math.max(0, Math.round((now - Number(v)) / 1000)) }
  return { at: Number(h.at) || 0, beats }
}

/**
 * 兜底：如果他今晚什么都说不出，也至少让主人知道不是因为坏了。
 * 这不是发给主人的消息，是写进状态里给人看的一句话（设置页 / 诊断）。
 */
export function explainQuiet(ledger, now = Date.now()) {
  const l = ledger && typeof ledger === 'object' ? ledger : { events: [] }
  const last = (l.events ?? []).slice(-1)[0]
  if (!last) return ''
  // 那一次失败后来已经成功了（clearFail 记的 cleared 在它之后）就别再说「这次没成」：
  // 真机 12:58 已经正常说话，卡片里还挂着 11:48 那句「模型额度用完了」当现在的事。
  const since = Number(l.cleared?.[last.reason]) || 0
  if (since && last.at <= since) return ''
  const policy = FAIL_POLICY[last.reason] ?? FAIL_POLICY.unknown
  return `这次没成的是「${last.where || '某一步'}」：${policy.label}。${policy.next}`
}
