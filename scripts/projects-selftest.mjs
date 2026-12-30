/**
 * 跨日自主项目 + 联系协调 + 自我表达 自测。
 */
import { readFileSync } from 'node:fs'
import {
  createProjects, addProject, canAddProject, startStage, completeStage, reviewStage,
  currentStage, dueForReview, setProjectStatus, setStageTitle, renderProjects, projectStats, PROJECT_DEFAULTS,
} from '../src/projects.js'
import {
  createContactState, recordContactSent, recordIncoming, canContact, stashExpression,
  pickExpression, markExpressionSaid, renderExpressions, contactSummary, CONTACT_DEFAULTS,
} from '../src/contact.js'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

const HOUR = 3600000
const NOW = new Date('2026-12-19T20:00:00+08:00').getTime()

console.log('=== 1. 项目：最多 2 个活跃 × 3 阶段 ===')
{
  const ps = createProjects(NOW)
  const a = addProject(ps, '研究记忆分层', '想把它做扎实', NOW)
  check('开第一个项目', Boolean(a) && a.stages.length === 3)
  check('阶段初始都是 pending', a.stages.every((s) => s.status === 'pending'))
  const b = addProject(ps, '做一个鲸鱼小房间', '想让她有个家', NOW)
  check('开第二个项目成功', Boolean(b))
  const c = addProject(ps, '第三个', '不允许', NOW)
  check('第三个被上限拦下', c === null && ps.items.length === 2)
  check('canAddProject 返回 false', canAddProject(ps) === false)
  check('currentStage 是第一优先阶段', currentStage(a).n === 1)
}

console.log('')
console.log('=== 2. 阶段流转：start → complete → 回看 ===')
{
  const ps = createProjects(NOW)
  const a = addProject(ps, '研究记忆分层', '想把它做扎实', NOW)
  check('startStage 成功', startStage(a, 1, NOW) === true)
  check('阶段 1 变成 running', a.stages[0].status === 'running')
  check('completeStage 成功', completeStage(a, 1, '写完了分层模块', NOW + HOUR) === true)
  check('阶段 1 done 带结果', a.stages[0].status === 'done' && a.stages[0].result.includes('分层'))
  check('24h 后有回看时间', a.reviewAt === NOW + HOUR + 24 * HOUR)
  check('未到点不 due', dueForReview(ps, NOW + 2 * HOUR).length === 0)
  check('到点就 due', dueForReview(ps, NOW + HOUR + 25 * HOUR).length === 1)
  check('reviewStage 成功', reviewStage(a, 1, { gain: '知道了阈值', limit: '没实测', next: '去测' }, NOW + HOUR + 25 * HOUR) === true)
  check('回看后清掉 reviewAt', a.reviewAt === 0)
  check('回看记在本阶段', a.stages[0].review && a.stages[0].review.gain === '知道了阈值')
  // 三个阶段全部完成后项目 completed
  startStage(a, 2, NOW); completeStage(a, 2, 'r2', NOW)
  startStage(a, 3, NOW); completeStage(a, 3, 'r3', NOW)
  check('做完 3 阶段 → completed', a.status === 'completed')
  check('完成后不再占活跃名额', canAddProject(ps) === true)

  // 设置页「做完多久自动写回看（小时）」= projects.reviewAfterHours；index.js 把整个 settings.projects
  // 传给 completeStage，而它只认 reviewAfterMs —— 以前填 1 小时还是 24 小时，回看都排在 24 小时后。
  const withHours = (hours) => {
    const x = addProject(createProjects(NOW), '按设置定回看', '', NOW)
    startStage(x, 1, NOW)
    completeStage(x, 1, '好了', NOW + HOUR, { reviewAfterHours: hours })
    return x
  }
  check('reviewAfterHours=1：1 小时后回看（真机的设置键）', withHours(1).reviewAt === NOW + HOUR + HOUR, String(withHours(1).reviewAt - NOW))
  check('reviewAfterHours=6：6 小时后回看', withHours(6).reviewAt === NOW + HOUR + 6 * HOUR)
  check('reviewAfterHours=0：0 小时算非法，回到默认 24 小时', withHours(0).reviewAt === NOW + HOUR + 24 * HOUR)
  check('reviewAfterMs 仍优先（老调用方不受影响）', (() => { const x = addProject(createProjects(NOW), 't', '', NOW); startStage(x, 1, NOW); completeStage(x, 1, 'r', NOW + HOUR, { reviewAfterMs: 2 * HOUR, reviewAfterHours: 9 }); return x.reviewAt === NOW + HOUR + 2 * HOUR })())
}

console.log('')
console.log('=== 3. 渲染 & 统计 ===')
{
  const ps = createProjects(NOW)
  const a = addProject(ps, '研究记忆分层', '', NOW)
  startStage(a, 1, NOW)
  const txt = renderProjects(ps, NOW)
  check('渲染出「你手边在做的项目」', txt.includes('你手边在做的项目'))
  check('标出阶段在做', txt.includes('第 1 阶段：在做'))
  check('没有项目时输出空', renderProjects(createProjects(NOW), NOW) === '')
  const st = projectStats(ps, NOW)
  check('stats 有 total/active', st.total === 1 && st.active === 1)
  setProjectStatus(a, 'paused', NOW)
  check('暂停后 active 归零', projectStats(ps, NOW).active === 0)
}

console.log('')
console.log('=== 3b. 阶段起名（真机那个项目 5 天了三阶段标题全是空串）===')
{
  const ps = createProjects(NOW)
  const a = addProject(ps, '对照上游补全生命机制', '把上游的生活机制带进插件', NOW, { ...PROJECT_DEFAULTS, stages: ['摸清上游有哪些生命机制', '挑能落地的接进插件', '真机跑一夜看效果'] })
  check('add 时给三个阶段起名 → 都存进去了', a.stages.map((s) => s.title).join('|') === '摸清上游有哪些生命机制|挑能落地的接进插件|真机跑一夜看效果', JSON.stringify(a.stages.map((s) => s.title)))
  check('不给阶段名 → 还是空串（老调用方不受影响）', addProject(createProjects(NOW), 'x', '', NOW).stages.every((s) => s.title === ''))
  check('阶段名太长会被截到 80', (() => { const b = addProject(createProjects(NOW), 'x', '', NOW, { stages: ['字'.repeat(120)] }); return b.stages[0].title.length === 80 })())
  check('setStageTitle 给空项目起名', setStageTitle(a, 2, '挑能落地的接进插件（改）', NOW) === true && a.stages[1].title === '挑能落地的接进插件（改）')
  check('setStageTitle 空名字不算数', setStageTitle(a, 2, '   ', NOW) === false && a.stages[1].title === '挑能落地的接进插件（改）')
  check('setStageTitle 没这个阶段返回 false', setStageTitle(a, 9, 'x', NOW) === false)
  const txt = renderProjects(ps, NOW)
  check('渲染出阶段名', txt.includes('第 1 阶段「摸清上游有哪些生命机制」：还没开始'), txt)
  startStage(a, 1, NOW)
  check('阶段在做时也带名字', renderProjects(ps, NOW).includes('第 1 阶段「摸清上游有哪些生命机制」：在做'), renderProjects(ps, NOW))
  const ps0 = createProjects(NOW); addProject(ps0, '无名', '', NOW)
  check('没有名字的阶段照旧渲染、不多一对引号', renderProjects(ps0, NOW).includes('第 1 阶段：还没开始'), renderProjects(ps0, NOW))
}

console.log('')
console.log('=== 4. 联系协调：让路规则 ===')
{
  const c = createContactState(NOW)
  check('全新状态能联系', canContact(c, NOW).ok === true)
  // 主人刚说话 → 不能
  recordIncoming(c, NOW)
  check('主人刚在聊天 → 让路', canContact(c, NOW + 60000).ok === false && canContact(c, NOW + 60000).reason === 'owner-chatting')
  check('过了 5 分钟窗口就正常', canContact(c, NOW + 6 * 60000).ok === true)
  // 发一次后 → quota / too-soon
  recordContactSent(c, NOW + 10 * 60000)
  check('刚发完 → too-soon', canContact(c, NOW + 11 * 60000).reason === 'too-soon')
  check('2 小时内 → quota 甚至也超', canContact(c, NOW + 70 * 60000).ok === false)
  check('过了 2 小时窗口可以再发', canContact(c, NOW + 130 * 60000).ok === true)
  // 连续没回应
  for (let i = 0; i < 3; i += 1) recordContactSent(c, NOW + (200 + i) * 60000)
  check('连续 3 条没回应 → 先安静', canContact(c, NOW + 500 * 60000).reason === 'unanswered')
  recordIncoming(c, NOW + 600 * 60000)
  check('主人回复后解封', canContact(c, NOW + 700 * 60000).reason !== 'unanswered')
  // 设置页那一项叫 unansweredLimit（真机 settings.contact 里就是它），canContact 却只读 maxUnanswered：
  // 改了「连续几次没回就收手」不生效。
  const c2 = createContactState(NOW)
  for (let i = 0; i < 2; i += 1) recordContactSent(c2, NOW + (100 + i) * 60000)
  check('上限设成 2：连续 2 条没回应就安静（unansweredLimit 生效）', canContact(c2, NOW + 500 * 60000, { unansweredLimit: 2 }).reason === 'unanswered', JSON.stringify(canContact(c2, NOW + 500 * 60000, { unansweredLimit: 2 })))
  check('上限设成 5：2 条没回应还能发（不被默认 3 提前拦住）', canContact(c2, NOW + 500 * 60000, { unansweredLimit: 5 }).ok === true, JSON.stringify(canContact(c2, NOW + 500 * 60000, { unansweredLimit: 5 })))
  check('默认（没传 unansweredLimit 时）仍是 3 条', canContact(c2, NOW + 500 * 60000).ok === true && canContact(c2, NOW + 500 * 60000).reason !== 'unanswered')
  check('contactSummary 也认 unansweredLimit', contactSummary(c2, NOW + 500 * 60000, { unansweredLimit: 2 }).canContact === false)
}

console.log('')
console.log('=== 5. 自我表达：每 6 小时最多一条 ===')
{
  const c = createContactState(NOW)
  check('攒一句成功', stashExpression(c, '想告诉你今天查到的那个东西', NOW) === true)
  check('重复的不再攒', stashExpression(c, '想告诉你今天查到的那个东西', NOW + 1000) === false)
  check('能取到一条', pickExpression(c, NOW + 1000) !== null)
  const one = pickExpression(c, NOW + 1000)
  markExpressionSaid(c, one, NOW + 2000)
  stashExpression(c, '又想起一句话', NOW + 3000)
  check('6 小时内不能再取', pickExpression(c, NOW + 3600000) === null)
  check('过了 6 小时可以再取', pickExpression(c, NOW + 6 * HOUR + 5000) !== null)
  check('renderExpressions 有内容', renderExpressions(c, NOW + 6 * HOUR + 5000) !== '')
  const sum = contactSummary(c, NOW + 6 * HOUR + 5000)
  check('contactSummary 有字段', typeof sum.expressionsPending === 'number' && typeof sum.canContact === 'boolean')
  // 窗口长度是可调的：摘要里的计数和窗口分钟数必须跟着 windowMinutes 走，不能写死 120
  {
    const st = createContactState(NOW)
    st.sent = [NOW - 10 * 60000, NOW - 50 * 60000]
    const s30 = contactSummary(st, NOW, { windowMinutes: 30 })
    const s120 = contactSummary(st, NOW, { windowMinutes: 120 })
    check('contactSummary: windowMinutes=30 只数 30 分钟内的（1 条）', s30.windowMinutes === 30 && s30.sentInWindow === 1, JSON.stringify(s30))
    check('contactSummary: windowMinutes=120 数两条，数字跟着设置走而不是写死 120', s120.windowMinutes === 120 && s120.sentInWindow === 2, JSON.stringify(s120))
  }
}

console.log('')
console.log('=== 6. index.js 接线检查 ===')
{
  const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  check('import projects', (src.includes("from './src/projects.js'") || src.includes("loadSrc('projects.js')")))
  check('import contact', (src.includes("from './src/contact.js'") || src.includes("loadSrc('contact.js')")))
  check('注册 whale_project 工具', src.includes("name: 'whale_project'"))
  // 0.37.125：关掉「跨日项目」以后 whale_project 工具照样能开项目/推进阶段——它从来没看这个开关。
  check('whale_project 看 projects.enabled（关了直接拒，连 list 都不干活）', /if \(settings\(\)\.projects\?\.enabled === false\) return \{ ok: false, error: '跨日项目没开/.test(src))
  check('提示词注册 whale/lifecycle', /name: 'whale\/lifecycle'/.test(src))
  check('用户消息记录 recordIncoming', /recordIncoming\(stateStore\.value\.contact/.test(src))
  check('chat send 有 canContact 门禁', /canContact\(stateStore\.value\.contact/.test(src))
  check('/state 返回 projects 和 contact', /projects: \{ enabled:/.test(src) && /contact: \{ enabled:/.test(src))
  check('默认设置有 projects/contact', /projects: \{ enabled: true, maxActive: 2/.test(src) && /contact: \{ enabled: true, maxPerWindow/.test(src))
  check('普通 chat send 可 force', /force: \{ type: 'boolean'/.test(src))
  check('index 把 projects 设置传给了 completeStage（reviewAfterHours 才生效）', /completeStage\(project, Number\(args\?\.stage\), String\(args\?\.result \?\? ''\), now, settings\(\)\.projects\)/.test(src))
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
