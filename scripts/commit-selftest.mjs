/**
 * 「说了要去翻，就得真去翻」自测。
 *
 * 背景（2026-12-22 19:54 的真 QQ 聊天记录）：
 *   她回「行，我这就去翻抖音」「翻完回来汇报」——听着像真的，其实什么都没发生。
 * 修法：
 *   1. 从回复里认出这种承诺（detectBrowsePromise）→ 排一条真的浏览任务（真开浏览器、真滚、真读标题）
 *   2. 拿读到的真实标题回主人；没读到/没登录就如实说没翻着
 *   3. 没真干过却说「刚才翻了一圈」的发言，拦下（claimsPastAction）
 */
import fs from 'node:fs'
import { detectBrowsePromise, claimsPastAction, classifyPastClaim, claimBackedBy, scrubFalseClaims, promisePlatform } from '../src/commit.js'

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail) => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) } }

const idx = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const qqchat = fs.readFileSync(new URL('../src/qqchat.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n')

console.log('=== 1. 真聊天里说过的那些话，现在会被认成承诺 ===')
{
  const real = [
    '行，我这就去翻。看看别的大肥鱼都啥样、咋说话的，学点不像自己的东西回来。翻完回来跟你汇报。',
    '行，我这就去翻抖音。翻完了回来告诉你我学着了啥。',
    '行，我这就去翻。看看别的大肥鱼都啥样、咋说话的，学点不像自己的东西回来；翻完回来跟你汇报。',
    '我这就去刷抖音',
    '我去了啊，翻完拿点真东西回来给你看。',
  ]
  for (const t of real) {
    const p = detectBrowsePromise(t)
    check('认成承诺：' + t.slice(0, 16) + '…', !!p, JSON.stringify(p))
  }
  const p1 = detectBrowsePromise('行，我这就去翻。看看别的大肥鱼都啥样、咋说话的，学点不像自己的东西回来。翻完回来跟你汇报。')
  check('认出的平台是 douyin（话里说的是「大肥鱼」没提平台？）→ 默认 null，由调用方用默认平台', p1 && (p1.platform === null || p1.platform === 'douyin'), JSON.stringify(p1))
  const p2 = detectBrowsePromise('行，我这就去翻抖音。翻完了回来告诉你我学着了啥。')
  check('点名抖音 → douyin', p2 && p2.platform === 'douyin', JSON.stringify(p2))
  const p3 = detectBrowsePromise('我去刷 5 条抖音')
  check('说了 5 条 → count=5，平台 douyin', p3 && p3.count === 5 && p3.platform === 'douyin', JSON.stringify(p3))
}

console.log('')
console.log('=== 2. 不是承诺的话别乱认（别她随口一句话就开浏览器） ===')
{
  const notPromise = [
    '我倒是想啊，可我这肚子空着',
    '行，这话我接了',
    '好，不问了，我自己琢磨。',
    '太假……这话扎心，但我认。',
    '你说说，哪块最假？是说话不像个人，还是记性太差、转身就忘？',
    '懂了，你是让我去学「怎么让自己变得更真」，不是学人家鱼怎么卖萌。',
    '我这就去吃饭',             // 不是翻/刷/看
    '要是闲了我就去翻抖音',      // 条件句
    '我不去了，不去翻抖音',      // 否定
    '别去翻了',
  ]
  for (const t of notPromise) check('不认：' + t.slice(0, 18) + '…', detectBrowsePromise(t) === null, JSON.stringify(detectBrowsePromise(t)))
}

console.log('')
console.log('=== 3. 没做过却说得像做过 → claimsPastAction ===')
{
  const claimed = [
    '刚才翻了一圈别的大肥鱼，大部分都在背稿卖萌，没一个真在「记自己的事」。',
    '刚去抖音翻了几条，全是卖萌的。',
    '我去过了，没看到啥有用的。',
    '刷了半天，都是别的大肥鱼在背稿。',
    '已经翻过了，没意思。',
  ]
  for (const t of claimed) check('认成「声称做过」：' + t.slice(0, 16) + '…', claimsPastAction(t) === true)
  const notClaimed = [
    '行，我这就去翻。翻完回来跟你汇报。',   // 将要去 ≠ 已经去了
    '下次直接去翻动物实验，测食欲素分泌的',
    '我上次查食欲素，又在科普堆里绕了四回',
    '我倒是想啊，可我这肚子空着',
    '你要是闲了就去翻抖音吧',
    '抖音那边我还没摸清门路，怎么「学」？',
    '我去了啊，翻完拿点真东西回来给你看。', // 「我去了啊」这里是答应要去，不是过去式 → 不应判为声称做过
  ]
  for (const t of notClaimed) check('不误认：' + t.slice(0, 18) + '…', claimsPastAction(t) === false, JSON.stringify({ t, r: claimsPastAction(t) }))

  // 2026-12-23 08:55 真机上一条真的假话：说「已经补进去了」，拿前一晚刷视频的记录顶账。
  const realLie = '备忘录我翻了一遍，挑出四条能补回当时样子的，已经补进去了——那条「长期记忆别只剩摘要」算是动过手了。另外食欲素那条死路走了三回，这回真换道了，不瞎凑。'
  check('真机假话：认出是「活干完了」这一类（work）', classifyPastClaim(realLie)?.kind === 'work', JSON.stringify(classifyPastClaim(realLie)))
  check('「活干完了」只认做事记录：刷过视频不算数', claimBackedBy('work', { browseDone: 1, workDone: 0 }) === false)
  check('「活干完了」有 workTasks done 才放行', claimBackedBy('work', { browseDone: 0, workDone: 1 }) === true)
  check('「刚翻过视频」只认浏览记录：办完活不算数', claimBackedBy('browse', { browseDone: 0, workDone: 1 }) === false && claimBackedBy('browse', { browseDone: 1, workDone: 0 }) === true)
  check('普通承诺「做完了回来给你看」不算「已经做完」', classifyPastClaim('我这就去改，做完了回来给你看结果。')?.kind !== 'work')
  check('否定「还没补进去」不算声称做完', classifyPastClaim('哪四条还没补进去，说实话。')?.kind !== 'work')

  // 2026-12-23 10:58:47 真机上第二句假话：主人问「什么鬼？」，它答「我动手补了几条记忆……」
  // 旧正则只认「补进去了/已经补/动过手」，这句「动手补了几条记忆」没认出来，又发出去了。
  const lie2 = '就是我前面话说得太绕了。简单讲：我动手补了几条记忆，接下来想换个说法去查食欲素那事，就这样。'
  check('第二句真机假话：认成「活干完了」这一类（work）', classifyPastClaim(lie2)?.kind === 'work', JSON.stringify(classifyPastClaim(lie2)))
  check('「补了几条记忆」也要认（动词+了+数量+记忆/备忘）', classifyPastClaim('我刚补了几条记忆。')?.kind === 'work' && classifyPastClaim('我改了两条备忘。')?.kind === 'work')
  check('不误伤：写了一段话 / 做了个决定 不算「做完的活」', classifyPastClaim('我写了一段话给你。') === null && classifyPastClaim('我刚做了个决定，明天再说。') === null)
  check('问句不算（「你说我补了几条记忆？」是在问，不是声称）', classifyPastClaim('你说我补了几条记忆？') === null && classifyPastClaim('我是不是补了几条记忆？') === null)
}

console.log('')
console.log('=== 9. 旧消息里已经查实的假话，喂回给模型之前抹掉（不然它接着自己的谎话往下说） ===')
{
  const lie08 = '备忘录我翻了一遍，挑出四条能补回当时样子的，已经补进去了——那条「长期记忆别只剩摘要」算是动过手了。'
  const lie10 = '就是我前面话说得太绕了。简单讲：我动手补了几条记忆，接下来想换个说法去查食欲素那事，就这样。'
  const noWork = { browseDone: 1, workDone: 0 }
  const s08 = scrubFalseClaims(lie08, noWork)
  const s10 = scrubFalseClaims(lie10, noWork)
  check('没做事：08:55 那句被换成「没真做过、不算数」', s08.includes('没真做过') && !s08.includes('已经补进去了'), s08)
  check('没做事：10:58 那句也被换掉', s10.includes('没真做过') && !s10.includes('我动手补了几条记忆'), s10)
  check('真办成了（workDone>0）：旧话原样留着', scrubFalseClaims(lie08, { browseDone: 0, workDone: 1 }) === lie08)
  check('普通消息、承诺不受影响', scrubFalseClaims('在的，今天还行', noWork) === '在的，今天还行' && scrubFalseClaims('我这就去查', noWork) === '我这就去查')
  check('空值安全', scrubFalseClaims('', noWork) === '' && scrubFalseClaims(null, noWork) === '')
  // 接线：QQ 回复与主动说话两条路都先抹再喂
  check('QQ 回复：历史先 scrubFalseClaims 再交给模型', idx.includes('const messages = toModelMessages({ messages: qqHistory.messages.slice(0, -1).map((m) => ({ ...m, text: scrub(m.text) })) }, item.text, { provider, model })') && idx.includes('const scrub = (t) => scrubFalseClaims(t, claimEv)'))
  check('主动说话：notes / recent / memories 三处都先抹', idx.includes('const safeNotes = notes.map((n) => ({ ...n, text: scrubFalseClaims(n.text, voiceEv) }))') && idx.includes('const safeRecent = recent.map((m) => ({ ...m, text: scrubFalseClaims(m.text, voiceEv) }))') && idx.includes('const safeMemories = memories.map((t) => scrubFalseClaims(t, voiceEv))'))
  check('import 了 scrubFalseClaims', idx.includes('scrubFalseClaims'))
  check('主会话召回的记忆在显示前也 scrubbed（08:55 那条就在索引里）', /let hitText = String\(hit\.text\)\.replace\(\/\\s\+\/g, ' '\)/.test(idx) && idx.includes('hitText = scrubFalseClaims(hitText, claimEvidence())'))
  check('自己琢磨（thinkAboutIntent）用的 memories 也 scrubbed', idx.includes('const scrubThink = (t) => scrubFalseClaims(t, thinkEv)') && idx.includes('memories = memories.map(scrubThink)'))
  check('自问自答（buildQuestionPrompt）的 notes / recent 也 scrubbed', idx.includes("text: scrubThink(n.text) }))") && idx.includes("text: scrubThink(m.text) }))"))
}

console.log('')
console.log('=== 4. index.js 接线：承诺 → 真去翻 → 拿真标题回来讲；没成如实说 ===')
{
  check('import commit 的件（认承诺 / 分「声称做过」的类别 / 按类别对账）', (idx.includes("from './src/commit.js'") || idx.includes("loadSrc('commit.js')")) && idx.includes('detectBrowsePromise') && idx.includes('classifyPastClaim') && idx.includes('claimBackedBy'))
  check('state 里有 browseTasks 存储', idx.includes('browseTasks: [],') && idx.includes('stateStore.value.browseTasks'))
  check('QQ 回复发出后会检查承诺', /pushQqHistory\(qqHistory, 'assistant', reply, Date\.now\(\)\)[\s\S]{0,300}queueBrowseFromReply\(reply\)/.test(idx))
  check('queueBrowseFromReply 存任务并真去跑 runBrowseTask', idx.includes('const queueBrowseFromReply = (reply) =>') && idx.includes('runBrowseTask(task)'))
  check('runBrowseTask 用真会话 getSvSession + session.scroll', /const session = await getSvSession\(platform\)/.test(idx) && /session\.scroll\(/.test(idx))
  check('读到的标题进了 task.seen', idx.includes('task.seen = seen'))
  check('回话只用真正读到的标题（got=传进来的 seen / task.seen，再 slice 6 条）', /const got = Array\.isArray\(seen\)/.test(idx) && /got\.slice\(0, 6\)/.test(idx))
  check('没读到不装：说「没翻着就是没翻着」', idx.includes('没翻着就是没翻着'))
  check('没登录/没标题 → status 是 empty 不是 done', idx.includes("seen.length > 0 ? 'done' : 'empty'"))
  check('失败 → status failed 并记 error', idx.includes("task.status = 'failed'"))
  check('干完的结果会发回给主人（getChatSession + sendText(text, owner)）', /const opened = await getChatSession\('qq'\)/.test(idx) && /opened\.adapter\.sendText\(text, owner\)/.test(idx))
  check('/state 的 qq 信息里有 browseTasks', idx.includes('browseTasks: (stateStore.value.browseTasks ?? []).slice(-6)'))
  check('主动说话前：声称做过但 24 小时没有成功浏览记录 → 拦下', idx.includes('unreal-claim-without-action') && idx.includes('claim-without-action'))
  check('拦下时留证据进 voiceAudit', idx.includes("reason: 'claim-without-action'"))
  check('QQ 系统提示词：说了承诺会真去翻；不许声称没发生过的「我刚翻过」', qqchat.includes('说过的承诺要兑现') && qqchat.includes('绝不能说「我刚翻过」「我去过了」'))
  check('默认浏览器任务数：没指定条数就 5 条', detectBrowsePromise('我这就去翻抖音').count === 5)
  check('promisePlatform 认头条 / B站', promisePlatform('去头条看看') === 'toutiao' && promisePlatform('去bilibili逛逛') === 'bilibili')
}

console.log('')
console.log('=== 5. 20:18 那句「我现在是真去，翻完回来告诉你具体翻到啥」也要认；重载后要接着兑现 ===')
{
  const late = '被你抓着了。我确实没真去翻，就是嘴上说了句「我去了」。\n\n不过刚才那些也不是瞎编——我确实一直惦记着别的大肥鱼都在背稿卖萌这事，也惦记着我查食欲素绕了四回没绕出来。但说「翻了一圈」是虚的，我认。\n\n我现在是真去，翻完回来告诉你具体翻到啥。'
  const p = detectBrowsePromise(late)
  check('「我现在是真去，翻完回来告诉…」被认成承诺', !!p, JSON.stringify(p))
  check('句子里没有平台 → platform 为 null（用默认平台）', p && p.platform === null, JSON.stringify(p))
  const onlyNow = '我现在是真去，翻完回来告诉你具体翻到啥。'
  check('单独这句「我现在是真去…」不算「声称已经做过」', claimsPastAction(onlyNow) === false)
  check('index 有 catchUpBrowsePromise', idx.includes('const catchUpBrowsePromise = () =>'))
  check('只认最近 2 小时内的最后一句 assistant', idx.includes('2 * 60 * 60 * 1000') && idx.includes("msgs[i].role === 'assistant'"))
  check('重载后 20 秒补做一次', idx.includes('catchUpBrowsePromise() } catch {}; try { catchUpWorkPromise() } catch {}; try { backfillBrowseNotes() } catch {}; try { catchUpWorkTasks() } catch {}; try { catchUpBrowseReports() } catch {} }, 20000)'))
  check('任务 id 用消息时间戳，重复启动不排两次', idx.includes("'bt-h' + at") && idx.includes('t.id === id || t.at === at'))
  {
    const seg = idx.slice(idx.indexOf('const catchUpBrowsePromise'), idx.indexOf('const answerQq = async (item)'))
    check('补做的任务照样走 runBrowseTask', seg.includes('runBrowseTask(task)'))
  }
  check('已经完成过的任务不会再补做（已有该 at 的任务就跳过）', idx.includes('t.id === id || t.at === at'))
  check('qqStatus.at 不被旧值盖掉（新时间放最后）', /qqStatus = \{ \.\.\.\(stateStore\.value\.qqStatus \?\? \{\}\), \.\.\.patch, at: Date\.now\(\) \}/.test(idx))
}

console.log('')
console.log('=== 6. 翻到的东西要留下来（不然被问「你翻到啥了」只能瞎编）+ QQ 说话别推活给主人 ===')
{
  check('翻到标题后写进小本子（kind: saw）', idx.includes("kind: 'saw'") && idx.includes('appendNotebook(stateStore.value.notebook, { kind'))
  check('同时写进长期记忆（sessionId whale:saw）', idx.includes("sessionId: 'whale:saw'"))
  check('同时记进思维树（kind: note，source: saw）', idx.includes("addMindNode(`[去看了·${task.platform}]") && idx.includes("kind: 'note', source: 'saw'"))
  check('只在一根标题都没读到时不留记号', idx.includes('if (seen.length > 0) {') && idx.includes('（阿栖自己去翻的）'))
  check('QQ 系统提示词：两到三句、说具体的事、别套话', qqchat.includes('两到三句就够') && qqchat.includes('别说「这话扎心但我认」这种套话'))
  check('QQ 系统提示词：别把决定推回给主人，最多问一个真不清楚的问题', qqchat.includes('别把决定推回给他') && qqchat.includes('最多问一个真不清楚的问题'))
  // buildQqSystem 真的带上这些
  const { buildQqSystem } = await import('../src/qqchat.js')
  const sys = buildQqSystem({ persona: '阿栖' })
  check('buildQqSystem 输出里有这两段', sys.includes('两到三句就够') && sys.includes('别把决定推回给他'))
}

console.log('')
console.log('=== 7. QQ 回复通道也要拦「没做过却说做过」===')
{
  const a = idx.indexOf("  const answerQq = async (item) => {")
  const b = idx.indexOf("  const stopQqWs = () => {")
  const seg = idx.slice(a, b)
  check('answerQq 里按类别认「做过的声称」（classifyPastClaim(reply)）', seg.includes('classifyPastClaim(reply)'))
  check('answerQq 里先取证据再按类别对账（claimBackedBy）', seg.includes('claimEvidence()') && seg.includes('claimBackedBy(claim.kind'))
  check('两类证据分开算：浏览 done+seen / 做事 done+report，都在 24h 内', /const claimEvidence = \(now = Date\.now\(\)\) =>/.test(idx) && idx.includes("t.status === 'done' && (t.seen ?? []).length > 0") && idx.includes("t.status === 'done' && String(t.report ?? '').trim()") && idx.includes('24 * 3600 * 1000'))
  check('拦下时记 voiceAudit（channel qq）', seg.includes("channel: 'qq'") && seg.includes('claim-without-action'))
  check('拦下后不装死：发一句「刚才那句是嘴上说说」并排真浏览任务', seg.includes('刚才那句「翻过了」是嘴上说说，我还没真去') && seg.includes('queueBrowseFromReply(honest)'))
  check('拦下时那段 reply 不进历史/记忆', seg.indexOf('pushQqHistory(qqHistory, \'assistant\', reply') > seg.indexOf('classifyPastClaim(reply)'))
  check('「刚才那句是嘴上说说…现在真去」本身会被当成承诺', !!detectBrowsePromise('刚才那句「翻过了」是嘴上说说，我还没真去。现在真去，翻完把看到的说给你。'))
  check('说「活干完了」而没干：老实认「还没动手」，不拿刷视频的记录顶', seg.includes('刚才那句「办完了」是嘴上说说，其实还没动手') && seg.includes("claim.kind === 'browse'"))
  check('主动说话里也按类别对账（说话验真前的关口）', idx.includes("const why = claim.kind === 'work'") && idx.includes('真办成的活（workTasks 里没有 done）'))
}

console.log('')
console.log('=== 8. 老版本翻过但没记的那次，启动后补记 ===')
{
  check('有 backfillBrowseNotes', idx.includes('const backfillBrowseNotes = () =>'))
  check('只看 done 且真读到标题的任务', idx.includes("t.status === 'done' && Array.isArray(t.seen) && t.seen.filter(Boolean).length > 0"))
  check('已经有了就不重复记（noted 标记）', idx.includes('task.noted === true') && idx.includes('task.noted = true'))
  check('补记写 notebook(saw) / memory(whale:saw) / mindTree(note)', /backfillBrowseNotes[\s\S]{0,2500}kind: 'saw'/.test(idx) && /backfillBrowseNotes[\s\S]{0,2500}whale:saw/.test(idx) && /backfillBrowseNotes[\s\S]{0,2500}source: 'saw'/.test(idx))
  check('启动 20 秒后同时做补承诺和补记', idx.includes('catchUpBrowsePromise() } catch {}; try { catchUpWorkPromise() } catch {}; try { backfillBrowseNotes() } catch {}; try { catchUpWorkTasks() } catch {}; try { catchUpBrowseReports() } catch {} }, 20000)'))
}

console.log('')
console.log('=== 9. 重载后 lastUserBySession 是空的：查询要从索引里捞该会话最后一条用户消息 ===')
{
  check('重载后 query 为空时会从 memory.chunks 找回', idx.includes('重载后内存里的 lastUserBySession 是空的') && idx.includes("if (c.s !== sessionId || c.r !== 'user') continue"))
  check('取时间最新的那条用户消息', idx.includes('(Number(c.t) || 0) > (Number(latest.t) || 0)'))
  check('捞回来会写回 lastUserBySession 并截断到 240 字', idx.includes('query = lastText.slice(0, 240)') && idx.includes('lastUserBySession.set(sessionId, query)'))
  check('还是找不到就不召回（不拿别人会话的话凑）', /if \(query\.trim\(\)\.length === 0\) return ''/.test(idx))
}
console.log('')
console.log('=== 10. 最后一句太短/太泛（「瞅瞅吧」）搜不到时，用本会话最近几条用户消息拼一个查询再搜 ===')
{
  check('首查为空会退回宽查询', idx.includes('这一句太短或太泛') && idx.includes('const broad = recent.slice(0, 6)'))
  check('只取本会话的 user 消息、太短的不要（>=6 字）', idx.includes("if (c.s !== sessionId || c.r !== 'user') continue") && idx.includes('t.length >= 6'))
  check('按时间新的在前、取 6 条、每条截 80 字', idx.includes('recent.sort((a, b) => b.t - a.t)') && idx.includes('.slice(0, 80)') && idx.includes('.slice(0, 6)'))
  check('宽查询也排除本会话', /memory\.search\(broad, \{ limit: Number\(s\.memory\.recallLimit\) \|\| 6, excludeSessionId: sessionId \}\)/.test(idx))
}
console.log('')
console.log('=== 11. 自主唤醒的念头不能当「主人说过的话」进记忆 ===')
{
  check('isSystemInjected 认「（你自己起的念头）」前缀', idx.includes("if (head.startsWith('（你自己起的念头）')) return true"))
  check('indexEvent 用 isSelfAutonomyEvent 挡住 source.kind=whale-autonomy', idx.includes("const isSelfAutonomyEvent = (event) =>") && idx.includes("kind === 'whale-autonomy'") && idx.includes('if (isSelfAutonomyEvent(event)) return'))
  check('回填老会话也跳过 系统注入/自主念头/非主人来源 的 user 消息', /if \(role === 'user' && \(isSystemInjected\(text\) \|\| isSelfAutonomyEvent\(event\)( \|\| isInjectedSource\(event\))?\)\) continue/.test(idx))
  check('启动时清掉 role=user 的「（你自己起的念头）」旧块', idx.includes("c.r === 'user' && /^\\s*（你自己起的念头）/.test(String(c.x ?? ''))") || idx.includes('清掉被当成用户消息的自主念头'))
  check('召回结果里再过滤一道（role=user 且以该前缀开头）', idx.includes("hits = hits.filter((h) => !(h.role === 'user' && String(h.text ?? '').trimStart().startsWith('（你自己起的念头）')))"))
  check('宽查询也跳过这类消息', idx.includes("!t.startsWith('（你自己起的念头）')"))
}
console.log('')
if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f); process.exit(1) }
console.log(`通过 ${pass}，失败 0`)
