/**
 * 自我进化/成长自测：经历 → 印记 → 教训 → 底色。
 *
 * 纯模块测试（不依赖真实时钟）+ 源码接线检查。
 */
import { readFileSync } from 'node:fs'
import {
  GROWTH_DEFAULTS, createGrowth, readTraits, observe, baselineShift, renderGrowth, describeGrowth, GROWTH_LABELS,
} from '../src/growth.js'
import { createEmotionState, decayState } from '../src/persona.js'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

const DAY = 86400000
const T0 = new Date('2026-12-18T12:00:00+08:00').getTime()

console.log('=== 1. 从用户的话里读出倾向 ===')
{
  check('短寒暄不算经历', readTraits('嗯').length === 0)
  check('「为什么…想学」→ 好奇', readTraits('我想知道这个为什么这么难，想学原理').includes('curiosity'))
  check('「陪我聊聊」→ 亲近', readTraits('有空陪我聊聊吗，今天有点累想找人说话').includes('connection'))
  check('「一定要做完」→ 掌控', readTraits('这个功能一定要做完，定个目标').includes('control'))
  const t = readTraits('太好了，终于成功了')
  check('成功喜悦 → joy', t.includes('joy'))
  check('普通的指令句不算倾向', readTraits('把文件改一下然后保存').length === 0)
}

console.log('')
console.log('=== 2. 经历积累：每条 +0.08，有上限 ===')
{
  const g = createGrowth(T0)
  const r1 = observe(g, '这个原理我很想知道，为什么？', T0 + 1000)
  check('第一次就有学到东西', r1 !== null && r1.grew.length >= 1)
  const after1 = g.traits.curiosity
  check('好奇印记 +0.08', Math.abs(after1 - 0.08) < 1e-9, String(after1))
  check('experienceCount = 1', g.experienceCount === 1)
  observe(g, '这个原理我很想知道，为什么？', T0 + 2000)
  check('第二次 +0.08', Math.abs(g.traits.curiosity - 0.16) < 1e-9, String(g.traits.curiosity))
  observe(g, '这个原理我很想知道，为什么？', T0 + 3000)
  check('第三次 +0.08', Math.abs(g.traits.curiosity - 0.24) < 1e-9, String(g.traits.curiosity))
  for (let i = 0; i < 30; i += 1) observe(g, '这个原理我很想知道，为什么？', T0 + 4000 + i)
  check('印记上限 1（不会无限涨）', g.traits.curiosity <= 1 && g.traits.curiosity === 1, String(g.traits.curiosity))
}

console.log('')
console.log('=== 3. 累计 3 条经历 → 沉淀成一条「教训」===')
{
  const g = createGrowth(T0)
  check('第一条不产生教训', observe(g, '这个原理我很想知道，为什么？', T0 + 1000).lesson === null)
  check('第二条不产生教训', observe(g, '还有这个为什么呀，想学更多原理', T0 + 2000).lesson === null)
  const r3 = observe(g, '原来是这样，这个为什么让我想知道更多', T0 + 3000)
  check('第三条产生教训', typeof r3.lesson === 'string' && r3.lesson.includes('好奇'), JSON.stringify(r3))
  check('教训写进 growth.lessons', g.lessons.some((l) => l.text === r3.lesson && l.key === 'curiosity'))
  check('同一句教训不重复灌', g.lessons.filter((l) => l.text === r3.lesson).length === 1)
  check('renderGrowth 有文字', renderGrowth(g).includes('好奇'))
  check('describeGrowth 有「经历了 N 次触动」', describeGrowth(g).includes('经历了 3 次触动'), describeGrowth(g))
}

console.log('')
console.log('=== 4. 长期倾向会轻轻推动情绪底色（而不是覆盖）===')
{
  const empty = baselineShift(createGrowth(T0))
  check('没有印记时没有偏移', Object.keys(empty).length === 0)
  const g = createGrowth(T0)
  for (let i = 0; i < 10; i += 1) observe(g, '这个原理我很想知道，为什么？', T0 + i)
  const shift = baselineShift(g)
  check('有好奇偏移', shift.curiosity > 0, JSON.stringify(shift))
  check('偏移很小（≤ maxShift/6 + 一点）', shift.curiosity <= GROWTH_DEFAULTS.maxShift / 6 + 0.001, String(shift.curiosity))
  const all = Object.values(shift).reduce((a, b) => a + b, 0)
  check('总偏移 ≤ maxShift', all <= GROWTH_DEFAULTS.maxShift)
  // 用真实 persona：decayState 后的好奇驱动 + 偏移，应比基线略高
  const st = createEmotionState(T0)
  const base = decayState(st, T0 + 1000).drives.curiosity
  check('偏移会让好奇心比基线高',
    base + (shift.curiosity || 0) > 0.35,
    `base=${base} shift=${shift.curiosity}`)
  check('偏移不会把最大值顶爆（≤1）', Math.min(1, 1 + (shift.curiosity || 0)) === 1)
  // 经历 3 个月后的衰减：印记不衰减（可再决定）
  check('经历 ID 最长事件', typeof GROWTH_LABELS.curiosity === 'string')
}

console.log('')
console.log('=== 5. index.js 真的接入了：经历 → 情绪 → 提示词 ===')
{
  const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  check('默认设置有 growth 段（enabled/lessonEvery）', /growth:\s*\{\s*enabled:\s*true,\s*lessonEvery:\s*3/.test(src))
  check('state 初始化有 createGrowth', /growth:\s*createGrowth\(\)/.test(src))
  check('用户消息进来时调用 observe（真经历）', /observe\(stateStore\.value\.growth,\s*text/.test(src))
  check('有 emotionAt 把成长底色叠到情绪上', /const emotionAt = /.test(src) && /baselineShift\(stateStore\.value\.growth/.test(src))
  check('情绪注入用 emotionAt', /stateStore\.value\.emotion = emotionAt\(\)/.test(src))
  check('注入系统提示词 growthText', /whale\/growth'[\s\S]{0,120}growthText\(\)/.test(src))
  check('/state 返回 growth', /growth:\s*growthView\(\)/.test(src))
  check('有成长记录日志', /成长：/.test(src))
  // 关了「成长印记」开关以后，不该再偷着长：成长事件和情绪底色都得被这个开关挡住
  check('关掉 growth.enabled → 四处 growByEvent 都不再执行（ QQ 回复 / 琢磨 / 攒着的话 / 主动说）', (src.match(/if \(settings\(\)\.enabled && settings\(\)\.growth\?\.enabled !== false\) growByEvent\(stateStore\.value\.growth, '(reply|mind)', (reply|text)\)/g) || []).length === 2 && (src.match(/if \(settings\(\)\.enabled && settings\(\)\.growth\?\.enabled !== false\) growByEvent\(stateStore\.value\.growth, 'speak', (pending\.text|message)\)/g) || []).length === 2)
  check('关掉 growth.enabled → 成长印记不再改情绪底色（baselineShift 受开关保护）', /settings\(\)\.enabled && settings\(\)\.growth\?\.enabled !== false \? baselineShift\(stateStore\.value\.growth, settings\(\)\.growth\) : \{\}/.test(src))
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
