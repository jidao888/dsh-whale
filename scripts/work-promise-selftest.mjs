/**
 * 「QQ 里答应的不是翻视频的活儿，也得真去办再回来汇报」自测。
 *
 * 背景（2026-12-22 23:44 的真 QQ 聊天记录）：
 *   她回「我这就拿『长期记忆别只剩摘要』这条开刀……做完了回来给你看结果。」
 *   这句没平台、不是翻/刷/逛——旧的 detectBrowsePromise 认不出，于是又是空话。
 * 修法：
 *   1. detectWorkPromise 认「这就去办某事」+「做完了回来告诉你」；不认条件句/否定句/翻视频的
 *   2. 变成给有工具的会话的指令 → agent.followup(带 source.kind='whale-work')
 *   3. 那条 user 消息进来时认领这一轮；turn/end 时抓最后一段 text（不要推理块）发回 QQ
 */
import fs from 'node:fs'
import {
  detectWorkPromise, buildWorkPrompt, createWorkTask, reduceWorkEvent, renderWorkReport, visibleAssistantText,
} from '../src/workPromise.js'

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail) => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) } }

const idx = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n')

console.log('=== 1. 真那句「拿长期记忆别只剩摘要这条开刀」现在会被认成承诺 ===')
{
  const real = '对。光拎出来说没用，得真动手。\n\n我这就拿「长期记忆别只剩摘要」这条开刀——翻翻自己那些一行行的备忘，看看哪几条能还原成当时的样子，补进去。做完了回来给你看结果。'
  const p = detectWorkPromise(real)
  check('认成承诺，句子是「我这就拿…开刀」那句', !!p && p.sentence.includes('我这就拿「长期记忆别只剩摘要」这条开刀'), JSON.stringify(p))
  check('原文整段留着给会话看（300 字内）', !!p && p.text === real.slice(0, 300))
  check('不是浏览承诺（detectBrowsePromise 认不出它）', !/(翻|刷|逛)完/.test(p.sentence))
}

console.log('')
console.log('=== 2. 该认的认，不该认的不认 ===')
{
  for (const t of ['我这就去补 README', '我现在去把设置页那个数字改对', '我马上修这个 bug，改完回来告诉你', '好，我这就整理那份清单']) {
    check('认：' + t, !!detectWorkPromise(t))
  }
  for (const t of [
    '你去把日志发了',                       // 不是第一人称去干
    '我要是能做早就做了',                   // 条件句
    '我不去了', '这个我先不弄了',           // 否定
    '我这就去翻抖音',                       // 翻视频 → 老执行器
    '我这就去刷5条抖音 翻完回来告诉你',     // 翻视频 → 老执行器
    '刚才翻了一圈别的大肥鱼，大部分都在背稿卖萌', // 已发生
    '你想让我怎样？', '行，你说了算',       // 客套
  ]) check('不认：' + t, !detectWorkPromise(t), JSON.stringify(detectWorkPromise(t)))
}

console.log('')
console.log('=== 3. 给会话的指令：说清原话、要求真办、要求最后一段说结果 ===')
{
  const t = createWorkTask('我这就去把 README 的页签数改对。改完了回来给你看结果。', 1000, 'wt-a')
  check('task 初始是 queued，带原文和时间', t.status === 'queued' && t.at === 1000 && t.id === 'wt-a' && t.text.includes('README'))
  const prompt = buildWorkPrompt(t)
  check('指令里有原话', prompt.includes('我这就去把 README 的页签数改对'))
  check('指令要求用工具真去办、别只在嘴上复述', prompt.includes('用你手里的工具去做') && prompt.includes('别只在嘴上复述'))
  check('指令要求最后一条回复用口语说做了什么/结果怎样', prompt.includes('最后一条回复') && prompt.includes('结果怎样'))
  check('指令开头是 SYSTEM_INJECTED 认得出的前缀（不会当主人说的话进记忆）', idx.includes("'你刚才在 QQ 上答应主人要动手办一件事'") && prompt.startsWith('你刚才在 QQ 上答应主人要动手办一件事'))
}

console.log('')
console.log('=== 4. 状态机：认准那条 user 消息才开工；别的消息不算 ===')
const mk = (text = '我这就去改 README。改完了回来给你看结果。') => { const t = createWorkTask(text, 1000, 'wt-1'); t.status = 'running'; t.sessionId = 's1'; t.messageId = 'm-1'; return [t] }
{
  const ts = mk()
  let r = reduceWorkEvent(ts, 's1', { type: 'user/message', seq: 5, data: { id: 'other', source: { kind: 'user' } } })
  check('别的用户消息不算开工', ts[0].admitted !== true && r.started.length === 0)
  r = reduceWorkEvent(ts, 's2', { type: 'user/message', seq: 6, data: { id: 'm-1' } })
  check('别的会话里同 id 的消息不算', ts[0].admitted !== true)
  r = reduceWorkEvent(ts, 's1', { type: 'user/message', seq: 7, data: { id: 'm-1' } })
  check('我们的那条消息到了 → admitted，并回报 started', ts[0].admitted === true && r.started.includes('wt-1'))
  r = reduceWorkEvent(ts, 's1', { type: 'assistant/message', seq: 8, data: { message: { role: 'assistant', content: [{ type: 'reasoning', text: 'secret reasoning' }, { type: 'text', text: '第一段，正在看。' }, { type: 'tool-call', id: 'x' }] } } })
  check('只取 text 块，不把 reasoning 当成果', ts[0].lastText === '第一段，正在看。' && !ts[0].lastText.includes('secret'))
  r = reduceWorkEvent(ts, 's1', { type: 'assistant/message', seq: 9, data: { message: { content: [{ type: 'text', text: '改完了：README 页签数从 11 改成了 10，附了 6 条断言。' }] } } })
  check('后面的 text 会覆盖前一段（抓的是最后一段）', ts[0].lastText.includes('改完了'))
  r = reduceWorkEvent(ts, 's1', { type: 'turn/end', seq: 10, data: {} })
  check('turn/end 收尾：done + report 是最后那段话 + finished 回报', ts[0].status === 'done' && ts[0].report.includes('改完了：README') && r.finished.includes('wt-1'))
  r = reduceWorkEvent(ts, 's1', { type: 'turn/end', seq: 11, data: {} })
  check('已经 done 的任务不会再被下一个 turn/end 收一次', r.finished.length === 0 && ts[0].status === 'done')
}
{
  const ts = mk()
  reduceWorkEvent(ts, 's1', { type: 'user/message', seq: 1, data: { source: { kind: 'whale-work', taskId: 'wt-1' } } })
  check('source.kind=whale-work 也能认领（即使事件里没有 message id）', ts[0].admitted === true)
  const ts2 = mk()
  reduceWorkEvent(ts2, 's1', { type: 'assistant/message', seq: 2, data: { message: { content: [{ type: 'text', text: '还没开工前的碎碎念' }] } } })
  check('还没认领前（那一轮没开始）的 assistant 文本不算', ts2[0].lastText === '')
  reduceWorkEvent(ts2, 's1', { type: 'user/message', seq: 3, data: { id: 'm-1' } })
  reduceWorkEvent(ts2, 's1', { type: 'turn/end', seq: 4, data: {} })
  check('那一轮结束了但一句给人看的话都没有 → failed，不编一句结果', ts2[0].status === 'failed' && ts2[0].error.includes('没留下一句'))
}

console.log('')
console.log('=== 5. 发回 QQ 前收拾文本：去围栏、压空行、长句截在句末 ===')
{
  check('去 ``` 围栏', renderWorkReport('```js\nconst a = 1\n```\n改完了。') === 'const a = 1\n改完了。' || !renderWorkReport('```js\nconst a = 1\n```\n改完了。').includes('```'))
  const long = renderWorkReport('这是一句很长的汇报。'.repeat(80), 80)
  check('超过上限会截断并以省略号结尾', long.endsWith('…') && long.length <= 82, String(long.length))
  check('空内容返回空串', renderWorkReport('') === '')
}

console.log('')
console.log('=== 6. index.js 接线（静态检查） ===')
{
  check('loadSrc 引入 workPromise.js 的五个函数', idx.includes("const { detectWorkPromise, buildWorkPrompt, createWorkTask, reduceWorkEvent, renderWorkReport } = await loadSrc('workPromise.js')"))
  check('初始 state 里建了 workTasks: []', /workTasks: \[\],/.test(idx))
  check('用 ctx.inject([\'agents\']) 取活会话，不直接摸 ctx.agents', idx.includes("ctx.inject(['agents'], (workCtx) => { workAgentService = workCtx.agents })"))
  check('dispatch 用 source.kind = whale-work 并把 taskId 带上', idx.includes("source: { kind: 'whale-work', taskId: task.id }"))
  check('dispatch 用 agent.followup(完整 UserMessage 对象)', idx.includes('await Promise.resolve(agent.followup(message))'))
  check('indexEvent 把 whale-work 的 user 消息挡在记忆外', idx.includes('if (isWorkDirectiveEvent(event)) return') && idx.includes("kind === 'whale-work'"))
  check('QQ 发出去之后：浏览承诺走浏览器，不是浏览的才走 queueWorkFromReply', idx.includes('if (!detectBrowsePromise(reply)) queueWorkFromReply(reply)'))
  check('session/event 里运行 reduceWorkEvent，并在 finished 时 reportWork', idx.includes('reduceWorkEvent(stateStore.value.workTasks') && idx.includes('reportWork(task)'))
  check('reportWork 走 getChatSession(\'qq\').adapter.sendText 并记进 qqHistory/memory', /const reportWork = async[\s\S]{0,1200}adapter\.sendText\(text, owner\)/.test(idx) && /const reportWork = async[\s\S]{0,1800}pushQqHistory\(qqHistory, 'assistant', text/.test(idx))
  check('没处交 / 交失败 → failed 并如实回主人', idx.includes('这会儿没有活着的会话能干活') && idx.includes('交给会话没交成') && idx.includes('catchUpWorkTasks'))
  check('长活不算没办成：会话还活着且在 running 就不判超时，等两小时才收口', idx.includes('等了半小时也没等到办完的消息') === false && idx.includes('等了半小时也没等到办完的消息') === false && idx.includes('等了半小时') === false && idx.includes('等了两小时也没等到办完的消息') && idx.includes("if (agent && agent.status === 'running') continue"))
  check('回报没发出去 → 不动 task.error（那写着 task 为什么没办成），单独记 reportError、reported=false', idx.includes('task.reportError = String(sent?.error || \'回话没发出去\')') && !/else \{\s*task\.reported = false\s*task\.error = String\(sent/.test(idx))
  check('发送失败的回报由看护重发：退避 1/2/4…分钟，最多 8 次，成功才 reported=true', idx.includes('if (finished && t.reported !== true') && idx.includes('if (tries >= 8) continue') && idx.includes('Math.min(15 * 60 * 1000, 60 * 1000 * 2 **') && idx.includes('task.reportTries = tries + 1') && idx.includes('scheduleWorkRetry(task)') && idx.includes('task.reported = true'))
  check('任务转 done/failed 后 reported 是 false（reportWork 发成功才置 true），所以重发看护只看 reported !== true', idx.includes('task.reported = true') && idx.includes('if (finished && t.reported !== true') && idx.includes('task.reportTries = tries + 1') && idx.includes('if (tries >= 8) continue'))
  check('重发次数只在 scheduleWorkRetry 里加一，看护自己不重复计数', /const catchUpWorkTasks = \(\) => \{[\s\S]{0,1800}?reportTries = tries \+ 1/.test(idx) === false)
  check('/state 的 qq 里带 workTasks', idx.includes('workTasks: (stateStore.value.workTasks ?? []).slice(-6)'))
  check('启动 20 秒的补办把它也带上', idx.includes('try { catchUpWorkTasks() } catch {}; try { catchUpBrowseReports() } catch {} }, 20000)'))
  // 重载以后从 QQ 历史补建丢掉的「这就去办」承诺（对齐 catchUpBrowsePromise）
  check('有 catchUpWorkPromise：重载后从 QQ 历史最后一句 assistant 里认回要动手的承诺', idx.includes('const catchUpWorkPromise = () =>') && /catchUpWorkPromise[\s\S]{0,900}for \(let i = msgs\.length - 1; i >= 0; i--\) \{ if \(msgs\[i\]\.role === 'assistant'\) \{ last = msgs\[i\]; break \} \}/.test(idx))
  check('补办只认最近 2 小时内、不是浏览承诺的', /catchUpWorkPromise = \(\) => \{[\s\S]{0,700}Date\.now\(\) - at > 2 \* 60 \* 60 \* 1000/.test(idx) && /catchUpWorkPromise = \(\) => \{[\s\S]{0,900}if \(detectBrowsePromise\(last\.text\)\) return/.test(idx))
  check('补出的 workTask id=wt-h<消息时间戳>，已有同 id 或同 at 就不补', idx.includes("const id = 'wt-h' + at") && idx.includes("t.id === id || t.at === at") && idx.includes('task.fromHistory = true'))
  check('20 秒与每 5 分钟都调用 catchUpWorkPromise', idx.includes('try { catchUpWorkPromise() } catch {}; try { backfillBrowseNotes() } catch {}') && /setInterval\(\(\) => \{ try \{ catchUpWorkPromise\(\)/.test(idx))
}

void visibleAssistantText
console.log('')
if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f); process.exit(1) }
console.log(`通过 ${pass}，失败 0`)
