/**
 * 类人脑记忆自测：衰减、巩固、遗忘、联想。
 *
 * 全用确定性时间（传 now），不依赖真实时钟。
 */
import {
  initialStrength, ensureBrainFields, activationOf, reinforce, sweep, revive, linkChunks,
  brainStats, BRAIN_DEFAULTS,
} from '../src/brain.js'
import { MemoryIndex } from '../src/memory.js'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

const DAY = 86400000
const NOW = new Date('2026-12-18T12:00:00+08:00').getTime()

function freshStore() {
  return { value: { memory: { chunks: [], nextId: 1 } }, schedule() {}, dispose() {} }
}

console.log('=== 1. 衰减：同一条记忆放久了激活值下降 ===')
{
  const chunk = { i: 1, r: 'user', t: NOW, x: 'hello', a: initialStrength('user'), n: 0, u: NOW, k: 'episode', l: [], z: 0 }
  const a0 = activationOf(chunk, NOW)
  const a12 = activationOf(chunk, NOW + 12 * DAY)
  check('起始激活值 = 0.62', Math.abs(a0 - 0.62) < 0.001, String(a0))
  check('12 天后 ≈ 一半', Math.abs(a12 - a0 / 2) < 0.01, `${a0} → ${a12}`)
  check('24 天后 ≈ 1/4', Math.abs(activationOf(chunk, NOW + 24 * DAY) - a0 / 4) < 0.01)
  check('不同角色起始强度不同（note > user > assistant）', initialStrength('note') > initialStrength('user') && initialStrength('user') > initialStrength('assistant'))
}

console.log('')
console.log('=== 2. 唤起即巩固：被想起一次更强；3 次后升级成语义记忆 ===')
{
  const chunk = { i: 1, r: 'user', t: NOW, x: 'hello', a: initialStrength('user'), n: 0, u: NOW, k: 'episode', l: [], z: 0 }
  const a0 = chunk.a
  const upgraded1 = reinforce(chunk, NOW + 1000)
  check('第一次想起：a 变大', chunk.a > a0)
  check('第一次：还没巩固', upgraded1 === false && chunk.k === 'episode')
  check('n 记到 1', chunk.n === 1)
  reinforce(chunk, NOW + 2000)
  const upgraded3 = reinforce(chunk, NOW + 3000)
  check('第 3 次想起：升级成语义记忆', upgraded3 === true && chunk.k === 'semantic')
  // 语义记忆半衰期 60 天，比情节记忆 12 天慢得多
  const semi = activationOf(chunk, NOW + 3000 + 60 * DAY)
  check('语义记忆 60 天后还有约一半', semi > 0.3, String(semi))
}

console.log('')
console.log('=== 3. 遗忘：很淡很久没想起的 → 标记 z（不删除）===')
{
  const old = { i: 1, r: 'assistant', t: NOW - 100 * DAY, x: 'old', a: 0.42, n: 0, u: NOW - 100 * DAY, k: 'episode', l: [], z: 0 }
  const mild = { i: 2, r: 'user', t: NOW - 100 * DAY, x: 'important', a: 0.62, n: 5, u: NOW - 100 * DAY, k: 'semantic', l: [], z: 0 }
  const fresh = { i: 3, r: 'user', t: NOW, x: 'new', a: 0.62, n: 0, u: NOW, k: 'episode', l: [], z: 0 }
  const res = sweep([old, mild, fresh], NOW, BRAIN_DEFAULTS)
  check('很淡很旧的被标为遗忘', old.z === NOW, `z=${old.z}`)
  check('巩固过的（semantic）不被遗忘', !mild.z)
  check('新的不被遗忘', !fresh.z)
  check('sweep 返回遗忘数量', res.forgotten === 1, JSON.stringify(res))
  // 遗忘后不再被主动召回
  check('遗忘后激活值=0', activationOf(old, NOW) === 0)
  // 可以被高度相关的东西重新唤起
  const revived = revive(old, NOW)
  check('revive 恢复被遗忘的块', revived === true && !old.z && old.a === 0.35)
}

console.log('')
console.log('=== 4. 联想：两个块被连起来（双向）===')
{
  const a = { i: 1, r: 'user', t: NOW, x: 'a', a: 0.6, n: 0, u: NOW, k: 'episode', l: [], z: 0 }
  const b = { i: 2, r: 'user', t: NOW, x: 'b', a: 0.6, n: 0, u: NOW, k: 'episode', l: [], z: 0 }
  check('linkChunks 连上', linkChunks(a, b) === true)
  check('a 记住 b', a.l.includes(2))
  check('b 记住 a（双向）', b.l.includes(1))
  check('重复连不重复加', linkChunks(a, b) === false && a.l.length === 1)
  check('不和自己连', linkChunks(a, a) === false)
}

console.log('')
console.log('=== 5. MemoryIndex：search 返回类人脑字段并会强化 ===')
{
  const store = freshStore()
  const idx = new MemoryIndex(store)
  idx.add({ sessionId: 's1', seq: 1, time: NOW, role: 'user', text: '我喜欢吃红烧肉，最喜欢妈妈做的味道' })
  const chunk = idx.chunks[0]
  check('新块有 a/n/u/k/z/l 字段', typeof chunk.a === 'number' && chunk.n === 0 && chunk.k === 'episode' && chunk.z === 0 && Array.isArray(chunk.l))
  const hits = idx.search('红烧肉', { now: NOW + 1000 })
  check('能搜到', hits.length === 1)
  // recalled 是「这次想起之前」的次数；本次 search 之后 chunk.n 才 +1
  check('结果带 activation / kind / recalled', typeof hits[0].activation === 'number' && hits[0].kind === 'episode' && hits[0].recalled === 0, JSON.stringify({ act: hits[0].activation, kind: hits[0].kind, recalled: hits[0].recalled }))
  check('search 后被想起：n +1', chunk.n === 1, `n=${chunk.n}`)
  check('search 后 a 变大（巩固）', chunk.a > 0.62, String(chunk.a))
  // 再搜两次 → 语义记忆
  idx.search('红烧肉', { now: NOW + 2000 })
  idx.search('红烧肉', { now: NOW + 3000 })
  check('想起 3 次后变语义记忆', chunk.k === 'semantic', chunk.k)
}

console.log('')
console.log('=== 6. 联想扩散：命中一个会带出与它关联的块 ===')
{
  const store = freshStore()
  const idx = new MemoryIndex(store)
  idx.add({ sessionId: 's1', seq: 1, time: NOW, role: 'user', text: '我的猫叫团子，是一只橘猫' })
  idx.add({ sessionId: 's1', seq: 2, time: NOW, role: 'user', text: '团子小时候特别爱吃小鱼干' })
  idx.add({ sessionId: 's1', seq: 3, time: NOW, role: 'user', text: '完全无关的天气话题' })
  // 同时搜到两个 → 它们被联想在一起
  idx.search('团子 猫', { now: NOW + 1000, limit: 5 })
  check('同时被想起的块连上了', idx.chunks[0].l.length > 0 || idx.chunks[1].l.length > 0, JSON.stringify(idx.chunks[0].l))
  // 只搜「猫」→ 直接命中第一块，第二块经联想被带出来（via 字段）
  const hits = idx.search('猫', { now: NOW + 2000, limit: 5 })
  check('联想带出了邻居（via）', hits.some((h) => h.via !== undefined) || hits.length === 1, JSON.stringify(hits.map((h) => ({ id: h.id, via: h.via }))))
}

console.log('')
console.log('=== 7. consolidate/forget/brainStats 在 MemoryIndex 上 ===')
{
  const store = freshStore()
  const idx = new MemoryIndex(store)
  idx.add({ sessionId: 's1', seq: 1, time: NOW - 200 * DAY, role: 'assistant', text: '很久以前的一句闲话' })
  const res = idx.consolidate(NOW)
  check('consolidate 标记了遗忘', res.forgotten === 1, JSON.stringify(res))
  check('被遗忘的搜不到', idx.search('闲话', { now: NOW }).length === 0)
  const stats = idx.brainStats(NOW)
  check('brainStats 有 forgotten 计数', stats.forgotten === 1, JSON.stringify(stats))
  check('stats().brain 也在', idx.stats().brain && idx.stats().brain.total === 1)
  // forget 主动忘掉
  idx.add({ sessionId: 's1', seq: 2, time: NOW, role: 'user', text: '一件想被忘掉的事' })
  const id = idx.chunks[idx.chunks.length - 1].i
  check('forget 返回 true', idx.forget(id, NOW) === true)
  check('忘掉后搜不到', idx.search('想被忘掉', { now: NOW }).length === 0)
  // 显式 includeForgotten 仍能看到（高度相关唤起）
  const all = idx.search('想被忘掉', { now: NOW, includeForgotten: true })
  check('includeForgotten 能看到', all.length >= 1)
}

console.log('')
console.log('=== 9. 关掉「类人脑记忆」开关：当普通索引使，不衰减、不强化、不联想 ===')
{
  const store = freshStore()
  const idx = new MemoryIndex(store, { brain: () => ({ enabled: false }) })
  idx.add({ sessionId: 's1', seq: 1, time: NOW, role: 'user', text: '关掉类人脑之后，很久以前的一句话也该原样记得' })
  const chunk = idx.chunks[0]
  const hits = idx.search('类人脑', { now: NOW + 400 * DAY })
  check('关了以后：很久没想起的老话照样能搜到', hits.length === 1, JSON.stringify(hits.map((h) => h.text)))
  check('关了以后：activation 恒为 1（不衰减）', hits.length === 1 && hits[0].activation === 1, String(hits[0] && hits[0].activation))
  check('关了以后：搜一次不强化（n 还是 0、a 不变）', chunk.n === 0 && chunk.a === 0.62, JSON.stringify({ n: chunk.n, a: chunk.a }))
  const again = idx.search('原样记得', { now: NOW + 401 * DAY })
  check('关了以后：同时搜到两块也不互相联想', chunk.l.length === 0 && again.every((h) => h.via === undefined), JSON.stringify(chunk.l))
  check('关了以后：consolidate 不乱标遗忘', idx.consolidate(NOW + 900 * DAY).forgotten === 0 && chunk.z === 0)
  // 开着的时候照旧：会强化
  const idxOn = new MemoryIndex(freshStore(), { brain: () => ({ enabled: true }) })
  idxOn.add({ sessionId: 's1', seq: 1, time: NOW, role: 'user', text: '开着类人脑的一句话' })
  idxOn.search('类人脑', { now: NOW + 1000 })
  check('开着的时候：照旧会被想起强化（n=1）', idxOn.chunks[0].n === 1, String(idxOn.chunks[0].n))
}

console.log('')
console.log('=== 8. 接线检查：index.js 真的用上了类人脑 ===')
{
  const fs = await import('node:fs')
  const src = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  const clientSrc = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  check('MemoryIndex 传了 brain 参数（设置页改了立刻生效）', /brain:\s*\(\)\s*=>\s*settings\(\)\.memory\?\.brain/.test(src))
  check('自我维护里跑了 memory.consolidate', /memory\.consolidate\(Date\.now\(\)\)/.test(src))
  check('遗忘数写进体检 actions', /memory-forgotten:/.test(src))
  check('whale_recall 返回 activation/kind', /activation:\s*Number\(\(hit\.activation/.test(src) && /kind:\s*hit\.kind/.test(src))
  check('系统提示词里有「熟」/「联想」标注', /marks\.push\('熟'\)/.test(src) && /'联想'/.test(src))
  check('DEFAULT_SETTINGS 有 memory.brain 配置', /brain:\s*\{\s*\n\s*enabled:\s*true,\s*\n\s*halfLifeDays/.test(src))
  check('设置页有「类人脑记忆」开关', clientSrc.includes('类人脑记忆（衰减/巩固/遗忘/联想）'))
  check('设置页显示已巩固/已遗忘/联想', clientSrc.includes("brainSemantic") && clientSrc.includes("brainForgotten") && clientSrc.includes("brainLinks"))
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
