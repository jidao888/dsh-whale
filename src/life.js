/**
 * 生命状态：一只住在电脑里的鲸鱼，也该有「身体的感觉」。
 *
 * 参考用户给的人物卡（AstrBot「初初 · 人物卡」）：
 *   - 「困倦 7/10 · 正在睡 · 07:00」
 *   - 「每 10 分钟自评 0–10 分，过点往上爬，7 分以上不跑活动」
 *   - 「每晚 20 点后她自己说几点睡，早上说几点起；她说 6–12 点才睡就是通宵」
 *   - 「每 4 小时更新饿冷酸病，带真实天气」
 *
 * 这里先做能验的那几条：困倦（睡眠压力）、睡觉、饿。
 * 都是**时间驱动的确定性函数**，不调用模型 —— 能算给人看、能写进自测。
 *
 * 设计原则：
 *   1. 状态是「算出来的」不是「随手改的」：给定 now + 上次状态，结果确定。
 *   2. 不要为了戏剧性编造事件。困了就是困了，没别的。
 *   3. 没有外部依赖（不取真实天气 —— 这需要网络，留给上层；这里只有时间）。
 *
 * @module src/life
 */

/** 困倦 0–10。清醒（>= 阈值）时不增长；越困增长越快。 */
const EXPERIENCE_GAP_MS = 5 * 60 * 1000
/** 每晚 20 点后是她自己说的睡觉点（分钟）。 */
const DEFAULT_BED_MINUTES = 23 * 60
/** 醒来后多久开始算「新的一天」。 */
const DEFAULT_WAKE_MINUTES = 7 * 60

/**
 * 默认的生命状态。
 * @returns {{sleepiness:number, asleep:boolean, sleepSince:number, wokeAt:number, hunger:number, lastAt:number, lastSleepAt:number}}
 */
export function createLifeState(now = Date.now()) {
  return {
    /** 0–10，10 最困 */
    sleepiness: 2,
    /** 是否正在睡 */
    asleep: false,
    /** 这次睡着的时间点（0 = 没睡） */
    sleepSince: 0,
    /** 上次醒来的时间（0 = 还没醒过 / 不知道） */
    wokeAt: 0,
    /** 0–10，10 最饿 */
    hunger: 2,
    /** 上次结算的时间 */
    lastAt: now,
    /** 上次睡着的时间戳（用于「昨晚几点睡」） */
    lastSleepAt: 0,
  }
}

/** 把任意数值夹到 [min,max]。 */
function clamp(value, min, max) {
  const n = Number(value)
  if (!Number.isFinite(n)) return min
  return Math.max(min, Math.min(max, n))
}

/**
 * 时间往前推进：困倦随清醒时长上升，饿了也会上升。
 *
 * 睡着的时侯不涨 —— 睡觉是回血。睡满 8 小时困倦回落到 1。
 *
 * @param {object} state 上一份 life state
 * @param {number} now
 * @param {object} [opts]
 * @returns {object} 新的 state（不改原对象）
 */
export function tickLife(state, now = Date.now(), opts = {}) {
  const prev = state && typeof state === 'object' ? state : createLifeState(now)
  const next = { ...prev, lastAt: now }
  const elapsed = Math.max(0, now - (Number(prev.lastAt) || now))

  if (next.asleep) {
    // 睡着：困倦慢慢回；睡够 8 小时降到 1
    const hours = elapsed / 3600000
    next.sleepiness = clamp(Number(prev.sleepiness) - hours * 1.3, 1, 10)
    // 饿了也在继续（睡觉不吃饭也会饿）
    next.hunger = clamp(Number(prev.hunger) + hours * 0.5, 0, 10)
    return next
  }

  // 清醒：每过一小时 +0.6 困倦；越困涨得越快（到 6 以上加速）
  const hours = elapsed / 3600000
  if (hours > 0) {
    const base = Number(prev.sleepiness) || 0
    const rate = base >= 6 ? 1.1 : 0.6
    next.sleepiness = clamp(base + hours * rate, 0, 10)
    next.hunger = clamp((Number(prev.hunger) || 0) + hours * 0.8, 0, 10)
  }
  return next
}

/**
 * 睡一觉（由调用方决定何时；这里只改状态）。
 * @param {object} state
 * @param {number} now
 */
export function goSleep(state, now = Date.now()) {
  const next = { ...(state || createLifeState(now)) }
  next.asleep = true
  next.sleepSince = now
  next.lastSleepAt = now
  next.lastAt = now
  return next
}

/**
 * 醒来：记下 wokeAt；困倦回落（睡到醒的这段时间已经由 tickLife 降过了）。
 */
export function wakeUp(state, now = Date.now()) {
  const next = { ...(state || createLifeState(now)) }
  next.asleep = false
  next.sleepSince = 0
  next.wokeAt = now
  next.lastAt = now
  return next
}

/**
 * 到点该睡了吗？—— 过了她自己的睡觉点且还醒着。
 *
 * 只看「现在几点」——不猜她困不困。困不困是 sleepiness 的事。
 */
export function isPastBedtime(now = Date.now(), bedMinutes = DEFAULT_BED_MINUTES) {
  const d = new Date(now)
  const minutes = d.getHours() * 60 + d.getMinutes()
  return minutes >= bedMinutes
}

/**
 * 生成「当前状态」那一段 —— 给人物卡 / 系统提示用。
 *
 * @param {object} state life state
 * @param {number} now
 * @returns {string} 例：「此刻：困倦 7/10 · 正在睡 · 07:00 · 有点饿」
 */
export function renderLife(state, now = Date.now()) {
  const s = state || createLifeState(now)
  const parts = []
  const sleepy = Math.round(Number(s.sleepiness) || 0)
  parts.push(`困倦 ${clamp(sleepy, 0, 10)}/10`)
  parts.push(s.asleep ? '正在睡' : '醒着')
  const hhmm = new Date(now).toTimeString().slice(0, 5)
  parts.push(hhmm)
  const hunger = Math.round(Number(s.hunger) || 0)
  if (hunger >= 7) parts.push('很饿')
  else if (hunger >= 4) parts.push('有点饿')
  if (s.asleep && Number(s.sleepSince) > 0) {
    const mins = Math.max(0, Math.round((now - Number(s.sleepSince)) / 60000))
    if (mins >= 60) parts.push(`已睡 ${Math.floor(mins / 60)} 小时 ${mins % 60} 分`)
    else parts.push(`已睡 ${mins} 分钟`)
  }
  return `此刻：${parts.join(' · ')}`
}

/**
 * 睡懒觉 / 熬夜的判定：醒来时比平时早或晚 —— 只为日志，别夸大。
 * @returns {null | {kind:'late', hours:number} | {kind:'early', hours:number}}
 */
export function sleepReport(sleepAt, wakeAt, bedMinutes = DEFAULT_BED_MINUTES, wakeMinutes = DEFAULT_WAKE_MINUTES) {
  if (!sleepAt || !wakeAt || wakeAt <= sleepAt) return null
  const wakeDate = new Date(wakeAt)
  const wakeMin = wakeDate.getHours() * 60 + wakeDate.getMinutes()
  const diff = wakeMin - wakeMinutes
  const hours = Math.round((Math.abs(diff) / 60) * 10) / 10
  if (hours < 0.5) return null
  return diff > 0 ? { kind: 'late', hours } : { kind: 'early', hours }
}

export const LIFE_DEFAULTS = {
  bedMinutes: DEFAULT_BED_MINUTES,
  wakeMinutes: DEFAULT_WAKE_MINUTES,
  /** 困倦 >= 这个值就不安排需要精力的活动（参考人物卡「7 分以上不跑活动」） */
  restThreshold: 7,
}

export { DEFAULT_BED_MINUTES, DEFAULT_WAKE_MINUTES }
