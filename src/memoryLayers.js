/**
 * 经历记忆的分层规则（对照上游 whyever77/dafeiyu-astrbot 的 MEMORY_POLICY_V01）。
 *
 * 上游把普通经历分三层：
 *   1. 细节（最近 7 天）：完整内容可见
 *   2. 概要（7–60 天）：只显示概要（谁/什么时候/大概说了什么），不再贴全文
 *   3. 淡出（60 天以上）：默认回忆里不带，只有关键词命中才捞回来
 *
 * 同时有三类**保留**（永远按细节展示）：
 *   - 主人明确表达的偏好（"我喜欢/我不喜欢/别…"）
 *   - 未完成的任务（"还没做完/待办/下一步…"）
 *   - 被明确记住的笔记（role=note / learned）
 *
 * 这是一个「展示层」策略：不改存储、不改遗忘标记，只在渲染给模型的
 * 回忆文本时决定这一条露出多少。确定性纯函数，可自测。
 *
 * @module src/memoryLayers
 */

const DAY_MS = 86400000

/** 每层的阈值（天）。 */
export const LAYER_DEFAULTS = {
  /** 细节区间：最近 N 天 */
  detailDays: 7,
  /** 概要区间上限：N 天之后淡出默认回忆 */
  fadeDays: 60,
  /** 概要的最大字数 */
  summaryChars: 60,
  /** 淡出层就算被关键词命中，也最多露出的字数（只给一句提醒） */
  fadeChars: 40,
}

/** 保留类别的判据。 */
const KEEP_PATTERNS = {
  preference: /我(最|很|超|特别|一直)?(喜欢|讨厌|爱|不爱|不喜欢|想要|不想要|习惯)|别(再)?(给我|对我)|我不吃|我不能吃|我的生日|我住|我叫/,
  unfinished: /(还没|未|待办|下次|之后|以后).{0,6}(做|完|弄|搞|说|发|写|看|实现|修)|下一步|还要|剩下|没弄完|没做完/,
  // 注意：「记得」只认祈使语境（「记得…」在句首 / 「你要记得」）；「什么都不记得了」是叙述，不是要事
  important: /(你|要|请)?记住|记下来|别忘了|一定要|必须|^(记得)/,
}

/**
 * 一条记忆的正文和角色，两种形态都认：
 *  - 存储块（memory.json 里的 chunk）：{ x: 正文, r: 角色 }
 *  - memory.search() 的返回值（给调用方的命中）：{ text: 正文, role: 角色 }
 * 以前只读 x / r，search() 的命中进来全是空串——召回 6 条、注入 6 个空括号，
 * 分层也只是在对空内容做「概要 / 淡出」。带 text 的命中要用 text。
 */
function memoryTextOf(chunk) {
  if (!chunk) return ''
  if (typeof chunk.x === 'string' && chunk.x.length > 0) return chunk.x
  if (typeof chunk.text === 'string') return chunk.text
  return typeof chunk.x === 'string' ? chunk.x : ''
}

function memoryRoleOf(chunk) {
  if (!chunk) return ''
  return String(chunk.r ?? chunk.role ?? '')
}

/** 判断一条记忆是不是「保留类」（永远细节展示）。 */
export function isKeptMemory(chunk) {
  if (!chunk) return { kept: false, reason: '' }
  const role = memoryRoleOf(chunk)
  if (role === 'note' || role === 'learned') return { kept: true, reason: 'note' }
  const text = String(memoryTextOf(chunk))
  if (KEEP_PATTERNS.preference.test(text)) return { kept: true, reason: 'preference' }
  if (KEEP_PATTERNS.unfinished.test(text)) return { kept: true, reason: 'unfinished' }
  if (KEEP_PATTERNS.important.test(text)) return { kept: true, reason: 'important' }
  return { kept: false, reason: '' }
}

/** 这条记忆什么时候的事：存储块用 t，搜索命中用 time。 */
function memoryTimeOf(chunk) {
  const n = Number(chunk?.t ?? chunk?.time)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** 这条记忆属于哪一层：'detail' | 'summary' | 'faded'。 */
export function layerOf(chunk, now = Date.now(), opts = LAYER_DEFAULTS) {
  const kept = isKeptMemory(chunk)
  if (kept.kept) return 'detail'
  const ageDays = Math.max(0, (now - (memoryTimeOf(chunk) || now)) / DAY_MS)
  const detailDays = Number(opts.detailDays) || LAYER_DEFAULTS.detailDays
  const fadeDays = Number(opts.fadeDays) || LAYER_DEFAULTS.fadeDays
  if (ageDays < detailDays) return 'detail'
  if (ageDays < fadeDays) return 'summary'
  return 'faded'
}

/** 概要：取开头若干字 + 省略号，并注明原来长度。 */
export function summarize(text, maxChars = LAYER_DEFAULTS.summaryChars) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (s.length <= maxChars) return s
  return `${s.slice(0, maxChars)}……`
}

/**
 * 给模型渲染这条记忆（按层决定露多少）。
 * 返回 { text, layer, kept, keptReason }。
 */
export function renderChunk(chunk, now = Date.now(), opts = LAYER_DEFAULTS) {
  const kept = isKeptMemory(chunk)
  const layer = layerOf(chunk, now, opts)
  const raw = String(memoryTextOf(chunk)).replace(/\s+/g, ' ').trim()
  let text
  if (layer === 'detail') text = raw
  else if (layer === 'summary') text = `（概要）${summarize(raw, Number(opts.summaryChars) || LAYER_DEFAULTS.summaryChars)}`
  else text = `（很久以前，淡出回忆；只留一句）${summarize(raw, Number(opts.fadeChars) || LAYER_DEFAULTS.fadeChars)}`
  return { text, layer, kept: kept.kept, keptReason: kept.reason }
}

/**
 * 决定最终召回里保留哪些、以什么形式出现。
 *
 * 规则（对照上游）：
 *   - detail：原样
 *   - summary：显示概要
 *   - faded：**默认不出现**；只有「关键词命中（hit.hitByQuery 或传入 forceIds）」时才露一句提醒
 *   - 返回 { visible: [...带 rendered 字段], hiddenFaded: number, counts: {...} }
 */
export function applyLayers(hits, now = Date.now(), opts = {}) {
  const cfg = { ...LAYER_DEFAULTS, ...opts }
  const visible = []
  let hiddenFaded = 0
  const counts = { detail: 0, summary: 0, faded: 0, kept: 0 }
  for (const hit of hits || []) {
    const rendered = renderChunk(hit, now, cfg)
    counts[rendered.layer] = (counts[rendered.layer] || 0) + 1
    if (rendered.kept) counts.kept += 1
    if (rendered.layer === 'faded' && !opts.includeFaded) {
      hiddenFaded += 1
      continue
    }
    visible.push({ ...hit, text: rendered.text, layer: rendered.layer, kept: rendered.kept })
  }
  return { visible, hiddenFaded, counts }
}

/** 给设置页/工具看的摘要统计（不改数据）。 */
export function layerStats(chunks, now = Date.now(), opts = LAYER_DEFAULTS) {
  const out = { detail: 0, summary: 0, faded: 0, kept: 0, total: Array.isArray(chunks) ? chunks.length : 0 }
  for (const chunk of chunks || []) {
    const layer = layerOf(chunk, now, opts)
    out[layer] += 1
    if (isKeptMemory(chunk).kept) out.kept += 1
  }
  return out
}
