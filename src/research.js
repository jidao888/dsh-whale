/**
 * 自己去查：把想问的话丢给 Bing，抓回前几条标题/摘要/链接。
 *
 * 不引新依赖，纯 fetch + 正则（2026-12-20 实测 Node 24 的 fetch 能拿到 Bing 结果，
 * 但系统级 Invoke-WebRequest 走的 UA 不同会被重定向，所以 UA 要带桌面浏览器的）。
 * 查不到就老实返回空数组，让她自己说「没查到」，不编。
 *
 * @module src/research
 */

/** 从搜索词里剥掉「想去查一查」这类空壳，留下真正要查的东西。 */
export function researchQuery(intentText, extra = '') {
  let q = String(intentText ?? '').replace(/[（(]?(?:你自己起的念头|阿栖auto:intent)[）)]?/g, ' ')
  // 去掉模板的壳：有个问题一直没弄明白，想去查一查 / 攒了不少想法，想说出来 …
  q = q.replace(/(有个问题一直没弄明白|一直没弄明白|想去查一查|想查一查|想去查|攒了不少想法|想说出来|有点想主人了|想知道他那边怎么样|想歇一会儿|想换个花样试试|有件事悬着没落地|想把它收掉)/g, ' ')
  q = q.replace(/[，。！？、；：""''“”‘’（）()【】\s]+/g, ' ').trim()
  if (extra) q = `${q} ${extra}`.trim()
  return q.slice(0, 80)
}

/** 把 HTML 实体解掉（只解常见几个，够搜索摘要用）。 */
function unescapeHtml(s) {
  return String(s ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/&ensp;|&#0183;|&#8194;/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 解析 Bing 结果页 HTML → [{title, snippet, url}]。
 * 纯函数，方便自测（喂固定 HTML）。
 */
export function parseBingResults(html, limit = 4) {
  const out = []
  const blocks = String(html ?? '').split(/<li class="b_algo"/).slice(1)
  for (const block of blocks) {
    const m = block.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/)
    if (!m) continue
    const title = unescapeHtml(m[2])
    const url = m[1].replace(/&amp;/g, '&')
    if (!title || out.some((x) => x.url === url)) continue
    const p = block.match(/<p[^>]*>([\s\S]*?)<\/p>/)
    const snippet = unescapeHtml(p ? p[1] : '').slice(0, 220)
    out.push({ title: title.slice(0, 120), snippet, url: url.slice(0, 300) })
    if (out.length >= limit) break
  }
  return out
}

/**
 * 真上网查一次（Bing 中文）。失败/超时返回 { ok:false, error, results:[] }，不抛。
 * @param {string} query
 */
export async function searchWeb(query, { limit = 4, timeoutMs = 15000, fetchImpl = globalThis.fetch } = {}) {
  const q = String(query ?? '').trim()
  if (!q) return { ok: false, error: '空查询', query: q, results: [] }
  if (typeof fetchImpl !== 'function') return { ok: false, error: '没有 fetch', query: q, results: [] }
  const url = `https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=zh-cn&count=10`
  try {
    const res = await fetchImpl(url, {
      headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'accept-language': 'zh-CN,zh;q=0.9' },
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'follow',
    })
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}`, query: q, results: [] }
    const html = await res.text()
    const results = parseBingResults(html, limit)
    return { ok: results.length > 0, query: q, results, error: results.length > 0 ? '' : '没搜到结果' }
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error), query: q, results: [] }
  }
}

/** 把查到的结果压成一小段给模型看的文字。 */
export function renderResearch(result, max = 4) {
  if (!result || !Array.isArray(result.results) || result.results.length === 0) {
    return `关于「${result?.query ?? ''}」没查到东西（${result?.error || '无结果'}）。`
  }
  const lines = result.results.slice(0, max).map((r, i) => `${i + 1}. ${r.title}${r.snippet ? ' — ' + r.snippet : ''}`)
  return `关于「${result.query}」查到的（网上的说法，不一定对）：\n${lines.join('\n')}`
}

/** 真的去查以后，让她自己写下想法用的提示词。 */
export function buildResearchPrompt(intent, research, memories = []) {
  const lines = []
  lines.push(`你刚才的念头：${intent?.text ?? ''}（驱动：${intent?.label ?? intent?.drive ?? ''}）`)
  if (memories.length > 0) {
    lines.push('你翻到以前相关的记忆：\n' + memories.slice(0, 3).map((m, i) => `${i + 1}. ${String(m).slice(0, 140)}`).join('\n'))
  }
  lines.push(renderResearch(research))
  lines.push('看了这些，你自己怎么想？说人话，两三句，可以不确定、可以说没查到、可以接着想下一步要弄明白什么。只给你自己看。')
  return lines.join('\n\n')
}

/**
 * 「先问对问题」：念头只是个由头（「有个问题一直没弄明白」），得先说出**具体想问什么**才查得动。
 * 让她从真发生过的事里挑一个此刻真想弄明白的问题。
 */
export function buildQuestionPrompt({ intent, notes = [], recent = [], memories = [] }) {
  const lines = []
  lines.push(`你心里冒出的念头：${intent?.text ?? ''}（只是个由头）`)
  if (recent.length > 0) {
    lines.push('你们最近聊的：\n' + recent.map((m) => `- ${m.role === 'user' ? '主人' : '你'}：${String(m.text ?? '').replace(/\s+/g, ' ').slice(0, 90)}`).join('\n'))
  }
  if (notes.length > 0) {
    lines.push('你自己最近想过的事：\n' + notes.map((n) => `- ${String(n.text ?? '').replace(/\s+/g, ' ').slice(0, 110)}`).join('\n'))
  }
  if (memories.length > 0) {
    lines.push('你记得的旧事：\n' + memories.slice(0, 3).map((m) => `- ${String(m).replace(/\s+/g, ' ').slice(0, 110)}`).join('\n'))
  }
  lines.push('现在挑一件你真想弄明白的具体事，写成一句能被搜索的话（像你会输进搜索框的那种，比如「为什么…」「…是什么原理」「…怎么做到的」）。只写这一句；真想不出具体的就只回 [不想查]。')
  return lines.join('\n\n')
}

/** 清理模型挑出来的问题；空/不想查 → 空串。 */
export function cleanQuestion(raw) {
  let t = String(raw ?? '').trim().replace(/^["“「『]|["”」』]$/g, '').trim()
  if (!t || /^\[?\s*(?:不想查|不查|无|没有)\s*\]?$/.test(t)) return ''
  t = t.replace(/^(?:问题|想查|想问)\s*[:：]\s*/u, '').trim()
  return t.length > 60 ? t.slice(0, 60) : t
}
