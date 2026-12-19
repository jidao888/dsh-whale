/**
 * 三层情感（对照上游 whyever77/dafeiyu-astrbot 的 affective core）：
 *
 *   第一层 · 自我情绪  —— 已有 src/persona.js（七情六欲，随时间衰减）
 *   第二层 · 对方情绪  —— 这里：收到一句话，先**评估对方此刻的情绪**
 *                         （开心/低落/焦虑/生气/平静…），作为回复前的「共情评估」。
 *                         它不改变自己七情六欲的状态，只提供「该怎么回」的依据。
 *   第三层 · 牵挂账本  —— 这里：记住「对方说过但还没了结的事」：
 *                         「答应了/下次/还没做完/要考试…」这类，带日期和状态，
 *                         之后一轮里主动想起来一句（挂念）。
 *
 * 全部是确定性关键词规则 + 纯函数，可传 now 自测。
 *
 * @module src/affect
 */

const DAY_MS = 86400000

/** 第二层：对方情绪标签表。 */
export const OTHER_EMOTIONS = ['happy', 'sad', 'anxious', 'angry', 'tired', 'thanks', 'neutral']

export const OTHER_LABELS = {
  happy: '开心', sad: '低落', anxious: '焦虑', angry: '生气', tired: '疲惫', thanks: '感谢', neutral: '平静',
}

const CUES = [
  { key: 'happy', words: ['太好了', '好开心', '真高兴', '成功了', '搞定', '哈哈', '真好', '太棒了', '开心', '得劲', '爽'] },
  { key: 'sad', words: ['难过', '伤心', '委屈', '想哭', '失落', '孤独', '寂寞', '舍不', '可惜', '遗憾', '好惨', '难受'] },
  { key: 'anxious', words: ['担心', '焦虑', '害怕', '慌', '紧张', '不确定', '怎么办', '压力好大', '没底', '怕'] },
  { key: 'angry', words: ['气死', '烦死', '讨厌', '过分', '受够了', '生气', '火大', '凭什么', '崩溃'] },
  { key: 'tired', words: ['好累', '累了', '困', '疲惫', '没力气', '想睡', '撑不住', '熬夜', '累死'] },
  { key: 'thanks', words: ['谢谢', '感谢', '辛苦', '麻烦你了', '真贴心', '多亏'] },
]

/**
 * 第二层：评估对方此刻的情绪（返回主情绪 + 强度 + 全部命中）。
 * 强度 0..1：命中多少个关键词，越多越强。
 */
export function assessEmotion(text) {
  const s = String(text ?? '').toLowerCase()
  if (s.trim().length === 0) return { key: 'neutral', label: '平静', intensity: 0, hits: [] }
  const hits = []
  for (const cue of CUES) {
    const matched = cue.words.filter((w) => s.includes(w))
    if (matched.length > 0) hits.push({ key: cue.key, words: matched })
  }
  if (hits.length === 0) return { key: 'neutral', label: '平静', intensity: 0, hits: [] }
  // 主情绪：命中词最多的那个
  hits.sort((a, b) => b.words.length - a.words.length)
  const top = hits[0]
  const intensity = Math.min(1, 0.35 + top.words.length * 0.2)
  return { key: top.key, label: OTHER_LABELS[top.key], intensity, hits }
}

/** 对方情绪 → 一条「该怎么回」的提示（给系统提示词用，不是硬规则）。 */
export function empathyHint(assessment) {
  if (!assessment || assessment.key === 'neutral') return ''
  const k = assessment.key
  if (k === 'sad') return '对方有点低落。先接住情绪，别急着讲道理；语速轻一点。'
  if (k === 'anxious') return '对方有点焦虑。先安抚、给确定感，再谈怎么做。'
  if (k === 'angry') return '对方在气头上。先别辩解，先听他说完。'
  if (k === 'tired') return '对方累了。短一点说，别塞太多事。'
  if (k === 'thanks') return '对方在道谢。轻松接受就好，不用客套。'
  if (k === 'happy') return '对方挺开心的。跟着高兴一下，可以多问一句。'
  return ''
}

/* ---------------- 第三层：牵挂账本 ---------------- */

const PENDING_PATTERNS = [
  /(?:下次|改天|回头|明天|以后|回头再|等会).{0,14}(?:说|做|给|发|看|聊|弄|搞|办)/,
  /(?:还没|没来得及|忘了|没做)(?:做|弄|搞|写|发|看|弄完|做完|说)/,
  /(?:要|得|需要)(?:去|来)?(?:考试|面试|出差|去医院|做手术|体检|答辩|开会)/,
  /(?:答应|保证|说好)(?:你|我|他)?/,
  /(?:我|我们)(?:的)?(?:项目|计划|目标).{0,10}(?:还没|进行|在弄)/,
]

/** 看一眼这句话有没有引出「牵挂」（未了的事）。返回一句简短描述或 null。 */
export function extractConcern(text, now = Date.now()) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (s.length < 6 || s.length > 200) return null
  for (const re of PENDING_PATTERNS) {
    if (re.test(s)) return { text: s.slice(0, 120), at: now, kind: 'promise' }
  }
  return null
}

/** 新建牵挂账本。 */
export function createConcerns(now = Date.now()) {
  return { items: [], updatedAt: now }
}

/** 记录一条牵挂（同文本去重；最多 20 条）。返回 true 表示新增。 */
export function addConcern(concerns, concern, now = Date.now()) {
  if (!concerns || typeof concerns !== 'object') concerns = createConcerns(now)
  if (!concern) return false
  if (!Array.isArray(concerns.items)) concerns.items = []
  const same = concerns.items.find((item) => item.text === concern.text && !item.done)
  if (same) { same.at = concern.at || now; concerns.updatedAt = now; return false }
  concerns.items.push({ text: concern.text, at: concern.at || now, kind: concern.kind || 'promise', done: false })
  if (concerns.items.length > 20) concerns.items.splice(0, concerns.items.length - 20)
  concerns.updatedAt = now
  return true
}

/** 这条牵挂是不是「了结了」（用户说做完了/搞定了）。 */
export function resolveConcern(text) {
  const s = String(text ?? '')
  if (!/(做完了|搞定了|完成了|弄完了|办完了|好了|顺利|已经处理)/.test(s)) return false
  return true
}

/** 把还挂着的牵挂关掉（用户提到做完了）。返回关掉几条。 */
export function settleConcerns(concerns, text, now = Date.now()) {
  if (!concerns || !Array.isArray(concerns.items) || !resolveConcern(text)) return 0
  let closed = 0
  const hay = String(text ?? '')
  for (const item of concerns.items) {
    if (item.done) continue
    // 粗匹配：从牵挂文本取所有 2 字窗口，只要有一个出现在用户这句里就算「提到这件事」
    // （「那个面试还没准备」∩「面试做完了」→「面试」命中）
    const src = String(item.text ?? '').replace(/\s+/g, '')
    let hit = false
    for (let i = 0; i + 2 <= src.length; i += 1) {
      const gram = src.slice(i, i + 2)
      if (hay.includes(gram)) { hit = true; break }
    }
    if (hit) { item.done = true; item.doneAt = now; closed += 1 }
  }
  if (closed > 0) concerns.updatedAt = now
  return closed
}

/** 3 天以上没提过的牵挂，而且没关 → 提示「是不是该问问了」。 */
export function pendingConcerns(concerns, now = Date.now(), { staleDays = 1 } = {}) {
  if (!concerns || !Array.isArray(concerns.items)) return []
  const limit = staleDays * DAY_MS
  return concerns.items.filter((item) => !item.done && now - (Number(item.at) || 0) >= limit)
}

/** 渲染牵挂账本为一段提示词（没有就不输出）。 */
export function renderConcerns(concerns, now = Date.now()) {
  const pending = pendingConcerns(concerns, now, { staleDays: 0 })
  if (pending.length === 0) return ''
  const top = pending.slice(-3)
  const when = (t) => {
    const days = Math.floor((now - t) / DAY_MS)
    if (days <= 0) return '今天'
    if (days === 1) return '昨天'
    return `${days} 天前`
  }
  return '你还牵挂着的：' + top.map((item) => `${item.text.slice(0, 60)}（${when(item.at)}）`).join('；')
}
