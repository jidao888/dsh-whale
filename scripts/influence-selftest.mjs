/**
 * 「功能互相影响」自测（除免费模型外）。
 *
 * 目标第 5 项要求：除免费模型外所有功能可互相影响。这条的落点是
 * index.js 里的 influence() 影响总线：
 *   1. 推动情绪（applyStimulus）
 *   2. 写思维树
 *   3. 写长期记忆
 *
 * 重点守的是一个曾经真实存在的 bug：weight=0 本意是「只计数、不回推情绪」
 * （自主念头是情绪驱动出来的，再回推就自激），但旧实现只看 detail 有没有内容，
 * 不看 weight —— 于是情绪→念头→情绪 形成正反馈。
 *
 * influence 是 index.js 的闭包，不能直接 import，所以这里做两件事：
 *   - 源码级断言：确认 weight=0 的判定确实参与情绪推送条件
 *   - 语义级断言：用 persona.applyStimulus 验证「空刺激不推情绪」这个前提本身成立
 */
import fs from 'node:fs'
import { INTENT_TEMPLATES } from '../src/inner.js'
import { applyStimulus, createEmotionState, decayState } from '../src/persona.js'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

const src = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8')

console.log('=== 1. 影响总线的结构 ===')
check('存在 influence 函数', /const influence\s*=\s*\(\{/.test(src))
check('有心情绪映射表 INFLUENCE_EMOTION', src.includes('INFLUENCE_EMOTION'))
check('会调用 applyStimulus 推情绪', src.includes('applyStimulus('))
check('会写思维树 addMindNode', src.includes('addMindNode('))
check('会写长期记忆 memory.add', src.includes('memory.add('))
for (const key of ['sv:like', 'sv:comment-sent', 'chat:send', 'chat:reply', 'chat:seek', 'chat:moments', 'learn:learned', 'maintain:ran', 'auto:intent']) {
  check(`映射表包含 ${key}`, src.includes(`'${key}'`))
}
// 免费模型池不应参与互相影响
check('影响总线里没有免费的模型池来源（池已移除）', !/source:\s*'pool'/.test(src))

console.log('')
console.log('=== 2. weight=0 不许回推情绪（回归 bug）===')
{
  // weight=0 的本意：只计数，不推情绪。条件必须同时含 weight 判断与内容判断。
  // 找情绪推送那段的 if 条件。
  const m = src.match(/if\s*\(\s*settings\(\)\.mood\.enabled\s*&&[^)]*\)/)
  const cond = m ? m[0] : ''
  check('情绪推送的条件里带 weight 判断', /weight\s*>=\s*1/.test(cond), cond)
  check('情绪推送的条件里也要求内容非空', /summary\.length\s*>\s*0/.test(cond), cond)
  // 确认 weight=0 的那几处调用确实传了 weight:0
  const weightZeroCount = (src.match(/weight:\s*0/g) || []).length
  check('存在 weight:0 的调用（只计数场景）', weightZeroCount >= 3, `count=${weightZeroCount}`)
}

console.log('')
console.log('=== 3. applyStimulus 语义：空刺激不能推情绪 ===')
{
  const base = createEmotionState()
  const emptyStimulus = applyStimulus(base, '')
  check('空刺激不改变情绪', JSON.stringify(emptyStimulus.emotions) === JSON.stringify(base.emotions))
  check('空刺激不改变驱动', JSON.stringify(emptyStimulus.drives) === JSON.stringify(base.drives))

  const withCue = applyStimulus(base, '喜欢 说出来了')
  const changed = JSON.stringify(withCue.emotions) !== JSON.stringify(base.emotions) ||
    JSON.stringify(withCue.drives) !== JSON.stringify(base.drives)
  check('真实刺激会推情绪', changed === true)
}

console.log('')
console.log('=== 4. 情绪→行为 的闭环（tunedScrollCount）===')
check('存在 tunedScrollCount（情绪反过来调刷多少条）', src.includes('tunedScrollCount'))
check('调参依据休息/求知/新鲜', /emotion\.drives\.rest/.test(src) && /emotion\.drives\.curiosity/.test(src) && /emotion\.drives\.novelty/.test(src))

console.log('')
console.log('=== 5. 影响总线不产生自激：weight=0 不写思维树 ===')
{
  // 思维树写入条件也应要求 weight>=1
  const m = src.match(/if\s*\(\s*summary\.length\s*>\s*0\s*&&\s*weight\s*>=\s*1\s*\)/)
  check('思维树写入要求 weight>=1', Boolean(m), m ? m[0] : '未找到')
}

console.log('')
console.log('=== 6. 自主念头不能是复读机（多样性）===')
{
  // 实测：expression 每次刺激 +0.05 被推着长期饱和 → dominantDrive 永远是它 →
  // 连续 20 条 intent 都是同一句「攒了不少想法，想说出来」。
  check('produceIntent 有换驱动逻辑（取第二高达标驱动）', /const alternative = ranked\.find/.test(src))
  check('比较上一条 intent 的 drive', /last\.drive === drive\.key/.test(src))
  check('候选驱动要≥minMotivation', /x\.value >= minMotivation/.test(src))
  const innerSrc = fs.readFileSync(new URL('../src/inner.js', import.meta.url), 'utf8')
  check('存在 6 个驱动模板（在 src/inner.js）', (innerSrc.match(/expression: '攒了不少想法，想说出来'/g) ?? []).length === 1 && Object.keys(INTENT_TEMPLATES).length === 6)
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
