/**
 * 「有想法就去查」自测：Bing 结果解析、搜索（假 fetch）、问对问题、查完再想。
 */
import { readFileSync } from 'node:fs'
import {
  researchQuery, parseBingResults, searchWeb, renderResearch, buildResearchPrompt,
  buildQuestionPrompt, cleanQuestion, parseSoResults, resultsRelevant, SEARCH_ENGINES,
  queryCoverage, researchMatches,
} from '../src/research.js'

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail) => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) } }
const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')

const FIXTURE = `<html><body><ol id="b_results">
<li class="b_algo"><h2><a href="https://example.com/a">鲸鱼为什么会唱歌：座头鲸的歌声</a></h2><p>鲸鱼唱歌可能是为了求偶 &amp; 联络同伴。</p></li>
<li class="b_algo"><h2><a href="https://example.com/b">第二个鲸鱼唱歌的结果</a></h2><p>摘要二 &quot;带引号&quot;</p></li>
<li class="b_algo"><h2><a href="https://example.com/a">重复的链接</a></h2><p>应被去重</p></li>
</ol></body></html>`

const SO_FIXTURE = `<html><body><ul>
<li class="res-list"><h3 class="res-title "><a href="https://so.example/1">为什么累的时候会想吃东西</a></h3><p class="res-desc"><span>累了想吃东西可能跟消耗和激素有关。</span></p></li>
<li class="res-list"><h3 class="res-title "><a href="https://so.example/2">第二个结果</a></h3><p class="res-desc"><span>第二个摘要</span></p></li>
</ul></body></html>`

// 复现 20:46 的真实 bug：Bing 把长问句答成「为」字词典页
const BING_JUNK = `<html><body><ol id="b_results">
<li class="b_algo"><h2><a href="https://baike.baidu.com/item/为">为（汉语文字）_百度百科</a></h2><p>为，汉语文字，会意字。</p></li>
<li class="b_algo"><h2><a href="https://zdic.net/为">为 wéi、wèi - 汉典</a></h2><p>为的释义。</p></li>
</ol></body></html>`

console.log('=== 1. 把模板壳剥成能搜的词 ===')
{
  check('模板原句剥完是空', researchQuery('有个问题一直没弄明白，想去查一查') === '')
  check('带前缀也剥', researchQuery('（你自己起的念头）攒了不少想法，想说出来') === '')
  check('具体问题保留', researchQuery('为什么鲸鱼会唱歌') === '为什么鲸鱼会唱歌')
  check('模板 + 具体内容 → 留具体内容', researchQuery('有个问题一直没弄明白，想去查一查：鲸鱼为什么唱歌') === '鲸鱼为什么唱歌')
  check('extra 拼在后面', researchQuery('插件', 'DSH').includes('DSH'))
}

console.log('')
console.log('=== 2. 解析 Bing 结果页 ===')
{
  const r = parseBingResults(FIXTURE, 4)
  check('解析出 2 条（去重）', r.length === 2, String(r.length))
  check('标题干净', r[0].title === '鲸鱼为什么会唱歌：座头鲸的歌声', r[0].title)
  check('摘要解了实体', r[0].snippet.includes('&') && !r[0].snippet.includes('&amp;'))
  check('url 正确', r[0].url === 'https://example.com/a')
  check('limit 生效', parseBingResults(FIXTURE, 1).length === 1)
  check('垃圾 HTML 不炸', Array.isArray(parseBingResults('<html>nothing</html>')))
  check('空输入安全', parseBingResults('').length === 0)
}

console.log('')
console.log('=== 3. 真搜索（假 fetch）：多引擎回退 + 结果对题才认 ===')
{
  const fetchOk = async () => ({ ok: true, status: 200, text: async () => FIXTURE })
  const ok = await searchWeb('鲸鱼为什么唱歌', { fetchImpl: fetchOk })
  check('成功：ok=true 2 条', ok.ok === true && ok.results.length === 2)
  check('用出了 bing 引擎', ok.engine === 'bing' && ok.engineLabel === 'Bing')
  check('结果带上 query', ok.query === '鲸鱼为什么唱歌')
  check('tried 有记录', Array.isArray(ok.tried) && ok.tried[0].ok === true)

  // 复现真 bug：Bing 给一堆「为」字词典页（不对题）→ 自动换 360
  const fetchFallback = async (url) => {
    if (String(url).includes('bing.com')) return { ok: true, status: 200, text: async () => BING_JUNK }
    return { ok: true, status: 200, text: async () => SO_FIXTURE }
  }
  const fb = await searchWeb('为什么困到不行的时候反而更想吃东西', { fetchImpl: fetchFallback })
  check('Bing 不对题 → 换 360 拿到对题结果', fb.ok === true && fb.engine === 'so' && fb.engineLabel === '360' && fb.results.length === 2, JSON.stringify(fb.tried))
  check('记录 bing 失败原因是「结果不对题」', fb.tried[0].engine === 'bing' && fb.tried[0].error === '结果不对题')
  check('360 解析出真实摘要', fb.results[0].snippet.includes('想吃东西') && fb.results[0].title.includes('想吃东西'))
  check('360 结果来了就不再用后面的引擎', fb.tried.length === 2)

  // 真机 2026-12-24：问了「睡眠剥夺后下丘脑食欲素神经元激活和进食量增加是什么关系」，
  // Bing 回了 4 条睡眠百科（20 个实词只中「睡眠」），resultsRelevant 说对题就收下了；
  // 到 index 又用 researchMatches（覆盖率 ≥ 0.2）判成没进展，于是同一条线索搜了 8 遍。
  // 现在 searchOnce 也用 researchMatches：Bing 这堆百科不算数，换 360 才拿到对题的结果。
  const SLEEP_JUNK = `<html><body><ol id="b_results">
<li class="b_algo"><h2><a href="https://baike.baidu.com/item/睡眠">睡眠（医学名词）_百度百科</a></h2><p>睡眠（sleep），人一生中有三分之一的时间是在睡眠中度过，睡眠是生命的需要。</p></li>
<li class="b_algo"><h2><a href="https://example.com/sleep2">睡眠建议：改善睡眠的 6 个步骤</a></h2><p>从工作压力和家庭责任再到疾病，有许多因素都可能影响一夜安眠。</p></li>
</ol></body></html>`
  const SO_OREXIN = `<html><body><ul>
<li class="res-list"><h3 class="res-title "><a href="https://so.example/orexin1">大鼠正常睡眠和睡眠剥夺后食欲素原mRNA的表达</a></h3><p class="res-desc"><span>睡眠剥夺后下丘脑食欲素神经元激活与进食量增加的关系研究。</span></p></li>
<li class="res-list"><h3 class="res-title "><a href="https://so.example/orexin2">食欲素与睡眠的实验研究</a></h3><p class="res-desc"><span>睡眠剥夺后下丘脑食欲素神经元激活、进食量增加。</span></p></li>
</ul></body></html>`
  const LONG_Q = '睡眠剥夺后下丘脑食欲素神经元激活和进食量增加是什么关系'
  const fetchSleepThenOrexin = async (url) => {
    if (String(url).includes('bing.com')) return { ok: true, status: 200, text: async () => SLEEP_JUNK }
    return { ok: true, status: 200, text: async () => SO_OREXIN }
  }
  const long = await searchWeb(LONG_Q, { fetchImpl: fetchSleepThenOrexin })
  check('长问句：Bing 只中「睡眠」的百科不算对题 → 换 360 拿到食欲素的结果', long.ok === true && long.engine === 'so' && long.results.length === 2 && long.results[0].title.includes('食欲素'), JSON.stringify(long.tried))
  check('长问句：Bing 这一步记成「结果不对题」', long.tried[0].engine === 'bing' && long.tried[0].ok === false && long.tried[0].error === '结果不对题')
  check('长问句：拿到的结果过 researchMatches（覆盖率 ≥ 0.2）', researchMatches(LONG_Q, long.results) === true)
  check('长问句：旧的宽松标准 resultsRelevant 仍认它为对题（所以单用它不够）', resultsRelevant(LONG_Q, [{ title: '睡眠（医学名词）_百度百科', snippet: '睡眠是生命的需要' }]) === true)
  // 两个引擎都只给睡眠百科 → 换短说法也会试，最后诚实说没查到（不再把百科当答案）
  const fetchAllSleep = async () => ({ ok: true, status: 200, text: async () => SLEEP_JUNK })
  const noOrexin = await searchWeb(LONG_Q, { fetchImpl: fetchAllSleep })
  check('长问句：两个引擎都只有睡眠百科 → ok=false，不把百科当查到', noOrexin.ok === false && noOrexin.results.length === 0 && noOrexin.error.includes('不对题'), noOrexin.error)

  // 两个引擎都不对题 → 诚实失败
  const fetchAllJunk = async () => ({ ok: true, status: 200, text: async () => BING_JUNK })
  const junk = await searchWeb('为什么困到不行的时候反而更想吃东西', { fetchImpl: fetchAllJunk })
  check('全不对题：ok=false 且说原因', junk.ok === false && junk.error.includes('不对题') && junk.results.length === 0, junk.error)
  check('tried 两个引擎都试了', junk.tried.filter((x) => x.engine).length >= 2 && junk.tried.filter((x) => x.engine).every((x) => x.ok === false))
  check('第一轮两个引擎都不行 → 用短说法再试一轮', junk.tried.some((x) => x.retriedAs) && junk.tried.length > 2, JSON.stringify(junk.tried))

  const fetchHttp500 = async () => ({ ok: false, status: 500, text: async () => '' })
  const e500 = await searchWeb('x', { fetchImpl: fetchHttp500 })
  check('HTTP 失败：ok=false，不抛', e500.ok === false && e500.error.includes('500') && e500.results.length === 0)
  const fetchThrow = async () => { throw new Error('fetch failed') }
  const eth = await searchWeb('x', { fetchImpl: fetchThrow })
  check('网络异常：ok=false，error 可读', eth.ok === false && eth.error.includes('fetch failed'))
  const fetchEmpty = async () => ({ ok: true, status: 200, text: async () => '<html></html>' })
  const eEmpty = await searchWeb('x', { fetchImpl: fetchEmpty })
  check('没结果：ok=false 且说没解析出来', eEmpty.ok === false && eEmpty.error.includes('没解析出结果'))
  const fetchCaptcha = async () => ({ ok: true, status: 200, text: async () => '<html><title>安全验证码</title>百度安全验证</html>' })
  const eCap = await searchWeb('x', { fetchImpl: fetchCaptcha })
  check('弹验证码算失败（不硬冲）', eCap.ok === false && eCap.tried[0].error === '要验证码')
  // 真机 22:06：360 对长中文问句回整页「访问异常页面」——6466 字、带验证码。以前只认 <6000 字的验证页，
  // 这一页被报成「没解析出结果」，短说法也一次次撞同一堵墙，阿栖还把「没解析出结果」当成「这条道走不通」。
  const bigCaptcha = '<html><head><title>访问异常页面</title></head><body>' + '请完成安全验证 '.repeat(900) + '</body></html>'
  const fetchBigCaptchaBoth = async () => ({ ok: true, status: 200, text: async () => bigCaptcha })
  const eBig = await searchWeb('x', { fetchImpl: fetchBigCaptchaBoth })
  check('大页验证码（>6000 字）也报「要验证码」，不说没解析出结果', eBig.ok === false && eBig.tried[0].error === '要验证码' && eBig.tried.slice(0, 2).every((t) => t.error === '要验证码' || t.retriedAs), JSON.stringify(eBig.tried).slice(0, 240))
  check('大页验证码：最终 error 里说的是要验证码', /验证码/.test(eBig.error) && !/没解析出结果/.test(eBig.error), eBig.error)
  // 只有一页验证、另一引擎给对题结果时照样能拿到 —— 分类改了不影响回退
  const fetchBingCapSoOk = async (url) => {
    if (String(url).includes('bing.com')) return { ok: true, status: 200, text: async () => bigCaptcha }
    return { ok: true, status: 200, text: async () => SO_OREXIN }
  }
  const soAfterCap = await searchWeb(LONG_Q, { fetchImpl: fetchBingCapSoOk })
  check('Bing 给验证码页 → 换 360 仍能拿到食欲素结果', soAfterCap.ok === true && soAfterCap.engine === 'so' && soAfterCap.results.length === 2 && soAfterCap.tried[0].error === '要验证码', JSON.stringify(soAfterCap.tried).slice(0, 200))
  check('空查询不发请求', (await searchWeb('  ', { fetchImpl: fetchThrow })).ok === false)
  const noFetch = await searchWeb('x', { fetchImpl: null, timeoutMs: 3000 })
  check('没有 fetch 也诚实（显式 fetchImpl:null 时走全局 fetch 或诚实报错）', noFetch.ok === false && typeof noFetch.error === 'string' && noFetch.error.length > 0)
  check('两个引擎都是真实网页解析', SEARCH_ENGINES.length === 2 && SEARCH_ENGINES[0].name === 'bing' && SEARCH_ENGINES[1].name === 'so')
}

console.log('')
console.log('=== 3b. 相关性判断 / 360 解析 ===')
{
  check('对题：查询实词出现在标题里', resultsRelevant('为什么困到不行的时候反而更想吃东西', [{ title: '为什么非常累的时候会想吃东西', snippet: '' }]) === true)
  check('不对题：「为」字词典页', resultsRelevant('为什么困到不行的时候反而更想吃东西', [{ title: '为（汉语文字）_百度百科', snippet: '为，汉语文字' }]) === false)
  const so = parseSoResults(SO_FIXTURE, 4)
  check('360 解析 2 条', so.length === 2 && so[0].title.includes('想吃东西') && so[0].snippet.includes('激素'))
  check('360 去重/limit', parseSoResults(SO_FIXTURE, 1).length === 1)
  check('垃圾 HTML 不炸', parseSoResults('<html>x</html>').length === 0)

  // 真机 2026-12-23：「睡眠剥夺后食欲素神经元激活和进食量增加的动物实验」搜出来四条睡眠科普，
  // 只有「睡眠」二字沾边，resultsRelevant 仍算对题。覆盖率量得出来，才算得上「这一步有没有进展」。
  const LIVE_Q = '睡眠剥夺后食欲素神经元激活和进食量增加的动物实验'
  const LIVE_JUNK = [
    { title: '睡眠（医学名词）_百度百科', snippet: '睡眠（sleep），人一生中有三分之一的时间是在睡眠中度过，睡眠是生命的需要' },
    { title: '睡眠建议：改善睡眠的 6 个步骤 - 妙佑医疗国际', snippet: '从工作压力和家庭责任再到疾病，有许多因素都可能影响一夜安眠' },
  ]
  const cov = queryCoverage(LIVE_Q, LIVE_JUNK)
  check('覆盖率：真机那条只中了 1 个词（约 0.05）', cov.hit === 1 && cov.total >= 15 && cov.ratio < 0.1, JSON.stringify(cov))
  check('覆盖率：这四条睡眠科普不算对上问题', researchMatches(LIVE_Q, LIVE_JUNK) === false)
  const covGood = queryCoverage('食欲素 睡眠剥夺 进食', [{ title: '食欲素与睡眠剥夺后进食的研究', snippet: 'orexin 神经元 进食量' }])
  check('覆盖率：沾题的结果算对上', covGood.ratio === 1 && researchMatches('食欲素 睡眠剥夺 进食', [{ title: '食欲素与睡眠剥夺后进食的研究', snippet: 'orexin 神经元 进食量' }]) === true)
  check('覆盖率：没结果 / 空查询不炸', queryCoverage('食欲素', []).ratio === 0 && researchMatches('食欲素', []) === false && queryCoverage('', [{ title: 'x' }]).ratio === 1)
  const offNote = renderResearch({ query: LIVE_Q, results: LIVE_JUNK })
  check('给模型看的时候点破「基本不沾边，别当答案」', offNote.includes('基本不沾边') && offNote.includes('别拿它们当答案'))
  const onNote = renderResearch({ query: '食欲素 睡眠剥夺 进食', results: [{ title: '食欲素与睡眠剥夺后进食的研究', snippet: 'orexin 神经元 进食量' }] })
  check('沾题的结果不加这句', !onNote.includes('基本不沾边'))
}

console.log('')
console.log('=== 4. 查到的怎么给模型看 ===')
{
  const text = renderResearch({ query: '鲸鱼唱歌', results: [{ title: '标题', snippet: '摘要' }] })
  check('有标题摘要', text.includes('标题') && text.includes('摘要'))
  check('提醒「网上的说法不一定对」', text.includes('不一定对'))
  const none = renderResearch({ query: 'x', results: [], error: '没搜到结果' })
  check('没查到就说没查到', none.includes('没查到') && none.includes('没搜到结果'))
  const prompt = buildResearchPrompt({ text: '有个问题一直没弄明白，想去查一查', label: '好奇' }, { query: '鲸鱼唱歌', results: [{ title: 'T', snippet: 'S' }] }, ['旧记忆'])
  check('查完的提示词含：念头/旧记忆/结果/自己怎么想', prompt.includes('想去查一查') && prompt.includes('旧记忆') && prompt.includes('T') && prompt.includes('你自己怎么想'))
  check('允许说没查到/不确定', prompt.includes('不确定'))
}

console.log('')
console.log('=== 5. 先问对问题 ===')
{
  const qp = buildQuestionPrompt({ intent: { text: '有个问题一直没弄明白，想去查一查' }, notes: [{ text: '我发现 QQ 的消息格式有问题' }], recent: [{ role: 'user', text: '你先发的问号' }], memories: ['旧事'] })
  check('提问含真发生过的事', qp.includes('QQ 的消息格式有问题') && qp.includes('你先发的问号') && qp.includes('旧事'))
  check('要求写成能被搜索的一句', qp.includes('搜索框') && qp.includes('[不想查]'))
  check('cleanQuestion 去引号', cleanQuestion('“为什么鲸鱼会唱歌？”') === '为什么鲸鱼会唱歌？')
  check('cleanQuestion 去前缀', cleanQuestion('问题：为什么鲸鱼会唱歌') === '为什么鲸鱼会唱歌')
  check('[不想查] → 空', cleanQuestion('[不想查]') === '' && cleanQuestion('不想查') === '')
  check('空 → 空', cleanQuestion('  ') === '')
}

console.log('')
console.log('=== 6. index.js 接线 ===')
{
  check('import research', (src.includes("from './src/research.js'") || src.includes("loadSrc('research.js')")))
  check('好奇 → 调 searchWeb', /intent\.drive === 'curiosity'/.test(src) && /searchWeb\(query/.test(src))
  check('先让模型挑具体问题', /buildQuestionPrompt\(/.test(src) && /cleanQuestion\(picked\)/.test(src))
  check('查到的写进 state.research', /stateStore\.value\.research = research/.test(src))
  check('查询结果给「自己想」的提示词', /buildResearchPrompt\(intent/.test(src))
  check('查不到也记下来（不编）', /没想出具体要查什么/.test(src))
  check('state.research 带 relevant（搜到网页 ≠ 对题）', /relevant: !!res\.ok && researchMatches\(query, res\.results \?\? \[\]\)/.test(src))
  check('state.research 记下用了哪个引擎/试过哪些', /engine: res\.engine/.test(src) && /tried: res\.tried/.test(src))
  check('/state 暴露 research', /research: stateStore\.value\.research \?\? null/.test(src))
}

console.log('')
if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f); process.exit(1) }
console.log(`通过 ${pass}，失败 0`)
