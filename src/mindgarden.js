/**
 * 18 层记忆架构里能落地的小花园（对照星幻Annie）：
 *
 *  - 第 14 层「星云地图」：给日子做的多分辨率 mipmap —— 日 / 周 / 月 / 季 / 年，
 *    越远越粗（只看计数和少量主题词），越近字越多。纯读，不改一字节。
 *  - 第 7 层「梦境系统」：离线反思——只读地扫最近若干天的记忆，找出反复出现的
 *    主题词与几句「梦里又想起」的片段；**只产出，不写回记忆、不强化**。
 *  - 第 13 层「含羞草」：没说完的灵感种子（seed）；被「碰响」（关键词命中）时
 *    状态变 touched，只在 AI 侧看得见，不推给用户。
 *
 * 全部是确定性纯函数（传 now），可自测。
 *
 * @module src/mindgarden
 */

const DAY = 86400000

/* ============================ 星云地图 ============================ */

/** 多分辨率层级：key、天数、中文名。 */
export const ATLAS_LEVELS = [
  { key: 'day', days: 1, label: '今天' },
  { key: 'week', days: 7, label: '这一周' },
  { key: 'month', days: 31, label: '这个月' },
  { key: 'quarter', days: 92, label: '这一季' },
  { key: 'year', days: 366, label: '这一年' },
]

/** 从一片记忆块里抽几个有代表性的主题词（2 字中文 bigram，去停用词，按频次）。 */
export function themes(chunks, limit = 6) {
  const STOP = new Set(['什么', '怎么', '一个', '这个', '那个', '我们', '你们', '他们', '就是', '还是', '没有', '可以', '不是', '真的', '现在', '今天', '然后', '因为', '所以', '但是', '如果', '已经', '知道', '觉得', '自己', '一下', '这里', '那里', '时候', '不是'])
  const freq = new Map()
  for (const c of chunks || []) {
    const t = String(c?.x ?? c?.text ?? '').replace(/\s+/g, '')
    for (let i = 0; i + 2 <= t.length; i += 1) {
      const g = t.slice(i, i + 2)
      if (!/^[\u4e00-\u9fa5]{2}$/.test(g) || STOP.has(g)) continue
      freq.set(g, (freq.get(g) || 0) + 1)
    }
  }
  return Array.from(freq.entries()).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([word, n]) => ({ word, count: n }))
}

/**
 * 星云地图：按 5 个分辨率统计每层的条数 + 该层的主题词（越远只给越少的字）。
 * 返回 { levels: [{ key,label,days,count,words }], total }。
 */
export function atlasOf(chunks, now = Date.now()) {
  const list = Array.isArray(chunks) ? chunks : []
  const levels = ATLAS_LEVELS.map((lv) => {
    const from = now - lv.days * DAY
    const inLayer = list.filter((c) => {
      const t = Number(c?.t ?? c?.time ?? 0)
      return t >= from && t <= now + 60000
    })
    // 越远字越少：day 给 6 个词，year 给 2 个
    const wordLimit = { day: 6, week: 5, month: 4, quarter: 3, year: 2 }[lv.key] || 3
    return { key: lv.key, label: lv.label, days: lv.days, count: inLayer.length, words: themes(inLayer, wordLimit).map((w) => w.word) }
  })
  return { levels, total: list.length, at: now }
}

/** 星云地图 → 给模型看的一小段（粗粒度的「你最近的日子」）。 */
export function renderAtlas(atlas) {
  if (!atlas || !Array.isArray(atlas.levels)) return ''
  const parts = atlas.levels.filter((lv) => lv.count > 0).map((lv) => `${lv.label} ${lv.count} 条${lv.words.length ? '（' + lv.words.join('、') + '）' : ''}`)
  if (parts.length === 0) return ''
  return `星云地图（越远越粗）：${parts.join('；')}`
}

/* ============================ 梦境系统 ============================ */

/**
 * 离线反思：只读。从最近 days 天的记忆里提炼反复出现的主题，挑几句原文做「梦里又想起」。
 * 返回 { at, days, read, themes: [{word,count}], fragments: [text], note }。
 * 明确：不写记忆、不强化、不改任何块（调用方也不许拿它回写）。
 */
export function dream(chunks, { now = Date.now(), days = 3, maxFragments = 3, maxChars = 500 } = {}) {
  const from = now - days * DAY
  const recent = (Array.isArray(chunks) ? chunks : []).filter((c) => Number(c?.t ?? 0) >= from && Number(c?.t ?? 0) <= now)
  const top = themes(recent, 5)
  const fragments = []
  // 挑「像念头的」句子：含「我」「想」「记」「觉得」等人称或内心词的句子
  for (const c of recent) {
    const t = String(c?.x ?? '').replace(/\s+/g, ' ').trim()
    if (t.length < 6 || t.length > maxChars) continue
    if (!/[我你他想记觉知梦]/.test(t)) continue
    if (fragments.includes(t)) continue
    fragments.push(t.slice(0, 120))
    if (fragments.length >= maxFragments) break
  }
  return {
    at: now,
    days,
    read: recent.length,
    themes: top,
    fragments,
    note: '离线反思：只读，不写回记忆、不强化',
  }
}

/** 梦 → 提示词一行（没有就不输出）。 */
export function renderDream(d) {
  if (!d || d.read === 0) return ''
  const parts = []
  if (d.themes?.length) parts.push(`反复出现的词：${d.themes.map((x) => x.word).join('、')}`)
  if (d.fragments?.length) parts.push(`梦里又想起：${d.fragments.map((f) => f.slice(0, 60)).join('；')}`)
  if (parts.length === 0) return ''
  return `昨夜离线想了想（只读，不是新经历）：${parts.join('。')}`
}

/* ============================ 含羞草（灵感种子） ============================ */

/** 新建含羞草盒子。 */
export function createMimosa(now = Date.now()) {
  return { seeds: [], updatedAt: now }
}

/**
 * 种下一颗含羞草 seed（没说完的灵感）。同文本去重；最多 30 颗。
 * 返回新增的那颗或 null。
 */
export function plantSeed(mimosa, text, { now = Date.now(), tags = [] } = {}) {
  if (!mimosa || typeof mimosa !== 'object') mimosa = createMimosa(now)
  if (!Array.isArray(mimosa.seeds)) mimosa.seeds = []
  const clean = String(text ?? '').trim().slice(0, 200)
  if (clean.length < 4) return null
  if (mimosa.seeds.some((s) => s.text === clean && !s.done)) return null
  const seed = { id: `m${now.toString(36)}${Math.random().toString(36).slice(2, 5)}`, text: clean, at: now, tags: (Array.isArray(tags) ? tags : []).map(String).slice(0, 5), touched: 0, touchedAt: 0, done: false }
  mimosa.seeds.push(seed)
  if (mimosa.seeds.length > 30) mimosa.seeds.splice(0, mimosa.seeds.length - 30)
  mimosa.updatedAt = now
  return seed
}

/** 碰一碰：这句输入碰到种子了吗（bigram 重叠 ≥ 2 个或直接包含）→ 只让 AI 看见。 */
export function touchSeeds(mimosa, text, now = Date.now()) {
  const t = String(text ?? '').replace(/\s+/g, '')
  if (!mimosa || !Array.isArray(mimosa.seeds) || t.length === 0) return []
  const hit = []
  for (const s of mimosa.seeds) {
    if (s.done) continue
    const src = String(s.text ?? '').replace(/\s+/g, '')
    let overlap = 0
    const seen = new Set()
    for (let i = 0; i + 2 <= src.length; i += 1) {
      const g = src.slice(i, i + 2)
      if (seen.has(g)) continue
      seen.add(g)
      if (t.includes(g)) overlap += 1
    }
    if (overlap >= 2 || t.includes(src)) { s.touched = (Number(s.touched) || 0) + 1; s.touchedAt = now; hit.push(s) }
  }
  if (hit.length > 0) mimosa.updatedAt = now
  return hit
}

/** 渲染「被碰响的含羞草」：只给 AI 看的一小段。 */
export function renderMimosa(mimosa, { now = Date.now(), limit = 3 } = {}) {
  const touched = (mimosa?.seeds ?? []).filter((s) => !s.done && (Number(s.touched) || 0) > 0)
  if (touched.length === 0) return ''
  const top = touched.sort((a, b) => (b.touchedAt || 0) - (a.touchedAt || 0)).slice(0, limit)
  return `含羞草（只在你面前冒头、没跟别人说过的未完成灵感）：${top.map((s) => s.text).join('；')}`
}

/** 摘掉/完成了这颗种子。 */
export function pickSeed(mimosa, id, now = Date.now()) {
  const s = (mimosa?.seeds ?? []).find((x) => x.id === id)
  if (!s) return false
  s.done = true
  s.doneAt = now
  mimosa.updatedAt = now
  return true
}

/** 给设置页/工具看的摘要。 */
export function mimosaSummary(mimosa, now = Date.now()) {
  const seeds = mimosa?.seeds ?? []
  return { total: seeds.length, pending: seeds.filter((s) => !s.done).length, touched: seeds.filter((s) => !s.done && (s.touched || 0) > 0).length }
}
