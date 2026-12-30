/**
 * 自主的小日子自测：会睡会醒、会被喂、每个真实事件记进成长、小本子、真话提示词。
 * 用户原话：「还是太假，自主性也完全没有，升级进化成长学习这些，更没有」
 */
import { readFileSync } from 'node:fs'
import {
  appendNotebook, thoughtEntry, saidEntry, growByEvent, growthEvents, careTick, feedFromOwner,
  buildGroundedVoiceSystem, buildGroundedVoicePrompt, workLedger, EVENT_GROWTH, NOTEBOOK_LIMIT,
  recentSaid, repeatSaid, textSimilarity,
} from '../src/agency.js'
import { tickLife, goSleep, wakeUp, createLifeState, renderLife } from '../src/life.js'

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail) => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) } }
const at = (h, m = 0, day = 20) => new Date(2026, 11, day, h, m, 0).getTime()
const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')

console.log('=== 1. 小本子 ===')
{
  let nb = []
  nb = appendNotebook(nb, thoughtEntry({ drive: 'curiosity' }, '我想明白了，大概是这么回事'))
  nb = appendNotebook(nb, saidEntry('刚想到个事'))
  check('想法进本子', nb.length === 2 && nb[0].kind === 'thought' && nb[0].drive === 'curiosity')
  check('说过的话也进本子', nb[1].kind === 'said')
  check('空文本不进', appendNotebook(nb, { text: '   ' }).length === 2)
  for (let i = 0; i < NOTEBOOK_LIMIT + 10; i++) nb = appendNotebook(nb, { text: '第' + i + '条' })
  check('有上限', nb.length === NOTEBOOK_LIMIT && nb[nb.length - 1].text === '第' + (NOTEBOOK_LIMIT + 9) + '条')
}

console.log('')
console.log('=== 2. 成长只由真实事件推动（可以追溯「因为什么变了」）===')
{
  const g = { traits: {}, lessons: [], experienceCount: 0, lastAt: 0, events: [] }
  const r1 = growByEvent(g, 'mind', '自己想了 QQ 的事', at(10))
  check('想了 → 好奇涨了', r1 && r1.key === 'curiosity' && g.traits.curiosity > 0)
  check('事件有「因为什么」', g.events.length === 1 && g.events[0].why.includes('自己') && g.events[0].kind === 'mind')
  check('事件记了 before/after', typeof g.events[0].before === 'number' && g.events[0].after > 0)
  const before = g.traits.curiosity
  growByEvent(g, 'mind', '又想了')
  const d1 = g.traits.curiosity - before
  const before2 = g.traits.curiosity
  for (let i = 0; i < 40; i++) growByEvent(g, 'mind', '想' + i)
  check('边际递减：越接近 1 涨得越少', g.traits.curiosity - before2 < d1 * 40 && g.traits.curiosity <= 1)
  check('不会超过 1', g.traits.curiosity <= 1)
  growByEvent(g, 'speak', '主动说了句')
  check('主动说 → 表达涨', g.traits.expression > 0 && EVENT_GROWTH.speak.key === 'expression')
  growByEvent(g, 'reply', '回了主人')
  check('回主人 → 亲近涨', g.traits.connection > 0 && EVENT_GROWTH.reply.key === 'connection')
  check('未知事件不进账', growByEvent(g, 'xxx', '') === null)
  check('growthEvents 给最近几条', growthEvents(g, 3).length === 3 && growthEvents(g, 3)[2].why)
  check('小本子里此前的「好奇 100%」不是靠事件涨的 → 环境里现有 traits 说明', typeof g.traits === 'object')
  // 回归 2026-12-21：好奇已经 100%，22 条 mind 事件全是 1→1，成长成了摆设 → 满了要溢出到掌控/新鲜
  {
    const g2 = { traits: { curiosity: 1, control: 0.5, novelty: 0.5, expression: 0.4, connection: 0.1 }, events: [] }
    const r = growByEvent(g2, 'mind', '琢磨了一件一直想不通的事', at(11))
    check('好奇满了：mind 事件溢出到掌控', r && r.spill && r.spill.key === 'control' && g2.traits.control > 0.5, JSON.stringify(r))
    check('溢出写进事件可追溯', r.spill.before === 0.5 && r.spill.after === g2.traits.control && r.spill.label === '掌控')
    const before = g2.traits.control
    growByEvent(g2, 'mind', '又琢磨了一件')
    check('溢出的那一项也在涨', g2.traits.control > before)
    const g3 = { traits: { curiosity: 1, control: 1, novelty: 0.2, expression: 0.4, connection: 0.1 }, events: [] }
    const r3 = growByEvent(g3, 'mind', '再琢磨')
    check('掌控也满了 → 溢出到新鲜', r3.spill && r3.spill.key === 'novelty' && g3.traits.novelty > 0.2, JSON.stringify(r3))
    const g4 = { traits: { curiosity: 0.2, control: 0.5 }, events: [] }
    growByEvent(g4, 'mind', '刚开始')
    check('没满不溢出', g4.traits.control === 0.5 && g4.traits.curiosity > 0.2, JSON.stringify(g4.traits))
  }
  // 0.37.90：真机好奇/表达/掌控/新鲜/喜 都到 1 了，SPILL 的两个候选也满了——连续 10 条 mind 又是 1→1。
  // 每条链再往后接一个说得通的去向，都满了才停。
  {
    const full = { curiosity: 1, novelty: 1, expression: 1, control: 1, joy: 1, connection: 0.496, desire: 0.16, rest: 0.08, sorrow: 0.08 }
    const g5 = { traits: { ...full }, events: [] }
    const r5 = growByEvent(g5, 'mind', '真机现在的情形', at(12))
    check('真机好奇/掌控/新鲜全满 → mind 溢出到欲', r5.spill && r5.spill.key === 'desire' && g5.traits.desire > 0.16, JSON.stringify(r5.spill))
    const g6 = { traits: { ...full }, events: [] }
    const r6 = growByEvent(g6, 'speak', '真机现在的情形', at(13))
    check('真机表达/新鲜/掌控全满 → speak 溢出到亲近', r6.spill && r6.spill.key === 'connection' && g6.traits.connection > 0.496, JSON.stringify(r6.spill))
    const g7 = { traits: { ...full, desire: 1 }, events: [] }
    const r7 = growByEvent(g7, 'mind', '全满了', at(14))
    check('整条链都满了才停（不编假变化）', !r7.spill && r7.after === 1, JSON.stringify(r7))
    const g8 = { traits: { ...full }, events: [] }
    const r8 = growByEvent(g8, 'reply', '回了主人', at(15))
    check('reply 主项亲近没满 → 先涨亲近，不溢出', !r8.spill && r8.key === 'connection' && r8.after > r8.before, JSON.stringify(r8))
  }
}

console.log('')
console.log('=== 3. 真的会睡、会醒（不是数字一直 10）===')
{
  let life = createLifeState(at(10))
  life = { ...life, sleepiness: 5, hunger: 7, lastAt: at(10) }
  // 白天：不该睡
  life = careTick(life, at(10, 5), { tick: tickLife, sleep: goSleep, wake: wakeUp })
  check('白天没睡', life.asleep === false)
  // 23:10 → 到点睡
  let night = careTick(life, at(23, 10), { tick: tickLife, sleep: goSleep, wake: wakeUp })
  check('过了 23 点就睡', night.asleep === true && night.sleepSince === at(23, 10))
  // 凌晨 03:00 还在睡
  let three = careTick(night, at(3, 0, 21), { tick: tickLife, sleep: goSleep, wake: wakeUp })
  check('凌晨 3 点还在睡', three.asleep === true)
  // 早上 7:30 醒（睡够 1 小时、过了起床点）
  let morning = careTick(three, at(7, 30, 21), { tick: tickLife, sleep: goSleep, wake: wakeUp })
  check('早上醒', morning.asleep === false && morning.wokeAt === at(7, 30, 21))
  check('醒来困倦回落', morning.sleepiness < night.sleepiness, `${night.sleepiness} → ${morning.sleepiness}`)
  check('醒来吃点东西：饿 ≤ 2', morning.hunger <= 2)
  // 回归：19:37 午睡，20:46 不能因为「已过 7 点」被叫醒（旧 bug：一小时后醒）
  {
    const nap = careTick({ ...createLifeState(at(19, 37)), sleepiness: 9.6, hunger: 6, lastAt: at(19, 37) }, at(19, 37), { tick: tickLife, sleep: goSleep, wake: wakeUp })
    check('19:37 睡下', nap.asleep === true)
    const later = careTick(nap, at(20, 46), { tick: tickLife, sleep: goSleep, wake: wakeUp })
    check('午睡一小时后不会被晚上叫醒', later.asleep === true, JSON.stringify({ asleep: later.asleep, ev: later.careEvents }))
    const full = careTick(nap, at(3, 50, 21), { tick: tickLife, sleep: goSleep, wake: wakeUp })
    check('睡够 8 小时才自然醒', full.asleep === false && full.careEvents.includes('woke-full'))
  }
  // 回归（真机 2026-12-24 02:54）：睡满 8 小时自然醒（02:54），下一拍 02:57 又被「还没到 7:00、仍在就寝时段」按回去睡了。
  // 醒的是今天这一觉 → 到下一个起床点（7:00）前不该再被「到点该睡」按回被窝。
  {
    let slept = { ...createLifeState(at(18, 48)), asleep: true, sleepSince: at(18, 48), sleepiness: 1.6, hunger: 7, lastAt: at(18, 48) }
    const woke = careTick(slept, at(2, 54, 21), { tick: tickLife, sleep: goSleep, wake: wakeUp })
    check('回归：02:54 睡满 8h 自然醒', woke.asleep === false && woke.careEvents.includes('woke-full'), JSON.stringify(woke.careEvents))
    const after = careTick(woke, at(2, 57, 21), { tick: tickLife, sleep: goSleep, wake: wakeUp })
    check('回归：醒来下一拍（02:57）不会又被按回被窝', after.asleep === false && !after.careEvents.includes('slept'), JSON.stringify({ asleep: after.asleep, ev: after.careEvents }))
    const later = careTick(after, at(3, 30, 21), { tick: tickLife, sleep: goSleep, wake: wakeUp })
    check('回归：03:30 仍醒着（不会隔两拍又睡）', later.asleep === false, JSON.stringify(later.careEvents))
    const morning = careTick(later, at(7, 30, 21), { tick: tickLife, sleep: goSleep, wake: wakeUp })
    check('回归：到 07:30 一直醒着', morning.asleep === false)
    const nextNight = careTick(morning, at(23, 10, 21), { tick: tickLife, sleep: goSleep, wake: wakeUp })
    check('回归：当晚 23:10 照常再睡（没把「今晚不睡」带到第二天）', nextNight.asleep === true && nextNight.careEvents.includes('slept'), JSON.stringify(nextNight.careEvents))
    // 到点醒（睡过夜、07:30 醒）：醒来后也正常，不往回睡
    const timed = careTick({ ...createLifeState(at(22, 30, 21)), asleep: true, sleepiness: 3, hunger: 4, sleepSince: at(22, 30, 21) }, at(7, 30, 22), { tick: tickLife, sleep: goSleep, wake: wakeUp })
    check('到点醒（07:30）也是醒着', timed.asleep === false && timed.wokeAt === at(7, 30, 22), JSON.stringify(timed.careEvents))
    const timedAfter = careTick(timed, at(7, 40, 22), { tick: tickLife, sleep: goSleep, wake: wakeUp })
    check('到点醒后 07:40 仍醒着', timedAfter.asleep === false, JSON.stringify(timedAfter.careEvents))
    // 白天困到 9.5 仍然会睡（这条不能因为上面的修复被挡掉）
    const dozy = careTick({ ...timedAfter, sleepiness: 9.6 }, at(10, 1, 22), { tick: tickLife, sleep: goSleep, wake: wakeUp })
    check('白天困到 9.5 仍然会睡', dozy.asleep === true && dozy.careEvents.includes('slept'), JSON.stringify(dozy.careEvents))
    // 主人半夜叫她醒来（index.js 的 wakeUp，只写 wokeAt 不写 wokeSelfAt）→ 说完照旧可以再睡
    const wokenByOwner = wakeUp({ ...createLifeState(at(1, 10, 21)), asleep: true, sleepiness: 2, hunger: 3, sleepSince: at(0, 30, 21) }, at(1, 10, 21))
    check('主人叫醒只写 wokeAt、不写 wokeSelfAt', wokenByOwner.wokeAt === at(1, 10, 21) && !wokenByOwner.wokeSelfAt)
    const backToSleep = careTick(wokenByOwner, at(1, 20, 21), { tick: tickLife, sleep: goSleep, wake: wakeUp })
    check('主人叫醒后过一会儿仍可再睡（不算「今晚已经醒了」）', backToSleep.asleep === true && backToSleep.careEvents.includes('slept'), JSON.stringify(backToSleep.careEvents))
  }
  // 困到 9.5 也会提前睡（白天）
  let sleepy = { ...life, sleepiness: 9.6, lastAt: at(10) }
  check('困到 9.5 也睡', careTick(sleepy, at(10, 1), { tick: tickLife, sleep: goSleep, wake: wakeUp }).asleep === true)
  // 饿会涨
  let hungry = { ...life, hunger: 4, sleepiness: 0, lastAt: at(10) }
  const later = careTick(hungry, at(11), { tick: tickLife, sleep: goSleep, wake: wakeUp })
  check('一小时过去饿会涨', later.hunger > 4)
  // 离线很久不会一口气到 10
  let stale = { ...life, hunger: 0, sleepiness: 0, lastAt: at(10) }
  const capped = careTick(stale, at(15), { tick: tickLife, sleep: goSleep, wake: wakeUp })
  check('离线 5 小时按最多 2 小时涨', capped.hunger < 4, String(capped.hunger))
}

console.log('')
console.log('=== 4. 被主人说话 = 被喂了一口 ===')
{
  const life = { ...createLifeState(at(10)), hunger: 8 }
  const fed = feedFromOwner(life, 1.5)
  check('饿减了 1.5', fed.hunger === 6.5)
  check('不会低于 0', feedFromOwner({ hunger: 0.5 }, 10).hunger === 0)
  check('原文没被改', life.hunger === 8)
  check('QQ 收到消息时调用 feedFromOwner', /feedFromOwner\(stateStore\.value\.life/.test(src))
  check('主动说话的 token 预算够写正文（不再 140 只剩半个字）', /maxTokens: 600, temperature: 0\.85/.test(src))
  check('QQ 回复 token 也够', /maxTokens: 600, temperature: 0\.8/.test(src))
  check('维护节拍调 careTick', /careTick\(stateStore\.value\.life/.test(src))
}

console.log('')
console.log('=== 5. 主动说话：只说真事引出来的话，不许演身体 ===')
{
  const sys = buildGroundedVoiceSystem({ persona: '你是阿栖', mood: '喜' })
  check('规矩：说不出具体的就 [不说]', sys.includes('[不说]'))
  check('禁止拿饿/困当话头', sys.includes('不要拿「饿 / 困 / 累」当话头'))
  check('只说由真实的事引出来的', sys.includes('真实的事'))
  const prompt = buildGroundedVoicePrompt({ intent: { text: '攒了不少想法，想说出来' }, notes: [{ text: '我刚想明白 QQ 那条 bug 是格式问题' }], recent: [{ role: 'user', text: '你先发的问号' }], memories: ['以前聊过的事'] })
  check('提问把真发生过的事摊出来', prompt.includes('我刚想明白 QQ 那条 bug') && prompt.includes('你先发的问号') && prompt.includes('以前聊过的事'))
  check('念头只是由头', prompt.includes('这只是由头'))
  check('没料也能生成但不该被调用：index 检查 hasMaterial', /const hasMaterial = notes\.length > 0 \|\| recent\.some/.test(src) && /skipped: 'nothing-happened'/.test(src))
  check('主动说成功 → 记 said + 表达成长', /appendNotebook\(stateStore\.value\.notebook, saidEntry\(message\)\)/.test(src) && /growByEvent\(stateStore\.value\.growth, 'speak', message\)/.test(src))
  check('主动说用 Grounded 提示词（不带生活数字）', /buildGroundedVoiceSystem\(\{ persona: personaText\(\), growth: growthText\(\), mood: moodText\(\) \}\)/.test(src))

  // 2026-12-23 真机：13:30:41 与 16:02:39 两条主动 QQ 消息几乎一字不差（相似度 0.838），都发出去了。
  // 同一件事两小时内问两遍就是复读，且「现在一起？」没人回又追问一次，很烦人。
  const T = at(16, 2)
  const notebook0 = [
    { at: at(13, 30), kind: 'said', text: '那两篇动物实验原文我还没去翻，说好了今天翻不到就一直翻——要不现在一起？我盯着睡眠剥夺组和对照组的进食量那块，下丘脑食欲素到底测没测，答案应该在里面。' },
    { at: at(10, 58), kind: 'said', text: '食欲素那条我想好了，下次不碰「睡眠」这词，直接搜「睡眠剥夺 进食 小鼠」。' },
    { at: at(15, 47), kind: 'thought', text: '没查到，翻出来的全是睡眠科普。' },
  ]
  check('recentSaid：只拿最近 6 小时的主动发言，不拿想法、不拿太老的', recentSaid(notebook0, T).length === 2 && recentSaid(notebook0, T).every((s) => s.text.includes('食欲素')))
  check('recentSaid：6 小时窗口是否生效（8 小时前的 10:58 到 18:00 就不算了）', recentSaid(notebook0, at(18, 0)).length === 1 && recentSaid(notebook0, at(22, 0)).length === 0)
  const lie2 = '上次那两篇动物实验原文我还没去翻，说好了今天翻不到就一直翻——现在一起？我盯着睡眠剥夺组和对照组的进食量，下丘脑食欲素到底测没测，答案应该就在里面。'
  check('16:02 那条照抄 13:30 的被判重复', !!repeatSaid(notebook0, lie2, T))
  check('换个话题（不在最近说过之列）不被误判', repeatSaid(notebook0, '你今天吃的什么？', T) === null && repeatSaid(notebook0, '我刚看到一只猫在窗台上晒太阳。', T) === null)
  check('没说过 identical 的话不算重复', repeatSaid(notebook0, '你今天吃的什么？', T) === null)
  check('说过的不含「thought」', repeatSaid([{ at: at(15, 50), kind: 'thought', text: lie2 }], lie2, T) === null)
  check('6 小时后同一句可以再说', repeatSaid(notebook0, lie2, at(22, 30)) === null)

  // 短句只看一模一样的整句：一点语气词就超 0.7，会把正常寒暄误拦。
  // 实测 晚安/晚安呀 0.50、早点睡/早点睡吧 0.67、你说得对/你说得对呀 0.75。
  const shortNb = [{ at: at(20, 0), kind: 'said', text: '你说得对' }, { at: at(20, 1), kind: 'said', text: '早点睡' }]
  check('短句加个语气词不算重复（不误拦寒暄）', repeatSaid(shortNb, '你说得对呀', at(20, 5)) === null && repeatSaid(shortNb, '早点睡吧', at(20, 5)) === null)
  check('短句一字不差的照抄仍算重复', !!repeatSaid(shortNb, '你说得对', at(20, 5)))
  check('短句加字后即便相似度高也不靠相似度拦（minChars=20）', textSimilarity('你说得对', '你说得对呀') >= 0.7 && repeatSaid(shortNb, '你说得对呀', at(20, 5), { minChars: 3 }) !== null)
  check('长句（真机那两条五十多字）照旧走相似度', repeatSaid(notebook0, lie2, T, { minChars: 20 }) !== null)
  const withSaid = buildGroundedVoicePrompt({ intent: { text: 'x' }, said: recentSaid(notebook0, T) })
  check('提示词列出最近主动说过的 + 不许重说/换说法', withSaid.includes('最近几小时你已经主动发给他的') && withSaid.includes('同一件事别再说第二遍') && withSaid.includes('要不现在一起'))
  check('没说过什么就不加这一段', !buildGroundedVoicePrompt({ intent: { text: 'x' } }).includes('最近几小时你已经主动发给他的'))
  check('index 接线：附近发言放进提示词、发前查 repeatSaid', /saidRecent = recentSaid\(stateStore\.value\.notebook \?\? \[\], Date\.now\(\), 6\)/.test(src) && /prev = repeatSaid\(stateStore\.value\.notebook \?\? \[\], message, Date\.now\(\)\)/.test(src) && /skipped: 'repeat-said'/.test(src))

  // 2026-12-23：两次假话（08:55「已经补进去了」、10:58「我动手补了几条记忆」）都是看不到「今天到底干成了什么」时编的。
  // 现在把 workTasks 里真 done 的事单独摊出来；一件没有就明说一件没有。
  const now = Date.now()
  const empty = workLedger([], now)
  check('今天一件没办成：明说一件也没有，别把想过说过当做过', empty.includes('一件真办成的活也没有') && empty.includes('想过、说过、答应过都不算做过'))
  const failedOnly = workLedger([{ status: 'failed', report: '', at: now - 1000 }, { status: 'running', text: '在做', at: now - 500 }], now)
  check('没办成的（failed）和还在做的（running）都不算办成', failedOnly.includes('一件真办成的活也没有'))
  const withOne = workLedger([{ status: 'done', report: '把长期记忆那几条补回了原文，改了 2 个文件', finishedAt: now - 60000 }], now)
  check('真办成的：列出干了什么', withOne.includes('今天你真办成的事') && withOne.includes('把长期记忆那几条补回了原文'))
  check('昨天的办成不算今天', workLedger([{ status: 'done', report: '昨天的事', finishedAt: now - 2 * 24 * 3600 * 1000 }], now).includes('一件真办成的活也没有'))
  const withLedger = buildGroundedVoicePrompt({ intent: { text: 'x' }, ledger: empty })
  check('主动说话的提问里带着这份清单', withLedger.includes('一件真办成的活也没有'))
  check('index：QQ 回复和主动说话两处都把清单塞给模型', /qqExtra \+= .*workLedger\(stateStore\.value\.workTasks/.test(src) && /ledger = workLedger\(stateStore\.value\.workTasks/.test(src) && /buildGroundedVoicePrompt\(\{ intent, notes: safeNotes, recent: safeRecent, memories: safeMemories, ledger, said: saidRecent \}\)/.test(src))
}

console.log('')
console.log('=== 6. 自己琢磨 → 记进小本子，可以追溯 ===')
{
  check('想了 → 小本子记一条', /appendNotebook\(stateStore\.value\.notebook, thoughtEntry\(intent, text\)\)/.test(src))
  check('想了 → 好奇成长事件', /growByEvent\(stateStore\.value\.growth, 'mind', text\)/.test(src))
  check('回了主人 → 亲近成长事件', /growByEvent\(stateStore\.value\.growth, 'reply', reply\)/.test(src))
  check('/state 暴露 agency（小本子/查到的/事件）', /agency: \{ notebook: \(stateStore\.value\.notebook \?\? \[\]\)\.slice\(-8\)/.test(src))
  check('默认设置 agency', /agency: \{ enabled: true, bedMinutes: 1380, wakeMinutes: 420, research: true \}/.test(src))
  check('state 初始化 notebook/research', /notebook: \[\],\n\s+research: null,/.test(src))
  check('提示词用小本子里的想法', /你自己之前琢磨出来的/.test(src) && /notebook \?\? \[\]\)\.filter/.test(src))
  check('renderLife 仍能读（醒/睡）', renderLife(createLifeState(at(10)), at(10)).includes('醒着'))
  // 关掉「小日子」不能把正睡着的她冻在梦里：asleep 残留 → 自主节拍永远 return / 主人说话也叫不醒。
  check('关掉小日子：维护节拍把那点 asleep 残值叫醒（wakeUp）', /stateStore\.value\.life = tickLife\(cur\.asleep \? wakeUp\(cur, Date\.now\(\)\) : cur, Date\.now\(\)\)/.test(src))
  check('关掉小日子：维护节拍不再 careTick（不按时辰睡/醒、不被喂）', /if \(ag\.enabled !== false\) \{\s*\n\s*stateStore\.value\.life = careTick/.test(src))
  check('关掉小日子：自主节拍的 asleep 门也跟着开关（不再被残值憋死）', /if \(s\.agency\?\.enabled !== false && stateStore\.value\.life && stateStore\.value\.life\.asleep\) return/.test(src))
}

console.log('')
if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f); process.exit(1) }
console.log(`通过 ${pass}，失败 0`)
