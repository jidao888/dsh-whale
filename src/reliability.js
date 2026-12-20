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
  NOTHING: 'nothing-to-say',
  SEND: 'send-failed',
  NO_LLM: 'no-llm',
  UNKNOWN: 'unknown',
}

/** 每种失败：意思是啥、下一步怎么办、要不要自动重试（等多久）。 */
export const FAIL_POLICY = {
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
  if (m.includes('timeout') || m.includes('没返回') || m.includes('aborted') || m.includes('abort')) return 'timeout'
  if (m.includes('fetch failed') || m.includes('enotfound') || m.includes('econnrefused') || m.includes('network') || m.includes('没有 fetch')) return 'no-net'
  if (m.includes('空回复')) return 'empty'
  if (m.includes('llm 不可用')) return 'no-llm'
  return 'unknown'
}

/**
 * 记一次失败（有界历史）。返回 record。
 * @param {object} ledger { events:[], counts:{}, lastAt }
 */
export function recordFail(ledger, { where = '', reason = 'unknown', detail = '' } = {}, now = Date.now()) {
  const l = ledger && typeof ledger === 'object' ? ledger : { events: [], counts: {} }
  if (!Array.isArray(l.events)) l.events = []
  if (!l.counts || typeof l.counts !== 'object') l.counts = {}
  const policy = FAIL_POLICY[reason] ?? FAIL_POLICY.unknown
  const rec = { at: now, where: String(where).slice(0, 40), reason, detail: String(detail).replace(/\s+/g, ' ').slice(0, 160), retryAt: policy.retryAfterSec > 0 ? now + policy.retryAfterSec * 1000 : 0 }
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
  const last = (l.events ?? []).slice().reverse().find((e) => e.reason === reason)
  if (!last) return { ok: true, waitSec: 0, because: '第一次' }
  const count = (l.events ?? []).filter((e) => e.reason === reason && e.at >= last.at - 3600 * 1000).length
  const wait = Math.min(3600, policy.retryAfterSec * Math.max(1, Math.pow(2, Math.min(3, count - 1))))
  const waitSec = Math.max(0, Math.ceil((last.at + wait * 1000 - now) / 1000))
  return { ok: waitSec <= 0, waitSec, because: waitSec > 0 ? `退避中，还要等 ${waitSec} 秒` : '可以再试' }
}

/** 成功后把某类失败的连续计数清掉（避免一直退避）。 */
export function clearFail(ledger, reason) {
  if (ledger?.counts) delete ledger.counts[reason]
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
  return { counts: { ...(l.counts ?? {}) }, last: events.slice(-5).map((e) => ({ at: e.at, where: e.where, reason: e.reason, detail: e.detail })), cooling, total: events.length }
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
  const policy = FAIL_POLICY[last.reason] ?? FAIL_POLICY.unknown
  return `这次没成的是「${last.where || '某一步'}」：${policy.label}。${policy.next}`
}
