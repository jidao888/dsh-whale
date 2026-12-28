/**
 * 自己去查：把想问的话丢给 Bing，抓回前几条标题/摘要/链接。
 *
 * 不引新依赖，纯 fetch + 正则（2026-12-20 实测 Node 24 的 fetch 能拿到 Bing 结果，
 * 但系统级 Invoke-WebRequest 走的 UA 不同会被重定向，所以 UA 要带桌面浏览器的）。
 * 查不到就老实返回空数组，让她自己说「没查到」，不编。
 *
 * @module src/research
 */

/**
 * 这一版研究模块的标记。index.js 加载时把它写进 state.runtime.researchBuild——
 * 只报 package.json 的版本号不够：0.37.99 重载后 loadedVersion 是新的，07:08 那次查询却仍走 0.37.83 的旧词表。
 * 重载到底有没有把 src/research.js 换成新的，看这个值才算数。
 */
export const RESEARCH_BUILD = 'r108-stopwords'

/** 从搜索词里剥掉「想去查一查」这类空壳，留下真正要查的东西。 */
export function researchQuery(intentText, extra = '') {
  let q = String(intentText ?? '').replace(/[（(]?(?:你自己起的念头|阿栖auto:intent)[）)]?/g, ' ')
  // 去掉模板的壳：有个问题一直没弄明白，想去查一查 / 攒了不少想法，想说出来 …
  q = q.replace(/(有个问题一直没弄明白|一直没弄明白|想去查一查|想查一查|想去查|攒了不少想法|想说出来|有点想主人了|想知道他那边怎么样|想歇一会儿|想换个花样试试|有件事悬着没落地|想把它收掉)/g, ' ')
  q = q.replace(/[，。！？、；：""''“”‘’（）()【】\s]+/g, ' ').trim()
  if (extra) q = `${q} ${extra}`.trim()
  return q.slice(0, 80)
}

/**
 * 她上一步自己写下的「下一步想查什么」。
 *
 * 线索开着的时候，每一次好奇都拿 agenda.title 原样去搜——真机那条「睡眠限制和连续剥夺…的差异」
 * 连搜三次同一句，每次都回来同一批周边论文；而她每次都在小本子里写了更具体的下一步
 * （「下一步得去找急性 vs 慢性的对照实验」）。把这一句摘出来接在标题后面，下一次就真按她说的去找。
 * 只摘「下一步/下回/下次/接下来」那一句里的检索目标；摘不出干净的词就返回空串（别乱拼）。
 */
export function nextStepHint(text) {
  const s = String(text ?? '')
  const segs = s.match(/(?:下一步|下回|下次|接下来)[^。！？\n]*/g) ?? []
  for (const seg of segs) {
    for (let clause of seg.split(/[，,；;]/)) {
      // 「下一步得找那种同一批动物、急慢性对照的实验，不然都是各说各的」——顿号两边是一个整体，不能当分隔符
      // 只取到破折号前的解释部分（「——这回我记死」不是检索目标）
      clause = clause.split(/——|--/)[0]
      // 「下一步想弄明白的是，食欲素神经元到底是『更激活』还是『激活不动了』」——这是要弄懂的问题，
      // 不是检索词；里面的引号是候选答案，不能当搜索词（0.37.79 真机 08:37 那条就被摘成了「更激活」）。
      if (/想(?:弄明白|弄清楚|搞懂|知道)|要(?:弄明白|弄清楚)|到底是|还是/.test(clause) && !/(?:搜|查|翻|找)/.test(clause)) continue
      // 「别在网页里绕了，直接翻...」：前半句是别做什么，后半句才是要做什么
      if (/^(?:别|不要|不用|再也别|真别|先别|别再)/.test(clause.trim()) && /直接|专门|就/.test(clause)) {
        const tail = clause.split(/(?:直接|专门)/).slice(1).join('')
        if (tail) clause = tail
      }
      // 「下次换个说法搜「睡眠剥夺 进食 小鼠」」——引号里的就是她要搜的词
      const quoted = clause.match(/[「“"]([^」”"]{2,40})[」”"]/)
      if (quoted && /搜|查|翻|找|问法|说法|词/.test(clause)) {
        const q = quoted[1].replace(/\s+/g, ' ').trim()
        if (q.length >= 2 && !/^(原文|全文|这篇|那篇|论文|文献)$/.test(q)) return q
      }
      const m = clause.match(/(?:去找|去搜|去查|去翻|直接找|直接搜|直接查|直接翻|专门找|专门搜|专门查|专门翻|盯住|盯着|找|搜|查|翻)\s*(.+)$/)
      if (!m) continue
      let h = m[1].trim()
      // 「找那种同一批动物、急慢性对照的实验」：「那种」是口头指代，不是内容
      h = h.replace(/^(?:那种|那种|这种|那类|这类|那种的)/, '').trim()
      // 「就盯着那篇2010的全文找」——把「那篇…找」这种指代去掉，只留「2010 全文」也不够具体；整句跳过
      if (/^那篇|^这篇|^它|^它们|^原文|^全文|^整句/.test(h)) continue
      // 真机 13:37：「下一步我想去查原始论文里的方法部分」——只是个指代，不是能搜的词；
      // 「原始论文 / 原文 / 全文 / 方法部分」这些说法本身也凑不出检索词，整句跳过。
      if (/原始论文|原论文|论文里的|原文|全文|方法部分|方法学部分|材料与方法/.test(h)) continue
      h = h.replace(/[找翻看查]$/, '')
      // 「别再搜这些了」里的「这些」不是检索目标
      if (/^(这些|那些|这样|那样|这个|那个|它|它们|此|原文|全文|整句|那篇|这篇)/.test(h)) continue
      if (/边角料|绕了|别再从|白费/.test(h)) continue
      if (h.length < 3) continue
      return h.slice(0, 36)
    }
  }
  return ''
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

/** 解析 360 搜索（so.com）结果页。Bing 对长中文问句会拆成单字词典页，这时候换它。 */
export function parseSoResults(html, limit = 4) {
  const out = []
  const blocks = String(html ?? '').split(/<li[^>]+class="res-list/).slice(1)
  for (const block of blocks) {
    const m = block.match(/<h3[^>]*class="res-title[^"]*"[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/)
    if (!m) continue
    const title = unescapeHtml(m[2])
    const url = m[1].replace(/&amp;/g, '&')
    if (!title || out.some((x) => x.url === url)) continue
    const d = block.match(/<p[^>]*class="res-desc"[^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/)
    const snippet = d ? unescapeHtml(d[1]).slice(0, 220) : ''
    out.push({ title: title.slice(0, 120), snippet, url: url.slice(0, 300) })
    if (out.length >= limit) break
  }
  return out
}

/** 去掉重音符号再小写：déjà → deja、soñamos → sonamos。论文标题里常带 é/ü/ñ，不归一化就永远对不上。 */
function plainText(s) {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** 查询里的实词（去掉「为什么/怎么/的」这类虚词后剩下的二字组）。 */
function queryTerms(q) {
  const s = plainText(q).replace(/[为什么什怎么样的呢吗呀啊是有和就都也还又很太你我他她它们这那哪]+/g, ' ')
  const out = new Set()
  for (const run of s.match(/[\u4e00-\u9fff]+/g) ?? []) {
    for (let i = 0; i < run.length - 1; i++) out.add(run.slice(i, i + 2))
  }
  // 英文问题（把中文问句译成英文去论文库查）：按实词算覆盖；不收的话 total=0 会被当成「全对题」。
  // mechanism/behind/differences/between 是英文问句里的提问框（What is the mechanism behind the differences between A and B），
  // 不是内容词：真机 Europe PMC 的猪饲料论文只凭 mechanism + behind + orexin 三个词就过了 0.25（发酵饲料喂猪，跟睡眠限制八竿子打不着）。
  const STOP = new Set('the and for are was were does did how why what when which this that with from into than then they them their there have has had been being can could would should about after before under over more most such also not but its you your our we us his her is am be by of to in on at as or if an mechanism behind differences difference between'.split(' '))
  // 英文问句里总带着「激活/增减/作用/引起/差异/时长/实验设计」这类研究套话。它们放哪篇论文标题里都常见，
  // 却把分母撑大：真机翻译出来的问句 14 个词里 5 个是套话，真讲 orexin 睡眠剥夺的标题只中 3~4 个（0.21~0.29）被判不对题。
  // 套话不当命中也不进分母；单靠「orexin + sleep」两个词的药物论文仍会被 researchMatches 的最少 3 个命中拦下。
  // 2026-12-27 05:33：口语里的 feel like / make you / really / help / need 也不是研究词。带着它们判覆盖，
  // 「Why does coffee make you feel more alert?」的咖啡+警觉被判成靠 make+feel 命中（4 词里中 2 个），
  // Crossref 回的《Why does music make us feel things?》就过了线；去掉后只剩 coffee alert，杂的 0 命中。
  const FRAMING = new Set('activation activated activate activates increased increase increases increasing decreased decrease decreases effect effects affect affects affected affecting role roles mechanism mechanisms involvement relation relationship association influence impact change changes induced induce caused cause causes result results study studies research review using used via following lead leads leading differences difference durations duration designs design experimental experiments comparative feel feels feeling felt like likes liked liking love loves loved loving make makes made making help helps helped helping need needs needed needing really quite very extremely people experience experiences experienced'.split(' '))
  for (const w of s.match(/[a-z][a-z0-9-]{2,}/g) ?? []) if (!STOP.has(w) && !FRAMING.has(w)) out.add(w)
  // 两字母的缩写（AI / IQ / MS）被上面「至少 3 个字母」的门槛整个丢掉，terms 就空了；
  // queryCoverage 对空词表返回 total=0、ratio=1，researchMatches 于是把随便一篇论文都判成对题。
  // 只收原样大写的缩写（AI、IQ），不收 do / go / my 这种两字母小词，免得更糟。
  for (const w of String(q ?? '').match(/\b[A-Z]{2,4}\b/g) ?? []) {
    const t = w.toLowerCase()
    if (!STOP.has(t)) out.add(t)
  }
  return out
}

/**
 * 一个实词在文本里有没有出现。短英文（AI、IQ、DNA 这种 2~3 个字母）必须整词出现：
 * 0.37.87 把它们收进词表后，「AI」会在 br**ai**n / adv**ai**nces / 中文里乱中，
 * 「IQ」在 un**iq**ue 里也中——又被判成对题。中文和长词照旧用包含。
 */
function termHits(hay, term) {
  const t = String(term ?? '')
  if (/^[a-z0-9]{1,3}$/.test(t)) return new RegExp(`(^|[^a-z0-9])${t}([^a-z0-9]|$)`).test(hay)
  return hay.includes(t)
}

/**
 * 查询实词在结果里命中了多少（0~1）。resultsRelevant 只看「有没有沾上一个实词」——
 * 真机那句「睡眠剥夺后食欲素神经元激活和进食量增加的动物实验」只中了「睡眠」也算对题，
 * 搜出来全是睡眠科普，线索却照常往下走。这里量覆盖率，给「这一步有没有进展」用。
 */
export function queryCoverage(query, results) {
  const terms = queryTerms(query)
  const list = Array.isArray(results) ? results : []
  // 一个实词都拆不出来时不是「全覆盖」（ratio:1）——那会让任何结果都过线。给 0。
  if (terms.size === 0) return { ratio: 0, hit: 0, total: 0 }
  const hay = plainText(list.map((r) => `${r.title ?? ''} ${r.snippet ?? ''}`).join(' '))
  let hit = 0
  for (const t of terms) if (termHits(hay, t)) hit++
  return { ratio: hit / terms.size, hit, total: terms.size }
}

/**
 * 单条结果里最高的一份覆盖率。
 * 以前 researchMatches 把 4~8 条结果拼成一大段算覆盖率：每篇各蹭一个词，拼起来就过线了。
 * 真机 0.37.74 拿「激活到底是持续放电还是短暂脉冲」这步去查，回来的是电鱼放电、肺炎脉搏血氧、
 * 地塞米松三篇互不相干的东西（电鱼那篇中了 activation/discharge/pulse 三个词），合并后 5/13=0.38 被判对题。
 * 对题得是「某一条结果本身」跟问题接得上，不是几张纸拼起来接得上。
 */
export function bestResultCoverage(query, results) {
  const list = Array.isArray(results) ? results : []
  let best = { ratio: 0, hit: 0, total: queryTerms(query).size }
  for (const r of list) {
    // 论文只看标题。摘要是一整段方法学套话（animals / experimental / used / continuous / sleep / deprivation），
    // 一篇「自动睡眠剥夺机器人平台」论文的摘要能靠这些词凑到 6/14=0.43，标题里却连 orexin 都没有；
    // 她 12:37 看完自己说「一条都不沾边」。网页结果标题往往比摘要短，仍按标题+摘要算。
    const paper = r && (r.source === 'openalex' || r.source === 'europepmc' || r.source === 'crossref')
    const c = queryCoverage(query, paper ? [{ title: r.title }] : [r])
    if (c.ratio > best.ratio) best = c
  }
  return best
}

/** 最低门槛：单条结果要命中 3/10 的实词才算对上题。 */
export const RESEARCH_MATCH_MIN = 0.3

/**
 * 查出来的东西跟问题对不对得上：看覆盖率最高的那一条，命中不到 0.3 就算没对上。
 * 真机那条 19 个实词只中「睡眠」一个（0.053）；正常的问答（「为什么困…想吃东西」）是 0.40。
 */
export function researchMatches(query, results) {
  if (!Array.isArray(results) || results.length === 0) return false
  const c = bestResultCoverage(query, results)
  // 一个实词都没拆出来（空串、全是「为什么」这种虚词、两字母缩写被丢光）时不是「全对题」——是没法判，按不对题算。
  // 0.37.92：分母去掉研究套话后，词表长的问句光靠 2 个词也容易过 0.3——「orexin 受体药治多动症」对
  // 「orexin 神经元激活…睡眠限制和连续剥夺」只中 orexin+sleep 就过了。词表 ≥6 个时还要求至少中 3 个。
  // 0.37.99：三个词的短问句只中 1 个（1/3 = 0.33）也过线——「熬夜之后为什么更精神」的 3 个词
  // （energetic / staying / late）只中了 energetic，Europe PMC 回的青蛙后腿肌肉论文就被当成对题。
  // 三个词以上至少得中两个；六个词以上仍要中三个。
  return c.total > 0 && c.ratio >= RESEARCH_MATCH_MIN && (c.total < 3 || c.hit >= 2) && (c.total < 6 || c.hit >= 3)
}

/**
 * 结果跟问题是否对得上：标题+摘要里至少要出现查询里的实词。
 * Bing 把「为什么困到不行的时候反而更想吃东西」答成一堆「为」字词典页 —— 词全不沾，直接判不对题。
 */
export function resultsRelevant(query, results) {
  const terms = queryTerms(query)
  // 拆不出实词就没法说「沾边」，跟 researchMatches 一样按不对题算（旧值返回 true 会被当成对题）。
  if (terms.size === 0) return false
  for (const r of results ?? []) {
    const hay = plainText(`${r.title ?? ''} ${r.snippet ?? ''}`)
    for (const t of terms) if (termHits(hay, t)) return true
  }
  return false
}

/** 当前可用的引擎（按顺序试）。每个返回 { ok, results, error }。 */
export const SEARCH_ENGINES = [
  {
    name: 'bing', label: 'Bing',
    url: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=zh-cn&count=10`,
    parse: (html, limit) => parseBingResults(html, limit),
  },
  {
    name: 'so', label: '360',
    url: (q) => `https://www.so.com/s?q=${encodeURIComponent(q)}`,
    parse: (html, limit) => parseSoResults(html, limit),
  },
]

/**
 * 论文库（OpenAlex，免费、不用 key）。搜索引擎是给「网上大家都怎么说」用的；
 * 问到「食欲素、睡眠剥夺、进食量」这种研究性问题，360/Bing 一被限流或回科普页就什么都没了。
 * OpenAlex 直接回论文：标题 + 年份 + DOI + 被引次数，摘要有时没有。
 * 这些是「已发表的研究」，不是「对题答案」——给模型看的时候要说明。
 */
export const LITERATURE_URL = (q) => `https://api.openalex.org/works?search=${encodeURIComponent(q)}&per-page=10&select=id,title,publication_year,doi,cited_by_count,abstract_inverted_index,primary_location,type`

/** 只搜标题+摘要的过滤式查询：整句问句在 OpenAlex 的 search= 里会被拆得很散，关键词过滤更准。 */
export const LITERATURE_FILTER_URL = (kw) => `https://api.openalex.org/works?filter=title_and_abstract.search:${encodeURIComponent(kw)}&per-page=10&select=id,title,publication_year,doi,cited_by_count,abstract_inverted_index,primary_location,type`

/**
 * OpenAlex 的这些 type 不是论文，是挂在论文旁边的杂项：peer-review 是审稿意见（"Review for \"No loss of
 * orexin…\""），paratext 是「作者回复 / 决定信」这类。真机 04:49 问「慢性睡眠限制下食欲素神经元会怎样」，
 * 前三条里两条是 "Review for …"、`Review for …`——对读者就是噪音，和 Crossref 那边要滤掉的是同一类。
 */
const OPENALEX_SKIP_TYPES = new Set(['peer-review', 'paratext', 'erratum', 'supplementary-materials', 'supplement', 'libguides', 'reference-entry'])

/**
 * 从英文问句里挑真正能当检索词的内容词：去掉疑问词/虚词和「激活、增加、作用、影响」这种
 * 放哪篇论文都有的泛词，最多 8 个。真机把那句译成
 * "Does activation of hypothalamic orexin neurons after sleep deprivation lead to increased food intake?"
 * 后留下的是 "hypothalamic orexin neurons sleep deprivation food intake"。
 */
export function literatureKeywords(query, max = 8) {
  // 介词/连词/关系词（behind / toward / while / because …）不是检索词。真机 22:51 的问句
  // "…mechanism behind the activation of orexin neurons…" 留下 behind 占了 7 个关键词里的一个，
  // Europe PMC 的 TITLE:behind* AND … 必零命中；去掉后关键词才全是实词。
  const STOP = new Set('the and for are was were does did how why what when which this that with from into than then they them their there have has had been being can could would should about after before under over more most such also not but its you your our we us his her is am be by of to in on at as or if an two between versus vs during compared compare comparison across among whether within without including behind toward towards through throughout while whilst whereas because since until unless per upon onto'.split(' '))
  // 口语里的「feel like …」「really / extremely …」不是检索词：真机把「为什么困到不行的时候反而更想吃东西」
  // 译成 "Why do you feel more like eating when you're extremely tired?"，留下的 feel/like/extremely 跟 eating/disordered
  // 凑出三四个命中，Europe PMC 回的进食障碍筛查访谈全被判对题。去掉后只剩 eating tired，OpenAlex 回的是
  // "Tired? Watch What You Eat" / "When hungry eat, when tired sleep!" 这类真讲累和吃的。
  // 2026-12-27 05:24：「Why do cats love to sleep?」带 love 去查，前几条是 "Cats or dogs"、"Why Does Love Tear Us Apart?"；
  // 去掉后 cats sleep 回的是 "Cat sleep: A unique first night effect" 这类真讲猫睡觉的。make / help / need 同理
  // （"What makes us yawn?" 带 makes 回的是杂的，去掉剩 yawn 就是 Yawning 的综述）。
  // 2026-12-27 17:xx：「Why do people sleep less with aging?」的 less 是口语比较，不是检索词——
  // TITLE:sleep* AND TITLE:less* AND TITLE:aging* 会中《…Lessons learned…》这种靠 lessons 凑出来的论文。
  // 去掉 less/fewer 后只剩 sleep aging，标题那趟回《Sleep and Human Aging》(2017, 1019 次) 等真讲睡眠与衰老的。
  const GENERIC = new Set('activation activated increase increased increases increasing decrease decreased effect effects affect affects affected affecting improve improves improved improving reduce reduces reduced reducing role roles mechanism mechanisms involvement relation relationship association influence impact change changes induced induce lead leads leading cause causes caused result results study studies research review using used via following whether differences difference durations experimental designs design people happens happen happened happening get gets getting some feel feels feeling felt like likes liked liking extremely really quite very love loves loved loving help helps helped helping make makes made making need needs needed needing less fewer'.split(' '))
  // 这几类词放哪篇论文里都有（神经元/细胞/小鼠/下丘脑…），拿来当 AND 检索词只会把真正管用的词挤掉：
  // 实测 7 个词全上时 OpenAlex 只回 7 篇杂的；去掉它们剩 "orexin sleep deprivation food intake" 回 25 篇正题。
  const LOW_SIGNAL = new Set('neuron neurons neuronal cell cells brain hypothalamic cortex protein proteins gene genes receptor receptors pathway pathways mice mouse rat rats human humans patients animals animal'.split(' '))
  const toks = plainText(query).replace(/[^a-z\s-]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w))
  const core = toks.filter((w) => !GENERIC.has(w))
  // 全是泛词（「What causes déjà vu?」只剩 causes）就别拿泛词去 AND 搜了——返回空，整句那趟自己会查。
  if (core.length === 0) return ''
  const sharp = core.filter((w) => !LOW_SIGNAL.has(w))
  // core 已经非空（上面挡了全泛词）：sharp 不够两个就退到 core，别再退到 toks——
  // toks 里混着刚才滤掉的泛词（「What causes déjà vu?」退到 toks 会把 causes 又捡回来）。
  const picked = sharp.length >= 2 ? sharp : core
  return [...new Set(picked)].slice(0, max).join(' ')
}

/**
 * 论文库听不懂口语（网页那两路还是用原话搜）。真机 2026-12-27：
 *   「为什么熬夜之后反而更精神？」译成 "Why do I feel more energetic after staying up late?"
 *   ——Europe PMC 标题那趟 TITLE:energetic* AND TITLE:staying* AND TITLE:late* 0 篇，
 *   TITLE_ABS 只中 1 个词（青蛙后腿肌肉的 energetic 代谢），被 0.37.99 降门槛后拦下；
 *   Crossref 按标题只回 Plutarch / Walking Dead 这些「Staying Up Late」的杂书。
 *   「人老了为什么睡得少？」译成 "Why do people sleep less as they get older?"，标题链 sleep* older* 回的是
 *   睡眠呼吸暂停、老年谵妄，没有一篇讲「睡眠随年龄怎么变」。
 *
 * 这里只做几处小改写（睡眠话题内、口语说法 → 论文说法），改了就返回新句子；没改就返回空串。
 *   energetic / energized → alert（论文说 alertness 不说 energetic）
 *   staying up late → sleep deprivation（动名词直接换；谓语 stay/stays/stayed 换成 experience(d) sleep deprivation）
 *   all-nighter → sleep deprivation（只换 after/pulling/pulled 这些能换通顺的）
 *   as they get older → with aging（论文标题写 aging 不写 get older）
 * 不改判定对题的词表：改写后的句子才是论文检索的问句，matchQuery 存它。
 */
export function academicEnglish(question) {
  let s = String(question ?? '').trim()
  if (!s) return ''
  // 只有睡眠话题才改（别把「熬夜看球很精神」改成 sleep deprivation——它压根不是问睡眠）。
  // 「熬夜」在原句里常写 staying up late，本身没有 sleep 字样，要一起放行。
  if (!/\b(sleep|sleeping|slept|insomnia|tired|nap|drowsy|rest)\b/i.test(s) && !/\b(?:staying|stay|stayed|stays)\s+up\s+(?:late|all night)\b/i.test(s) && !/\b(?:pulling|pull|pulls|pulled|after|following|during|from)\s+(?:an?\s+)?all[- ]nighters?\b/i.test(s)) return ''
  const before = s
  // 动名词可以直接换成名词（after staying up late → after sleep deprivation）；
  // 谓语里的 stay/stays/stayed 不能裸换：「people stay up late」换成「people sleep deprivation」就不成句了。
  s = s.replace(/\bstaying\s+up\s+(?:late|all\s+night)\b/gi, 'sleep deprivation')
  s = s.replace(/\b(?:stay|stays)\s+up\s+(?:late|all\s+night)\b/gi, 'experience sleep deprivation')
  s = s.replace(/\bstayed\s+up\s+(?:late|all\s+night)\b/gi, 'experienced sleep deprivation')
  // all-nighter：论文标题不这么说。只换能换得成句的几种说法（after an all-nighter / pulling an all-nighter /
  // I pulled an all-nighter）；「All-nighters make you…」这种复数主语不硬换（会变成 sleep deprivation make）。
  s = s.replace(/\bafter\s+(?:(?:pulling|pulled|pulls|pull|experiencing|experienced)\s+)?an?\s+all[- ]nighters?\b/gi, 'after sleep deprivation')
  s = s.replace(/\b(?:pulling|experiencing)\s+an?\s+all[- ]nighters?\b/gi, 'experiencing sleep deprivation')
  s = s.replace(/\bpulled\s+an?\s+all[- ]nighters?\b/gi, 'experienced sleep deprivation')
  s = s.replace(/\b(?:pull|pulls)\s+an?\s+all[- ]nighters?\b/gi, 'experience sleep deprivation')
  s = s.replace(/\b(energetic|energized)\b/gi, 'alert')
  s = s.replace(/\b(?:as|when)\s+(?:they|people|we|you|someone|one)\s+(?:get|grow|gets|grows)\s+older\b/gi, 'with aging')
  s = s.replace(/\b(?:getting|get|gets|growing|grow|grows)\s+older\b/gi, 'with aging')
  s = s.replace(/\b(?:as|when)\s+(?:they|people|we|you|someone|one)\s+age\b/gi, 'with aging')
  s = s.replace(/\s+/g, ' ').trim()
  return s === before ? '' : s
}

/** 把 OpenAlex 的 abstract_inverted_index（词 → 出现位置）还原成摘要，最多 max 字。 */
export function abstractFromInverted(index, max = 240) {
  if (!index || typeof index !== 'object') return ''
  const pos = []
  for (const [word, idxs] of Object.entries(index)) {
    if (!Array.isArray(idxs)) continue
    for (const i of idxs) if (Number.isFinite(i)) pos.push([i, word])
  }
  pos.sort((a, b) => a[0] - b[0])
  const s = pos.map((p) => p[1]).join(' ').replace(/\s+/g, ' ').trim()
  return s.length > max ? s.slice(0, max - 1) + '…' : s
}

/** OpenAlex 返回体 → [{title, snippet, url, year, citedBy, doi}]。纯函数，方便自测。 */
export function parseOpenAlex(json, limit = 4) {
  const out = []
  for (const w of (json && json.results) || []) {
    if (OPENALEX_SKIP_TYPES.has(String(w?.type || '').toLowerCase())) continue
    const title = unescapeHtml(w?.title || '')
    if (!title) continue
    const year = Number(w?.publication_year) || 0
    const doi = w?.doi ? String(w.doi).replace(/^https?:\/\/doi\.org\//i, '') : ''
    const url = doi ? `https://doi.org/${doi}` : (w?.primary_location?.landing_page_url || '')
    const abs = abstractFromInverted(w?.abstract_inverted_index)
    const cited = Number(w?.cited_by_count) || 0
    const meta = [year ? `${year} 年` : '', cited ? `被引用 ${cited} 次` : '', doi ? `DOI ${doi}` : ''].filter(Boolean).join(' · ')
    const snippet = (abs ? abs + ' ' : '') + (meta ? `（${meta}）` : '')
    if (out.some((x) => x.title === title)) continue
    out.push({ title: title.slice(0, 160), snippet: snippet.slice(0, 300), url: String(url).slice(0, 300), year, citedBy: cited, doi, hasAbstract: !!abs, source: 'openalex' })
    if (out.length >= limit) break
  }
  return out
}

async function fetchLiterature(url, q, limit, opts) {
  const fetchImpl = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : globalThis.fetch
  try {
    const res = await fetchImpl(url, {
      headers: { 'user-agent': 'dsh-whale/0.37.51 (https://github.com/jidao888/dsh-whale)', accept: 'application/json' },
      signal: AbortSignal.timeout(Number(opts.timeoutMs) || 15000),
    })
    if (!res.ok) return { ok: false, error: `OpenAlex HTTP ${res.status}` }
    const json = await res.json()
    const results = parseOpenAlex(json, limit)
    if (results.length === 0) return { ok: false, error: 'OpenAlex 没搜到论文', results: [] }
    return { ok: true, results }
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error) }
  }
}

/**
 * 真去 OpenAlex 查论文。先整句搜（search=），再拿去掉泛词的关键词做一次标题+摘要过滤查询
 * （filter=title_and_abstract.search:…）。两趟都按原问句的实词覆盖率打分（同分看谁带摘要的论文多），
 * 取好的那趟。失败不抛，返回 { ok:false, error }。
 */
export async function searchLiterature(query, opts = {}) {
  const q = String(query ?? '').trim()
  if (!q) return { ok: false, error: '空查询', query: q, results: [], tried: [] }
  const fetchImpl = 'fetchImpl' in opts ? opts.fetchImpl : globalThis.fetch
  if (typeof fetchImpl !== 'function') return { ok: false, error: '没有 fetch', query: q, results: [], tried: [] }
  const limit = Number(opts.limit) || 4
  const attempts = []
  const first = await fetchLiterature(LITERATURE_URL(q), q, limit, opts)
  attempts.push({ as: q, via: 'search', ...first })
  const kw = literatureKeywords(q)
  if (kw && kw !== q.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim()) {
    const second = await fetchLiterature(LITERATURE_FILTER_URL(kw), q, limit, opts)
    attempts.push({ as: kw, via: 'filter', ...second })
  }
  const tried = attempts.map((a) => a.ok
    ? { engine: 'openalex', ok: true, count: a.results.length, via: a.via, ...(a.via === 'filter' ? { keyword: a.as } : {}) }
    : { engine: 'openalex', ok: false, error: a.error, via: a.via })
  const good = attempts.filter((a) => a.ok)
  if (good.length === 0) return { ok: false, error: attempts[0].error || 'OpenAlex 没搜到论文', query: q, results: [], tried }
  // 两趟比谁好得跟「对题」用同一把尺：单篇最高覆盖率（bestResultCoverage），不是几篇拼起来的并集。
  // 真机 22:19：整句那趟 6 篇各蹭一点拼出 8/14；关键词那趟 2 篇里有一篇（Neuropeptide-Y / prepro-orexin
  // 在连续剥夺后升高、睡眠限制后不升高）5/14 真对题——按并集比会把正题那趟扔掉、留下 4 篇杂的。
  const score = (a) => bestResultCoverage(q, a.results).ratio + 0.001 * a.results.filter((r) => r.hasAbstract).length
  const best = good.slice().sort((a, b) => score(b) - score(a))[0]
  return {
    ok: true, query: q, results: best.results, engine: 'openalex', engineLabel: 'OpenAlex 论文库', tried,
    ...(best.via === 'filter' && best.as !== q ? { searchedAs: best.as, keywordSearch: true } : {}),
  }
}

/**
 * Europe PMC（免费、不用 key，摘要通常直接给全文）——OpenAlex 的免费额度按 IP 共享，
 * 真机 2026-12-25 下午一直 429/503，查文献这条路等于断了。OpenAlex 失败时换它，不是并排凑数。
 * 查询用 TITLE_ABS 要求关键词都出现在标题或摘要里（实测「orexin sleep deprivation food intake」
 * 全词 AND 只有 9 篇，前三条就是 2010 NPY/贪食、2025 食物奖赏、2023 Anandamide 那几篇正题）。
 */
export function europePmcQuery(keywords) {
  const STOP = new Set('the and for are was were does did how why what when which this that with from into than then they them their there have has had been being can could would should about after before under over more most such also not but its you your our we us his her is am be by of to in on at as or if an two between versus vs during compared compare comparison across among whether within without including caused differences difference durations designs design animals animal people mechanism behind'.split(' '))
  const terms = String(keywords ?? '').split(/\s+/).map((w) => w.replace(/[^a-zA-Z0-9-]/g, '')).filter((w) => w.length >= 3 && !STOP.has(w.toLowerCase())).slice(0, 6)
  if (terms.length === 0) return ''
  return terms.map((w) => `TITLE_ABS:"${w}"`).join(' AND ')
}

export const EUROPEPMC_URL = (epmcQuery, sort = '') => `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(epmcQuery)}&format=json&pageSize=6&resultType=core${sort ? `&sort=${encodeURIComponent(sort)}` : ''}`

/**
 * 标题那趟按被引排序：Europe PMC 默认的「最新优先」让「orexin 在睡眠里是什么角色」前排全是 2026 年
 * 刚发的受体拮抗剂综述（连一条 2027 年的勘误、Panax ginseng 提取物都在内）；按被引倒序是
 * 《Narcolepsy in orexin knockout mice》(1999, 2207 次)、《The sleep disorder canine narcolepsy is caused by a mutation
 * in the hypocretin (orexin) receptor 2 gene》——那才是这道题要的经典。TITLE_ABS 兜底那趟仍按默认相关度。
 */
export const EUROPEPMC_CITED_SORT = 'CITED desc'

/**
 * 只查标题的 Europe PMC 查询，每个关键词带前缀通配（TITLE:coffee* AND TITLE:alert*）。
 * 0.37.98：OpenAlex 429 时退到 Europe PMC，原来的 TITLE_ABS AND 会在摘要里凑词——
 * 「Why does coffee make you feel more alert?」回的是《Academic performance Among Medical Students》《coffee white stem borer》，
 * 只因摘要里出现了 alert；「Why do cats love to sleep?」回的是《Who's Been Sleeping in My Bedroom?》。
 * 改成先只比标题：咖啡 → 《Coffee consumption and alertness: a study among office workers in Jakarta.》、
 * 咖啡因 → 三篇讲 reaction time 的、食欲素 → 《No loss of orexin/hypocretin…》。标题找不到再退到 TITLE_ABS。
 */
export function europePmcTitleQuery(keywords) {
  const terms = String(keywords ?? '').split(/\s+/).map((w) => w.replace(/[^a-zA-Z0-9-]/g, '')).filter((w) => w.length >= 3).slice(0, 6)
  if (terms.length === 0) return ''
  // 标题里常见的是 drink / drinker 而不是 drinking：去掉 -ing / -ed 再带 *（drink* 能同时中 drink、drinking、drinks）。
  // 实测 TITLE:drinking* AND TITLE:milk* AND TITLE:sleep* 是 0 篇，TITLE:drink* 回的是
  // 《Effect of a hot milk drink on movements during sleep》《An evening milk drink…》。
  // 短词（tired、aged）不动，免得截成 tir、ag 反倒乱中。
  const stem = (w) => {
    const l = w.toLowerCase()
    if (l.length > 5 && l.endsWith('ing')) return l.slice(0, -3)
    if (l.length > 5 && l.endsWith('ed')) return l.slice(0, -2)
    return w
  }
  return terms.map((w) => `TITLE:${stem(w)}*`).join(' AND ')
}

/** Europe PMC 返回体 → [{title, snippet, url, year, citedBy, doi, hasAbstract, source:'europepmc'}]。 */
export function parseEuropePmc(json, limit = 4) {
  const out = []
  for (const w of (json && json.resultList && json.resultList.result) || []) {
    const title = unescapeHtml(w?.title || '')
    if (!title) continue
    const year = Number(w?.pubYear) || 0
    const doi = w?.doi ? String(w.doi).replace(/^https?:\/\/doi\.org\//i, '') : ''
    const pmid = w?.pmid ? String(w.pmid) : ''
    const pmcid = w?.pmcid ? String(w.pmcid) : ''
    const url = doi ? `https://doi.org/${doi}` : pmid ? `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` : pmcid ? `https://europepmc.org/article/PMC/${pmcid}` : (w?.source && w?.id ? `https://europepmc.org/article/${w.source}/${w.id}` : '')
    const abs = unescapeHtml(w?.abstractText || '').slice(0, 240)
    const cited = Number(w?.citedByCount) || 0
    const meta = [year ? `${year} 年` : '', cited ? `被引用 ${cited} 次` : '', doi ? `DOI ${doi}` : ''].filter(Boolean).join(' · ')
    const snippet = (abs ? abs + ' ' : '') + (meta ? `（${meta}）` : '')
    if (out.some((x) => x.title === title)) continue
    out.push({ title: title.slice(0, 160), snippet: snippet.slice(0, 300), url: String(url).slice(0, 300), year, citedBy: cited, doi, hasAbstract: !!abs, source: 'europepmc' })
    if (out.length >= limit) break
  }
  return out
}

async function fetchEuropePmc(url, q, limit, opts) {
  const fetchImpl = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : globalThis.fetch
  try {
    const res = await fetchImpl(url, {
      headers: { 'user-agent': 'dsh-whale/0.37.72 (https://github.com/jidao888/dsh-whale)', accept: 'application/json' },
      signal: AbortSignal.timeout(Number(opts.timeoutMs) || 15000),
    })
    if (!res.ok) return { ok: false, error: `Europe PMC HTTP ${res.status}` }
    const json = await res.json()
    const results = parseEuropePmc(json, limit)
    if (results.length === 0) return { ok: false, error: 'Europe PMC 没搜到论文', results: [] }
    return { ok: true, results }
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error) }
  }
}

/**
 * 去 Europe PMC 查论文。先用关键词的 TITLE_ABS AND 查询；0 篇就去掉一半词再试一次。
 * 失败不抛，返回 { ok:false, error, results:[], tried:[] }。
 */
export async function searchEuropePmc(query, opts = {}) {
  const q = String(query ?? '').trim()
  if (!q) return { ok: false, error: '空查询', query: q, results: [], tried: [] }
  const fetchImpl = 'fetchImpl' in opts ? opts.fetchImpl : globalThis.fetch
  if (typeof fetchImpl !== 'function') return { ok: false, error: '没有 fetch', query: q, results: [], tried: [] }
  const limit = Number(opts.limit) || 4
  const kw = literatureKeywords(q) || q.split(/\s+/).slice(0, 5).join(' ')
  const rows = kw.split(/\s+/).filter(Boolean)
  const candidates = []
  // 先只比标题（0.37.98）：摘要是整段话，alert / sleep / coffee 这种词在摘要里遍地都是，
  // 短口语问题（咖啡提神、猫爱睡觉）会被《学术成绩》《谁睡在我床上》这类凑词论文占满。
  // 标题那趟按被引倒序（0.37.99）：默认的最新优先会先排 2026 年的新文章（连勘误都排进来）。
  if (rows.length > 0) candidates.push({ as: europePmcTitleQuery(kw), sort: EUROPEPMC_CITED_SORT })
  if (rows.length > 0) candidates.push({ as: europePmcQuery(kw), sort: '' })
  if (rows.length >= 4) candidates.push({ as: europePmcQuery(rows.slice(0, Math.max(3, Math.ceil(rows.length / 2))).join(' ')), sort: '' })
  const tried = []
  let last = null
  for (const { as, sort } of candidates) {
    if (!as) continue
    const got = await fetchEuropePmc(EUROPEPMC_URL(as, sort), q, limit, opts)
    tried.push({ engine: 'europepmc', ok: got.ok, ...(got.ok ? { count: got.results.length } : { error: got.error }), keyword: kw, ...(sort ? { sort } : {}) })
    if (got.ok) {
      return { ok: true, query: q, results: got.results, engine: 'europepmc', engineLabel: 'Europe PMC 论文库', searchedAs: kw, keywordSearch: true, tried }
    }
    last = got
  }
  return { ok: false, error: (last && last.error) || 'Europe PMC 没查到', query: q, results: [], tried }
}

/**
 * Crossref（免费、不用 key）：OpenAlex 429 且 Europe PMC 的 TITLE_ABS 全词 AND 把长问句削成
 * 「orexin + sleep」这种泛词、回来的全不对题时的第三张网。按整句相关度排序，不要求每个词都出现。
 */
export const CROSSREF_URL = (q) => `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(q)}&rows=8&select=title,DOI,issued,is-referenced-by-count,abstract,type,container-title,author`

/**
 * Crossref 的按标题查：拿 literatureKeywords 挑出来的实词（sleep deprivation appetite healthy）只比标题。
 * 整句 bibliographic 常被 "healthy humans"、"does ... increase" 带偏（实测食欲那道回的是 NK 细胞、医疗差错）；
 * 按标题查前三就是 Sleep Deprivation and Central Appetite Regulation / Slimming Slumber? How Sleep Deprivation Manipulates Appetite。
 */
export const CROSSREF_TITLE_URL = (kw) => `https://api.crossref.org/works?query.title=${encodeURIComponent(kw)}&rows=8&select=title,DOI,issued,is-referenced-by-count,abstract,type,container-title,author`

/** 只要论文这一类的条目：Crossref 还会回 peer-review（某某稿的审稿意见）、dataset、component（图注）。 */
const CROSSREF_TYPES = new Set(['journal-article', 'book-chapter', 'proceedings-article', 'posted-content', 'report'])

/** Crossref 返回体 → [{title, snippet, url, year, citedBy, doi, hasAbstract, source:'crossref'}]。 */
export function parseCrossref(json, limit = 4) {
  const out = []
  for (const w of json?.message?.items || []) {
    if (!w || !CROSSREF_TYPES.has(String(w.type || ''))) continue
    const title = unescapeHtml((Array.isArray(w.title) ? w.title[0] : w.title) || '')
    if (!title) continue
    const year = Number(w.issued?.['date-parts']?.[0]?.[0]) || 0
    const doi = String(w.DOI || '').replace(/^https?:\/\/doi\.org\//i, '')
    const abs = unescapeHtml(w.abstract || '').slice(0, 240)
    const cited = Number(w['is-referenced-by-count']) || 0
    const meta = [year ? `${year} 年` : '', cited ? `被引用 ${cited} 次` : '', doi ? `DOI ${doi}` : ''].filter(Boolean).join(' · ')
    const snippet = (abs ? abs + ' ' : '') + (meta ? `（${meta}）` : '')
    if (out.some((x) => x.title === title)) continue
    out.push({ title: title.slice(0, 160), snippet: snippet.slice(0, 300), url: doi ? `https://doi.org/${doi}` : '', year, citedBy: cited, doi, hasAbstract: !!abs, source: 'crossref' })
    if (out.length >= limit) break
  }
  return out
}

async function fetchCrossref(url, q, limit, opts) {
  const fetchImpl = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : globalThis.fetch
  try {
    const res = await fetchImpl(url, {
      headers: { 'user-agent': 'dsh-whale/0.37.94 (https://github.com/jidao888/dsh-whale)', accept: 'application/json' },
      signal: AbortSignal.timeout(Number(opts.timeoutMs) || 15000),
    })
    if (!res.ok) return { ok: false, error: `Crossref HTTP ${res.status}` }
    const json = await res.json()
    const results = parseCrossref(json, limit)
    if (results.length === 0) return { ok: false, error: 'Crossref 没搜到论文', results: [] }
    return { ok: true, results }
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error) }
  }
}

/**
 * 去 Crossref 翻一遍：整句（query.bibliographic）一趟，去掉虚词/套话/泛词的关键词按标题（query.title）再一趟。
 * 两趟都按原问句的单篇最高覆盖率挑好的（和 OpenAlex 选趟同一把尺）。失败不抛，返回 { ok:false, error, results:[], tried:[] }。
 */
export async function searchCrossref(query, opts = {}) {
  const q = String(query ?? '').trim()
  if (!q) return { ok: false, error: '空查询', query: q, results: [], tried: [] }
  const fetchImpl = 'fetchImpl' in opts ? opts.fetchImpl : globalThis.fetch
  if (typeof fetchImpl !== 'function') return { ok: false, error: '没有 fetch', query: q, results: [], tried: [] }
  const limit = Number(opts.limit) || 4
  const attempts = []
  const first = await fetchCrossref(CROSSREF_URL(q), q, limit, opts)
  attempts.push({ as: q, via: 'bibliographic', ...first })
  const kw = literatureKeywords(q)
  if (kw && kw !== q.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim()) {
    const second = await fetchCrossref(CROSSREF_TITLE_URL(kw), q, limit, opts)
    attempts.push({ as: kw, via: 'title', ...second })
  }
  const tried = attempts.map((a) => a.ok
    ? { engine: 'crossref', ok: true, count: a.results.length, via: a.via, ...(a.via === 'title' ? { keyword: a.as } : {}) }
    : { engine: 'crossref', ok: false, error: a.error, via: a.via })
  const good = attempts.filter((a) => a.ok)
  if (good.length === 0) return { ok: false, error: attempts[attempts.length - 1].error || 'Crossref 没搜到论文', query: q, results: [], tried }
  const score = (a) => bestResultCoverage(q, a.results).ratio + 0.001 * a.results.filter((r) => r.hasAbstract).length
  const best = good.slice().sort((a, b) => score(b) - score(a))[0]
  return {
    ok: true, query: q, results: best.results, engine: 'crossref', engineLabel: 'Crossref 论文库', tried,
    ...(best.via === 'title' && best.as !== q ? { searchedAs: best.as, keywordSearch: true } : {}),
  }
}

/** 把中文问句译成英文（MyMemory 免费接口，不用 key），只给论文库用；译不出来就空串，不硬凑。 */
export const TRANSLATE_URL = (text) => `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=zh-CN|en`

export function parseMyMemory(json) {
  if (json?.responseStatus && Number(json.responseStatus) !== 200) return ''
  const t = String(json?.responseData?.translatedText ?? '').replace(/\s+/g, ' ').trim()
  if (!t || !/[A-Za-z]{3}/.test(t)) return ''   // 还是中文/空的：没译动
  if (/MYMEMORY WARNING|USED ALL AVAILABLE/i.test(t)) return ''
  return t.slice(0, 196)
}

export async function translateToEnglish(text, opts = {}) {
  const q = String(text ?? '').trim()
  if (!q || !/[\u4e00-\u9fff]/.test(q)) return { ok: false, text: '', error: '不是中文' }
  const fetchImpl = 'fetchImpl' in opts ? opts.fetchImpl : globalThis.fetch
  if (typeof fetchImpl !== 'function') return { ok: false, text: '', error: '没有 fetch' }
  try {
    const res = await fetchImpl(TRANSLATE_URL(q), {
      headers: { 'user-agent': 'dsh-whale/0.37.49 (https://github.com/jidao888/dsh-whale)', accept: 'application/json' },
      signal: AbortSignal.timeout(Number(opts.timeoutMs) || 12000),
    })
    if (!res.ok) return { ok: false, text: '', error: `HTTP ${res.status}` }
    const json = await res.json()
    const text = parseMyMemory(json)
    return text ? { ok: true, text } : { ok: false, text: '', error: '没译出来' }
  } catch (error) {
    return { ok: false, text: '', error: String(error?.message ?? error) }
  }
}

/**
 * 真上网查一次。按引擎顺序试，结果不对题就换下一个；
 * 都失败/全不对题 → { ok:false, error, results:[], tried:[...] }，不抛。
 * @param {string} query
 */
/**
 * 长问句被搜索引擎切碎时（Bing 给「为」字词典、360 直接空白页），
 * 剥掉疑问词和口水，只留实词搭配再搜一次。
 */
export function simplifyQuery(query) {
  let q = String(query ?? '').trim()
  if (!q) return ''
  q = q.replace(/[，。？！、：；,.?!:;（）()「」“”"'\n]/g, ' ')
  q = q.replace(/为什么|怎么样|怎么|是不是|会不会|有没有|能不能|要不要|该不该|如何|什么|哪个|哪里|多少/g, ' ')
  q = q.replace(/(^|\s)(的|了|吗|呢|吧|啊|呀|哦|嗯|和|与|跟|及|或|就|都|也|还|又|很|太|我|你|他|她|它|们|这|那|把|被|给|让|在|到|从|对|向|用|拿|说|是|有|要|会|能|可以|一下|一个|这个|那个|那种|这种)(?=\s|$)/g, ' ')
  q = q.replace(/\s+/g, ' ').trim()
  // 太长再留下前 40 字左右，避免又一次被切碎
  return q.length > 48 ? q.split(' ').filter(Boolean).slice(0, 6).join(' ') : q
}

/** 只有问法、没有内容的词：拿它们单独当一回搜索词，只会多打几次接口、回来更宽的垃圾。 */
const ASK_ONLY = new Set('差别 区别 差异 不同 原理 原因 关系 效果 影响 作用 意思 机制 定义 概念 好处 坏处 优点 缺点 办法 方法 科学解释 是怎么回事 怎么回事 怎么回事啊 什么原因 什么原理 什么问题 是怎么回事呢'.split(' '))

/** 这个短说法里还有没有真内容：去掉问法词之后还剩字。 */
function hasContent(s) {
  const toks = String(s ?? '').split(/\s+/).filter(Boolean)
  return toks.some((t) => !ASK_ONLY.has(t) && t.replace(/[吗呢吧啊呀的了是有和与及或就都也还又很太这那哪我你他她它]/g, '').length > 0)
}

/** 由长问句派生的几个短搜索词（先试精简句，再试只留短关键词）。 */
export function queryCandidates(query) {
  const q = String(query ?? '').trim()
  const out = []
  const sim = simplifyQuery(q)
  if (sim && sim !== q && hasContent(sim)) out.push(sim)
  const toks = (sim || q).split(' ').filter(Boolean)
  const short = toks.slice(0, 4).join(' ')
  if (short && short !== q && hasContent(short) && !out.includes(short)) out.push(short)
  // 只留像实词的短 token（2~6 字、无虚字）
  const keywords = toks.filter((t) => /^[\u4e00-\u9fffA-Za-z0-9]{2,8}$/.test(t)).slice(0, 4).join(' ')
  if (keywords && keywords !== q && hasContent(keywords) && !out.includes(keywords)) out.push(keywords)
  return out
}

async function searchOnce(query, { limit = 4, timeoutMs = 15000, fetchImpl = globalThis.fetch } = {}) {
  const q = String(query ?? '').trim()
  if (!q) return { ok: false, error: '空查询', query: q, results: [], tried: [] }
  if (typeof fetchImpl !== 'function') return { ok: false, error: '没有 fetch', query: q, results: [], tried: [] }
  const tried = []
  let lastError = ''
  for (const engine of SEARCH_ENGINES) {
    try {
      const res = await fetchImpl(engine.url(q), {
        headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'accept-language': 'zh-CN,zh;q=0.9' },
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'follow',
      })
      if (!res.ok) { tried.push({ engine: engine.name, ok: false, error: `HTTP ${res.status}` }); lastError = `HTTP ${res.status}`; continue }
      const html = await res.text()
      const results = engine.parse(html, limit)
      if (results.length === 0) {
        // 360 对长中文问句会回一整页「访问异常页面」（6466 字、带验证码）：以前只认 <6000 字的，
        // 于是这一页被报成「没解析出结果」，短说法也一次次撞同一堵墙。验证页算「要验证码」，别装成没结果。
        if (/安全验证|验证码|访问异常/.test(html) && html.length < 60000) { tried.push({ engine: engine.name, ok: false, error: '要验证码' }); lastError = `${engine.label} 要验证码`; continue }
        tried.push({ engine: engine.name, ok: false, error: '没解析出结果' }); lastError = `${engine.label} 没解析出结果`; continue
      }
      // 门槛要比「沾上一个词」严：真机问「睡眠剥夺后下丘脑食欲素神经元激活和进食量增加是什么关系」，
      // Bing 回了 4 条「睡眠」百科，只中了 20 个实词里的 1 个，结果不对题却在这里就被收下，
      // 360 和短说法都没机会试；到了 index 又用 researchMatches 判成没进展。现在用同一把尺。
      if (!researchMatches(q, results)) {
        tried.push({ engine: engine.name, ok: false, error: '结果不对题', sample: results[0].title })
        lastError = `${engine.label} 给的结果不对题`
        continue
      }
      tried.push({ engine: engine.name, ok: true, count: results.length })
      return { ok: true, query: q, results, engine: engine.name, engineLabel: engine.label, tried }
    } catch (error) {
      tried.push({ engine: engine.name, ok: false, error: String(error?.message ?? error) })
      lastError = String(error?.message ?? error)
    }
  }
  const summary = tried.map((t) => `${t.engine === 'bing' ? 'Bing' : '360'} ${t.error || '失败'}`).join('；')
  return { ok: false, query: q, results: [], error: summary ? `没搜到对题的结果（${summary}）` : (lastError || '没搜到结果'), tried }
}

/**
 * 真上网查一次。先原句搜；两个引擎都不行、且能剥出一个更短的实词搭配，就用它再搜一轮。
 * 返回 { ok, query, results, engine, engineLabel, tried, triedQueries? }，不抛。
 */
export async function searchWeb(query, opts = {}) {
  const q = String(query ?? '').trim()
  if (!q) return { ok: false, error: '空查询', query: q, results: [], tried: [] }
  if (typeof opts.fetchImpl !== 'function' && typeof globalThis.fetch !== 'function') return { ok: false, error: '没有 fetch', query: q, results: [], tried: [] }
  const first = await searchOnce(q, opts)
  if (first.ok) return first
  let tried = [...(first.tried || [])]
  for (const short of queryCandidates(q)) {
    tried.push({ retriedAs: short })
    const next = await searchOnce(short, opts)
    tried = tried.concat(next.tried || [])
    if (next.ok) return { ...next, query: q, searchedAs: short, tried }
  }
  return { ...first, tried, error: first.error + '；换个短说法也没查到' }
}

/**
 * 自己去查：先搜网页（Bing → 360），再拿同一个问题去论文库（OpenAlex）翻一遍。
 * 网页给人话和科普；论文库给实打实的研究（标题/年份/被引/摘要）。中文问句先译成英文再查论文库，
 * 论文按英文实词判断对不对题（matchQuery 存着英文问句，验收和线索判断都用它）。
 * 两边都失败才算没查到；不抛。
 */
export async function researchDeep(query, opts = {}) {
  const q = String(query ?? '').trim()
  if (!q) return { ok: false, error: '空查询', query: q, results: [], tried: [] }
  const fetchImpl = 'fetchImpl' in opts ? opts.fetchImpl : globalThis.fetch
  let web
  try { web = await searchWeb(q, opts) } catch (error) { web = { ok: false, error: String(error?.message ?? error), results: [], tried: [] } }
  const webOk = !!web.ok && researchMatches(q, web.results || [])
  const tried = [ ...(web.tried || []) ]
  let en = ''
  let litQuery = ''
  let litOk = false
  let lit = null
  // 网页就算「对题」也多半是科普/媒体转述（真机 00:28：腾讯新闻、豆丁、道客巴巴）；
  // 研究性的问题再翻一遍论文库，给她的是能追到原文的研究。
  if (/[\u4e00-\u9fff]/.test(q)) {
    const tr = await translateToEnglish(q, { fetchImpl, timeoutMs: opts.translateTimeoutMs })
    tried.push({ translate: tr.ok ? tr.text : (tr.error || '没译出来') })
    if (tr.ok) en = tr.text
  } else {
    en = q
  }
  if (en) {
    // 论文库听不懂口语：先把 energetic / staying up late / get older 改成论文里会写的说法（0.37.103）。
    // 改写后的句子才是论文检索和判定对题的问句；没改就还是原文。网页那两路照旧用原话。
    const academic = academicEnglish(en)
    litQuery = academic || en
    if (academic) tried.push({ rewrittenAs: academic })
    lit = await searchLiterature(litQuery, { fetchImpl, limit: opts.litLimit || 4, timeoutMs: opts.litTimeoutMs })
    tried.push(...(lit.tried || []))
    litOk = !!lit.ok && researchMatches(litQuery, lit.results || [])
    if (lit && lit.ok && !litOk) tried.push({ engine: 'openalex', ok: false, error: '结果不对题' })
    // OpenAlex 的免费额度按 IP 共享，限流后整天 429/503——换 Europe PMC 再试一次，别让整条路就这么断。
    if (!litOk) {
      const ep = await searchEuropePmc(litQuery, { fetchImpl, limit: opts.litLimit || 4, timeoutMs: opts.litTimeoutMs })
      tried.push(...(ep.tried || []))
      if (ep.ok && researchMatches(litQuery, ep.results || [])) {
        lit = ep
        litOk = true
      } else {
        if (ep.ok) tried.push({ engine: 'europepmc', ok: false, error: '结果不对题' })
        // 第三张网：OpenAlex 429、Europe PMC 又把长问句削成泛词回一堆杂的（真机 03:51 那条食欲素问句就是这样）。
        // Crossref 按整句相关度排序，不要求每个词都出现，2008 年那篇 prepro-orexin 能排第一。
        const cr = await searchCrossref(litQuery, { fetchImpl, limit: opts.litLimit || 4, timeoutMs: opts.litTimeoutMs })
        tried.push(...(cr.tried || []))
        const crOk = cr.ok && researchMatches(litQuery, cr.results || [])
        if (crOk) {
          lit = cr
          litOk = true
        } else {
          if (cr.ok) tried.push({ engine: 'crossref', ok: false, error: '结果不对题' })
          if (!lit || lit.ok) lit = { ok: false, error: lit?.ok ? 'OpenAlex 结果不对题' : (lit?.error || '没查到') }
          try { lit.error = `${lit.error || '没查到'}；Europe PMC：${ep.ok ? '结果不对题' : (ep.error || '没查到')}；Crossref：${cr.ok ? '结果不对题' : (cr.error || '没查到')}` } catch {}
        }
      }
    }
  }
  if (!webOk && !litOk) {
    const why = web.error || '没搜到结果'
    const litNote = lit ? `；论文库：${lit.ok ? '结果不对题' : (lit.error || '没查到')}` : ''
    return { ok: false, query: q, results: [], error: why + litNote, tried }
  }
  const results = []
  if (litOk) for (const r of lit.results || []) results.push({ ...r, source: r.source || 'openalex' })
  for (const r of web.results || []) if (webOk && !results.some((x) => x.title === r.title)) results.push({ ...r, source: r.source || 'web' })
  const litEngine = litOk ? (lit.engine || 'openalex') : ''
  const litLabel = litOk ? (lit.engineLabel || 'OpenAlex 论文库') : ''
  const engine = litOk && webOk ? 'mixed' : litOk ? litEngine : web.engine
  const engineLabel = litOk && webOk ? `${web.engineLabel || web.engine} + ${litLabel}` : litOk ? litLabel : (web.engineLabel || web.engine)
  return {
    ok: true, query: q, results, engine, engineLabel, tried,
    ...(litOk ? { matchQuery: litQuery, literature: true, ...(lit.searchedAs && lit.keywordSearch ? { litSearchedAs: lit.searchedAs } : {}) } : {}),
    ...(litOk && en && en !== q ? { translatedAs: en } : {}),
    ...(litOk && litQuery !== en ? { rewrittenAs: litQuery } : {}),
  }
}

/** 把查到的结果压成一小段给模型看的文字。 */
export function renderResearch(result, max = 4) {
  if (!result || !Array.isArray(result.results) || result.results.length === 0) {
    return `关于「${result?.query ?? ''}」没查到东西（${result?.error || '无结果'}）。`
  }
  const isPaper = (r) => r.source === 'openalex' || r.source === 'europepmc' || r.source === 'crossref'
  const paperSource = result.results.find((r) => isPaper(r))?.source || 'openalex'
  const paperDb = paperSource === 'europepmc' ? 'Europe PMC' : paperSource === 'crossref' ? 'Crossref' : 'OpenAlex'
  const papers = result.results.filter(isPaper).length
  const shown = [...(papers ? result.results.filter(isPaper) : []), ...result.results.filter((r) => !isPaper(r))].slice(0, max)
  const lines = shown.map((r, i) => `${i + 1}. ${r.title}${r.snippet ? ' — ' + r.snippet : ''}`)
  // 搜到的全是沾点边、没答到点上的东西（真机：问食欲素神经元，回来一堆睡眠科普）——明说，别当成查到答案了
  const judgeBy = result.matchQuery || result.query
  const off = queryCoverage(judgeBy, result.results)
  const note = off.total > 0 && !researchMatches(judgeBy, result.results)
    ? `\n（注意：这些结果跟「${result.query}」基本不沾边——${off.total} 个关键实词只中了 ${off.hit} 个。没查到就是没查到，别拿它们当答案。）`
    : ''
  const translated = result.translatedAs ? `\n（中文问句先译成英文再查论文库：${result.translatedAs}）` : ''
  const kwNote = result.litSearchedAs ? `\n（论文库是按关键词搜的：${result.litSearchedAs}）` : ''
  const rwNote = result.rewrittenAs ? `\n（口语问法在论文库里换成了更书面的话：${result.rewrittenAs}）` : ''
  const head = papers === 0
    ? `关于「${result.query}」查到的（网上的说法，不一定对）：`
    : papers === result.results.length
      ? `关于「${result.query}」在论文库（${paperDb}）查到的论文（真实存在的文献，年份和被引次数见括注；摘要只是线索，结论要读原文才算数）：`
      : `关于「${result.query}」查到的（论文 + 网上的说法；网页那部分不一定对）：`
  return `${head}${translated}${kwNote}${rwNote}\n${lines.join('\n')}${note}`
}

/** 真的去查以后，让她自己写下想法用的提示词。 */
export function buildResearchPrompt(intent, research, memories = []) {
  const lines = []
  lines.push(`你刚才的念头：${intent?.text ?? ''}（驱动：${intent?.label ?? intent?.drive ?? ''}）`)
  if (memories.length > 0) {
    lines.push('你翻到以前相关的记忆：\n' + memories.slice(0, 3).map((m, i) => `${i + 1}. ${String(m).slice(0, 140)}`).join('\n'))
  }
  lines.push(renderResearch(research, 5))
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
