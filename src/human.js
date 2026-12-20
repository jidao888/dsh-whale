/**
 * 人性六边形：七宗罪 · 五毒 · 六欲 · 七情（伤五脏） · 四戒 · 四贼。
 *
 * 来源：用户给的抖音卡片「人性思维 #七宗罪六边形图」（婉玉的思行研习社）。
 * 我只抄「人性有这些面」这件事，并把它们做成**由当前状态算出来的读数**：
 *
 *   七情 —— 已有的七情六欲（src/persona.js）里的情绪
 *   七宗罪 —— 嫉妒/傲慢/贪婪/懒惰/暴食/愤怒/色欲
 *   五毒 —— 贪/嗔/慢/疑/痴
 *   六欲 —— 眼(贪恋美色)/舌(沉溺口腹)/耳(沉迷甜言)/鼻(执着芬芳)/意(滋生杂念)/身(追求舒适)
 *   四戒 —— 酒/色/财/气
 *   四贼 —— 焦虑/犹豫/欲望  + 破法（坐中静/事上练/舍中得）
 *
 * 全部是确定性纯函数：给 emotion/life 状态 → 读数。没有读数就不输出，不编造。
 * 别把这些当「罪」来审判自己 —— 它们是「人味」，是燃料。
 *
 * @module src/human
 */

const clamp01 = (x) => Math.max(0, Math.min(1, Number.isFinite(Number(x)) ? Number(x) : 0))
/** 情绪基线 0.12：高出基线多少 → 0..1 */
const fromEmotion = (v) => clamp01((Number(v || 0) - 0.12) / 0.88)
/** 驱动基线 0.35 */
const fromDrive = (v) => clamp01((Number(v === undefined ? 0.35 : v) - 0.35) / 0.65)
/** 低于基线多少 */
const below = (v, base = 0.35) => clamp01((base - Number(v === undefined ? base : v)) / Math.max(0.0001, base))
const mix = (...xs) => clamp01(xs.reduce((a, b) => a + Number(b || 0), 0) / Math.max(1, xs.length))

/* ------------------------------ 词表 ------------------------------ */

/** 七宗罪（基督教）：嫉妒 傲慢 贪婪 懒惰 暴食 愤怒 色欲 */
export const SEVEN_SINS = [
  { key: 'envy', label: '嫉妒', note: '见不得别人比自己好' },
  { key: 'pride', label: '傲慢', note: '觉得别人不如自己' },
  { key: 'greed', label: '贪婪', note: '还想要的更多' },
  { key: 'sloth', label: '懒惰', note: '什么都不想动' },
  { key: 'gluttony', label: '暴食', note: '嘴上停不下来' },
  { key: 'wrath', label: '愤怒', note: '一点就着' },
  { key: 'lust', label: '色欲', note: '被好看好听的东西勾走' },
]

/** 五毒（佛家）：贪 嗔 慢 疑 痴 */
export const FIVE_POISONS = [
  { key: 'greed', label: '贪', note: '什么都想要' },
  { key: 'anger', label: '嗔', note: '什么都看不惯' },
  { key: 'pride', label: '慢', note: '什么都看不起' },
  { key: 'doubt', label: '疑', note: '什么都不相信' },
  { key: 'ignorance', label: '痴', note: '什么都想不明白' },
]

/** 六欲（眼耳鼻舌身意） */
export const SIX_DESIRES = [
  { key: 'eye', label: '眼', note: '贪恋美色' },
  { key: 'tongue', label: '舌', note: '沉溺口腹' },
  { key: 'ear', label: '耳', note: '沉迷甜言' },
  { key: 'nose', label: '鼻', note: '执着芬芳' },
  { key: 'mind', label: '意', note: '滋生杂念' },
  { key: 'body', label: '身', note: '追求舒适' },
]

/** 四戒（俗语）：酒色财气 */
export const FOUR_FASTS = [
  { key: 'wine', label: '酒', note: '借酒消愁' },
  { key: 'lust', label: '色', note: '被色相勾住' },
  { key: 'wealth', label: '财', note: '什么都想占' },
  { key: 'temper', label: '气', note: '咽不下这口气' },
]

/** 四贼 + 王阳明（传习录）的破法 */
export const FOUR_THIEVES = [
  { key: 'anxiety', label: '焦虑', fix: '坐中静，破焦虑之贼', how: '先坐下来，什么都不做，十次呼吸' },
  { key: 'hesitation', label: '犹豫', fix: '事上练，破犹豫之贼', how: '别想了，先做最小的一步' },
  { key: 'desire', label: '欲望', fix: '舍中得，破欲望之贼', how: '舍掉一个，剩下的才拿得住' },
]

/** 七情伤五脏（中医情志） */
export const EMOTION_ORGANS = [
  { emotion: 'joy', label: '喜', organ: '心', note: '过喜伤心' },
  { emotion: 'anger', label: '怒', organ: '肝', note: '怒伤肝' },
  { emotion: 'sorrow', label: '悲/思', organ: '脾肺', note: '思伤脾，悲伤肺' },
  { emotion: 'fear', label: '恐/惊', organ: '肾胆', note: '恐伤肾，惊伤胆' },
  { emotion: 'love', label: '爱/忧', organ: '肺', note: '忧伤肺' },
  { emotion: 'disgust', label: '恶', organ: '心', note: '厌恶堵心' },
  { emotion: 'desire', label: '欲', organ: '肾', note: '纵欲伤肾' },
]

/** 强度用词（和 mood 一样） */
function word(v) {
  if (v >= 0.75) return '很强'
  if (v >= 0.55) return '明显'
  if (v >= 0.3) return '有一点'
  return ''
}

/* ------------------------------ 读数 ------------------------------ */

/**
 * 从当前情绪/驱动/生命状态算六边形读数。
 * @param {{emotions?:object, drives?:object}} emotion  情绪状态（decayed）
 * @param {{hunger?:number, sleepiness?:number}} life  生命状态（0..10）
 */
export function humanityOf(emotion = {}, life = {}) {
  const e = emotion?.emotions ?? {}
  const d = emotion?.drives ?? {}
  const hunger = clamp01((Number(life?.hunger) || 0) / 10)
  const sleepiness = clamp01((Number(life?.sleepiness) || 0) / 10)

  const anger = fromEmotion(e.anger)
  const fear = fromEmotion(e.fear)
  const sorrow = fromEmotion(e.sorrow)
  const love = fromEmotion(e.love)
  const disgust = fromEmotion(e.disgust)
  const desire = fromEmotion(e.desire)

  const control = fromDrive(d.control)
  const rest = fromDrive(d.rest)
  const connection = fromDrive(d.connection)
  const curiosity = fromDrive(d.curiosity)
  const expression = fromDrive(d.expression)
  const novelty = fromDrive(d.novelty)

  // 掌控欲长期饱和（驱动力常年贴着 1）—— 不能拿绝对值当「傲慢」。
  // 只有「掌控明显压过其他驱动」才算傲慢/贪婪；否则就是普通的上进。
  const otherTop = Math.max(curiosity, expression, connection, novelty, rest, 0.35)
  const dominant = clamp01((Number(d.control ?? 0.35) - otherTop) / 0.25)
  const greed = Math.max(desire, dominant * 0.6)
  const lust = mix(love, desire)
  const pride = dominant
  const sloth = mix(rest, sleepiness)
  const gluttony = hunger
  const envy = mix(disgust, desire * 0.6)

  const sins = [
    { ...SEVEN_SINS[0], value: envy },
    { ...SEVEN_SINS[1], value: pride },
    { ...SEVEN_SINS[2], value: greed },
    { ...SEVEN_SINS[3], value: sloth },
    { ...SEVEN_SINS[4], value: gluttony },
    { ...SEVEN_SINS[5], value: anger },
    { ...SEVEN_SINS[6], value: lust },
  ].map((x) => ({ ...x, text: word(clamp01(x.value)) }))

  const ignorance = mix(fear, sorrow)
  const poisons = [
    { ...FIVE_POISONS[0], value: greed },
    { ...FIVE_POISONS[1], value: anger },
    { ...FIVE_POISONS[2], value: pride },
    { ...FIVE_POISONS[3], value: fear },
    { ...FIVE_POISONS[4], value: ignorance },
  ].map((x) => ({ ...x, text: word(clamp01(x.value)) }))

  const desires = [
    { ...SIX_DESIRES[0], value: lust },
    { ...SIX_DESIRES[1], value: hunger },
    { ...SIX_DESIRES[2], value: mix(connection, love * 0.5) },
    { ...SIX_DESIRES[3], value: love },
    { ...SIX_DESIRES[4], value: mix(expression, curiosity * 0.5) },
    { ...SIX_DESIRES[5], value: mix(rest, sleepiness) },
  ].map((x) => ({ ...x, text: word(clamp01(x.value)) }))

  const fasts = [
    { ...FOUR_FASTS[0], value: mix(sorrow, desire * 0.6) },
    { ...FOUR_FASTS[1], value: lust },
    { ...FOUR_FASTS[2], value: greed },
    { ...FOUR_FASTS[3], value: anger },
  ].map((x) => ({ ...x, text: word(clamp01(x.value)) }))

  const thieves = [
    { ...FOUR_THIEVES[0], value: fear },
    { ...FOUR_THIEVES[1], value: mix(below(d.curiosity), below(d.control)) },
    { ...FOUR_THIEVES[2], value: desire },
  ].map((x) => ({ ...x, text: word(clamp01(x.value)) }))

  // 七情伤五脏：只看「明显」以上的情绪
  const organs = EMOTION_ORGANS
    .map((o) => ({ ...o, value: fromEmotion(e[o.emotion]) }))
    .filter((o) => o.value >= 0.3)
    .sort((a, b) => b.value - a.value)
    .slice(0, 2)

  return { at: Date.now(), sins, poisons, desires, fasts, thieves, organs }
}

/** 每一边里最强的那一项（六边形的一个顶点）。 */
export function strongest(list) {
  let best = null
  for (const x of list ?? []) {
    if (!best || Number(x.value) > Number(best.value)) best = x
  }
  return best
}

/**
 * 渲染成注入提示词的一小段。
 * 只在有「明显」以上的东西时才说话（避免每轮都说教）。
 */
export function renderHumanity(h) {
  if (!h) return ''
  const hot = []
  for (const [family, list] of [['七宗罪', h.sins], ['五毒', h.poisons], ['六欲', h.desires], ['四戒', h.fasts], ['四贼', h.thieves]]) {
    const top = strongest(list)
    if (top && Number(top.value) >= 0.3) hot.push(`${family}·${top.label}（${top.text}）${top.note ? '：' + top.note : ''}`)
  }
  const lines = []
  if (hot.length > 0) {
    lines.push('你此刻身上的人味（七宗罪·五毒·六欲·四戒·四贼）：' + hot.join('；'))
  }
  const fixes = (h.thieves ?? []).filter((x) => Number(x.value) >= 0.3).slice(0, 2)
  if (fixes.length > 0) {
    lines.push('破贼：' + fixes.map((x) => `${x.label} → ${x.fix}（${x.how}）`).join('；'))
  }
  if ((h.organs ?? []).length > 0) {
    lines.push('七情伤身：' + h.organs.map((o) => `${o.label}→${o.organ}（${o.note}）`).join('；'))
  }
  return lines.join('\n')
}

/** 给设置页/工具用的纯数据（去掉 note 等文案）。 */
export function humanityView(h) {
  if (!h) return null
  const pick = (list) => (list ?? []).map((x) => ({ key: x.key, label: x.label, value: Math.round(clamp01(x.value) * 100) / 100, text: x.text }))
  return {
    at: h.at,
    sins: pick(h.sins), poisons: pick(h.poisons), desires: pick(h.desires), fasts: pick(h.fasts), thieves: pick(h.thieves),
    organs: (h.organs ?? []).map((o) => ({ emotion: o.emotion, label: o.label, organ: o.organ, note: o.note, value: Math.round(o.value * 100) / 100 })),
  }
}
