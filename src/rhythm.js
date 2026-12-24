/**
 * 生活节律（对照上游 whyever77/dafeiyu-astrbot 的 LIFE_RHYTHM_V01）。
 *
 * 一天分几个「时段」，每段有它自己的味道：
 *   morning   晨间（6:00–9:00）   —— 刚醒，慢慢来
 *   day       白日（9:00–19:00）  —— 清醒、可以做事
 *   evening   晚间（19:00–23:00） —— 放松、聊天
 *   night     深夜（23:00–2:00）  —— 该睡了
 *   rest      休息（2:00–6:00）   —— 真的睡了
 *
 * 节律不硬改情绪、不硬推事，只是给出「此刻的调子」文本 + 一个 mild 的
 * 行为倾向：休息/深夜时，主动念头被抑制（不打扰），并允许在提示词里
 * 自然地提一句「该歇了」。全是确定性纯函数（传 now），可自测。
 *
 * @module src/rhythm
 */

const MIN = 60 * 1000
const HOUR = 60 * MIN
const DAY_MS = 24 * HOUR

/** 各时段的边界（分钟，从 0 点起）。 */
export const RHYTHM_RANGES = [
  { key: 'rest', from: 2 * 60, to: 6 * 60, label: '休息', quiet: true },
  { key: 'morning', from: 6 * 60, to: 9 * 60, label: '晨间', quiet: false },
  { key: 'day', from: 9 * 60, to: 19 * 60, label: '白日', quiet: false },
  { key: 'evening', from: 19 * 60, to: 23 * 60, label: '晚间', quiet: false },
  { key: 'night', from: 23 * 60, to: 26 * 60, label: '深夜', quiet: true },
]

/** 给当前时刻判定时段。now 是毫秒时间戳。 */
export function phaseOf(now = Date.now()) {
  const d = new Date(now)
  let minutes = d.getHours() * 60 + d.getMinutes()
  // 0:00–2:00 仍算深夜（跨过午夜）
  if (minutes < 2 * 60) minutes += 24 * 60
  const range = RHYTHM_RANGES.find((r) => minutes >= r.from && minutes < r.to) || RHYTHM_RANGES[3]
  return { key: range.key, label: range.label, quiet: range.quiet }
}

/** 这个时段是不是「安静」的（深夜/休息，不该主动打扰）。 */
export function isQuietHour(now = Date.now()) {
  return phaseOf(now).quiet
}

/** 今天距离上一次「时段变化」多久了（用于让日志只打一次）。 */
export function phaseChanged(lastKey, now = Date.now()) {
  const cur = phaseOf(now).key
  return { changed: cur !== lastKey, key: cur }
}

/** 每个时段的一句「调子」（注入提示词，语气自然）。 */
const TONE = {
  morning: '现在是早晨，刚醒不久，可以慢慢来。',
  day: '现在是白天，精神正好，适合做点事。',
  evening: '现在是晚上，可以放松一点，聊聊天。',
  night: '夜深了，该考虑休息了；别硬撑。',
  rest: '现在是很深的夜里，最好安静地睡着。',
}

/**
 * 还睡着时的调子。
 * 真机 12-24 06:04：`life.asleep=true`（02:56 睡回，要到 07:00 才醒），
 * 可 `phaseOf` 一过 06:00 就切到 morning，提示词里同时出现
 * 「此刻（晨间（06:04））：现在是早晨，刚醒不久」和「此刻：…正在睡…」——
 * 一个说刚醒、一个说在睡，全靠这一句把「钟点」和「实际醒没醒」分开。
 */
const ASLEEP_TONE = {
  morning: '钟点上已是早晨，但你还睡着——到点才醒，别当成已经醒了。',
  day: '钟点上已是白天，但你还睡着，别当成已经醒了。',
  evening: '钟点上已是晚上，但你还睡着，别当成已经醒了。',
  night: '夜深了，你正睡着。',
  rest: '现在是很深的夜里，你正睡着。',
}

/** 时段对应的一句话提示（给系统提示词）。asleep=true 时按「还睡着」说。 */
export function phaseText(now = Date.now(), { asleep = false } = {}) {
  const p = phaseOf(now)
  if (asleep) return ASLEEP_TONE[p.key] || TONE[p.key] || ''
  return `${TONE[p.key] || ''}`
}

/** 时段是否允许主动念头（安静时段不打扰）。 */
export function canThinkNow(now = Date.now()) {
  return !isQuietHour(now)
}

/** 渲染一个可读的状态：'晚间（19:49）'。 */
export function renderPhase(now = Date.now()) {
  const p = phaseOf(now)
  const d = new Date(now)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${p.label}（${hh}:${mm}）`
}

/** 一天里各时段（给设置页展示/测试）。 */
export function phases() {
  return RHYTHM_RANGES.map((r) => ({ key: r.key, label: r.label, quiet: r.quiet, from: r.from, to: r.to }))
}

/** 从某个时刻到现在，跨越了几次时段切换（简单：比较 phase）。 */
export function crossedPhase(a, b) {
  return phaseOf(a).key !== phaseOf(b).key
}
