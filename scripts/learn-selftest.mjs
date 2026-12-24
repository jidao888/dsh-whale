/**
 * 自主学习质量自测。
 *
 * 曾经的真实问题：学习模块把助手的思考碎片当成用户事实学进来
 * （「让我看看 settings 是怎么读的」重复了 20+ 条），还有递归回环
 * （把已经学过的条目又学一遍）。噪音会污染记忆召回 —— 宁可少记，
 * 别往记忆里灌垃圾。
 *
 * 因为 learnFrom / LEARN_SKIP / looksLikeFact 是 index.js 的闭包，
 * 这里从源码抽出真实定义来跑，保证测的就是生产代码。
 */
import fs from 'node:fs'
import { MemoryIndex } from '../src/memory.js'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

const src = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8')

// 抽真实定义
function extract(re) {
  const m = src.match(re)
  if (!m) throw new Error('抽取失败: ' + re)
  return m[0]
}
const skipSrc = extract(/const LEARN_SKIP = \[[\s\S]*?\n  \]/)
const sigSrc = extract(/const LEARN_SIGNALS = \[[\s\S]*?\n  \]/)
const looksSrc = extract(/const looksLikeFact = \(text\) => \{[\s\S]*?\n  \}/)
const noiseSrc = extract(/const isLearnedNoise = \(chunk\) => \{[\s\S]*?\n  \}/)

const looksLikeFact = new Function(
  'const LEARN_MIN_CHARS = 12;\n' + skipSrc + '\n' + sigSrc + '\n' + looksSrc + '\nreturn looksLikeFact;',
)()
const isLearnedNoise = new Function(skipSrc + '\n' + noiseSrc + '\nreturn isLearnedNoise;')()

console.log('=== 1. 助手思考碎片不许被学进来 ===')
for (const text of [
  '让我看看 settings 是怎么读的',
  '让我看看源码里怎么拿的',
  'Hmm 也许 state.json 有两份',
  '等等——性格注入发生在系统提醒里',
  '啊哈，找到问题了',
]) {
  check(`挡住思考碎片：${text.slice(0, 22)}`, looksLikeFact(text) === false)
}

console.log('')
console.log('=== 2. 用户真实陈述必须保留 ===')
for (const text of [
  '大肥鱼插件禁止用本地已有的模型，必须插件自己在网络上搜索添加',
  '还有就是大肥鱼是一个独立的插件，不要跟我安装的现有插件混为一谈',
  '我的ouf free model插件你给我整哪里去了',
  '还有就是阿栖的插件名字就叫大肥鱼阿栖而不是设置里的鲸鱼',
]) {
  check(`保留用户事实：${text.slice(0, 22)}`, looksLikeFact(text) === true)
}

// 带反引号代码块的字句是助手操作笔记，不是用户事实 —— 实测学到过
// 「用 `plugin_manager set_plugin ...` 触发重载」这种噪音。
check('带反引号代码的字句不算事实', looksLikeFact('用 `plugin_manager set_plugin include:dsh-whale enabled:false→true` 触发重载，还有必须重载才生效') === false)
check('isLearnedNoise 也清掉这类已入库噪音', isLearnedNoise({ r: 'learned', x: '（阿栖学到）用 `plugin_manager set_plugin include:dsh-whale enabled:false→true` 触发重载，还有必须重载才生效' }) === true)

console.log('')
console.log('=== 3. 已入库噪音的判定（带「学到」前缀）===')
check('「（阿栖学到）让我看看…」判为噪音', isLearnedNoise({ r: 'learned', x: '（阿栖学到）让我看看 settings 是怎么读的' }) === true)
check('「（鲸鱼学到）Hmm…」判为噪音', isLearnedNoise({ r: 'learned', x: '（鲸鱼学到）Hmm 也许 state.json 有两份' }) === true)
// 真机 02:37：压缩摘要的 runtime-context 快照被当主人话，学出「5. 别在无证据时宣布目标完成」；22:58 学出她自己的嘀咕「我在想，会不会是关键词不对…」
check('列表碎片「（阿栖学到）5. 别在无证据时宣布目标完成」判为噪音', isLearnedNoise({ r: 'learned', x: '（阿栖学到）5. 别在无证据时宣布目标完成' }) === true)
check('她自己的嘀咕「（阿栖学到）我在想，会不会是关键词不对…」判为噪音', isLearnedNoise({ r: 'learned', x: '（阿栖学到）我在想，会不会是关键词不对，换个思路，直接找睡眠剥夺那组的下丘脑切片数据' }) === true)
check('「（阿栖学到）我在琢磨这个 bug 怎么修」也判噪音', isLearnedNoise({ r: 'learned', x: '（阿栖学到）我在琢磨这个 bug 怎么修' }) === true)
check('中文序数的用户要求不误伤：「第一，别删功能」', isLearnedNoise({ r: 'learned', x: '（阿栖学到）第一，别删功能；第二，别瞎改' }) === false)
check('递归回环（带 learn:learned 前缀）判为噪音', isLearnedNoise({ r: 'learned', x: '（鲸鱼学到）- [2026-12-13 act] （鲸鱼learn:learned）我的ouf free model插件你给我整哪里去了' }) === true)
check('用户事实不判噪音', isLearnedNoise({ r: 'learned', x: '（阿栖学到）大肥鱼插件禁止用本地已有的模型，必须插件自己在网络上搜索添加' }) === false)
check('非 learned 角色不判噪音', isLearnedNoise({ r: 'user', x: '让我看看 settings 是怎么读的' }) === false)
// 真机 04:38：influence 记「学到」时写的 act 块也叫（阿栖learn:learned），其中 31 条正文本来就该被 LEARN_SKIP 挡掉。
check('act 里的（阿栖learn:learned）「让我看看 settings 是怎么读的」判为噪音', isLearnedNoise({ r: 'act', x: '（阿栖learn:learned）让我看看 settings 是怎么读的' }) === true)
check('act 里的（阿栖learn:learned）「- Objective（逐字意图）…」判为噪音', isLearnedNoise({ r: 'act', x: '（阿栖learn:learned）- Objective（逐字意图）：完成「大肥鱼阿栖」DSH 插件' }) === true)
check('act 里的（阿栖learn:learned）「- [2026-12-13 act] …」判为噪音', isLearnedNoise({ r: 'act', x: '（阿栖learn:learned）- [2026-12-13 act] （鲸鱼learn:learned）我的ouf free model插件你给我整哪里去了' }) === true)
check('act 里的（阿栖learn:learned）带反引号的也算噪音', isLearnedNoise({ r: 'act', x: '（阿栖learn:learned）用 `plugin_manager set_plugin` 触发重载，还有必须重载才生效' }) === true)
check('act 里（阿栖learn:learned）的用户事实不误删', isLearnedNoise({ r: 'act', x: '（阿栖learn:learned）大肥鱼插件禁止用本地已有的模型，必须插件自己在网络上搜索添加' }) === false)
check('其它 act（自己翻的/自己琢磨的）不归学习清理管', isLearnedNoise({ r: 'act', x: '（阿栖自己去翻的）让我看看 settings 是怎么读的' }) === false && isLearnedNoise({ r: 'act', x: '（阿栖自己琢磨）让我看看 settings 是怎么读的' }) === false)
// 真机 05:52：上一条清完后还残留 7 条 goal/checkpoint 自述碎片（开头是「用户仍是「全做到…」的持久目标）」之类）
check('goal 提醒碎片 act「用户仍是「全做到、别停、别删功能」的持久目标）/ …」判噪音', isLearnedNoise({ r: 'act', x: '（阿栖learn:learned）用户仍是「全做到、别停、别删功能」的持久目标） / 没查到就是没查到，别拿它们当答案' }) === true)
check('goal 碎片 act「持久目标「全做到、别停、别删功能」）…」判噪音', isLearnedNoise({ r: 'act', x: '（阿栖learn:learned）持久目标「全做到、别停、别删功能」） / - 20:44:23 expression → 调模型成功' }) === true)
check('goal 碎片 learned「用户「全做到、别停、别删功能」持久目标）」判噪音', isLearnedNoise({ r: 'learned', x: '（阿栖学到）用户「全做到、别停、别删功能」持久目标）' }) === true)
check('goal 碎片 act「目标轮次 49/256 进行中，用户仍是…」判噪音', isLearnedNoise({ r: 'act', x: '（阿栖learn:learned）目标轮次 49/256 进行中，用户仍是「全做到、别停、别删功能」的持久目标） / case B（最近说的是超窗/别的话题：正常发出）' }) === true)
check('用户自己说的持久目标偏好不误删：「我们做的目标是别删功能」', isLearnedNoise({ r: 'learned', x: '（阿栖学到）我们做的目标是别删功能，新版要保留旧功能' }) === false)
check('用户陈述「持久目标定成…」开头不算提醒碎片', isLearnedNoise({ r: 'learned', x: '（阿栖学到）持久目标定成 minimax 的编程额度，别再自动轮换' }) === false)

console.log('')
console.log('=== 4. MemoryIndex.prune 要正确重建索引 ===')
{
  const store = { value: { memory: { chunks: [], nextId: 1 } }, schedule() {}, dispose() {} }
  const idx = new MemoryIndex(store)
  const fact = '大肥鱼插件禁止用本地已有的模型，必须插件自己在网络上搜索添加'
  const noise = '（阿栖学到）让我看看 settings 是怎么读的'
  const fact2 = '还有就是大肥鱼是一个独立的插件，不要跟我安装的现有插件混为一谈'
  idx.add({ sessionId: 's1', seq: 1, time: 1, role: 'user', text: fact })
  idx.add({ sessionId: 's1', seq: 2, time: 2, role: 'learned', text: noise })
  idx.add({ sessionId: 's1', seq: 3, time: 3, role: 'user', text: fact2 })
  const before = idx.size
  const removed = idx.prune((c) => c.r === 'learned' && /让我看看/.test(c.x))
  check(`prune 删掉 ${removed} 条`, removed === 1 && idx.size === before - 1, `removed=${removed} size=${idx.size}`)
  check('删完还能搜到保留的事实', idx.search('大肥鱼').length > 0, `hits=${idx.search('大肥鱼').length}`)
  check('被删的搜不到了', idx.search('让我看看').length === 0)
  const hits = idx.search('插件')
  check('索引没有损坏（搜索结果都带 text）', hits.every((h) => typeof h.text === 'string'))
  check('prune 幂等：再跑一次删 0 条', idx.prune((c) => c.r === 'learned' && /让我看看/.test(c.x)) === 0)
}

console.log('')
console.log('=== 5. 每轮最多学几条（learning.maxPerTurn）===')
{
  // 设置页有「每轮最多学几条」，默认 3。以前 extractLearnables 固定用 LEARN_MAX_PER_TURN=3，
  // learnFrom 从没把设置传进去：填 1 还是 10 都只学 3 条。
  const exSrc = extract(/const extractLearnables = \(text, max = LEARN_MAX_PER_TURN\) => \{[\s\S]*?\n  \}/)
  const extractLearnables = new Function(
    'looksLikeFact',
    'const LEARN_MIN_CHARS = 12; const LEARN_MAX_PER_TURN = 3;\n' + exSrc + '\nreturn extractLearnables;',
  )(looksLikeFact)
  // 每句都要带至少两个 LEARN_SIGNALS 里的词（是/叫/用/配置/我的/不要/必须…），不然 looksLikeFact 自己就判掉。
  const block = [
    '大肥鱼插件禁止用本地已有的模型，必须是我说的那样。',
    '我的大肥鱼是一个独立的插件，不要和别的混为一谈。',
    '我的插件名字叫大肥鱼阿栖，这是必须的。',
    '我的电脑用的是 Windows 11，这个是配置好的。',
    '我家里的网络地址是 192.168.1.1，别乱动。',
  ].join('')
  const d3 = extractLearnables(block)
  check('不传上限：保持默认 3 条', d3.length === 3, `got ${d3.length}`)
  const m1 = extractLearnables(block, 1)
  check('设置改成 1：只学 1 条', m1.length === 1 && m1[0].includes('大肥鱼插件禁止'), JSON.stringify(m1).slice(0, 120))
  const m5 = extractLearnables(block, 5)
  check('设置改成 5：五句事实都学（原来最多 3）', m5.length === 5, `got ${m5.length}`)
  check('设置改成 10（超过句数）：能学多少学多少', extractLearnables(block, 10).length === 5)
  check('非法值：回到默认 3', extractLearnables(block, 0).length === 3 && extractLearnables(block, 'abc').length === 3 && extractLearnables(block, -2).length === 3)
  check('index：learnFrom 把设置传给了 extractLearnables', /const items = extractLearnables\(text, s\.learning\?\.maxPerTurn\)/.test(src))
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
