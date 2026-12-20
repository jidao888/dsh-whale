/**
 * 第 9 层「知音系统 · 碰一碰」（星幻Annie 18 层记忆架构）。
 *
 * 一句话：别一检索就只给一条死答案——先递出几条**备选**，让 AI 自己碰一碰、认一认。
 * 上游原味：本地小模型做向量，每次递出准确的 3 条备选记忆（必须去重）。
 * 我们这里没有本地向量模型，就用字面重合度做「近重复检测」：文本 bigram Jaccard 相似度，
 * 把几乎一样的重复命中合并成一条，最后挑出最不一样的 3 条。
 *
 * 纯函数，可自测。
 *
 * @module src/rummage
 */

/** 两条文本的 bigram Jaccard 相似度（0..1）。 */
export function similarity(a, b) {
  const grams = (s) => {
    const t = String(s ?? '').replace(/\s+/g, '').toLowerCase()
    const out = new Set()
    for (let i = 0; i + 2 <= t.length; i += 1) out.add(t.slice(i, i + 2))
    if (t.length === 1) out.add(t)
    return out
  }
  const A = grams(a)
  const B = grams(b)
  if (A.size === 0 || B.size === 0) return 0
  let inter = 0
  for (const g of A) if (B.has(g)) inter += 1
  return inter / (A.size + B.size - inter)
}

/** 去掉近重复（相似度 ≥ threshold 视为同一条，保留先出现的 / 分高的）。 */
export function dedupeHits(hits, threshold = 0.72) {
  const kept = []
  for (const hit of Array.isArray(hits) ? hits : []) {
    const text = String(hit?.text ?? hit?.x ?? '')
    const dup = kept.some((k) => similarity(String(k?.text ?? k?.x ?? ''), text) >= threshold || (hit?.id !== undefined && hit.id === k?.id))
    if (!dup) kept.push(hit)
  }
  return kept
}

/**
 * 碰一碰：从命中里挑出最多 limit 条「备选记忆」。
 * 返回 { candidates: [{ id, text, time, role, why }], dropped } 。
 */
export function rummage(hits, { limit = 3, threshold = 0.72 } = {}) {
  const all = Array.isArray(hits) ? hits : []
  const unique = dedupeHits(all, threshold)
  const n = Math.max(1, Number(limit) || 3)
  const candidates = unique.slice(0, n).map((hit, i) => ({
    id: hit.id,
    text: String(hit.text ?? hit.x ?? '').slice(0, 240),
    time: hit.time ?? hit.t ?? 0,
    role: hit.role ?? hit.r ?? '',
    why: i === 0 ? '最贴近这次的话' : '碰一碰，也许还有关系',
  }))
  return { candidates, dropped: all.length - unique.length, total: all.length }
}

/** 渲染成给模型看的一小段（没有就不输出）。 */
export function renderRummage(result) {
  const list = result?.candidates ?? []
  if (list.length === 0) return ''
  const lines = ['（碰一碰：下面几条只是备选，认出哪条像，就顺着它想）']
  for (const c of list) {
    const when = c.time ? new Date(c.time).toISOString().slice(0, 10) : ''
    lines.push(`- ${when ? `[${when}] ` : ''}${c.text}`)
  }
  return lines.join('\n')
}
