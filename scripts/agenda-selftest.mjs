/**
 * 自主线程（agenda）自测：自己开线索、一步步推进、卡住、归档、隔天还记得。
 */
import { readFileSync } from 'node:fs'
import {
  createAgenda, openAgendas, openAgenda, stepAgenda, markStuck, archiveStale, renderAgenda, agendaView,
  parkAgenda, parkedRecently, parkedAtOf, titleSimilarity, AGENDA_LIMITS, AGENDA_ALLOWED_KINDS, isAgendaActionAllowed,
} from '../src/agenda.js'

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail) => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) } }
const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
const H = 3600 * 1000
const T0 = new Date(2026, 11, 20, 20, 0, 0).getTime()

console.log('=== 1. 开线索 ===')
{
  const a = createAgenda()
  check('默认空', openAgendas(a).length === 0 && Array.isArray(a.items))
  const x = openAgenda(a, { title: '弄明白：为什么鲸鱼会唱歌', why: '自己冒出来的好奇心' }, T0)
  check('开出来了', !!x && x.status === 'open' && x.title.includes('鲸鱼'))
  check('有 why / openedAt', x.why === '自己冒出来的好奇心' && x.openedAt === T0)
  check('空标题不开', openAgenda(a, { title: '  ' }, T0) === null)
  check('同标题不重复', openAgenda(a, { title: '弄明白：为什么鲸鱼会唱歌' }, T0) === null)
  check('开两条可以', !!openAgenda(a, { title: '弄明白：B' }, T0 + 1) && openAgendas(a).length === 2)
  const third = openAgenda(a, { title: '弄明白：C' }, T0 + 2)
  check('最多同时 2 条（满了归档最老的）', third && openAgendas(a).length === 2 && a.items[0].status === 'archived')
}

console.log('')
console.log('=== 2. 推进：一步一步，记得到哪了 ===')
{
  const a = createAgenda()
  const x = openAgenda(a, { title: '弄明白：鲸鱼为什么唱歌' }, T0)
  check('第一步的问题', stepAgenda(a, x.id, { kind: 'question', text: '鲸鱼为什么会唱歌' }, T0 + 1000)?.item?.id === x.id)
  stepAgenda(a, x.id, { kind: 'research', text: '查到了：座头鲸唱歌可能是求偶' }, T0 + 2000)
  const s = stepAgenda(a, x.id, { kind: 'thought', text: '我觉得可能跟回声定位也有关系' }, T0 + 3000)
  check('有 3 个 step 了', x.steps.length === 3 && x.steps[2].kind === 'thought')
  check('lastStepAt 跟着走', x.lastStepAt === T0 + 3000)
  check('还没完成就还是 open', x.status === 'open' && s.finished === null)
  const done = stepAgenda(a, x.id, { kind: 'done', text: '想明白了：跟求偶和群体联络都有关' }, T0 + 4000)
  check('done 关掉线索', done.finished === 'done' && x.status === 'done' && x.result.includes('求偶'))
  check('关掉以后不再推进', stepAgenda(a, x.id, { kind: 'thought', text: '又' }, T0 + 5000) === null)
  check('done 的记录留在 steps 里', x.steps[x.steps.length - 1].kind === 'done')
  const y = openAgenda(a, { title: '弄明白：D' }, T0 + 6000)
  const dr = stepAgenda(a, y.id, { kind: 'dropped', text: '查不到，先不做了' }, T0 + 7000)
  check('dropped 也关掉并写原因', dr.finished === 'dropped' && y.status === 'dropped' && y.result.includes('查不到'))
}

console.log('')
console.log('=== 3. 走满步数 / 卡住 三次 / 太久没动 ===')
{
  const a = createAgenda()
  const x = openAgenda(a, { title: '走满' }, T0)
  for (let i = 0; i < AGENDA_LIMITS.maxSteps; i++) stepAgenda(a, x.id, { kind: 'thought', text: '第' + i }, T0 + i)
  const r = stepAgenda(a, x.id, { kind: 'thought', text: '再多一步' }, T0 + 100)
  check('走满 maxSteps 还没结论 → archived', r.finished === 'archived' && x.status === 'archived' && x.closeWhy.includes('放一放'))
  // 0.37.41：真机 8 条走满 8 步归档的线索 stuckAt 全是 undefined，parkedRecently 的 6 小时防重复抓不到，
  // 同一个问题（食欲素/睡眠剥夺/进食）轮流重开。走满步数归档也要记一笔「刚放下」。
  check('走满步数归档也写 stuckAt（算刚放下）', x.stuckAt === T0 + 100, String(x.stuckAt))
  check('走满步数归档的，6 小时内同一个问题 parkedRecently 抓得到', parkedRecently(a, '弄明白：走满', T0 + 100 + 5 * H) === true)
  check('走满步数归档的，6 小时后可以再问', parkedRecently(a, '弄明白：走满', T0 + 100 + 7 * H) === false)

  // 0.37.73：真机 17:36 那条食欲素线索第 8 步查到了 NPY/贪食那几篇正题；下一次再跑时
  // stepAgenda 走到「步数满了」分支，直接把最后这一步丢了、closeWhy 还说「想了很多步还没结果」。
  const p = createAgenda()
  const px = openAgenda(p, { title: '走满但有结果' }, T0)
  for (let i = 0; i < AGENDA_LIMITS.maxSteps; i++) stepAgenda(p, px.id, { kind: 'thought', text: '第' + i }, T0 + i)
  const pr = stepAgenda(p, px.id, { kind: 'research', text: '这回搜对了：食欲素激活在 NPY 升高和暴食之前' }, T0 + 200)
  check('走满后再来的 research 也留档（不再丢最后一步）', px.steps.length === AGENDA_LIMITS.maxSteps + 1 && px.steps[px.steps.length - 1].kind === 'research' && px.steps[px.steps.length - 1].text.includes('这回搜对了'), String(px.steps.length))
  check('有进展的那一步归档：closeWhy 不说「没结果」', pr.finished === 'archived' && px.closeWhy.includes('走了 9 步') && !px.closeWhy.includes('没结果'), px.closeWhy)
  check('走满后的 thought 也留档', (() => { const q = createAgenda(); const qx = openAgenda(q, { title: '走满的念头' }, T0); for (let i = 0; i < AGENDA_LIMITS.maxSteps; i++) stepAgenda(q, qx.id, { kind: 'thought', text: '第' + i }, T0 + i); stepAgenda(q, qx.id, { kind: 'thought', text: '最后想到的下一步' }, T0 + 300); return qx.steps.length === AGENDA_LIMITS.maxSteps + 1 && qx.steps[qx.steps.length - 1].text === '最后想到的下一步' })())
  check('没进展的（stuck 那份不经过这里）closeWhy 照旧', (() => { const q = createAgenda(); const qx = openAgenda(q, { title: '走满只是 note' }, T0); for (let i = 0; i < AGENDA_LIMITS.maxSteps; i++) stepAgenda(q, qx.id, { kind: 'note', text: '第' + i }, T0 + i); stepAgenda(q, qx.id, { kind: 'note', text: '补一条' }, T0 + 400); return qx.closeWhy === '想了很多步还没结果，先放一放' })())

  const b = createAgenda()
  const y = openAgenda(b, { title: '卡住' }, T0)
  markStuck(b, y.id, '没进展1', T0 + 1); markStuck(b, y.id, '没进展2', T0 + 2)
  check('两次卡住还没 stuckAt', !y.stuckAt && y.stuck === 2)
  markStuck(b, y.id, '没进展3', T0 + 3)
  check('三次卡住记 stuckAt', y.stuck === 3 && y.stuckAt === T0 + 3)
  check('卡住的记录在里面', y.steps.filter((s) => s.kind === 'stuck').length === 3)
  // 之后有进展 → stuck 清零
  stepAgenda(b, y.id, { kind: 'thought', text: '想通了点' }, T0 + 4)
  check('有进展 stuck 清零', y.stuck === 0)

  const c = createAgenda()
  const z = openAgenda(c, { title: '放太久' }, T0)
  check('不到 72h 不归档', archiveStale(c, T0 + 71 * H) === 0)
  check('超过 72h 归档并写原因', archiveStale(c, T0 + 73 * H) === 1 && z.status === 'archived' && z.closeWhy.includes('小时没动'))

  // 真机 2026-12-23：一条线索从 10:43 到 13:15 每 15 分钟搜同一句，六步全是「又扑空了」。
  // stepAgenda 每次都记成 thought 并把 stuck 清零——所以永远到不了「三次没进展」。
  // 现在没进展走 markStuck，三步就 parkAgenda 放一放。
  const d = createAgenda()
  const w = openAgenda(d, { title: '弄明白：睡眠剥夺后食欲素神经元激活…' }, T0)
  for (let i = 0; i < 2; i++) markStuck(d, w.id, '又扑空了', T0 + i)
  check('两步没进展：还开着，stuck=2，没 stuckAt', w.status === 'open' && w.stuck === 2 && !w.stuckAt)
  markStuck(d, w.id, '又扑空了', T0 + 2)
  const parked = parkAgenda(d, w.id, '连着 3 步没查到东西，先放一放', T0 + 3)
  check('三步没进展 → parkAgenda 放一放（归档，不是删掉）', !!parked && w.status === 'archived' && w.closeWhy.includes('先放一放') && w.closedAt === T0 + 3)
  check('放一放不装成做成了：没写 result，steps 里还留着三次没进展', w.result === '' && w.steps.filter((s) => s.kind === 'stuck').length === 3)
  check('已经归档的不能再 park', parkAgenda(d, w.id, '再放一次', T0 + 4) === null)
  check('parkedRecently：刚放下 6 小时内算「刚被放下」', parkedRecently(d, w.title, T0 + 5 * H) === true)
  check('parkedRecently：不为别的线索背锅', parkedRecently(d, '弄明白：别的事', T0 + 5 * H) === false)
  check('parkedRecently：超过 6 小时可以重新问', parkedRecently(d, w.title, T0 + 7 * H) === false)
  const e = createAgenda()
  const v = openAgenda(e, { title: '弄明白：正常归档的' }, T0)
  archiveStale(e, T0 + 73 * H)
  check('parkedRecently：只是放太久归档的（没没进展）不算刚放下', v.status === 'archived' && parkedRecently(e, v.title, T0 + 74 * H) === false)

  // 真机 15:17：刚放下 10:43 那条，同一分钟自主又开了一条换了说法的同一个问题：
  // 「…进食量增加的动物实验」→「…下丘脑食欲素神经元激活和进食量增加是什么关系」。整句比对拦不住。
  const f = createAgenda()
  const fOld = '弄明白：睡眠剥夺后食欲素神经元激活和进食量增加的动物实验'
  const fNew = '弄明白：睡眠剥夺后下丘脑食欲素神经元激活和进食量增加是什么关系'
  const fx = openAgenda(f, { title: fOld }, T0)
  markStuck(f, fx.id, '不对题', T0); markStuck(f, fx.id, '不对题', T0 + 1); markStuck(f, fx.id, '不对题', T0 + 2)
  parkAgenda(f, fx.id, '走了 9 步还没结果，先放一放', T0 + 3)
  check('换个说法的同一个问题算「刚放下」', parkedRecently(f, fNew, T0 + 4) === true && titleSimilarity(fOld, fNew) >= 0.4, String(titleSimilarity(fOld, fNew)))
  check('titleSimilarity：一起提到睡眠但问的不是一回事，不算同一个', titleSimilarity('弄明白：为什么熬夜后第二天更想吃东西', '弄明白：为什么鲸鱼会唱歌') < 0.4 && titleSimilarity(fOld, '弄明白：睡眠剥夺会让食欲素分泌变多还是变少') < 0.4)
  check('titleSimilarity：去掉「弄明白：」和标点后还认得', titleSimilarity('弄明白：鲸鱼为什么唱歌？', '鲸鱼为什么唱歌') === 1)
  check('parkedRecently：不相干的问题照样能问', parkedRecently(f, '弄明白：为什么鲸鱼会唱歌', T0 + 4) === false)
  check('parkedRecently：6 小时后同一个问题可以再问', parkedRecently(f, fNew, T0 + 8 * H) === false)
}

console.log('')
console.log('=== 3b. 老数据的防重开：没 stuckAt、只有 closedAt + closeWhy ===')
{
  // 真机 05:49 的 agenda 8 条：前 6 条是 0.37.41 之前归档的，没有 stuckAt，只有 closedAt 和一句 closeWhy。
  const legacy = (title, closedAt, closeWhy) => ({ id: 'old-' + closedAt, title, status: 'archived', closedAt, closeWhy, steps: [], stuck: 0 })
  const a = { items: [legacy('弄明白：为什么困到不行的时候反而更想吃东西', T0, '想了很多步还没结果，先放一放')], updatedAt: T0 }
  check('老数据：走满步数归档的（只有 closedAt+closeWhy）算刚放下', parkedAtOf(a.items[0]) === T0 && parkedRecently(a, '弄明白：为什么困到不行的时候反而更想吃东西', T0 + 5 * H) === true)
  check('老数据：6 小时后可以再问', parkedRecently(a, '弄明白：为什么困到不行的时候反而更想吃东西', T0 + 7 * H) === false)
  check('老数据：换个说法的同一个问题也拦得住', parkedRecently(a, '弄明白：为什么熬夜缺觉的时候反而更想吃东西', T0 + 800) === true, String(titleSimilarity(a.items[0].title, '弄明白：为什么熬夜缺觉的时候反而更想吃东西')))
  const b = { items: [legacy('弄明白：卡住的', T0, '连着 3 步没查到东西，先放一放')] }
  check('老数据：「连着 3 步没查到东西」也算刚放下', parkedAtOf(b.items[0]) === T0 && parkedRecently(b, '弄明白：卡住的', T0 + 800) === true)
  const c = { items: [legacy('弄明白：自然过期的', T0, '放了 73 小时没动')] }
  check('自然放太久的（closeWhy=放了 N 小时没动）不算没进展，不拦', parkedAtOf(c.items[0]) === 0 && parkedRecently(c, '弄明白：自然过期的', T0 + 800) === false)
  const d = { items: [legacy('弄明白：被挤掉的', T0, '同时开的线索太多，先放一放')] }
  check('被新线索挤掉的（不是没进展）不拦', parkedAtOf(d.items[0]) === 0 && parkedRecently(d, '弄明白：被挤掉的', T0 + 800) === false)
  const e = { items: [{ ...legacy('弄明白：老数据但后来记了 stuckAt', T0, '没关系'), stuckAt: T0 + 100 }] }
  check('有 stuckAt 时以 stuckAt 为准（新数据不受影响）', parkedAtOf(e.items[0]) === T0 + 100)
  const g = { items: [legacy('弄明白：还开着的', 0, '')] }
  check('开着的、没 closedAt 的返回 0', parkedAtOf({ ...g.items[0], status: 'open' }) === 0)
  check('没传/空对象不炸', parkedAtOf(null) === 0 && parkedAtOf({}) === 0)
  const src2 = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  check('index 的 justParked 也用 parkedAtOf（不再只看 stuckAt）', /parkedAtOf\(a\)/.test(src2) && !/Number\(a\.stuckAt\) > 0 && Date\.now\(\) - Number\(a\.stuckAt\)/.test(src2))
  check('index 从 agenda.js 导入 parkedAtOf', /parkedAtOf/.test(src2) && /parkAgenda, parkedRecently, parkedAtOf/.test(src2))
}

console.log('')
console.log('=== 4. 给提示词 / 设置页看 ===')
{
  const a = createAgenda()
  const x = openAgenda(a, { title: '弄明白：鲸鱼唱歌', why: '好奇' }, T0)
  stepAgenda(a, x.id, { kind: 'thought', text: '我觉得跟求偶有关' }, T0 + 1000)
  const r = renderAgenda(a, 2)
  check('提示词里有标题/为什么/上一步', r.includes('鲸鱼唱歌') && r.includes('好奇') && r.includes('求偶'))
  check('没有线索就不说', renderAgenda(createAgenda()) === '')
  // 真机 15:17 那条线索第一步就 stuck=1，提示词里却写「还没动」——stuck 也得算上一步
  const s = createAgenda()
  const sx = openAgenda(s, { title: '弄明白：食欲素和进食的关系' }, T0)
  markStuck(s, sx.id, '搜「食欲素和进食的关系」回来的东西不对题（没沾着正题）', T0 + 1)
  const sr = renderAgenda(s, 2)
  check('只有 stuck 一步时提示词说「上一步：搜…不对题」，不说「还没动」', sr.includes('上一步：搜') && sr.includes('不对题') && !sr.includes('还没动'), sr)
  const v = agendaView(a)
  check('视图有状态/步骤', v[0].status === 'open' && v[0].steps.length === 1 && typeof v[0].lastStepAt === 'number')
  // 设置页只读 agendaView：放下的原因不带出去，界面上就只剩一个「先放了」。
  const p = createAgenda()
  const q = openAgenda(p, { title: '放下的那条' }, T0)
  markStuck(p, q.id, '没进展', T0 + 1); parkAgenda(p, q.id, '走了 9 步还没结果，先放一放', T0 + 2)
  const pv = agendaView(p)[0]
  check('视图带 closeWhy / closedAt（界面能说清为什么放下）', pv.status === 'archived' && pv.closeWhy === '走了 9 步还没结果，先放一放' && pv.closedAt === T0 + 2, JSON.stringify(pv).slice(0, 200))
  check('开着的线索 closeWhy 是空串不是 undefined', v[0].closeWhy === '')
}

console.log('')
console.log('=== 5. 白名单：自主线索只能想/查，不能对外做事 ===')
{
  check('thought/research/note 允许', ['thought', 'research', 'question', 'note', 'stuck'].every(isAgendaActionAllowed))
  check('发消息/点赞/发视频等不允许', !['send', 'like', 'publish', 'post', 'share'].some(isAgendaActionAllowed))
  check('白名单只有 5 项', AGENDA_ALLOWED_KINDS.length === 5)
}

console.log('')
console.log('=== 6. index.js 接线 ===')
{
  check('import agenda', (src.includes("from './src/agenda.js'") || src.includes("loadSrc('agenda.js')")))
  check('state 初始化 agenda', /agenda: createAgenda\(\)/.test(src))
  check('琢磨时优先接着线索', /const q = pickAgenda\(\)\?\.title \|\| intent\.text/.test(src))
  check('问出具体问题 → 自己开一条线索', /openAgenda\(stateStore\.value\.agenda, \{ title: `弄明白：\$\{query\}`/.test(src))
  check('想完推进线索：thought 或 done', /stepAgenda\(stateStore\.value\.agenda, agenda\.id, \{ kind: 'thought'/.test(src) && /kind: 'done'/.test(src))
  check('每次节拍归档太久没动的', /archiveStale\(stateStore\.value\.agenda/.test(src))
  check('提示词带线索', /renderAgenda\(stateStore\.value\.agenda, 2\)/.test(src))
  check('/state 暴露 agenda', /agenda: (?:safeCall\(\(\) => )?agendaView\(stateStore\.value\.agenda/.test(src))
  check('没进展要走 markStuck（不是一律 thought 清零）', /markStuck\(stateStore\.value\.agenda, agenda\.id, why, Date\.now\(\)\)/.test(src) && /Number\(it\.stuck\) >= 3/.test(src) && /parkAgenda\(stateStore\.value\.agenda, agenda\.id/.test(src))
  check('走满 maxSteps 的没进展也立即放一放（真机已走到第 8 步）', /it\.steps\.length >= AGENDA_LIMITS\.maxSteps/.test(src) && /走了 \$\{it\.steps\.length\} 步还没结果，先放一放/.test(src))
  check('查了不对题算没进展（论文库结果按 matchQuery 的英文问句判）', /researchMatches\(research\.matchQuery \|\| research\.query, research\.results\)/.test(src) && /const deadEnd =/.test(src))
  // 0.37.77：她自己在小本子里说「没直接回答我 / 都是周边 / 没讲到正题」，旧 deadEnd 一个词都不认
  const de = src.match(/const deadEnd = (\/.*\/)\.test\(text\)/)
  const deRe = de ? (() => { try { return eval(de[1]) } catch { return null } })() : null
  check('deadEnd 认得出「没直接回答 / 都是周边 / 没讲到 / 边角料」', !!deRe && deRe.test('搜到的这几篇其实没直接回答我——发酵饲料、发作性睡病、激素影响，都是周边，核心那个差异没讲到。') && deRe.test('查到的都是肠道菌群、代谢那些，没一篇正面讲食欲素神经元的差异。') && deRe.test('光靠这些边角料凑不出来'))
  check('deadEnd 不误伤正常说进展的话（这回总算搜对了/找到原文了）', !!deRe && !deRe.test('这回总算搜对了——食欲素激活确实在NPY升高和暴食之前。') && !deRe.test('第一篇标题直接写着Orexin activation precedes hyperphagia，顺序都对上了。'))
  // 0.37.83：真机 13:37 她写「这次的搜索算是白搜了——四篇里一个关键实词都没对上」被记成 research 还清了 stuck
  check('deadEnd 认得出「白搜了 / 都没对上 / 不沾边」', !!deRe && deRe.test('这次的搜索算是白搜了——四篇里一个关键实词都没对上，食欲素神经元到底是被睡眠限制激活还是被连续剥夺激活，还是没答案。') && deRe.test('没查到，这几篇一条都不沾边'))
  check('刚放下的 6 小时内不再挑回来', /parkedRecently\(stateStore\.value\.agenda, `弄明白：\$\{query\}`\)/.test(src) && /刚放下的（6 小时内别再挑回来）/.test(src))
}

console.log('')
if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f); process.exit(1) }
console.log(`通过 ${pass}，失败 0`)
