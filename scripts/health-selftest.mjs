/**
 * 自我维护自测：能发现并真的修好自己身上的毛病。
 *
 * 对应 src/health.js：healState / healChunks / countNoise / trimList / healthScore。
 */
import { readFileSync } from 'node:fs'
import { healState, healChunks, countNoise, trimList, healthScore } from '../src/health.js'
import { withDefaults } from '../src/settings.js'
import { createEmotionState } from '../src/persona.js'
import { createLifeState } from '../src/life.js'
import { createGrowth } from '../src/growth.js'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

const DEFAULTS = {
  enabled: true, persona: 'p',
  memory: { enabled: true, recallLimit: 6 },
  mood: { enabled: true }, growth: { enabled: true, lessonEvery: 3 },
  autonomy: { think: true, act: false },
}
const deps = {
  defaults: (cur) => withDefaults(DEFAULTS, cur),
  createEmotion: createEmotionState,
  createLife: createLifeState,
  createGrowth: () => createGrowth(123),
}

console.log('=== 1. 缺失/损坏的设置字段 → 补回来 ===')
{
  const st = { settings: { enabled: true }, emotion: createEmotionState(), life: createLifeState(), growth: createGrowth(), mindTree: { nodes: [] }, autonomy: { intents: [] } }
  const r = healState(st, deps)
  check('发现并修复了 settings', r.actions.includes('settings-repaired'), JSON.stringify(r.actions))
  check('补回了 memory 字段', st.settings.memory && st.settings.memory.recallLimit === 6)
  check('补回了 growth 字段', Boolean(st.settings.growth))
  check('details 说明缺字段', r.details.some((d) => d.includes('memory') || d.includes('缺少')), JSON.stringify(r.details))
}

console.log('')
console.log('=== 1b. 字段类型不对（withDefaults 不纠错的）→ 按样板类型修 ===')
{
  const st = { settings: { ...DEFAULTS, memory: 'oops', mood: 123 }, emotion: createEmotionState(), life: createLifeState(), growth: createGrowth(), mindTree: { nodes: [] }, autonomy: { intents: [] } }
  const r = healState(st, { ...deps, reference: DEFAULTS })
  check('settings-type-repaired 动作', r.actions.includes('settings-type-repaired'), JSON.stringify(r.actions))
  check('memory 被修回对象', typeof st.settings.memory === 'object' && st.settings.memory !== null, JSON.stringify(st.settings.memory))
  check('mood 被修回对象', typeof st.settings.mood === 'object' && st.settings.mood !== null)
  check('details 报告了类型错误字段', r.details.some((d) => d.includes('memory')) && r.details.some((d) => d.includes('mood')), JSON.stringify(r.details))
}

console.log('')
console.log('=== 2. 核心状态对象畸形 → 重建 ===')
{
  const st = { settings: { ...DEFAULTS }, emotion: null, life: 'bad', growth: 42, mindTree: [], autonomy: {} }
  const r = healState(st, deps)
  check('emotion 重建', r.actions.includes('emotion-repaired') && st.emotion && st.emotion.emotions)
  check('life 重建', r.actions.includes('life-repaired') && typeof st.life === 'object')
  check('growth 重建', r.actions.includes('growth-repaired') && st.growth.traits)
  check('mindTree 重建', r.actions.includes('mindtree-repaired') && Array.isArray(st.mindTree.nodes))
  check('autonomy 重建', r.actions.includes('autonomy-repaired') && Array.isArray(st.autonomy.intents))
}

console.log('')
console.log('=== 3. 废弃 pool 状态残留 → 清掉 ===')
{
  const st = { settings: { ...DEFAULTS, pool: { enabled: true } }, emotion: createEmotionState(), life: createLifeState(), growth: createGrowth(), mindTree: { nodes: [] }, autonomy: { intents: [] }, pool: { entries: [1, 2] } }
  const r = healState(st, deps)
  check('pool 状态被删', !('pool' in st) && r.actions.includes('pool-state-removed'))
  check('settings.pool 也不再存在', st.settings.pool === undefined, JSON.stringify(st.settings))
}

console.log('')
console.log('=== 4. 越界/NaN 数值 → 归一，且不碰人格文本 ===')
{
  const emo = createEmotionState()
  emo.emotions.joy = 9
  emo.drives.curiosity = Number.NaN
  const st = { settings: { ...DEFAULTS, persona: '我写的自定义人格' }, emotion: emo, life: { sleepiness: 99, hunger: -3, asleep: 'yes' }, growth: createGrowth(), mindTree: { nodes: [] }, autonomy: { intents: [] } }
  const r = healState(st, deps)
  check('越界 joy 拉回 0.12', st.emotion.emotions.joy === 0.12)
  check('NaN curiosity 拉回 0.35', st.emotion.drives.curiosity === 0.35)
  check('life.sleepiness 夹到合法值', st.life.sleepiness === 2 && st.life.hunger === 2 && st.life.asleep === false, JSON.stringify(st.life))
  check('用户人格文本原样保留', st.settings.persona === '我写的自定义人格')
  check('动作里有 emotion-values-fixed', r.actions.some((a) => a.startsWith('emotion-values-fixed')))
}

console.log('')
console.log('=== 5. 记忆块的类人脑字段畸形 → 补齐；悬空联想 → 清理 ===')
{
  const chunks = [
    { i: 1, r: 'user', t: 100, x: '正常', a: 0.6, n: 1, u: 100, k: 'episode', z: 0, l: [2, 99] },
    { i: 2, r: 'user', t: 200, x: '缺字段的老块' },
    { i: 3, r: 'user', t: 300, x: '坏类型', a: 7, k: 'weird', l: 'oops' },
  ]
  const r = healChunks(chunks)
  const [c1, c2, c3] = chunks
  check('悬空引用被清掉（只剩 2）', JSON.stringify(c1.l) === '[2]', JSON.stringify(c1.l))
  check('缺字段的老块补齐 a/n/u/k/z/l', typeof c2.a === 'number' && c2.n === 0 && c2.u === 200 && c2.k === 'episode' && c2.z === 0 && Array.isArray(c2.l))
  check('越界 a 拉回、坏 k 归 episode、坏 l 变数组', c3.a === 0.5 && c3.k === 'episode' && Array.isArray(c3.l))
  check('动作包含 dangling-links-removed', r.actions.some((a) => a.startsWith('dangling-links-removed')))
  check('动作包含 chunks-healed', r.actions.some((a) => a.startsWith('chunks-healed')))
}

console.log('')
console.log('=== 6. 记忆噪音 / 系统注入 能被统计出来 ===')
{
  const chunks = [
    { i: 1, r: 'user', x: '正常用户消息' },
    { i: 2, r: 'user', x: '<system-reminder>goal_round 系统注入</system-reminder>' },
    { i: 3, r: 'learned', x: '（阿栖学到）让我看看 settings 是怎么读的' },
    { i: 4, r: 'learned', x: '（阿栖学到）大肥鱼是一个插件，在 D:\\DSH 下' },
    { i: 5, r: 'learned', x: '（阿栖学到）用 `plugin_manager` 重载' },
  ]
  const r = countNoise(chunks, {
    isLearnedNoise: (c) => c.r === 'learned' && (c.x.includes('让我看看') || (c.x.match(/`/g) || []).length >= 2),
    isSystemInjected: (t) => t.startsWith('<system-reminder>'),
  })
  check('识别出 1 条系统注入', r.injected === 1, JSON.stringify(r))
  check('识别出 2 条学习噪音（思考碎片 + 反引号）', r.noise === 2, JSON.stringify(r))
}

console.log('')
console.log('=== 7. 超限裁剪：返回裁掉的数量，原地改数组 ===')
{
  const list = [1, 2, 3, 4, 5]
  const drop = trimList(list, 3)
  check('裁掉 2 个', drop === 2)
  check('留下最后 3 个（最旧被裁）', JSON.stringify(list) === '[3,4,5]', JSON.stringify(list))
  check('不超限不裁', trimList([1, 2], 5) === 0)
}

console.log('')
console.log('=== 8. 健康分：无警告有动作 → 轻度扣分；全干净 → 100 ===')
{
  check('全干净 = 100', healthScore({ warnings: [], actions: [] }) === 100)
  const withActions = healthScore({ warnings: [], actions: ['a', 'b'] })
  check('修了 2 项 → 100 - 6 = 94', withActions === 94, String(withActions))
  const warn = healthScore({ warnings: ['x', 'y'], actions: [] })
  check('2 条警告 → 100 - 40 = 60', warn === 60, String(warn))
  check('不会低于 0', healthScore({ warnings: ['a', 'b', 'c', 'd', 'e', 'f'], actions: [] }) === 0)
}

console.log('')
console.log('=== 9. index.js 接线：selfCheck 真的调用了这些修复 ===')
{
  const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  check('引入 src/health.js', (src.includes("from './src/health.js'") || src.includes("loadSrc('health.js')")))
  check('selfCheck 调用 healState', /healState\(stateStore\.value/.test(src))
  check('selfCheck 调用 healChunks', /healChunks\(chunks\)/.test(src))
  check('selfCheck 调用 trimList', /trimList\(/.test(src))
  check('selfCheck 调用 countNoise', /countNoise\(/.test(src))
  check('维护报告带 health 分', /report\.stats\.health = healthScore\(report\)/.test(src))
  check('维护报告带 details', /maintenance = \{[\s\S]{0,160}details: report\.details/.test(src))
  check('健康接口返回 score', /score: healthScore\(/.test(src))
  check('whale_maintain 描述更新为真的修复', src.includes('补回缺失/损坏的设置与核心状态'))
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
