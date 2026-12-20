/**
 * 说话真实感：发出去的每句话都要有来由（刚聊的 / 自己想的 / 查到的），
 * 不许演身体感觉，不许雪碧空话，不许客服腔。
 *
 * 之前「不真实」的根因：模型拿着一个「饿 10/10」的假数字就能演「我空着肚子好馋」；
 * 没人问它「这话是从哪来的」。这里做事后验真：
 *   - 身体表演：全靠「饿/困/累/馋/冷」撑起来的句子 → 不算话；
 *   - 空话/客服腔：客气话（有什么可以帮你 / 祝你…）→ 不算话；
 *   - 无来由：跟最近聊的、自己想的、查到的都对不上 → 不算话（宁可不发）；
 *   - 能对上的：给出「因为哪条」可追溯（写进 state）。
 *
 * @module src/credible
 */

/** 身体表演的句子（拿身体状态当话头演）。 */
const BODY_CUES = /(空着肚子|饿得|饿着|我这边.*饿|馋一馋|馋死|想吃|好困|困得|累得|好累|冷得|好冷|好疼)/

/** 空话/客服腔。 */
const EMPTY_TALK = [
  /有什么(?:可以|能)帮(?:你|您)/,
  /请问(?:需要|有什么)/,
  /祝(?:你|您)(?:今天|一天|生活)/,
  /希望(?:你|您)?(?:今天|一切都)/,
  /^(?:在吗|在不在|你好|哈喽|嗨|早上好|晚上好|早安|晚安)[。!！~～…\s]*$/,
  /^(?:我)?(?:有点|有些)?想(?:你|念你)[。!！~～…\s]*$/,
]

/** 常见虚字：由它们拼出来的二字组不算「实词」。 */
const STOP_CHARS = /[的了呢吧啊呀吗哦嗯是在有和就都也还又很太你我他她它们这那哪什怎为可以不没要会能说个一二三四五六七八九十]/

/** 从文本里抽「实词」：中文按二字组（bigram），拉丁字母/数字整词。用于和来由比对。 */
export function contentTokens(text) {
  const s = String(text ?? '').toLowerCase()
  const out = new Set()
  for (const m of s.matchAll(/[\u4e00-\u9fff]+/g)) {
    const run = m[0]
    if (run.length === 1) continue
    for (let i = 0; i < run.length - 1; i++) {
      const g = run.slice(i, i + 2)
      if (STOP_CHARS.test(g[0]) && STOP_CHARS.test(g[1])) continue
      out.add(g)
    }
  }
  for (const m of s.matchAll(/[a-z][a-z0-9_]{2,}|\d{2,}/g)) out.add(m[0])
  return out
}

/** 这两个 token 集合有几斤几两的「真的搭上话」。 */
export function overlapTokens(a, b) {
  const A = a instanceof Set ? a : contentTokens(a)
  const B = b instanceof Set ? b : contentTokens(b)
  for (const t of A) {
    if (B.has(t)) return t
    for (const u of B) {
      if (t.length >= 2 && u.length >= 2 && (t.includes(u) || u.includes(t))) return t
    }
  }
  return ''
}

/**
 * 验真一句话。返回 { ok, reason, evidence }。
 * @param {string} text 要说出去的话
 * @param {{recent?:{role,text}[], notes?:{text}[], memories?:string[], research?:{query,results?:{title,snippet}[]}}} sources 真实来由
 */
export function verifyVoice(text, sources = {}) {
  const t = String(text ?? '').trim()
  if (!t) return { ok: false, reason: 'empty', evidence: '' }
  if (t.length > 200) return { ok: false, reason: 'too-long', evidence: '' }

  // 1) 身体表演：整句靠身体感觉撑着 → 不算
  if (BODY_CUES.test(t)) return { ok: false, reason: 'body-performance', evidence: '' }

  // 2) 空话/客服腔
  for (const re of EMPTY_TALK) if (re.test(t)) return { ok: false, reason: 'empty-talk', evidence: '' }

  // 3) 要有来由
  const candidates = []
  for (const m of sources.recent ?? []) if (m?.text) candidates.push({ kind: 'recent', text: String(m.text), role: m.role })
  for (const n of sources.notes ?? []) if (n?.text) candidates.push({ kind: 'note', text: String(n.text) })
  for (const m of sources.memories ?? []) candidates.push({ kind: 'memory', text: String(m) })
  for (const r of sources.research?.results ?? []) candidates.push({ kind: 'research', text: `${r.title ?? ''} ${r.snippet ?? ''}` })
  if (candidates.length === 0) return { ok: false, reason: 'no-source', evidence: '' }

  const mine = contentTokens(t)
  if (mine.size === 0) return { ok: false, reason: 'no-content', evidence: '' }
  for (const c of candidates) {
    const hit = overlapTokens(mine, c.text)
    if (hit) return { ok: true, reason: 'grounded', evidence: `${c.kind}:${hit}` }
  }
  return { ok: false, reason: 'ungrounded', evidence: '' }
}

/** 把验真结果转成一句给人看的话（设置页/诊断用）。 */
export function explainVoice(result) {
  if (!result) return ''
  if (result.ok) return `有来由（${result.evidence}）`
  return ({ empty: '空的', 'too-long': '太长了', 'body-performance': '在演身体感觉（饿/困/累）', 'empty-talk': '空话或客服腔', 'no-source': '没有任何真实来由', 'no-content': '没有实在内容', ungrounded: '跟最近聊的、想的、查的都接不上' })[result.reason] ?? result.reason
}

/** 主动说话之前的两道关：验证 + 记录来由（可追溯「为什么说这句」）。 */
export function voiceCheck(text, sources) {
  const result = verifyVoice(text, sources)
  return result
}
