/**
 * 成长：经历一次次留下印迹，但人格底子不能因为一时开心就被改写。
 *
 * 每轮对话只留下一点证据（倾向：从用户的话里看出好奇、亲近、掌控……）。
 * 证据要累计够了才「记住一条教训」；只有巩固过的长期倾向，才会微调
 * 情绪回落时的底色。印记有上限、每次很小、而且旧印记会淡 —— 这是会变、
 * 但不是会碎的 persona。
 *
 * 不调用模型；所有函数可传 now，可确定性自测。
 */
export const GROWTH_DEFAULTS = {
  enabled: true,
  /** 累计几条倾向证据才会沉淀成一条教训 */
  lessonEvery: 3,
  /** 同一条线索最多允许多少个印迹 */
  maxTraits: 6,
  /** 每条印迹对底色最大影响量（与默认底色 0.12/0.35 比是很轻的） */
  maxShift: 0.12,
}

export const GROWTH_LABELS = {
  curiosity: '好奇', novelty: '新鲜', expression: '表达', connection: '亲近', rest: '休息', control: '掌控',
  joy: '喜', sorrow: '哀', love: '爱', desire: '欲',
}

/** 从用户原话里读倾向（不看指令、不把短寒暄算成经历）。 */
export function readTraits(text) {
  const s = String(text ?? '').trim()
  if (s.length < 8) return []
  const hits = []
  const match = (key, re) => { if (re.test(s)) hits.push(key) }
  match('curiosity', /为什么|怎么|原理|是什么|学习|研究|查一查|没弄明白|想学/)
  match('novelty', /试试|换一个|换个|没试过|新的|花样|创新|探索/)
  match('expression', /说说|讲讲|写出来|表达|分享|告诉我/)
  match('connection', /陪我|想你|聊聊|一起|温柔|抱抱|谢谢|喜欢和你/)
  match('control', /一定要|必须|搞定|完成|做完|做到|计划|目标/)
  match('rest', /累了|休息|困了|别太累|慢慢来|不要急/)
  match('joy', /太好了|开心|高兴|真棒|好棒|成功|成了|哈哈/)
  match('sorrow', /难过|伤心|失落|遗憾|可惜/)
  match('love', /爱你|喜欢你|喜欢你陪|想你|舍不得/)
  match('desire', /想要|期待|想要你|希望你能/)
  return hits
}

/** 经验印记的初始状态。 */
export function createGrowth(now = Date.now()) {
  return { traits: {}, lessons: [], experienceCount: 0, lastAt: 0, createdAt: now }
}

/**
 * 观察一条用户消息：累计倾向证据。
 * 返回本次学到的 { grew:[{key,before,after}], lesson:string|null } 或 null。
 */
export function observe(growth, text, now = Date.now(), opts = GROWTH_DEFAULTS) {
  const traits = readTraits(text)
  if (traits.length === 0) return null
  if (!growth || typeof growth !== 'object') growth = createGrowth(now)
  const summary = { grew: [], lesson: null }
  for (const key of new Set(traits)) {
    const before = Number(growth.traits[key]) || 0
    const after = Math.min(1, before + 0.08)
    growth.traits[key] = after
    summary.grew.push({ key, before, after })
  }
  growth.experienceCount = (Number(growth.experienceCount) || 0) + 1
  growth.lastAt = now
  // 累计多次 → 形成一条「我变成了谁」的教训
  const every = Number(opts.lessonEvery) || GROWTH_DEFAULTS.lessonEvery
  if (growth.experienceCount % every === 0) {
    const top = Object.entries(growth.traits).sort((a, b) => b[1] - a[1])[0]
    if (top) {
      const label = GROWTH_LABELS[top[0]] || top[0]
      const lesson = `经历多了，我变得更${label}`
      // 不把同一句教训重复灌进去
      if (!growth.lessons.some((item) => item.text === lesson)) {
        growth.lessons.push({ text: lesson, at: now, key: top[0] })
        if (growth.lessons.length > 12) growth.lessons.splice(0, growth.lessons.length - 12)
      }
      summary.lesson = lesson
    }
  }
  return summary
}

/**
 * 由成长印记算「底色」偏移（给 decayState 用）。
 * 每条印迹最大贡献 maxShift/6，不会把默认底色整个掀翻。
 * 返回 { joy: 0.012, curiosity: 0.02 } 这样的对象。
 */
export function baselineShift(growth, opts = GROWTH_DEFAULTS) {
  const out = {}
  if (!growth || typeof growth !== 'object' || !growth.traits) return out
  const maxShift = Number(opts.maxShift) || GROWTH_DEFAULTS.maxShift
  for (const [key, value] of Object.entries(growth.traits)) {
    const v = Math.max(0, Math.min(1, Number(value) || 0))
    if (v < 0.1) continue
    out[key] = Math.round((v / 6) * maxShift * 1000) / 1000
  }
  return out
}

/** 把成长渲染成一小段文字（注入系统提示词，也给人看）。 */
export function renderGrowth(growth) {
  if (!growth || !growth.traits) return ''
  const top = Object.entries(growth.traits).sort((a, b) => b[1] - a[1]).slice(0, 4)
  if (top.length === 0) return ''
  const parts = top.map(([k, v]) => `${GROWTH_LABELS[k] || k} ${Math.round(Number(v) * 100)}%`)
  return `你的成长印记（经历慢慢改变的自己）：${parts.join('，')}`
}

/**
 * 把一个人的长期经历，讲成一小段带着体温的话。
 * 仅供人格卡/设置页展示，不直接注入。
 */
export function describeGrowth(growth) {
  if (!growth || !growth.traits) return ''
  const top = Object.entries(growth.traits).sort((a, b) => b[1] - a[1]).slice(0, 3)
  if (top.length === 0) return ''
  const words = top.map(([k, v]) => `越来越${GROWTH_LABELS[k] || k}（${Math.round(Number(v) * 100)}%）`)
  return `经历了 ${Number(growth.experienceCount) || 0} 次触动，我${words.join('、')}。`
}
