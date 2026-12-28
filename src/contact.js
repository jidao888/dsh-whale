/**
 * 主动联系协调 + 自我表达（对照上游 whyever77/dafeiyu-astrbot 的 CONTACT_V01 / SELF_EXPRESSION_V01）。
 *
 * 两句大白话：
 *   1. 别连珠炮似的找主人：刚说过、主人正在聊、连续没回应时，安静下来。
 *   2. 攒着的念头别憋着也别刷屏：每 6 小时最多投递一条。
 *
 * 全部是确定性纯函数 + 数据，传 now 自测。
 *
 * @module src/contact
 */

const MIN = 60000
const HOUR = 60 * MIN

/** 联系协调默认参数（照上游 1/120/5/1 的思路，按需简化）。 */
export const CONTACT_DEFAULTS = {
  /** 一段时间内最多主动联系几次 */
  maxPerWindow: 1,
  /** 窗口长度（分钟） */
  windowMinutes: 120,
  /** 两次主动联系最小间隔（分钟） */
  minGapMinutes: 60,
  /** 连续几条没回应就先安静 */
  maxUnanswered: 3,
  /** 主人刚说过话之后多少分钟内算「正在聊」 */
  ownerActiveMinutes: 5,
  /** 自我表达：同一条攒着的话最多多久说一次（小时） */
  expressionEveryHours: 6,
}

/** 初始化任意状态。 */
export function createContactState(now = Date.now()) {
  return {
    /** 主动联系记录（只存时间，不存正文） */
    sent: [],
    /** 主人最近说话时间 */
    lastIncomingAt: 0,
    /** 悬着没被回应的条数 */
    unanswered: 0,
    /** 攒着没说的话（自我表达） */
    expressions: [],
    updatedAt: now,
  }
}

/** 记一条主动联系。 */
export function recordContactSent(state, now = Date.now()) {
  state.sent.push(now)
  if (state.sent.length > 50) state.sent.splice(0, state.sent.length - 50)
  state.unanswered = (Number(state.unanswered) || 0) + 1
  state.updatedAt = now
}

/** 记一条主人发来的话（重置未回应计数）。 */
export function recordIncoming(state, now = Date.now()) {
  state.lastIncomingAt = now
  state.unanswered = 0
  state.updatedAt = now
}

/** 此刻能不能主动联系？返回 { ok, reason }。 */
export function canContact(state, now = Date.now(), opts = CONTACT_DEFAULTS) {
  const cfg = { ...CONTACT_DEFAULTS, ...(opts || {}) }
  // 设置页那一项叫 contact.unansweredLimit（状态里的键），这里认的是 maxUnanswered ——
  // 以前只读 cfg.maxUnanswered，设置页改了「连续几次没回就收手」根本不生效。
  if (opts && opts.unansweredLimit !== undefined) cfg.maxUnanswered = opts.unansweredLimit
  const s = state || createContactState(now)

  // 主人正在聊天：让路
  if (s.lastIncomingAt && now - s.lastIncomingAt < cfg.ownerActiveMinutes * MIN) {
    return { ok: false, reason: 'owner-chatting' }
  }
  // 连续没回应：先安静
  if ((Number(s.unanswered) || 0) >= cfg.maxUnanswered) {
    return { ok: false, reason: 'unanswered' }
  }
  // 最小间隔（先看这个：刚发过就说 too-soon，更直观）
  const last = (s.sent || [])[(s.sent || []).length - 1] || 0
  if (last && now - last < cfg.minGapMinutes * MIN) return { ok: false, reason: 'too-soon' }
  // 窗口额度（窗口是「最近 120 分钟内」：严格大于窗口起点，到点就放行）
  const windowStart = now - cfg.windowMinutes * MIN
  const inWindow = (s.sent || []).filter((t) => t > windowStart).length
  if (inWindow >= cfg.maxPerWindow) return { ok: false, reason: 'quota' }
  return { ok: true, reason: '' }
}

/** 攒一句想说的话（自我表达）。返回是否新增。 */
export function stashExpression(state, text, now = Date.now()) {
  if (!state || typeof state !== 'object') state = createContactState(now)
  if (!Array.isArray(state.expressions)) state.expressions = []
  const clean = String(text ?? '').trim()
  if (clean.length === 0) return false
  if (state.expressions.some((e) => e.text === clean && !e.said)) return false
  state.expressions.push({ text: clean.slice(0, 200), at: now, said: false, saidAt: 0 })
  if (state.expressions.length > 20) state.expressions.splice(0, state.expressions.length - 20)
  state.updatedAt = now
  return true
}

/** 现在能不能把攒着的话说出去（每 6h 最多一条）。返回要说的那条或 null。 */
export function pickExpression(state, now = Date.now(), opts = CONTACT_DEFAULTS) {
  const cfg = { ...CONTACT_DEFAULTS, ...(opts || {}) }
  const items = state?.expressions ?? []
  const said = items.filter((e) => e.said)
  const lastSaidAt = said.length > 0 ? Math.max(...said.map((e) => e.saidAt || 0)) : 0
  if (lastSaidAt && now - lastSaidAt < cfg.expressionEveryHours * HOUR) return null
  const next = items.find((e) => !e.said)
  return next || null
}

/** 标记一条自我表达已经说了。 */
export function markExpressionSaid(state, item, now = Date.now()) {
  if (!item) return false
  item.said = true
  item.saidAt = now
  if (state) state.updatedAt = now
  return true
}

/** 渲染「攒着的话」提示（给系统提示词）。 */
export function renderExpressions(state, now = Date.now(), opts = CONTACT_DEFAULTS) {
  const cfg = { ...CONTACT_DEFAULTS, ...(opts || {}) }
  const items = state?.expressions ?? []
  const pending = items.filter((e) => !e.said)
  if (pending.length === 0) return ''
  const said = items.filter((e) => e.said)
  const lastSaidAt = said.length > 0 ? Math.max(...said.map((e) => e.saidAt || 0)) : 0
  const waitMs = lastSaidAt ? Math.max(0, cfg.expressionEveryHours * HOUR - (now - lastSaidAt)) : 0
  if (waitMs > 0) return ''
  const one = pending[pending.length - 1]
  return `你心里还攒着一句话，想找机会说出来：${one.text}`
}

/** 摘要（设置页/工具）。 */
export function contactSummary(state, now = Date.now(), opts = CONTACT_DEFAULTS) {
  const s = state || createContactState(now)
  const cfg = { ...CONTACT_DEFAULTS, ...(opts || {}) }
  return {
    lastIncomingAt: s.lastIncomingAt || 0,
    unanswered: Number(s.unanswered) || 0,
    // 窗口长度是设置项 windowMinutes；以前这里写死 120 分钟，改成 30 分钟时数字还是「两小时里几次」。
    windowMinutes: cfg.windowMinutes,
    sentInWindow: (s.sent || []).filter((t) => now - t < cfg.windowMinutes * MIN).length,
    canContact: canContact(s, now, opts).ok,
    reason: canContact(s, now, opts).reason,
    expressionsPending: (s.expressions || []).filter((e) => !e.said).length,
  }
}
