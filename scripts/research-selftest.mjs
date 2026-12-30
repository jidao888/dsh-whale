/**
 * 「有想法就去查」自测：Bing 结果解析、搜索（假 fetch）、问对问题、查完再想。
 */
import { readFileSync } from 'node:fs'
import {
  researchQuery, parseBingResults, searchWeb, renderResearch, buildResearchPrompt,
  buildQuestionPrompt, cleanQuestion, parseSoResults, resultsRelevant, SEARCH_ENGINES,
  queryCoverage, researchMatches, parseOpenAlex, abstractFromInverted, searchLiterature,
  translateToEnglish, parseMyMemory, researchDeep, literatureKeywords,
  europePmcQuery, europePmcTitleQuery, parseEuropePmc, searchEuropePmc, EUROPEPMC_URL, bestResultCoverage, RESEARCH_MATCH_MIN, nextStepHint,
  queryCandidates, parseCrossref, searchCrossref, CROSSREF_URL, CROSSREF_TITLE_URL,
  LITERATURE_URL, LITERATURE_FILTER_URL, academicEnglish,
} from '../src/research.js'

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail) => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) } }
const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
const researchSrc = readFileSync(new URL('../src/research.js', import.meta.url), 'utf8')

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
  check('覆盖率：没结果 / 空查询不炸', queryCoverage('食欲素', []).ratio === 0 && researchMatches('食欲素', []) === false && queryCoverage('', [{ title: 'x' }]).ratio === 0)
  // 0.37.87：一个实词都拆不出来的查询（空串、只有「为什么」、两字母缩写被丢光）不是「全对题」。
  check('拆不出实词的查询不再默认对题：空串 / 只有虚词 / 2 字母缩写', researchMatches('', [{ source: 'openalex', title: 'x' }]) === false && researchMatches('为什么？', [{ source: 'openalex', title: '天气真好' }]) === false && queryCoverage('', [{ title: 'x' }]).total === 0, JSON.stringify(queryCoverage('', [{ title: 'x' }])))
  check('resultsRelevant：拆不出实词 → false（旧值 true 会被当成对题）', resultsRelevant('', [{ title: 'x' }]) === false && resultsRelevant('为什么？', [{ title: '天气真好' }]) === false)
  // 0.37.87：AI / IQ 这种两字母缩写以前整个被「至少 3 个字母」的门槛丢掉，问「What is IQ?」对谁都判对题。
  check('两字母缩写 AI / IQ 进实词表：AI 问句不沾边的论文不算对题', researchMatches('AI 是什么？', [{ source: 'openalex', title: '进化和遗传学' }]) === false && queryCoverage('What is IQ?', [{ title: 'Active galactic nuclei' }]).total === 1, JSON.stringify(queryCoverage('What is IQ?', [{ title: 'Active galactic nuclei' }])))
  check('两字母缩写：标题里真有 AI / IQ 就对题', researchMatches('What is IQ?', [{ source: 'openalex', title: 'IQ and academic achievement' }]) === true && researchMatches('Why is AI dangerous?', [{ source: 'openalex', title: 'The risks of artificial intelligence' }]) === false)
  check('两字母缩写：小写的 do / it / my 不算实词', queryCoverage('do it my', [{ title: 'x' }]).total === 0)
  // 0.37.91：两字母缩写收进词表后，hay.includes('ai') 会中 brain / advances，'iq' 会中 unique——又判对题。
  // 2~3 个字母的英文词必须整词出现。
  check('两字母缩写要整词算：AI 不中 brain / advances，IQ 不中 unique', researchMatches('AI 是什么？', [{ source: 'openalex', title: 'Brain research advances' }]) === false && researchMatches('AI 是什么？', [{ source: 'openalex', title: 'Main trends in medicine' }]) === false && researchMatches('What is IQ?', [{ source: 'openalex', title: 'Unique features of sleep' }]) === false, JSON.stringify(bestResultCoverage('AI 是什么？', [{ source: 'openalex', title: 'Brain research advances' }])))
  check('两字母缩写要整词算：整词的 AI / IQ 照旧算对题', researchMatches('What is AI?', [{ source: 'openalex', title: 'AI in medicine' }]) === true && researchMatches('AI 是什么', [{ source: 'openalex', title: '使用AI的诊断系统' }]) === true && researchMatches('What is IQ?', [{ source: 'openalex', title: 'IQ and academic achievement' }]) === true)
  check('两字母缩写要整词算：resultsRelevant 同步（AI 不中 brain）', resultsRelevant('AI 是什么？', [{ title: 'Brain research advances' }]) === false && resultsRelevant('What is AI?', [{ title: 'AI in medicine' }]) === true)
  check('两字母缩写要整词算：DNA / RNA 这类三字母缩写也整词', researchMatches('What is DNA?', [{ source: 'openalex', title: 'GDNA repeats in yeast' }]) === false && researchMatches('What is DNA?', [{ source: 'openalex', title: 'DNA repair mechanisms' }]) === true)
  check('英文长词照旧按包含：orexin 在 prepro-orexin 里也中', researchMatches('Does sleep deprivation affect orexin?', [{ source: 'openalex', title: 'Sleep deprivation and prepro-orexin gene expression' }]) === true)

  // 0.37.88：长问句搜不到时 queryCandidates 会派几个短说法重搜；精简完只剩「差别 / 原因 / 关系 / 原理」
  // 这种问法词的候选，单拿它去搜只能回来一堆更宽的垃圾（真机 22:19 那条就派出了「差别」）。
  check('queryCandidates：问法词单独成候选的不派（「…有什么差别」不再派「差别」）', !queryCandidates('睡眠限制和连续睡眠剥夺对食欲素神经元激活的差异是什么原理').includes('原理') && !queryCandidates('维生素D缺乏和抑郁有什么关系').includes('关系') && !queryCandidates('食欲素神经元激活到底是睡眠限制引起的还是连续剥夺引起的——两种实验设计用的动物和时长有什么差别？').includes('差别'), JSON.stringify(queryCandidates('维生素D缺乏和抑郁有什么关系')))
  check('queryCandidates：有内容的短说法照样派', queryCandidates('为什么困到不行的时候反而更想吃东西').some((x) => x.includes('想吃东西')) && queryCandidates('深度睡眠为什么能修复大脑').some((x) => x.includes('修复大脑')) && queryCandidates('为什么冬天更容易感冒有什么原因').some((x) => x.includes('感冒')), JSON.stringify(queryCandidates('为什么冬天更容易感冒有什么原因')))
  check('queryCandidates：原句已是短句就不派', queryCandidates('记忆衰退') .length === 0 && queryCandidates('') .length === 0)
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
console.log('=== 7. 论文库（OpenAlex）+ 翻译 + researchDeep ===')
{
  const OA = {
    results: [
      { id: 'https://openalex.org/W1', title: 'Hypothalamic Orexin Neurons Regulate Arousal According to Energy Balance in Mice', publication_year: 2003, doi: 'https://doi.org/10.1016/s0896-6273(03)00331-3', cited_by_count: 1035, abstract_inverted_index: { Orexin: [0], neurons: [1], and: [2, 5], food: [3], intake: [4], sleep: [6], deprivation: [7] } },
      { id: 'https://openalex.org/W2', title: 'The orexin story, sleep and sleep disturbances', publication_year: 2022, doi: null, cited_by_count: 89 },
    ],
  }
  const EN = 'Does activation of hypothalamic orexin neurons after sleep deprivation lead to increased food intake?'
  const oa = parseOpenAlex(OA, 4)
  check('OpenAlex：解析出 2 篇', oa.length === 2, String(oa.length))
  check('OpenAlex：标题/年份/DOI/被引 都进来了', oa[0].title.startsWith('Hypothalamic Orexin') && oa[0].year === 2003 && oa[0].doi === '10.1016/s0896-6273(03)00331-3' && oa[0].citedBy === 1035, JSON.stringify(oa[0]).slice(0, 260))
  check('OpenAlex：DOI 变可点的 https://doi.org/', oa[0].url === 'https://doi.org/10.1016/s0896-6273(03)00331-3')
  check('OpenAlex：倒排摘要还原成英文句子', abstractFromInverted(OA.results[0].abstract_inverted_index) === 'Orexin neurons and food intake and sleep deprivation', abstractFromInverted(OA.results[0].abstract_inverted_index))
  check('OpenAlex：没摘要没 DOI 也不炸', oa[1].snippet.includes('2022 年') && oa[1].url === '')
  check('OpenAlex：垃圾输入返回空数组', parseOpenAlex(null).length === 0 && parseOpenAlex({ results: [{}] }).length === 0)
  check('空/无摘要不编', abstractFromInverted(null) === '' && abstractFromInverted({ a: 'x' }) === '')

  // 0.37.95：OpenAlex 的 peer-review / paratext 是挂在论文旁边的杂项（「Review for "No loss of orexin…"」、作者回复、决定信），
  // 真机 04:49 问慢性睡眠限制下食欲素神经元怎样，前三条里两条就是 "Review for …"——读者要的论文被挤到后面。
  {
    const mixedTypes = { results: [
      { title: 'Review for "No loss of orexin/hypocretin neurons"', type: 'peer-review', publication_year: 2021 },
      { title: 'Author response for "No loss of orexin/hypocretin neurons"', type: 'paratext', publication_year: 2021 },
      { title: 'Corrigendum to "No loss of orexin/hypocretin neurons"', type: 'erratum', publication_year: 2021 },
      { title: 'No loss of orexin/hypocretin neurons in a rat model of chronic sleep restriction', type: 'article', publication_year: 2021, cited_by_count: 30 },
      { title: 'Metabolic Effects of Chronic Sleep Restriction in Rats', type: 'article', publication_year: 2012, cited_by_count: 55 },
      { title: 'Orexin reviews without a type field still count', publication_year: 2019 },
    ] }
    const kept = parseOpenAlex(mixedTypes, 10)
    check('OpenAlex：peer-review / paratext / erratum 丢掉，真实论文留下', kept.length === 3 && kept[0].title.startsWith('No loss of orexin') && kept[1].title.startsWith('Metabolic Effects') && kept[2].title.includes('without a type'), JSON.stringify(kept.map((x) => x.title.slice(0, 40))))
    check('OpenAlex：没 type 字段的旧数据照收（不误杀）', parseOpenAlex({ results: [{ title: 'A paper', type: null }, { title: 'B paper' }] }, 4).length === 2)
    check('OpenAlex：limit 按滤过的算（3 条真论文 + limit 2 → 2 条）', parseOpenAlex(mixedTypes, 2).length === 2 && parseOpenAlex(mixedTypes, 2).every((x) => !/^Review for|^Author response|^Corrigendum/.test(x.title)))
    check('OpenAlex 查询多要几条（per-page=10，滤掉审稿意见后还剩够）且带 type 字段', LITERATURE_URL('orexin sleep').includes('per-page=10') && LITERATURE_URL('orexin sleep').includes('type') && LITERATURE_FILTER_URL('orexin sleep').includes('per-page=10') && LITERATURE_FILTER_URL('orexin sleep').includes(',type'))
  }

  // 英文问句按词算覆盖：不收英文词的话 total=0 会被 researchMatches 当成「全对题」
  check('英文问句：实词进覆盖（不再是 total=0）', queryCoverage(EN, [OA.results[0]]).total >= 5, JSON.stringify(queryCoverage(EN, [OA.results[0]])))
  check('英文问句：对题论文过 researchMatches', researchMatches(EN, [OA.results[0]]) === true, JSON.stringify(queryCoverage(EN, [OA.results[0]])))
  check('英文问句：不沾边的论文不过', researchMatches(EN, [{ title: 'A history of the Roman Empire', snippet: 'Emperors and legions' }]) === false)
  check('中文问句覆盖照旧（不含英文词）', queryCoverage('鲸鱼为什么唱歌', [{ title: '鲸鱼为什么会唱歌', snippet: '座头鲸' }]).hit >= 1)

  // MyMemory 翻译
  check('翻译：正常译文', parseMyMemory({ responseStatus: 200, responseData: { translatedText: EN } }) === EN)
  check('翻译：配额用完的警告算失败', parseMyMemory({ responseStatus: 200, responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY' } }) === '')
  check('翻译：没译动（还是中文）算失败', parseMyMemory({ responseStatus: 200, responseData: { translatedText: '睡眠剥夺后下丘脑食欲素神经元' } }) === '')
  const fakeTranslate = async (url) => String(url).includes('mymemory') ? new Response(JSON.stringify({ responseStatus: 200, responseData: { translatedText: EN } }), { status: 200 }) : new Response('{}', { status: 200 })
  const tr = await translateToEnglish('睡眠剥夺后下丘脑食欲素神经元被激活，会不会导致进食量增加？', { fetchImpl: fakeTranslate })
  check('翻译：中文问句 → 英文', tr.ok === true && tr.text === EN)
  check('翻译：英文问句不重复翻', (await translateToEnglish('why do whales sing', { fetchImpl: fakeTranslate })).ok === false)
  check('翻译：网络抛错不算成功', (await translateToEnglish('中文问句', { fetchImpl: async () => { throw new Error('fetch failed') } })).ok === false)

  // searchLiterature 只认对题的
  const fakeOa = async () => new Response(JSON.stringify(OA), { status: 200 })
  const lit = await searchLiterature(EN, { fetchImpl: fakeOa })
  check('论文库：拿到 2 篇、engine=openalex', lit.ok === true && lit.results.length === 2 && lit.engine === 'openalex')
  const litOff = await searchLiterature(EN, { fetchImpl: async () => new Response(JSON.stringify({ results: [{ title: 'A history of the Roman Empire', publication_year: 1999 }] }), { status: 200 }) })
  check('论文库：返回了内容不对题的（searchLiterature 本身只解析，题不对题交给上层判）', litOff.ok === true && researchMatches(EN, litOff.results) === false)
  check('论文库：空结果 → ok=false，不抛', (await searchLiterature(EN, { fetchImpl: async () => new Response(JSON.stringify({ results: [] }), { status: 200 }) })).ok === false)
  check('论文库：HTTP 500 → ok=false 带 500', (await searchLiterature(EN, { fetchImpl: async () => new Response('bad', { status: 500 }) })).error.includes('500'))
  check('论文库：网络异常 → ok=false', (await searchLiterature(EN, { fetchImpl: async () => { throw new Error('fetch failed') } })).ok === false)

  // researchDeep：网页全是睡眠百科 + 360 验证码 → 译成英文查论文库 → 有对题的论文
  const SLEEP_JUNK2 = `<html><body><ol id="b_results"><li class="b_algo"><h2><a href="https://baike.baidu.com/item/睡眠">睡眠（医学名词）_百度百科</a></h2><p>睡眠是生命的需要。</p></li></ol></body></html>`
  const CAPTCHA_PAGE = '<html><head><title>访问异常页面</title></head><body>' + '请完成安全验证 '.repeat(700) + '</body></html>'
  const deepFetch = async (url) => {
    const u = String(url)
    if (u.includes('bing.com')) return new Response(SLEEP_JUNK2, { status: 200 })
    if (u.includes('so.com')) return new Response(CAPTCHA_PAGE, { status: 200 })
    if (u.includes('mymemory')) return new Response(JSON.stringify({ responseStatus: 200, responseData: { translatedText: EN } }), { status: 200 })
    if (u.includes('openalex.org')) return new Response(JSON.stringify(OA), { status: 200 })
    return new Response('{}', { status: 200 })
  }
  const deep = await researchDeep('睡眠剥夺后下丘脑食欲素神经元被激活，会不会导致进食量增加？', { fetchImpl: deepFetch })
  check('researchDeep：网页全灭（百科/验证码）→ 论文库救场，ok=true', deep.ok === true && deep.engine === 'openalex' && deep.results.length === 2 && deep.results.every((r) => r.source === 'openalex'), JSON.stringify(deep).slice(0, 300))
  check('researchDeep：记着英文问句（matchQuery）和译文（translatedAs）', deep.matchQuery === EN && deep.translatedAs === EN)
  check('researchDeep：论文按英文问句判对题', researchMatches(deep.matchQuery, deep.results) === true)
  const deepText = renderResearch(deep)
  check('给模型看的文字：说清是 OpenAlex 论文库、有年份/被引/DOI', deepText.includes('OpenAlex') && deepText.includes('2003 年') && deepText.includes('被引用 1035 次') && deepText.includes('DOI 10.1016/'))
  check('给模型看的文字：附上译成英文的问句', deepText.includes('先译成英文再查论文库') && deepText.includes('Does activation of hypothalamic'))
  check('给模型看的文字：摘要只是线索、结论要读原文', deepText.includes('结论要读原文才算数'))
  check('给模型看的文字：不再说「网上的说法，不一定对」给论文', !deepText.includes('网上的说法，不一定对'))

  // 网页对题 + 论文库也对题 → 论文排前面
  // Bing 的解析认 b_algo 结构（拿 360 的 res-list 给它解不出来）——这里用 Bing 自己的格式。
  const BING_OK = `<html><body><ol id="b_results"><li class="b_algo"><h2><a href="https://example.org/orexin">大鼠正常睡眠和睡眠剥夺后食欲素原mRNA的表达</a></h2><p>睡眠剥夺后下丘脑食欲素神经元激活与进食量增加的关系研究。</p></li></ol></body></html>`
  const mixFetch = async (url, init) => String(url).includes('bing.com') ? new Response(BING_OK, { status: 200 }) : deepFetch(url, init)
  const mix = await researchDeep('大鼠睡眠剥夺后食欲素神经元与进食量', { fetchImpl: mixFetch })
  check('researchDeep：网页对题也照样翻论文库', mix.ok === true && mix.results.some((r) => r.source === 'openalex') && mix.results.some((r) => r.source !== 'openalex'), JSON.stringify((mix.results || []).map((r) => r.source)))
  check('researchDeep：混合时论文排前面、engine=mixed', mix.engine === 'mixed' && mix.results[0].source === 'openalex')

  // 翻译挂了 → 只用网页的结果，不编论文
  const noTrFetch = async (url, init) => String(url).includes('mymemory') ? new Response('bad', { status: 500 }) : mixFetch(url, init)
  const noTr = await researchDeep('大鼠睡眠剥夺后食欲素神经元与进食量', { fetchImpl: noTrFetch })
  check('researchDeep：翻译挂了网页对题照样 ok、不硬凑论文', noTr.ok === true && noTr.results.every((r) => r.source !== 'openalex') && !noTr.matchQuery)

  // 全挂 → 老实说没查到，带上论文库的原因
  const deadFetch = async (url) => {
    const u = String(url)
    if (u.includes('bing.com') || u.includes('so.com')) return new Response(SLEEP_JUNK2, { status: 200 })
    if (u.includes('mymemory')) return new Response(JSON.stringify({ responseStatus: 200, responseData: { translatedText: EN } }), { status: 200 })
    if (u.includes('openalex.org')) return new Response('bad', { status: 503 })
    return new Response('{}', { status: 200 })
  }
  const dead = await researchDeep('睡眠剥夺后下丘脑食欲素神经元被激活，会不会导致进食量增加？', { fetchImpl: deadFetch })
  check('researchDeep：网页+论文库全挂 → ok=false，不编结果', dead.ok === false && dead.results.length === 0 && /论文库/.test(dead.error) && dead.error.includes('503'), dead.error)
  check('researchDeep：空查询不炸', (await researchDeep('  ', { fetchImpl: deepFetch })).ok === false)

  // 关键词：把整句英文问句缩成能当 AND 检索的词——去掉虚词、泛词（activation/increased…）和到处都有的词（neurons/hypothalamic…）
  check('关键词：真机的英文问句 → orexin sleep deprivation food intake', literatureKeywords(EN) === 'orexin sleep deprivation food intake', literatureKeywords(EN))
  check('关键词：别再拿去问 "neurons/hypothalamic"（那会把正题挤掉）', !/neuron|hypothalam/.test(literatureKeywords(EN)))
  check('关键词：insomnia in older adults 只留 insomnia older adults', literatureKeywords('What causes insomnia in older adults?') === 'insomnia older adults', literatureKeywords('What causes insomnia in older adults?'))
  check('关键词：英文散文问句 "Does sleep deprivation increase appetite in healthy humans?"', literatureKeywords('Does sleep deprivation increase appetite in healthy humans?') === 'sleep deprivation appetite healthy', literatureKeywords('Does sleep deprivation increase appetite in healthy humans?'))
  check('关键词：空串/没有内容词不炸', literatureKeywords('') === '' && literatureKeywords('how do why') === '')
  // 0.37.96：口语里的 feel/like/really/extremely 不是检索词。真机「为什么困到不行的时候反而更想吃东西」
  // 译成 "Why do you feel more like eating when you're extremely tired?"，带着 feel/like/extremely 去查，
  // Europe PMC 回的进食障碍筛查访谈凑出 3/5 被判对题；去掉后剩 eating tired，OpenAlex 回真讲累和吃的。
  check('关键词：feel / like / extremely / really 不进检索词', literatureKeywords('Why do you feel more like eating when you\'re extremely tired?') === 'eating tired' && literatureKeywords('Why do people really feel like sleeping in winter?') === 'sleeping winter' && literatureKeywords('I felt like crying after a long sleep') === 'crying long sleep', literatureKeywords('Why do you feel more like eating when you\'re extremely tired?'))
  // 0.37.97：love / make / help / need 这些口语动词也会把检索带偏（Why do cats love to sleep? → cats love sleep 回来 Cats or dogs、Why Does Love Tear Us Apart?）。
  check('关键词：love / make / help / need 不进检索词', literatureKeywords('Why do cats love to sleep?') === 'cats sleep' && literatureKeywords('Why does coffee make you feel more alert?') === 'coffee alert' && literatureKeywords('Does drinking milk really help you sleep?') === 'drinking milk sleep' && literatureKeywords('Why do we need to sleep?') === 'sleep' && literatureKeywords('What makes us yawn?') === 'yawn' && literatureKeywords('Does music help plants grow?') === 'music plants grow', JSON.stringify([literatureKeywords('Why do cats love to sleep?'), literatureKeywords('Why does coffee make you feel more alert?'), literatureKeywords('Does drinking milk really help you sleep?'), literatureKeywords('Why do we need to sleep?'), literatureKeywords('What makes us yawn?'), literatureKeywords('Does music help plants grow?')]))
  // 0.37.97：判定对题时也一样。咖啡+警觉若带着 make/feel/really，分母 4、命中 2（make+feel）就会放
  // 「Why does music make us feel things?」这类过线；去掉后只认 coffee+alert，真讲咖啡与警觉的才过。
  {
    const CQ = 'Why does coffee make you feel more alert?'
    check('判定对题：口语词不进分母（coffee alert 两个词）', queryCoverage(CQ, [{ title: 'x' }]).total === 2)
    check('判定对题：咖啡+警觉的论文过线', researchMatches(CQ, [{ source: 'crossref', title: 'Coffee consumption and alertness: a study among office workers in Jakarta' }]) === true && researchMatches(CQ, [{ source: 'crossref', title: 'Investigation of the Effects of Coffee on Alertness and Performance during the Day and Night' }]) === true)
    check('回归：靠 make/feel 凑的「音乐让人有感觉」「后座看书让人恶心」不再过线', researchMatches(CQ, [{ source: 'crossref', title: 'Why does music make us feel things?' }]) === false && researchMatches(CQ, [{ source: 'crossref', title: 'Curious Kids: why does reading in the back seat make you feel sick?' }]) === false, JSON.stringify(bestResultCoverage(CQ, [{ source: 'crossref', title: 'Why does music make us feel things?' }])))
    check('回归：真讲咖啡反应时的论文不被误杀（没对着 alert，但咖啡+警觉确实挨着）', researchMatches(CQ, [{ source: 'openalex', title: 'The effects of caffeine on alertness and performance' }]) === true)
  }

  // 两趟查：整句 search= 回的（4 条、两条没摘要、覆盖率 0.4）不如关键词过滤（filter=）回的（覆盖率 0.8）好——取好的那趟
  const FILTER_HIT = {
    results: [
      { id: 'https://openalex.org/Wa', title: 'Orexin activation precedes increased NPY expression, hyperphagia, and metabolic changes after sleep deprivation', publication_year: 2010, cited_by_count: 108, abstract_inverted_index: { 'Orexin': [0], 'sleep': [6], 'deprivation': [7], 'food': [3], 'intake': [5] } },
      { id: 'https://openalex.org/Wb', title: 'Sleep deprivation engages the orexin system to regulate food reward seeking', publication_year: 2025, cited_by_count: 13 },
    ],
  }
  const SEARCH_HIT = {
    results: [
      { id: 'https://openalex.org/Wc', title: 'Hypothalamic Orexin Neurons Regulate Arousal According to Energy Balance in Mice', publication_year: 2003, cited_by_count: 1035 },
      { id: 'https://openalex.org/Wd', title: 'The orexin story', publication_year: 2022, cited_by_count: 89 },
    ],
  }
  const urlsHit = []
  const twoPassFetch = async (url) => {
    urlsHit.push(String(url))
    if (String(url).includes('filter=title_and_abstract.search')) return new Response(JSON.stringify(FILTER_HIT), { status: 200 })
    if (String(url).includes('openalex.org')) return new Response(JSON.stringify(SEARCH_HIT), { status: 200 })
    return new Response('{}', { status: 200 })
  }
  const two = await searchLiterature(EN, { fetchImpl: twoPassFetch, limit: 4 })
  check('论文库两趟查：一趟 search=、一趟 filter=title_and_abstract.search:', urlsHit.length === 2 && urlsHit.some((u) => u.includes('filter=title_and_abstract.search:')) && urlsHit.some((u) => /[?&]search=/.test(u)), JSON.stringify(urlsHit.map((u) => u.slice(0, 70))))
  check('论文库两趟查：取覆盖率高的关键词那趟（不是被引多但只有 2/10 实词的整句那趟）', two.ok === true && two.results[0].title.startsWith('Orexin activation precedes'), JSON.stringify(two.results.map((r) => r.title)).slice(0, 140))
  check('论文库两趟查：记着是按关键词搜的（searchedAs + keywordSearch）', two.searchedAs === 'orexin sleep deprivation food intake' && two.keywordSearch === true && two.results.length === 2)
  check('论文库两趟查：tried 里两趟都记了', Array.isArray(two.tried) && two.tried.length === 2 && two.tried.some((t) => t.via === 'filter' && t.keyword === 'orexin sleep deprivation food intake'))
  check('OpenAlex 论文带 hasAbstract 标志（有摘要才给摘要，不当成没有）', two.results[0].hasAbstract === true && two.results[1].hasAbstract === false)
  check('论文库两趟查：整句那趟成功、关键词那趟挂了 → 还能用整句的结果', (await searchLiterature(EN, { fetchImpl: async (url) => String(url).includes('filter=') ? new Response('bad', { status: 500 }) : new Response(JSON.stringify(SEARCH_HIT), { status: 200 }) })).ok === true)
  check('论文库两趟查：整句那趟挂了、关键词那趟成功 → 用关键词的', (await searchLiterature(EN, { fetchImpl: async (url) => String(url).includes('filter=') ? new Response(JSON.stringify(FILTER_HIT), { status: 200 }) : new Response('bad', { status: 500 }) })).results[0].title.startsWith('Orexin activation precedes'))

  // 真机 22:19：英文问句里有 caused / differences / durations / animals 这些「提问框和泛词」，
  // 挤进关键词就变成 orexin caused sleep restriction continuous deprivation differences animals，OpenAlex 一篇正题都搜不到。
  const EN_ORE = 'Is the activation of orexin neurons caused by sleep restriction or by continuous deprivation? What are the differences in the animals and durations used in the two experimental designs?'
  check('关键词：真机 22:19 的英文问句 → orexin sleep restriction continuous deprivation（caused/differences/durations/animals 不进检索词）', literatureKeywords(EN_ORE) === 'orexin sleep restriction continuous deprivation', literatureKeywords(EN_ORE))

  // 真机同一轮：整句那趟 6 篇各蹭一个词、拼起来覆盖率 0.57；关键词那趟 2 篇，其中一篇 5/14 真对题。
  // 按「单篇最高覆盖率」比，关键词那趟赢；按以前「几篇并集」比，整句那趟会赢、把正题扔掉。
  const UNION_SEARCH = { results: [
    { title: 'Orexin sleep', publication_year: 2023 },
    { title: 'Restriction deprivation', publication_year: 2023 },
  ] }
  const ONE_GOOD = { results: [{ title: 'Orexin sleep restriction', publication_year: 2008 }] }
  const unionFetch = async (url) => String(url).includes('filter=') ? new Response(JSON.stringify(ONE_GOOD), { status: 200 }) : new Response(JSON.stringify(UNION_SEARCH), { status: 200 })
  const picked = await searchLiterature('orexin neurons caused sleep restriction deprivation differences', { fetchImpl: unionFetch, limit: 4 })
  check('论文库两趟查：并集覆盖率高的整句那趟不再压过「有一篇真对题」的关键词那趟', picked.ok === true && picked.searchedAs === 'orexin sleep restriction deprivation' && picked.results[0].title === 'Orexin sleep restriction', JSON.stringify({ searchedAs: picked.searchedAs, titles: picked.results.map((r) => r.title) }))

  // 0.37.86：重音符号要归一化。以前 déjà 的 é 被切成非字母，What causes déjà vu? 只剩 déjà 一词；
  // 标题里写成 deja vu 就永远对不上（覆盖率 Hit 0）。现在两边都 NFD 去音标再比。
  check('重音归一化：déjà vu 能对上 deja vu（标题/摘要不带重音）', researchMatches('Why do people experience déjà vu?', [{ source: 'openalex', title: 'The neuroscience of deja vu' }]) === true && bestResultCoverage('Why do people experience déjà vu?', [{ source: 'openalex', title: 'The neuroscience of deja vu' }]).hit === 1, JSON.stringify(bestResultCoverage('Why do people experience déjà vu?', [{ source: 'openalex', title: 'The neuroscience of deja vu' }])))
  check('重音归一化：不相关论文仍不过', researchMatches('Why do people experience déjà vu?', [{ source: 'openalex', title: 'A history of the Roman Empire' }]) === false)
  check('重音归一化：resultsRelevant 也认 deja vu', resultsRelevant('Why do people experience déjà vu?', [{ title: 'The neuroscience of deja vu' }]) === true)
  check('重音归一化：中文词不受影响', researchMatches('食欲素 睡眠剥夺', [{ title: '食欲素与睡眠剥夺' }]) === true)

  // 比较类问句：between / versus / during / compared / compared with / across / whether … 都是提问框架，
  // 放进「关键词 AND 查询」只会把结果搜成 0（实测 Europe PMC：带 between / during / versus / compare / compared
  // 分别 0 或 2 篇，去掉后 sleep restriction deprivation orexin 回 6 篇）。
  check('关键词：比较类是提问框，不进检索词', literatureKeywords('What is the difference between sleep restriction and sleep deprivation on orexin neurons?') === 'sleep restriction deprivation orexin' && literatureKeywords('How do orexin levels change during sleep deprivation versus sleep restriction in mice?') === 'orexin levels sleep deprivation restriction' && literatureKeywords('What are the effects of sleep restriction compared with total sleep deprivation on orexin?') === 'sleep restriction total deprivation orexin', literatureKeywords('What is the difference between sleep restriction and sleep deprivation on orexin neurons?'))
  check('关键词：people 也算泛词（Why do people eat more … → eat sleep deprived）', literatureKeywords('Why do people eat more when they are sleep deprived?') === 'eat sleep deprived', literatureKeywords('Why do people eat more when they are sleep deprived?'))
  check('Europe PMC 查询：between / compared / versus / caused 不再当 AND 词', europePmcQuery('between sleep caused restriction compared versus deprivation') === 'TITLE_ABS:"sleep" AND TITLE_ABS:"restriction" AND TITLE_ABS:"deprivation"', europePmcQuery('between sleep caused restriction compared versus deprivation'))
  check('Europe PMC 查询：across / whether 这类框架词也不进', europePmcQuery('orexin across sleep whether deprivation') === 'TITLE_ABS:"orexin" AND TITLE_ABS:"sleep" AND TITLE_ABS:"deprivation"', europePmcQuery('orexin across sleep whether deprivation'))
  // 0.37.86：常见动词也算泛词；全是泛词的问句不拿泛词去 AND 搜（关键词返回空，整句那趟自己查）。
  check('关键词：happens / affect 这些动词不进检索词', literatureKeywords('What happens to orexin neurons during chronic sleep restriction?') === 'orexin chronic sleep restriction' && literatureKeywords('How does blue light at night affect melatonin levels in teenagers?') === 'blue light night melatonin levels teenagers', literatureKeywords('What happens to orexin neurons during chronic sleep restriction?'))
  check('关键词：归一去音后 déjà → deja 成了真词，What causes déjà vu? 拿出来的是 deja（不再被 é 切碎）', literatureKeywords('What causes déjà vu?') === 'deja' && literatureKeywords('What causes inflation?') === 'inflation', literatureKeywords('What causes déjà vu?'))
  // 0.37.89：core 非空但一个「锐词」都不够时，以前退到 toks，把刚滤掉的泛词又捡回来了（causes / improve / affect）。
  check('关键词： sharp 不够时不退回带泛词的 toks', literatureKeywords('Does sleep deprivation cause cognitive impairment in humans?') === 'sleep deprivation cognitive impairment' && literatureKeywords('Can adjusting your diet improve sleep quality?') === 'adjusting diet sleep quality' && literatureKeywords('Does caffeine affect reaction time?') === 'caffeine reaction time', literatureKeywords('Does sleep deprivation cause cognitive impairment in humans?'))
  check('关键词： sharp 只有 1 个时保留 core 里的全部真词（不只留 toks）', literatureKeywords('How does heat exposure influence cardiovascular strain?') === 'heat exposure cardiovascular strain', literatureKeywords('How does heat exposure influence cardiovascular strain?'))
  check('关键词：真词还在（creatine → creatine memory older adults）', literatureKeywords('Does creatine improve memory in older adults?') === 'creatine memory older adults', literatureKeywords('Does creatine improve memory in older adults?'))
  // 0.37.108：真机 12-28 22:51 那条英文问句里的 behind 被当成实词，Europe PMC 的 TITLE:behind* AND … 必零命中。
  check('关键词：behind 这些介词连词不进检索词', literatureKeywords('What is the mechanism behind the activation of orexin neurons?') === 'orexin neurons', literatureKeywords('What is the mechanism behind the activation of orexin neurons?'))
  check('关键词：真机长问句 + hyperphagia → 全是实词，behind 不在', literatureKeywords('What is the mechanism behind the activation of orexin neurons in the hypothalamus of rats after sleep deprivation, leading to increased food intake? orexin food intake hyperphagia') === 'orexin hypothalamus sleep deprivation food intake hyperphagia', literatureKeywords('What is the mechanism behind the activation of orexin neurons in the hypothalamus of rats after sleep deprivation, leading to increased food intake? orexin food intake hyperphagia'))
  check('关键词：because / through / during 也不进', literatureKeywords('Why does sleep loss cause hunger because of ghrelin through the night?') === 'sleep loss hunger ghrelin night' && literatureKeywords('How does orexin work during sleep?') === 'orexin work sleep', literatureKeywords('How does orexin work during sleep?'))

  // researchDeep 带着关键词搜索的说明给模型看
  const deepTwoFetch = async (url, init) => {
    const u = String(url)
    if (u.includes('mymemory')) return new Response(JSON.stringify({ responseStatus: 200, responseData: { translatedText: EN } }), { status: 200 })
    if (u.includes('openalex.org')) return twoPassFetch(url, init)
    return new Response(SLEEP_JUNK2, { status: 200 })
  }
  const deepTwo = await researchDeep('睡眠剥夺后下丘脑食欲素神经元被激活，会不会导致进食量增加？', { fetchImpl: deepTwoFetch })
  check('researchDeep：论文库按关键词搜的，结果里带着 litSearchedAs', deepTwo.ok === true && deepTwo.litSearchedAs === 'orexin sleep deprivation food intake' && deepTwo.engine === 'openalex', JSON.stringify({ engine: deepTwo.engine, e: deepTwo.error }).slice(0, 200))
  const deepTwoText = renderResearch(deepTwo)
  check('给模型看的文字：写明论文库是按哪些关键词搜的', deepTwoText.includes('论文库是按关键词搜的：orexin sleep deprivation food intake'), deepTwoText.slice(0, 260))

  // —— Europe PMC：OpenAlex 免费额度按 IP 共享，限流后整天 429/503，论文这条道不能断 ——
  const EPMC = {
    hitCount: 2,
    resultList: { result: [
      { title: 'Orexin activation precedes increased NPY expression, hyperphagia, and metabolic changes in response to sleep deprivation', pubYear: '2010', doi: '10.1152/ajpendo.00660.2009', citedByCount: 67, abstractText: 'Orexin neurons and food intake after sleep deprivation in hypothalamic tissue.', source: 'MED', id: '20089905', pmid: '20089905' },
      { title: 'Sleep deprivation engages the &lt;i&gt;orexin&lt;/i&gt;/hypocretin system to regulate food reward seeking', pubYear: '2025', doi: '', citedByCount: 9, abstractText: '', source: 'MED', id: '999', pmid: '999' },
    ] },
  }
  check('Europe PMC 查询：每个词都要求出现在标题或摘要里（TITLE_ABS AND）', europePmcQuery('orexin sleep deprivation food intake') === 'TITLE_ABS:"orexin" AND TITLE_ABS:"sleep" AND TITLE_ABS:"deprivation" AND TITLE_ABS:"food" AND TITLE_ABS:"intake"', europePmcQuery('orexin sleep deprivation food intake'))
  // 0.37.98：只比标题的查询（先跑这趟，摘要凑词不再混进来）。-ing / -ed 去尾再带通配。
  check('Europe PMC 标题查询：每个词 TITLE:<词>*，-ing / -ed 去尾', europePmcTitleQuery('drinking milk sleep') === 'TITLE:drink* AND TITLE:milk* AND TITLE:sleep*' && europePmcTitleQuery('coffee alert') === 'TITLE:coffee* AND TITLE:alert*' && europePmcTitleQuery('sleep deprivation appetite healthy') === 'TITLE:sleep* AND TITLE:deprivation* AND TITLE:appetite* AND TITLE:healthy*', europePmcTitleQuery('drinking milk sleep'))
  check('Europe PMC 标题查询：短词不动（tired / aged 不截成 tir / ag）、空串返回空', europePmcTitleQuery('tired aged sleep') === 'TITLE:tired* AND TITLE:aged* AND TITLE:sleep*' && europePmcTitleQuery('') === '' && europePmcTitleQuery('a of') === '')
  check('Europe PMC 标题查询：最多 6 个词、去掉标点', europePmcTitleQuery('one two three four five six seven eight').split(' AND ').length === 6 && !europePmcTitleQuery('sleep, deprivation!').includes(','))
  check('Europe PMC 查询：空串/没内容词不拼查询', europePmcQuery('') === '' && europePmcQuery('a of') === '')
  const epParsed = parseEuropePmc(EPMC, 4)
  check('Europe PMC：解析出 2 篇', epParsed.length === 2, String(epParsed.length))
  check('Europe PMC：标题/年份/DOI/被引 都进来了', epParsed[0].title.startsWith('Orexin activation precedes') && epParsed[0].year === 2010 && epParsed[0].doi === '10.1152/ajpendo.00660.2009' && epParsed[0].citedBy === 67, JSON.stringify(epParsed[0]).slice(0, 160))
  check('Europe PMC：DOI 变可点的 https://doi.org/，HTML 标签去掉', epParsed[0].url === 'https://doi.org/10.1152/ajpendo.00660.2009' && epParsed[1].title.includes('<i>orexin</i>'.replace(/<[^>]+>/g, '')) && !epParsed[1].title.includes('&lt;'))
  check('Europe PMC：没 DOI 用 PubMed 链接，没摘要 hasAbstract=false', epParsed[1].url === 'https://pubmed.ncbi.nlm.nih.gov/999/' && epParsed[1].hasAbstract === false && epParsed[0].hasAbstract === true)
  check('Europe PMC：垃圾输入返回空数组', parseEuropePmc(null).length === 0 && parseEuropePmc({ resultList: { result: [{}] } }).length === 0)
  const epUrl = EUROPEPMC_URL('TITLE_ABS:"orexin"')
  check('Europe PMC URL 指向 ebi.ac.uk 的 REST 接口', epUrl.startsWith('https://www.ebi.ac.uk/europepmc/webservices/rest/search?query='))
  check('Europe PMC URL 可带排序（标题那趟按被引倒序），默认不变', EUROPEPMC_URL('TITLE:orexin*', 'CITED desc').includes('&sort=CITED%20desc') && !EUROPEPMC_URL('TITLE:orexin*').includes('sort='))
  // 0.37.99：三个词的短问句只中 1 个（1/3）不算对题——「熬夜后为什么更精神」原来只凭 energetic 就收了青蛙后腿肌肉论文。
  {
    const ENERGY_Q = 'Why do I feel more energetic after staying up late?'
    check('三个词的短问句：只中 1 个不算对题', researchMatches(ENERGY_Q, [{ source: 'europepmc', title: 'Development of contractile and energetic capacity in anuran hindlimb muscle during metamorphosis' }]) === false, JSON.stringify(bestResultCoverage(ENERGY_Q, [{ source: 'europepmc', title: 'Development of contractile and energetic capacity in anuran hindlimb muscle during metamorphosis' }])))
    check('三个词的短问句：中 2 个（staying + late）仍算对题', researchMatches(ENERGY_Q, [{ source: 'europepmc', title: 'Losing sleep by staying up late leads adolescents to consume more carbohydrates' }]) === true)
    check('两个词的短问句不受影响（猫爱睡觉：cats sleep 全中）', researchMatches('Why do cats love to sleep?', [{ source: 'europepmc', title: 'Sleep in domestic cats' }]) === true)
  }
  const ep1 = await searchEuropePmc(EN, { fetchImpl: async () => new Response(JSON.stringify(EPMC), { status: 200 }) })
  check('searchEuropePmc：拿到 2 篇、engine=europepmc、searchedAs 记关键词', ep1.ok === true && ep1.results.length === 2 && ep1.engine === 'europepmc' && ep1.engineLabel === 'Europe PMC 论文库' && ep1.searchedAs === 'orexin sleep deprivation food intake', JSON.stringify({ ok: ep1.ok, err: ep1.error, engine: ep1.engine }).slice(0, 160))
  // 0.37.98：第一趟只比标题。真实序（咖啡提神，OpenAlex 429 时）：只比标题回《Coffee consumption and alertness: a study among office workers in Jakarta.》，
  // 摘要兜底回的是《Academic performance…》《coffee white stem borer》这类靠摘要里 alert 凑出来的。旧断言不换语料就该换（旧测试只用同一份 EPMC 假数据，看不出来）。
  {
    const TITLE_HIT = { resultList: { result: [{ title: 'Coffee consumption and alertness: a study among office workers in Jakarta.', pubYear: '2024', id: '1', source: 'MED', abstractText: 'Coffee and alertness in office workers.' }] } }
    const EP_SLOW = { resultList: { result: [{ title: 'Coffee white stem borer management', pubYear: '2023', id: '2', source: 'MED', abstractText: 'alert coffee sleep' }] } }
    const q = 'Why does coffee make you feel more alert?'
    let n = 0
    const epTitle = await searchEuropePmc(q, { fetchImpl: async (url) => { n++; return new Response(JSON.stringify(n === 1 ? TITLE_HIT : EP_SLOW), { status: 200 }) } })
    check('searchEuropePmc：标题那趟就命中，不再往下查（只查了 1 次）', epTitle.ok === true && n === 1 && epTitle.results[0].title.startsWith('Coffee consumption and alertness'), String(n))
  check('searchEuropePmc：标题那趟按被引倒序（tried 记着 sort），兜底那趟不带 sort', epTitle.tried[0].sort === 'CITED desc' && ep1.tried[0].sort === 'CITED desc', JSON.stringify(epTitle.tried.map((t) => t.sort || '-')))
    const epTitleMiss = await searchEuropePmc(q, { fetchImpl: async (url) => new Response(JSON.stringify(String(url).includes('TITLE%3A') || decodeURIComponent(String(url)).includes('TITLE:') ? { hitCount: 0, resultList: { result: [] } } : EP_SLOW), { status: 200 }) })
    check('searchEuropePmc：标题没中 → 退回 TITLE_ABS 兜底', epTitleMiss.ok === true && epTitleMiss.results[0].title.includes('white stem borer'), epTitleMiss.error || '')
  }
  // 0.37.98：先只比标题（TITLE:orexin* AND TITLE:sleep* …）→ 没中再 TITLE_ABS 全词 → 还没中再减半
  const epUrls = []
  const ep2 = await searchEuropePmc(EN, { fetchImpl: async (url) => { epUrls.push(String(url)); return epUrls.length <= 2 ? new Response(JSON.stringify({ hitCount: 0, resultList: { result: [] } }), { status: 200 }) : new Response(JSON.stringify(EPMC), { status: 200 }) } })
  check('searchEuropePmc：先比标题、再 TITLE_ABS；都没结果就减半', ep2.ok === true && epUrls.length === 3 && decodeURIComponent(epUrls[0]).includes('TITLE:') && !decodeURIComponent(epUrls[0]).includes('TITLE_ABS') && decodeURIComponent(epUrls[1]).includes('TITLE_ABS') && decodeURIComponent(epUrls[2]).split('TITLE_ABS').length < decodeURIComponent(epUrls[1]).split('TITLE_ABS').length, String(epUrls.length))
  check('searchEuropePmc：HTTP 500 → ok=false 带 500', (await searchEuropePmc(EN, { fetchImpl: async () => new Response('bad', { status: 500 }) })).error.includes('500'))
  // researchDeep：OpenAlex 429 → Europe PMC 救场，对题的留下
  const oaDownEpUp = async (url) => {
    const u = String(url)
    if (u.includes('bing.com') || u.includes('so.com')) return new Response(SLEEP_JUNK2, { status: 200 })
    if (u.includes('mymemory')) return new Response(JSON.stringify({ responseStatus: 200, responseData: { translatedText: EN } }), { status: 200 })
    if (u.includes('openalex.org')) return new Response('rate limited', { status: 429 })
    if (u.includes('ebi.ac.uk/europepmc')) return new Response(JSON.stringify(EPMC), { status: 200 })
    return new Response('{}', { status: 200 })
  }
  const epDeep = await researchDeep('睡眠剥夺后下丘脑食欲素神经元被激活，会不会导致进食量增加？', { fetchImpl: oaDownEpUp })
  check('researchDeep：OpenAlex 429 → 换 Europe PMC，ok=true、engine=europepmc', epDeep.ok === true && epDeep.engine === 'europepmc' && epDeep.results.length === 2 && epDeep.results.every((r) => r.source === 'europepmc'), JSON.stringify({ ok: epDeep.ok, engine: epDeep.engine, err: epDeep.error }).slice(0, 200))
  check('researchDeep：Europe PMC 这篇也记着英文问句，并按它判对题', epDeep.matchQuery === EN && epDeep.literature === true && researchMatches(EN, epDeep.results) === true)
  const epText = renderResearch(epDeep)
  check('给模型看的文字：写明是 Europe PMC 论文库（不冒充 OpenAlex）', epText.includes('论文库（Europe PMC）') && !epText.includes('论文库（OpenAlex）'), epText.slice(0, 160))
  check('给模型看的文字：Europe PMC 也带年份/被引/DOI', epText.includes('2010 年') && epText.includes('被引用 67 次') && epText.includes('DOI 10.1152/ajpendo.00660.2009'))
  // OpenAlex 回了一堆不对题的 → 也换 Europe PMC
  const oaOffEpUp = async (url) => {
    const u = String(url)
    if (u.includes('openalex.org')) return new Response(JSON.stringify({ results: [{ title: 'A history of the Roman Empire', publication_year: 1999 }] }), { status: 200 })
    return oaDownEpUp(url)
  }
  const epDeep2 = await researchDeep('睡眠剥夺后下丘脑食欲素神经元被激活，会不会导致进食量增加？', { fetchImpl: oaOffEpUp })
  check('researchDeep：OpenAlex 结果不对题 → 换 Europe PMC 拿到对题的', epDeep2.ok === true && epDeep2.engine === 'europepmc' && epDeep2.results.every((r) => r.source === 'europepmc'), JSON.stringify({ ok: epDeep2.ok, engine: epDeep2.engine, err: epDeep2.error }).slice(0, 200))
  // 两个论文库都挂 → 错误里两个原因都在
  const bothDown = async (url) => {
    const u = String(url)
    if (u.includes('openalex.org')) return new Response('bad', { status: 429 })
    if (u.includes('ebi.ac.uk/europepmc')) return new Response('bad', { status: 503 })
    return deadFetch(url)
  }
  const bothDead = await researchDeep('睡眠剥夺后下丘脑食欲素神经元被激活，会不会导致进食量增加？', { fetchImpl: bothDown })
  check('researchDeep：OpenAlex + Europe PMC 都挂 → ok=false，错误里两个原因都在', bothDead.ok === false && bothDead.results.length === 0 && /OpenAlex HTTP 429/.test(bothDead.error) && /Europe PMC HTTP 503/.test(bothDead.error), bothDead.error)
  const clientSrc = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  check('设置页把 Europe PMC 的结果也算「论文」', clientSrc.includes("x.source === 'openalex' || x.source === 'europepmc'"))

  // —— Crossref：OpenAlex 429 + Europe PMC 全词 AND 回杂的，第三张网 ——
  // 0.37.93 真机 03:51：那条食欲素问句，OpenAlex 429，Europe PMC 的 TITLE_ABS 查询把「restriction/continuous」削掉后
  // 只剩 orexin+sleep，回来的是热量限制/百香醌/机器人平台。Crossref 按整句相关度排序，2008 年那篇排第一。
  const CROSSREF_OK = {
    message: { items: [
      { title: ['Neuropeptide‐Y and prepro‐orexin gene expression increases after continuous sleep deprivation but not sleep restriction in rats'], DOI: '10.1096/fasebj.22.1_supplement.1166.13', issued: { 'date-parts': [[2008, 3]] }, 'is-referenced-by-count': 3, type: 'journal-article', abstract: '<jats:p>Orexin neurons and sleep restriction in rats.</jats:p>' },
      { title: ['Review for "Predictions under sleep restriction"'], DOI: '10.1098/rsos.252345/v1/review2', issued: { 'date-parts': [[2026, 1, 11]] }, 'is-referenced-by-count': 0, type: 'peer-review' },
      { title: ['Figure 1—figure supplement 1. Sleep deprivation decreases spine density'], DOI: '10.7554/x', issued: { 'date-parts': [[2020]] }, 'is-referenced-by-count': 0, type: 'component' },
      { title: ['The Functional Impact of Sleep Deprivation, Sleep Restriction, and Sleep Fragmentation'], DOI: '10.1007/978-1-4614-9087-6_2', issued: { 'date-parts': [[2013, 10, 12]] }, 'is-referenced-by-count': 22, type: 'book-chapter' },
      { title: ['Some dataset about mice'], DOI: '10.5281/zenodo.1', issued: { 'date-parts': [[2024]] }, 'is-referenced-by-count': 0, type: 'dataset' },
    ] },
  }
  const crParsed = parseCrossref(CROSSREF_OK, 4)
  check('Crossref：只要论文类条目（peer-review / component / dataset 丢掉）', crParsed.length === 2 && crParsed[0].title.startsWith('Neuropeptide') && crParsed[1].title.startsWith('The Functional'), JSON.stringify(crParsed.map((x) => x.title.slice(0, 30))))
  check('Crossref：标题/年份/DOI/被引 都进来了', crParsed[0].year === 2008 && crParsed[0].doi === '10.1096/fasebj.22.1_supplement.1166.13' && crParsed[0].citedBy === 3 && crParsed[0].url === 'https://doi.org/10.1096/fasebj.22.1_supplement.1166.13' && crParsed[0].hasAbstract === true && crParsed[1].year === 2013, JSON.stringify(crParsed[0]).slice(0, 260))
  check('Crossref：摘要去掉 jats 标签、括注里带年份和 DOI', crParsed[0].snippet.includes('Orexin neurons and sleep restriction in rats.') && !crParsed[0].snippet.includes('<jats') && crParsed[0].snippet.includes('2008 年') && crParsed[0].snippet.includes('DOI'), crParsed[0].snippet.slice(0, 160))
  check('Crossref：垃圾输入不炸', parseCrossref(null).length === 0 && parseCrossref({}).length === 0 && parseCrossref({ message: { items: [null, {}] } }).length === 0)
  check('Crossref URL 指向 api.crossref.org', CROSSREF_URL('orexin sleep').startsWith('https://api.crossref.org/works?query.bibliographic='))
  const cr1 = await searchCrossref(EN, { fetchImpl: async () => new Response(JSON.stringify(CROSSREF_OK), { status: 200 }) })
  check('searchCrossref：ok、engine=crossref、标签=Crossref 论文库', cr1.ok === true && cr1.engine === 'crossref' && cr1.engineLabel === 'Crossref 论文库' && cr1.results.length === 2 && cr1.tried[0].count === 2, JSON.stringify(cr1).slice(0, 200))
  check('searchCrossref：没条目 → ok=false；HTTP 500 带 500；抛错不炸', (await searchCrossref(EN, { fetchImpl: async () => new Response('{"message":{"items":[]}}', { status: 200 }) })).ok === false && (await searchCrossref(EN, { fetchImpl: async () => new Response('bad', { status: 500 }) })).error.includes('500') && (await searchCrossref(EN, { fetchImpl: async () => { throw new Error('fetch failed') } })).ok === false)

  // 0.37.94：整句 bibliographic 会被 healthy humans / does ... increase 带偏（实测食欲那道回 NK 细胞、医疗差错），
  // 再加一趟按 literatureKeywords 挑的实词查标题；两趟按同一把尺（单篇最高覆盖率）选胜者。
  {
    const APPETITE_Q = 'Does sleep deprivation increase appetite in healthy humans?'
    const crJunk = { message: { items: [
      { title: ['Total Sleep Deprivation Induces an Acute and Transient Increase in NK Cell Activity'], DOI: '10.1/nk', issued: { 'date-parts': [[2001]] }, 'is-referenced-by-count': 5, type: 'journal-article' },
      { title: ['Does Sleep Deprivation Increase Medical Errors?'], DOI: '10.1/err', issued: { 'date-parts': [[2003]] }, 'is-referenced-by-count': 9, type: 'journal-article' },
    ] } }
    const crTitle = { message: { items: [
      { title: ['Sleep Deprivation and Central Appetite Regulation'], DOI: '10.1/app', issued: { 'date-parts': [[2022]] }, 'is-referenced-by-count': 12, type: 'journal-article' },
      { title: ['Slimming Slumber? How Sleep Deprivation Manipulates Appetite and Weight'], DOI: '10.1/slim', issued: { 'date-parts': [[2010]] }, 'is-referenced-by-count': 40, type: 'journal-article' },
    ] } }
    const crUrls = []
    const twoCr = await searchCrossref(APPETITE_Q, { fetchImpl: async (url) => { crUrls.push(String(url)); return new Response(JSON.stringify(String(url).includes('query.title=') ? crTitle : crJunk), { status: 200 }) } })
    check('Crossref 两趟：整句那趟回 NK 细胞/医疗差错，按标题那趟回真对题的两篇 → 选标题那趟', twoCr.ok === true && crUrls.length === 2 && crUrls[1].includes('query.title=sleep%20deprivation%20appetite%20healthy') && twoCr.results[0].title === 'Sleep Deprivation and Central Appetite Regulation' && twoCr.searchedAs === 'sleep deprivation appetite healthy' && twoCr.keywordSearch === true, JSON.stringify({ urls: crUrls.map((u) => u.slice(0, 110)), titles: twoCr.results.map((r) => r.title.slice(0, 40)), searchedAs: twoCr.searchedAs }))
    check('Crossref 两趟：tried 记着两趟各回了多少', twoCr.tried.length === 2 && twoCr.tried[0].via === 'bibliographic' && twoCr.tried[0].ok === true && twoCr.tried[1].via === 'title' && twoCr.tried[1].ok === true && twoCr.tried[1].keyword === 'sleep deprivation appetite healthy', JSON.stringify(twoCr.tried))
    // 整句那趟已经对题、比标题那趟好 → 选整句，不记 searchedAs
    const betterWhole = await searchCrossref(APPETITE_Q, { fetchImpl: async (url) => new Response(JSON.stringify(String(url).includes('query.title=') ? crTitle : { message: { items: [{ title: ['Sleep deprivation increases appetite in healthy humans'], DOI: '10.1/whole', issued: { 'date-parts': [[2019]] }, 'is-referenced-by-count': 3, type: 'journal-article' }] } }), { status: 200 }) })
    check('Crossref 两趟：整句那趟更好就用整句，不记 searchedAs', betterWhole.results[0].title === 'Sleep deprivation increases appetite in healthy humans' && !betterWhole.searchedAs && !betterWhole.keywordSearch, JSON.stringify({ titles: betterWhole.results.map((r) => r.title), searchedAs: betterWhole.searchedAs }))
    // 整句那趟 500、标题那趟成功 → 仍能拿到对题结果
    const oneDown = await searchCrossref(APPETITE_Q, { fetchImpl: async (url) => String(url).includes('query.title=') ? new Response(JSON.stringify(crTitle), { status: 200 }) : new Response('bad', { status: 503 }) })
    check('Crossref 两趟：整句那趟挂了、标题那趟成功 → 照样 ok，tried 里整句那条带 503', oneDown.ok === true && oneDown.results[0].title === 'Sleep Deprivation and Central Appetite Regulation' && oneDown.tried[0].ok === false && /503/.test(oneDown.tried[0].error || ''), JSON.stringify(oneDown.tried))
    check('Crossref：问句里没有可当关键词的实词（全是泛词）→ 只跑整句那趟', (await searchCrossref('What affects what?', { fetchImpl: async () => new Response(JSON.stringify(crJunk), { status: 200 }) })).tried.length === 1)
    check('Crossref 标题查询 URL 用 query.title 且编码关键词', CROSSREF_TITLE_URL('sleep deprivation appetite').startsWith('https://api.crossref.org/works?query.title=sleep%20deprivation%20appetite'))
  }

  // 三张网：OpenAlex 429 → Europe PMC 回的是不对题的 → Crossref 那篇真对题的接住
  const TR_EN2 = 'Is the activation of orexin neurons caused by sleep restriction or by continuous deprivation? What are the differences in the animals and durations used in the two experimental designs?'
  const crFallback = async (url) => {
    const u = String(url)
    if (u.includes('bing.com') || u.includes('so.com')) return new Response(SLEEP_JUNK2, { status: 200 })
    if (u.includes('mymemory')) return new Response(JSON.stringify({ responseStatus: 200, responseData: { translatedText: TR_EN2 } }), { status: 200 })
    if (u.includes('openalex.org')) return new Response('rate limited', { status: 429 })
    if (u.includes('ebi.ac.uk/europepmc')) return new Response(JSON.stringify({ hitCount: 4, resultList: { result: [{ title: 'Caloric Restriction, the Menstrual Cycle, and Sleep in Women Without Obesity.', pubYear: '2025', id: '1', source: 'MED' }] } }), { status: 200 })
    if (u.includes('api.crossref.org')) return new Response(JSON.stringify(CROSSREF_OK), { status: 200 })
    return new Response('{}', { status: 200 })
  }
  const crDeep = await researchDeep('食欲素神经元激活到底是睡眠限制引起的还是连续剥夺引起的？', { fetchImpl: crFallback })
  check('researchDeep：OpenAlex 429、Europe PMC 不对题 → Crossref 救场，engine=crossref', crDeep.ok === true && crDeep.engine === 'crossref' && crDeep.results.every((r) => r.source === 'crossref') && crDeep.results[0].title.startsWith('Neuropeptide'), JSON.stringify({ ok: crDeep.ok, engine: crDeep.engine, err: crDeep.error }).slice(0, 200))
  check('researchDeep：Crossref 也记着英文问句并按它判对题', crDeep.matchQuery === TR_EN2 && researchMatches(TR_EN2, crDeep.results) === true)
  const crText = renderResearch(crDeep)
  check('给模型看的文字：写明是 Crossref 论文库（不冒充 OpenAlex / Europe PMC）', crText.includes('论文库（Crossref）') && !crText.includes('论文库（OpenAlex）') && !crText.includes('论文库（Europe PMC）'), crText.slice(0, 200))
  check('设置页把 Crossref 的内容也算「论文」', clientSrc.includes("x.source === 'openalex' || x.source === 'europepmc' || x.source === 'crossref'"))
  // 三张网全挂 → 错误里三个原因都在
  const allDown = async (url) => {
    const u = String(url)
    if (u.includes('api.crossref.org')) return new Response('bad', { status: 503 })
    if (u.includes('ebi.ac.uk/europepmc')) return new Response(JSON.stringify({ hitCount: 4, resultList: { result: [{ title: 'Caloric Restriction, the Menstrual Cycle, and Sleep in Women Without Obesity.', pubYear: '2025', id: '1', source: 'MED' }] } }), { status: 200 })
    return crFallback(url)
  }
  const threeDead = await researchDeep('食欲素神经元激活到底是睡眠限制引起的还是连续剥夺引起的？', { fetchImpl: allDown })
  check('researchDeep：三张论文网都挂 → 错误里 Crossref 的原因也在，不编论文', threeDead.ok === false && threeDead.results.length === 0 && /Crossref HTTP 503/.test(threeDead.error), threeDead.error)
  // Crossref 结果不对题 → 也不收
  const crOff = async (url) => {
    const u = String(url)
    if (u.includes('api.crossref.org')) return new Response(JSON.stringify({ message: { items: [{ title: ['A history of the Roman Empire'], DOI: '10.1/x', issued: { 'date-parts': [[1999]] }, 'is-referenced-by-count': 0, type: 'journal-article' }] } }), { status: 200 })
    return crFallback(url)
  }
  const crOffDeep = await researchDeep('食欲素神经元激活到底是睡眠限制引起的还是连续剥夺引起的？', { fetchImpl: crOff })
  check('researchDeep：Crossref 回来的也不对题 → 照样 ok=false', crOffDeep.ok === false && crOffDeep.results.length === 0 && /Crossref/.test(crOffDeep.error), crOffDeep.error)

  // 0.37.75：对题得是「某一条」接得上，不是几篇各蹭一个词拼起来接得上
  check('单条最高覆盖率：取每条自己的，不合并', bestResultCoverage('alpha beta gamma delta', [{ title: 'alpha' }, { title: 'beta' }]).hit === 1 && bestResultCoverage('alpha beta gamma delta', [{ title: 'alpha' }, { title: 'beta' }]).total === 4)
  check('门槛是 0.3', RESEARCH_MATCH_MIN === 0.3)
  // 真机 2026-12-25：拿「激活是持续放电还是短暂脉冲」去查，Europe PMC 回来三篇毫不相干的（电鱼放电/脉搏血氧/地塞米松），拼起来 5/13 被判对题
  const FAKE_Q = 'Whether this "activation" is a continuous discharge or a brief pulse is unclear, otherwise it\'s hard to explain why there\'s no response to sleep deprivation.'
  const FAKE_RESULTS = [
    { title: 'Post-natal development of the electromotor system in a pulse gymnotid electric fish', snippet: 'generated by the coordinated activation of electric organs. such discharges are used for exploring and communicating in the dark.' },
    { title: 'Parental Perspectives on Continuous Pulse Oximetry Use in Bronchiolitis Hospitalizations', snippet: 'bedside continuous eeg (ceeg) and pulse oximetry in infants.' },
    { title: 'Early intrathecal dexamethasone (IT-Dexa) associated with faster recovery', snippet: 'a brief course of dexamethasone.' },
  ]
  const fakeBest = bestResultCoverage(FAKE_Q, FAKE_RESULTS)
  check('回归：三篇各蹭一两个词、单篇最高 2/12 → 不算对题', fakeBest.hit === 2 && fakeBest.total === 12 && researchMatches(FAKE_Q, FAKE_RESULTS) === false, JSON.stringify(fakeBest))
  check('回归：其中一篇单独说不通、但确实沾题（拿真机那次搜对的 orexin 论文）', researchMatches(EN, [{ title: 'Orexin activation precedes increased NPY expression, hyperphagia, and metabolic changes in response to sleep deprivation', snippet: 'Orexin neurons and food intake after sleep deprivation in hypothalamic tissue.' }]) === true)
  check('回归：真机的正确结果（5/10 起）仍然对题', researchMatches(EN, [{ title: 'Sleep deprivation engages the orexin/hypocretin system to regulate food reward seeking', snippet: 'orexin neurons food intake sleep deprivation' }]) === true)
  check('回归：鲸鱼唱歌那类短问句（1/2）仍算对题', researchMatches('Why do whales sing?', [{ title: 'Humpback whale song complexity', snippet: 'whale song sing' }]) === true)
  // 短中文：只有一半词命中仍过线
  check('回归：中文短问句命中一半仍对题', researchMatches('食欲素 睡眠剥夺', [{ title: '食欲素与睡眠剥夺' }]) === true)
  // 边界：3/10 过线，2/10 不过
  check('边界：3/10 过线', researchMatches('alpha beta gamma delta epsilon zeta eta theta iota kappa', [{ title: 'alpha beta gamma' }]) === true)
  check('边界：2/10 不过线', researchMatches('planet river cloud forest mountain candle window silver copper glass', [{ title: 'planet river' }]) === false)
  // 0.37.77：真机 06:36 的欧洲 PMC 猪饲料论文——What is the mechanism behind the differences between A and B?
  // mechanism/behind 是提问框，被算成实词后它单靠 mechanism+behind+orexin 三个词就过了 0.25。
  const ASK_Q = 'What is the mechanism behind the differences in orexin neuron activation between sleep restriction and continuous sleep deprivation?'
  const PIG = { title: 'Supplementation with Fermented Feedstuff Enhances Orexin Expression and Secretion Associated with Increased Feed Intake and Weight Gain in Weaned Pigs', snippet: 'fermented feedstuff orexin expression pigs.' }
  check('回归：猪饲料论文（只中 orexin 一个实词）不算对题', bestResultCoverage(ASK_Q, [PIG]).hit === 1 && researchMatches(ASK_Q, [PIG]) === false, JSON.stringify(bestResultCoverage(ASK_Q, [PIG])))
  check('提问框不是实词（mechanism/behind/differences/between 不进实词表）', queryCoverage('What is the mechanism behind the differences in orexin?', [{ title: 'orexin' }]).total === 1 && queryCoverage('What is the mechanism behind the differences in orexin?', [{ title: 'orexin' }]).ratio === 1)
  check('同一问句真讲食欲素神经元的论文仍然对题', researchMatches(ASK_Q, [{ title: 'Orexin neuron activation during sleep restriction and continuous sleep deprivation', snippet: 'orexin neuron activation sleep deprivation' }]) === true)
  check('提问框词不算实词：整句只剩 mechanism/orexin 两个内容词', queryCoverage('What is the mechanism behind the differences between sleep and orexin?', [{ title: 'x' }]).total === 2)
  // 0.37.92：研究套话（activation/increased/role/caused/differences/durations/design…）不当实词、不进分母。
  // 真机 03:14 翻出来的英文问句 14 个词里 5 个是套话，三篇真讲 orexin 睡眠剥夺的论文只中 3~4 个（0.21~0.29）被判不对题。
  {
    const TR_EN = 'Is the activation of orexin neurons caused by sleep restriction or by continuous deprivation? What are the differences in the animals and durations used in the two experimental designs?'
    check('研究套话不进分母：译出来的问句从 14 个词缩到 8 个', queryCoverage(TR_EN, [{ title: 'x' }]).total === 8, JSON.stringify(queryCoverage(TR_EN, [{ title: 'x' }])))
    check('真讲 orexin 睡眠剥夺的三篇论文现在过线（0.375）', researchMatches(TR_EN, [{ source: 'europepmc', title: 'Acute Sleep Deprivation in Adolescence Produces Transcriptional Changes in the Orexin System' }]) === true && researchMatches(TR_EN, [{ source: 'europepmc', title: 'Sleep deprivation engages the orexin/hypocretin system to regulate food reward seeking' }]) === true && researchMatches(TR_EN, [{ source: 'europepmc', title: 'Orexin activation precedes increased NPY expression, hyperphagia, and metabolic changes in response to sleep deprivation' }]) === true, JSON.stringify(bestResultCoverage(TR_EN, [{ source: 'europepmc', title: 'Sleep deprivation engages the orexin/hypocretin system to regulate food reward seeking' }])))
    check('杂论文仍不过（0.25）：热量限制/月经、百里醌、机器人平台', researchMatches(TR_EN, [{ source: 'europepmc', title: 'Caloric Restriction, the Menstrual Cycle, and Sleep in Women Without Obesity.' }]) === false && researchMatches(TR_EN, [{ source: 'europepmc', title: 'Role of Thymoquinone on sleep restriction and its mitigating effect on leptin-mediated signaling pathway in rat' }]) === false && researchMatches(TR_EN, [{ source: 'europepmc', title: 'A vision-based automated robotic platform for closed-loop sleep deprivation in mice' }]) === false)
    // 但分母缩了，只中 orexin+sleep 两个词的药物论文会到 0.333——词表 ≥6 个时还必须至少中 3 个
    check('词表 ≥6 个时至少中 3 个：orexin 受体药（只中 orexin+sleep）不过', bestResultCoverage(ASK_Q, [{ source: 'europepmc', title: 'Orexin receptor antagonists for sleep disturbance in attention-deficit/hyperactivity disorder' }]).hit === 2 && researchMatches(ASK_Q, [{ source: 'europepmc', title: 'Orexin receptor antagonists for sleep disturbance in attention-deficit/hyperactivity disorder' }]) === false, JSON.stringify(bestResultCoverage(ASK_Q, [{ source: 'europepmc', title: 'Orexin receptor antagonists for sleep disturbance in attention-deficit/hyperactivity disorder' }])))
    check('词表 ≥6 个时至少中 3 个：真讲 orexin 神经元的仍过', researchMatches(ASK_Q, [{ source: 'europepmc', title: 'Orexin neuron activation during sleep restriction and continuous sleep deprivation' }]) === true && researchMatches(ASK_Q, [{ title: 'Orexin neuron activation during sleep restriction and continuous sleep deprivation', snippet: 'orexin neuron activation sleep deprivation' }]) === true)
    check('词表 <6 个的短问句不受最少 3 命中影响', researchMatches('Why do people experience déjà vu?', [{ source: 'openalex', title: 'The neuroscience of deja vu' }]) === true && researchMatches('What causes inflation?', [{ source: 'openalex', title: 'Causes of inflation in the euro area' }]) === true && researchMatches('Why do whales sing?', [{ title: 'Humpback whale song complexity', snippet: 'whale song sing' }]) === true)
  }
}

console.log('')
console.log('=== 5b. 口语问句在论文库里换成书面说法（0.37.103） ===')
{
  // 真机 2026-12-27 17:xx 实测：口语译出来的 energetic / staying up late / get older 打到论文库上，
  // Europe PMC 只回青蛙肌肉或睡眠呼吸暂停/老年谵妄，Crossref 只回 Plutarch、Walking Dead。
  // 把三类口语改写成论文用词：energetic → alert、staying up late → sleep deprivation、get older → with aging。
  check('改写：staying up late + energetic → sleep deprivation + alert', academicEnglish('Why do I feel more energetic after staying up late?') === 'Why do I feel more alert after sleep deprivation?', academicEnglish('Why do I feel more energetic after staying up late?'))
  check('改写：as they get older → with aging', academicEnglish('Why do people sleep less as they get older?') === 'Why do people sleep less with aging?', academicEnglish('Why do people sleep less as they get older?'))
  check('改写：as people age / growing older 同样变成 with aging', academicEnglish('Why do people sleep less as people age?').includes('with aging') && academicEnglish('Why do people sleep less when growing older?').includes('with aging'))
  check('不沾睡眠的不改（咖啡、变老这类不挨睡眠的话题原样不动）', academicEnglish('Why does coffee make me more alert?') === '' && academicEnglish('Why do people get older?') === '' && academicEnglish('Why do I feel more energetic after playing basketball?') === '')
  check('本来就书面的睡眠问句：不改、返回空串', academicEnglish('Does sleep deprivation increase appetite in healthy humans?') === '' && academicEnglish('Why do cats sleep?') === '' && academicEnglish('') === '' && academicEnglish(null) === '')
  check('改写不动名字里带 energetic 的别的词（energetics 不是 energetic）', academicEnglish('Why does sleep affect cellular energetics?') === '')
  // 0.37.107：谓语里的 stay up late 不能裸换成名词（「people stay up late」→「people sleep deprivation」不成句）
  check('改写：谓语 stay up late 变成 experience sleep deprivation，仍是句子', academicEnglish('Why do people stay up late and feel energized?') === 'Why do people experience sleep deprivation and feel alert?', academicEnglish('Why do people stay up late and feel energized?'))
  check('改写：stayed up late 变成 experienced sleep deprivation', academicEnglish('Why did I feel more energetic after I stayed up late?') === 'Why did I feel more alert after I experienced sleep deprivation?', academicEnglish('Why did I feel more energetic after I stayed up late?'))
  check('改写：动名词 staying up late / staying up all night 直接换名词', academicEnglish('Why does staying up late make you feel more energetic?') === 'Why does sleep deprivation make you feel more alert?' && academicEnglish('Why do I feel more energetic after staying up all night?') === 'Why do I feel more alert after sleep deprivation?')
  check('改写不再生出「people sleep deprivation」这种病句', !/people sleep deprivation/i.test(academicEnglish('Why do people stay up late and feel energized?')))
  // 0.37.107：all-nighter 也是口语，论文标题只写 sleep deprivation；但只换能换通顺的几种说法
  check('改写：after pulling an all-nighter → after sleep deprivation', academicEnglish('Why do I feel more alert after pulling an all-nighter?') === 'Why do I feel more alert after sleep deprivation?')
  check('改写：after an all-nighter → after sleep deprivation（不是 an sleep）', academicEnglish('Why do I feel more energetic after an all-nighter?') === 'Why do I feel more alert after sleep deprivation?', academicEnglish('Why do I feel more energetic after an all-nighter?'))
  check('改写：I pulled an all-nighter → I experienced sleep deprivation', academicEnglish('I pulled an all nighter and feel more energetic, why?') === 'I experienced sleep deprivation and feel more alert, why?', academicEnglish('I pulled an all nighter and feel more energetic, why?'))
  check('改写：复数主语的 all-nighters 不硬换（免得 sleep deprivation make 这种病句）', academicEnglish('Why do all-nighters make you feel energized?') === '')
  check('all-nighter 只在睡眠语境里换（打篮球通宵不算）', academicEnglish('Why do I feel more energetic after playing basketball all night?') === '' && academicEnglish('Why do I feel more alert after coffee?') === '')
  // researchDeep：译出来 → 改写 → 用新句查论文库 → matchQuery 记新句、translatedAs 仍记译文、rewrittenAs 另记
  const RW_EN = 'Why do I feel more energetic after staying up late?'
  const RW_NEW = 'Why do I feel more alert after sleep deprivation?'
  const rwUrls = []
  const rwFetch = async (url) => {
    const u = String(url)
    rwUrls.push(u)
    if (u.includes('bing.com') || u.includes('so.com')) return new Response(SLEEP_JUNK2, { status: 200 })
    if (u.includes('mymemory')) return new Response(JSON.stringify({ responseStatus: 200, responseData: { translatedText: RW_EN } }), { status: 200 })
    if (u.includes('openalex.org')) return new Response('bad', { status: 503 })
    if (u.includes('ebi.ac.uk/europepmc')) return new Response(JSON.stringify({ hitCount: 2, resultList: { result: [{ title: 'Neural basis of alertness and cognitive performance impairments during sleepiness. I. Effects of 24 h of sleep deprivation on daytime sleepiness, mood and performance', pubYear: '2000', id: '1' }] } }), { status: 200 })
    return new Response('{}', { status: 200 })
  }
  const rw = await researchDeep('为什么熬夜之后反而更精神？', { fetchImpl: rwFetch })
  check('researchDeep：改写后查 Europe PMC，用改写后的句子判定对题', rw.ok === true && rw.engine === 'europepmc' && rw.matchQuery === RW_NEW && rw.rewrittenAs === RW_NEW && rw.translatedAs === RW_EN, JSON.stringify({ ok: rw.ok, engine: rw.engine, matchQuery: rw.matchQuery, rewrittenAs: rw.rewrittenAs, translatedAs: rw.translatedAs }).slice(0, 300))
  check('researchDeep：Europe PMC 收到的是改写后的句子（不是 energetic / staying up late）', rwUrls.some((u) => u.includes('ebi.ac.uk') && u.includes('alert')) && !rwUrls.some((u) => u.includes('ebi.ac.uk') && u.includes('energetic')), rwUrls.filter((u) => u.includes('ebi.ac.uk')).map((u) => decodeURIComponent(u).slice(0, 200)).join(' | '))
  check('researchDeep：tried 里留着改写记录（自测/看状态能查到）', (rw.tried || []).some((t) => t.rewrittenAs === RW_NEW))
  check('renderResearch：写明论文库里换成了哪句话', renderResearch(rw).includes('论文库里换成了更书面的话') && renderResearch(rw).includes(RW_NEW), renderResearch(rw).slice(0, 240))
  check('index 接线：state.research 也记 rewrittenAs（设置页和以后排查用）', /rewrittenAs: res\.rewrittenAs/.test(src))
}

console.log('')
console.log('=== 6. index.js 接线 ===')
{
  check('import research', (src.includes("from './src/research.js'") || src.includes("loadSrc('research.js')")))
  check('好奇 → 调 researchDeep（先网页再论文库）', /intent\.drive === 'curiosity'/.test(src) && /researchDeep\(query/.test(src))
  check('先让模型挑具体问题', /buildQuestionPrompt\(/.test(src) && /cleanQuestion\(picked\)/.test(src))
  check('查到的写进 state.research', /stateStore\.value\.research = research/.test(src))
  check('查询结果给「自己想」的提示词', /buildResearchPrompt\(intent/.test(src))
  check('查不到也记下来（不编）', /没想出具体要查什么/.test(src))
  check('state.research 带 relevant（搜到网页 ≠ 对题；论文按英文问句判）', /relevant: !!res\.ok && researchMatches\(matchQuery, res\.results \?\? \[\]\)/.test(src) && /const matchQuery = res\.matchQuery \|\| query/.test(src))
  check('state.research 记下用了哪个引擎/试过哪些', /engine: res\.engine/.test(src) && /tried: res\.tried/.test(src))
  check('/state 暴露 research', /research: stateStore\.value\.research \?\? null/.test(src))
}

console.log('')
console.log('=== 6b. 重载后真的跑的是新代码：构建号 + 旧实例子节拍退场 ===')
{
  // 真机 2026-12-27：06:58 重载后 state.runtime.loadedVersion 已是 0.37.99，07:08 那次查询的 Europe PMC
  // 关键词却是 0.37.83 的旧词表，tried 里也没有 0.37.98 才加的 Crossref。版本号证明不了哪份代码在跑。
  check('research.js 导出构建号 RESEARCH_BUILD', /export const RESEARCH_BUILD = '[^']+'/.test(researchSrc))
  check('index.js 从 research.js 取 RESEARCH_BUILD', /nextStepHint, RESEARCH_BUILD,?\s*\} = await loadSrc\('research\.js'\)/.test(src) || /RESEARCH_BUILD\s*\}\s*=\s*await loadSrc\('research\.js'\)/.test(src))
  check('runtime 里记 researchBuild（不是只记 loadedVersion）', /runtime = \{[^}]*researchBuild: RESEARCH_BUILD/.test(src))
  // 0.37.102 现场：只改 src/、不动 index.js，DSH 重载只重跑缓存的模块顶层（loadSrc 早成旧值）。
  // index.js 里的 build 每次必须跟着动，才能证明这次加载的是新 index.js。0.37.108 的 build 是 b8，0.37.111 是 b9，0.37.112 是 b10，0.37.113 是 b11，0.37.114 是 b12，0.37.115 是 b13，0.37.116 是 b14，0.37.119 是 b14（纯 client），0.37.120 是 b15，0.37.121 是 b16，0.37.122 是 b17，0.37.124 是 b18，0.37.125 是 b19。
  check('runtime 带 build 构建号（改 src 必须同时动 index.js 的 build）', /runtime = \{[^}]*build: 'b\d+'/.test(src) && /runtime = \{[^}]*build: 'b19'/.test(src))
  check('state.research 也记 researchBuild', /research = \{[^}]*researchBuild: RESEARCH_BUILD/.test(src))
  // 每个实例一个令牌；旧实例的 autonomy / maintain 节拍醒来发现令牌换了就退场，不再拿旧 stateStore 写文件。
  check('apply 里每实例一个令牌', /const INSTANCE = randomUUID\(\)/.test(src) && /globalThis\.__dshWhaleActiveInstance = INSTANCE/.test(src))
  check('isCurrentInstance：比对自己是不是最新实例', /const isCurrentInstance = \(\) => globalThis\.__dshWhaleActiveInstance === INSTANCE/.test(src))
  check('autonomy 节拍先验令牌、旧的清掉自己', /if \(!isCurrentInstance\(\)\) \{ clearInterval\(autonomyTimer\); return \}/.test(src))
  check('maintain 节拍先验令牌、旧的清掉自己', /if \(!isCurrentInstance\(\)\) \{ clearInterval\(maintainTimer\); return \}/.test(src))
  check('兜底：宿主清不掉旧节拍时，最新实例已经在跑', /globalThis\.__dshWhaleActiveInstance = INSTANCE/.test(src) && src.indexOf('globalThis.__dshWhaleActiveInstance = INSTANCE') < src.indexOf('const autonomyTimer = setInterval'))
}

console.log('')
console.log('=== 7. 线索下一步：别每次拿标题原样重搜 ===')
{
  // 真机 07:26 那条开着的线索：最后一步（06:36）她自己写的下一步
  const REAL_0636 = '搜到的这几篇其实没直接回答我——发酵饲料、发作性睡病、激素影响，都是周边，核心那个“限制 vs 连续剥夺”的差异没讲到。我自己猜：限制是每天睡一点，食欲素神经元还来得及恢复；连续剥夺是累积压着不放，可能是激活过头或者反而被耗竭，方向不一样。下一步得去找急性 vs 慢性的对照实验，光靠这些边角料凑不出来。'
  check('真机 06:36 那句：下一步得去找急性 vs 慢性的对照实验', nextStepHint(REAL_0636) === '急性 vs 慢性的对照实验', nextStepHint(REAL_0636))
  const REAL_0536 = '翻了一圈，查到的都是睡眠剥夺影响代谢、肠道菌群、昼夜节律那些，没一篇正面讲食欲素神经元在"限制"和"连续剥夺"两种模式下激活到底差在哪。下一步得直接找 orexin/hypocretin 加上 sleep restriction 的关键词，别再从代谢绕了。'
  check('真机 05:36 那句：orexin/hypocretin 加上 sleep restriction 的关键词', (() => { const h = nextStepHint(REAL_0536); return h.startsWith('orexin/hypocretin') && !h.includes('别再从代谢') })(), nextStepHint(REAL_0536))
  check('引号里的检索词：「睡眠剥夺 进食 小鼠」', nextStepHint('下次换个说法搜「睡眠剥夺 进食 小鼠」，别再从「睡眠」这个词开始，太泛了。') === '睡眠剥夺 进食 小鼠')
  check('「下回别在网页里绕了，直接翻动物实验测下丘脑食欲素的论文」', nextStepHint('下回别在网页里绕了，直接翻动物实验测下丘脑食欲素的论文，或者睡眠剥夺和进食量的对照研究——困') === '动物实验测下丘脑食欲素的论文', nextStepHint('下回别在网页里绕了，直接翻动物实验测下丘脑食欲素的论文，或者睡眠剥夺和进食量的对照研究——困'))
  check('「别再搜这些了，直接去翻动物实验里测下丘脑食欲素的论文」', nextStepHint('下一步别再搜这些了，直接去翻动物实验里测下丘脑食欲素的论文，或者睡眠剥夺加进食量的对照研究。') === '动物实验里测下丘脑食欲素的论文', nextStepHint('下一步别再搜这些了，直接去翻动物实验里测下丘脑食欲素的论文，或者睡眠剥夺加进食量的对照研究。'))
  check('「盯住 orexin 和进食量那条线」不把后半句算进检索词', nextStepHint('下一步得盯住orexin和进食量那条线，把湘雅那篇原文翻出来看它到底说的哪个激素。') === 'orexin和进食量那条线', nextStepHint('下一步得盯住orexin和进食量那条线，把湘雅那篇原文翻出来看它到底说的哪个激素。'))
  check('「下一步想弄明白的是：…」不是检索词 → 空（宁可不拼）', nextStepHint('下一步想弄明白的是：这个"激活"到底是持续放电还是短暂脉冲，不然说不清为什么限制睡眠就没反应。') === '')
  check('「下一步就盯着那篇2010的全文找」只指代 → 空', nextStepHint('下一步就盯着那篇2010的全文找。') === '')
  check('「下回直接翻原文」只指代 → 空', nextStepHint('下回直接翻原文，那两篇睡眠剥夺加进食量对照、测下丘脑食欲素的动物实验，我记着呢。') === '')
  check('没有下一步的话 → 空', nextStepHint('这回总算搜对了——食欲素激活确实在NPY升高和暴食之前。') === '' && nextStepHint('') === '' && nextStepHint(null) === '')
  check('真机那一句拼在标题后：标题 + 急性 vs 慢性的对照实验', ('睡眠限制和连续睡眠剥夺对食欲素神经元激活的差异 是什么原理' + ' ' + nextStepHint(REAL_0636)).length <= 100)
  check('index 接线：线索上一步的下一步接在标题后（≤100）', src.includes('nextStepHint(String(prev.text))') && src.includes('if (hint) query = `${query} ${hint}`.slice(0, 100)') && /nextStepHint/.test(src))
  check('index 接线：只从 research/thought 步里摘（不把 stuck 里的原因当检索词）', /s\.kind === 'research' \|\| s\.kind === 'thought'/.test(src))
  // 0.37.79：07:36 她自己写了「直接找"睡眠剥夺 食欲素 代偿"这类中文关键词」，但那一步被记成 stuck，话只在小本子里
  check('index 接线：也从小本子最新那条 thought 里摘「下一步」，按时间取最新', src.includes("const lastThought = [...(stateStore.value.notebook ?? [])].reverse().find((n) => n && n.kind === 'thought'") && src.includes('nextStepHint(String(lastThought.text))') && src.includes('cands.sort((a, b) => b.at - a.at)') && src.includes('cands[0].hint'))
  check('小本子 07:36 那条 → 「睡眠剥夺 食欲素 代偿」', nextStepHint('那个食欲素的问题还是没头绪——记忆里翻到的只是日程标题，真正去搜又都不对题，说明我之前可能连关键词都找偏了。我猜差别大概在于"长期少睡"和"整夜不睡"对下丘脑的压力回馈不一样，但这只是我的猜想，没证据。下一步想换个查法：直接找"睡眠剥夺 食欲素 代偿"这类中文关键词，或者干脆先问问主人这题是从哪冒出来的。') === '睡眠剥夺 食欲素 代偿')
  check('小本子 06:36 那条 → 「急性 vs 慢性的对照实验」', nextStepHint(REAL_0636) === '急性 vs 慢性的对照实验')
  check('拼出来的检索词：标题 + 睡眠剥夺 食欲素 代偿（≤100）', ('睡眠限制和连续睡眠剥夺对食欲素神经元激活的差异 是什么原理' + ' ' + nextStepHint('下一步想换个查法：直接找"睡眠剥夺 食欲素 代偿"这类中文关键词')).length <= 100 && ('睡眠限制和连续睡眠剥夺对食欲素神经元激活的差异 是什么原理 ' + '睡眠剥夺 食欲素 代偿') === '睡眠限制和连续睡眠剥夺对食欲素神经元激活的差异 是什么原理 睡眠剥夺 食欲素 代偿')
  // 0.37.80：真机 08:37 那条「下一步想弄明白的是，…到底是「更激活」还是「激活不动了」」不是检索词，
  // 引号里是两个候选答案——0.37.79 的规则把「更激活」当检索目标拼到标题后（3 个字，还是引号里第一个）。
  check('「想弄明白是不是更激活还是激活不动了」不是检索词 → 空', nextStepHint('这个我还真没查到——论文库那几条跟食欲素神经元一点不沾，全是凑数的。我猜关键在「限制」和「连续剥夺」是不是同一个东西的两种强度，还是压根两套机制：一个靠代偿撑着，一个直接把神经元搞疲了。下一步想弄明白的是，食欲素神经元在连续剥夺下到底是「更激活」还是「激活不动了」——这两个说法方向相反，值得抠原文。') === '')
  check('「想弄明白」但有明确的「找个实验」仍能摘', nextStepHint('下一步我想专门找食欲素神经元放电频率和睡眠压力的对照实验，别再看这些外围的了。') === '食欲素神经元放电频率和睡眠压力的对照实验')
  check('「换个问法查，『orexin 睡眠剥夺 进食』」仍能摘', nextStepHint('下回从头再来一次，换个问法查，「orexin 睡眠剥夺 进食」这种词可能比中文标题管用。') === 'orexin 睡眠剥夺 进食')
  // 0.37.81：真机 09:37 的下一步「下一步得找那种同一批动物、急慢性对照的实验，不然都是各说各的」
  // 旧规则把顿号当分隔符，只摘到「那种同一批动物」；她 08:37 那句的顿号句也被截断。
  check('真机 09:37 那句：同一批动物、急慢性对照的实验（顿号两边是一个整体）', nextStepHint('嗯……查了一圈，最贴题的还是那篇2023年讲星形胶质细胞可塑性和抑制性传递的，但那是急性剥夺后的事，慢性限制到底怎么个不一样，我还没看明白。我猜急性是猛一下把食欲素神经元拉起来、慢性反而钝掉了，可这只是猜，没实锤。下一步得找那种同一批动物、急慢性对照的实验，不然都是各说各的。') === '同一批动物、急慢性对照的实验')
  check('顿号句不再截断：05:36「食欲素分泌的动物实验、睡眠剥夺加进食的对照研究」', nextStepHint('下回真别绕了，直接找食欲素分泌的动物实验、睡眠剥夺加进食的对照研究——这回我记死，绕一圈就骂人。') === '食欲素分泌的动物实验、睡眠剥夺加进食的对照研究')
  check('破折号后的解释部分不带走（——这回我记死）', !nextStepHint('下回真别绕了，直接找食欲素分泌的动物实验、睡眠剥夺加进食的对照研究——这回我记死，绕一圈就骂人。').includes('记死'))
  check('02:35 那种「同一批动物、急慢性对照的实验」+「那种」去掉', nextStepHint('下一步得找那种同一批动物、急慢性对照的实验，不然都是各说各的。') === '同一批动物、急慢性对照的实验')
  check('顿号不截断后仍不误伤「第一、第二」以外的样本：16 条真机样本逐条核过', nextStepHint('下一步得找真正的神经科学文献，别在百科里绕了。') === '真正的神经科学文献' && nextStepHint('下回直接去找测下丘脑食欲素分泌的动物实验，或者睡眠剥夺加进食量的对照研究。') === '测下丘脑食欲素分泌的动物实验')
  // 0.37.83：真机 13:37 那条「下一步我想去查原始论文里的方法部分」被摘成「原始论文里的方法部分」——
  // 指代说法不是检索词；拼到标题后就成了「…动物和时长有什么差别 原始论文里的方法部分」。
  check('真机 13:37：「原始论文里的方法部分」是指代不是检索词 → 空', nextStepHint('这次的搜索算是白搜了——四篇里一个关键实词都没对上，食欲素神经元到底是被“睡眠限制”激活还是被“连续剥夺”激活，还是没答案。不过第4篇那个闭环自动剥夺小鼠的平台倒有点意思，说不定能看出这类实验到底怎么区分两种设计。下一步我想去查原始论文里的方法部分，看它用的动物品系和剥夺时长，说不定能摸到点线索。') === '')
  check('原文/全文/方法部分当检索词也跳过，真内容不误伤', nextStepHint('下一步去查原文。') === '' && nextStepHint('下一步去翻那篇方法部分吧。') === '' && nextStepHint('下一步得找那种同一批动物、急慢性对照的实验。') === '同一批动物、急慢性对照的实验' && nextStepHint('下一步我想专门找食欲素神经元放电频率和睡眠压力的对照实验。') === '食欲素神经元放电频率和睡眠压力的对照实验')
}

console.log('')
console.log('=== 8. 论文判对题只看标题（摘要里的方法学套话不算数）===')
{
  // 真机 12:37 搜「食欲素神经元激活是睡眠限制还是连续剥夺引起、两种设计动物和时长差在哪」：
  // OpenAlex 第 4 条「闭环睡眠剥夺机器人平台」摘要里凑中 sleep/continuous/deprivation/animals/used/experimental 6/14=0.43，
  // 判对题；她看完说「没查到，这几篇一条都不沾边」。标题里只有 sleep、deprivation 两个词。
  const ROBOT_Q = 'Is the activation of orexin neurons caused by sleep restriction or by continuous deprivation? What are the differences in the animals and durations used in the two experimental designs?'
  const ROBOT_TITLE = 'A vision-based automated robotic platform for closed-loop sleep deprivation in mice'
  const ROBOT_SNIPPET = 'Experimental sleep deprivation (SD) is widely used to investigate the health consequences of disrupted sleep. Continuous sleep deprivation ... animals ... used ... experimental ...'
  check('回归：睡眠剥夺机器人平台（摘要凑 6 个词、标题没 orexin）不算对题', researchMatches(ROBOT_Q, [{ source: 'openalex', title: ROBOT_TITLE, snippet: ROBOT_SNIPPET }]) === false && bestResultCoverage(ROBOT_Q, [{ source: 'openalex', title: ROBOT_TITLE, snippet: ROBOT_SNIPPET }]).hit === 2)
  check('同一段文字当网页结果仍按标题+摘要算（只对论文收紧）', bestResultCoverage(ROBOT_Q, [{ title: ROBOT_TITLE, snippet: ROBOT_SNIPPET }]).hit === 4)
  check('标题只讲 orexin 受体的药物论文（orexin+sleep 2/14）不过线', researchMatches(ROBOT_Q, [{ source: 'openalex', title: 'Orexin receptor antagonists for sleep disturbance in attention-deficit/hyperactivity disorder', snippet: 'orexin activation neurons caused sleep restriction continuous deprivation animals durations experimental designs' }]) === false)
  check('Europe PMC 同规则：摘要凑词、标题没 orexin 不算对题', researchMatches(ROBOT_Q, [{ source: 'europepmc', title: 'Gut microbiota and sleep deprivation in mice', snippet: 'orexin activation neurons caused sleep restriction continuous deprivation animals durations experimental designs' }]) === false)
  check('标题真讲 orexin 神经元 + 急性睡眠剥夺的 2023 论文仍对题', researchMatches('Differences in orexin neuron activation between sleep restriction and continuous sleep deprivation. What is the mechanism? A comparative study of acute vs. chronic conditions.', [{ source: 'openalex', title: 'Astrocytic Plasticity and Inhibitory Transmission in Orexin Neurons Following Acute Sleep Deprivation', snippet: 'sleep deprivation' }]) === true)
}

console.log('')
if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f); process.exit(1) }
console.log(`通过 ${pass}，失败 0`)
