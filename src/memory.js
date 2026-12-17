/**
 * 跨会话记忆：分块 + 倒排索引 + 关键词打分召回。
 *
 * 两千万字的量级不可能塞进上下文，也不可能每次全量扫描，所以分两层：
 *   1. 入库时把文本切成块，块上建倒排索引（token -> 块号集合）；
 *   2. 召回时只按当前这一步的查询词取候选块，再按 idf * tf 打分排序。
 *
 * 中文不做分词：CJK 用二元组（bigram）当 token，短查询仍能命中；ASCII 用词。
 *
 * @module src/memory.js
 */

/** 单块最大字符数：更长的消息切成多块，避免一条长回复吃掉整个配额。 */
const MAX_CHUNK_CHARS = 1200

/** 单块最多贡献的 token 数，防止超长文本把索引撑爆。 */
const MAX_TOKENS_PER_CHUNK = 480

/** 索引上限；超过后按时间淘汰最旧的块。 */
const DEFAULT_MAX_CHUNKS = 40000

/** 高频虚词，对召回没有区分度。 */
const STOPWORDS = new Set([
  '的', '了', '是', '在', '和', '就', '都', '而', '及', '与', '着', '或', '一个', '没有',
  '我们', '你们', '他们', '这个', '那个', '什么', '怎么', '可以', '不', '也', '还', '被',
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'have', 'has', 'was', 'were', 'are',
  '你', '我', '他', '她', '它', '吗', '呢', '吧', '啊',
])

const CJK_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/

/** 宿主注入的样板块，不是用户说的话，不能进记忆。 */
const BOILERPLATE_PATTERNS = [
  /<system-reminder>[\s\S]*?<\/system-reminder>/gi,
]

/**
 * 清掉不该被记住的样板文本。宿主把 reminder、上下文说明直接拼在用户消息里，
 * 不剔除的话它会重复上千次，把真正的内容挤出召回结果。
 */
export function sanitizeText(text) {
  let out = String(text ?? '')
  for (const pattern of BOILERPLATE_PATTERNS) out = out.replace(pattern, ' ')
  out = out.replace(/\r\n?/g, '\n')
  out = out.replace(/[ \t]+/g, ' ')
  out = out.replace(/\n{3,}/g, '\n\n')
  return out.trim()
}

/** 稳定短哈希，用于去重。FNV-1a + 长度，够用且不用引 crypto。 */
export function hashText(text) {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return `${hash.toString(36)}-${text.length}`
}

/** 把文本切成检索 token：CJK 二元组 + ASCII 词。 */
export function tokenize(text) {
  const lower = String(text ?? '').toLowerCase()
  if (lower.length === 0) return []
  const out = []

  for (const match of lower.matchAll(/[a-z0-9_]{2,}/g)) {
    const word = match[0]
    if (!STOPWORDS.has(word)) out.push(word)
  }

  const cjkSegments = lower.replace(/[^\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g, ' ').split(' ')
  for (const segment of cjkSegments) {
    if (segment.length === 0) continue
    if (segment.length === 1) {
      if (!STOPWORDS.has(segment)) out.push(segment)
      continue
    }
    for (let index = 0; index + 1 < segment.length; index += 1) {
      const bigram = segment.slice(index, index + 2)
      if (!STOPWORDS.has(bigram)) out.push(bigram)
    }
  }
  return out
}

/** 拆分长文本为若干块，尽量在换行或句末断开。 */
export function splitIntoChunks(text, maxChars = MAX_CHUNK_CHARS) {
  const source = String(text ?? '').trim()
  if (source.length === 0) return []
  if (source.length <= maxChars) return [source]

  const chunks = []
  let rest = source
  while (rest.length > 0) {
    if (rest.length <= maxChars) {
      chunks.push(rest)
      break
    }
    let cut = -1
    for (const delimiter of ['\n\n', '\n', '。', '！', '？', '. ', ' ', '']) {
      const at = delimiter === '' ? maxChars : rest.lastIndexOf(delimiter, maxChars)
      if (at > maxChars * 0.4) {
        cut = delimiter === '' ? maxChars : at + delimiter.length
        break
      }
    }
    if (cut <= 0) cut = maxChars
    chunks.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  return chunks.filter((chunk) => chunk.length > 0)
}

/**
 * 记忆索引。块以紧凑键存储以控制磁盘体积：
 * `i` 块号 / `s` 会话 / `q` 事件序号 / `t` 时间 / `r` 角色 / `x` 正文。
 */
export class MemoryIndex {
  /**
   * @param {import('./store.js').JsonStore} store
   * @param {{maxChunks?: number, log?: (message: string) => void}} [options]
   */
  constructor(store, { maxChunks = DEFAULT_MAX_CHUNKS, log } = {}) {
    this.store = store
    this.maxChunks = maxChunks
    this.log = log ?? (() => {})
    this.postings = new Map()
    this.chunkLength = new Map()
    /** 指纹 -> 块号。同一段文本只留第一次，样板文本因此不会堆积。 */
    this.fingerprints = new Map()
    this.nextId = 1

    const saved = store.value.memory
    if (saved && Array.isArray(saved.chunks)) {
      for (const chunk of saved.chunks) this.#index(chunk, { rebuild: true })
      const savedNext = Number(saved.nextId)
      if (Number.isFinite(savedNext) && savedNext > 0) this.nextId = savedNext
    }
  }

  #index(chunk, { rebuild = false } = {}) {
    const tokens = tokenize(chunk.x)
    const unique = new Set(tokens.slice(0, MAX_TOKENS_PER_CHUNK))
    for (const token of unique) {
      let bucket = this.postings.get(token)
      if (bucket === undefined) {
        bucket = new Set()
        this.postings.set(token, bucket)
      }
      bucket.add(chunk.i)
    }
    this.chunkLength.set(chunk.i, Math.max(1, tokens.length))
    if (typeof chunk.f === 'string' && chunk.f.length > 0) this.fingerprints.set(chunk.f, chunk.i)
    if (!rebuild) this.store.schedule()
  }

  get chunks() {
    const saved = this.store.value.memory
    if (!saved || !Array.isArray(saved.chunks)) return []
    return saved.chunks
  }

  get size() {
    return this.chunks.length
  }

  /**
   * 写入一条消息。同一 (会话, 序号) 重复写入会覆盖，便于重放。
   * @returns {number} 本次新增的块数
   */
  add({ sessionId, seq, time, role, text }) {
    const pieces = splitIntoChunks(sanitizeText(text))
    if (pieces.length === 0) return 0

    const saved = this.store.value.memory
    if (!saved || !Array.isArray(saved.chunks)) {
      this.store.value.memory = { chunks: [], nextId: this.nextId }
    }
    const chunks = this.store.value.memory.chunks

    // 覆盖同一事件的旧块，避免重复索引
    for (let index = chunks.length - 1; index >= 0; index -= 1) {
      if (chunks[index].s === sessionId && chunks[index].q === seq) chunks.splice(index, 1)
    }

    let added = 0
    for (const piece of pieces) {
      // 长文本才要求唯一：短句重复出现是正常的口语，不该被吞掉。
      const fingerprint = hashText(piece)
      if (piece.length >= 40 && this.fingerprints.has(fingerprint)) continue
      const chunk = {
        i: this.nextId++,
        s: String(sessionId ?? ''),
        q: Number.isFinite(seq) ? seq : 0,
        t: Number.isFinite(time) ? time : Date.now(),
        r: String(role ?? 'unknown'),
        x: piece,
        f: fingerprint,
      }
      chunks.push(chunk)
      this.#index(chunk)
      added += 1
    }
    if (added === 0) return 0

    if (chunks.length > this.maxChunks) {
      const overflow = chunks.length - this.maxChunks
      const dropped = chunks.splice(0, overflow)
      for (const chunk of dropped) {
        this.chunkLength.delete(chunk.i)
        if (typeof chunk.f === 'string' && this.fingerprints.get(chunk.f) === chunk.i) {
          this.fingerprints.delete(chunk.f)
        }
        for (const token of new Set(tokenize(chunk.x))) {
          const bucket = this.postings.get(token)
          if (bucket === undefined) continue
          bucket.delete(chunk.i)
          if (bucket.size === 0) this.postings.delete(token)
        }
      }
    }

    this.store.value.memory.nextId = this.nextId
    this.store.schedule()
    return added
  }

  /**
   * 召回：按 idf * tf 打分，返回最相关的若干块。
   * @returns {Array<{score:number, sessionId:string, seq:number, time:number, role:string, text:string}>}
   */
  search(query, { limit = 6, excludeSessionId } = {}) {
    const tokens = tokenize(query)
    if (tokens.length === 0 || this.size === 0) return []

    const total = Math.max(1, this.size)
    const scores = new Map()
    const seen = new Set()

    for (const token of tokens) {
      if (seen.has(token)) continue
      seen.add(token)
      const bucket = this.postings.get(token)
      if (bucket === undefined) continue
      const idf = Math.log(1 + total / bucket.size)
      for (const id of bucket) {
        scores.set(id, (scores.get(id) ?? 0) + idf)
      }
    }
    if (scores.size === 0) return []

    const byId = new Map()
    for (const chunk of this.chunks) byId.set(chunk.i, chunk)

    const ranked = []
    for (const [id, raw] of scores) {
      const chunk = byId.get(id)
      if (chunk === undefined) continue
      if (excludeSessionId !== undefined && chunk.s === excludeSessionId) continue
      const lengthNorm = Math.sqrt(this.chunkLength.get(id) ?? 1)
      // 轻微的时间衰减：老记忆仍然可召回，但同等相关时新的靠前。
      const ageDays = Math.max(0, (Date.now() - chunk.t) / 86400000)
      const recency = 1 / (1 + ageDays / 30)
      ranked.push({
        score: (raw / lengthNorm) * (0.85 + 0.15 * recency),
        sessionId: chunk.s,
        seq: chunk.q,
        time: chunk.t,
        role: chunk.r,
        text: chunk.x,
      })
    }

    ranked.sort((a, b) => b.score - a.score)
    return ranked.slice(0, limit)
  }

  stats() {
    return {
      chunks: this.size,
      tokens: this.postings.size,
      chars: this.chunks.reduce((sum, chunk) => sum + chunk.x.length, 0),
    }
  }

  clear() {
    this.store.value.memory = { chunks: [], nextId: 1 }
    this.postings.clear()
    this.chunkLength.clear()
    this.fingerprints.clear()
    this.nextId = 1
    this.store.schedule()
  }

  /**
   * 删掉满足条件的块，并**重建索引**。
   *
   * 为什么需要它：学习模块曾经把助手思考碎片当用户事实学进来（噪音污染召回），
   * 老条目得清掉。直接 splice 数组会让 postings 里留着悬空 id、召回崩溃，
   * 所以这里清空内存索引后按剩下的块重建。
   *
   * @param {(chunk: {i:number,s:string,q:number,t:number,r:string,x:string,f:string}) => boolean} predicate
   * @returns {number} 删掉的块数
   */
  prune(predicate) {
    const saved = this.store.value.memory
    if (!saved || !Array.isArray(saved.chunks)) return 0
    const before = saved.chunks.length
    const kept = saved.chunks.filter((chunk) => !predicate(chunk))
    const removed = before - kept.length
    if (removed === 0) return 0
    saved.chunks = kept
    // 重建索引：先清空内存结构，再按剩下的块重新编号数组
    this.postings.clear()
    this.chunkLength.clear()
    this.fingerprints.clear()
    for (const chunk of kept) this.#index(chunk, { rebuild: true })
    this.store.schedule()
    return removed
  }
}