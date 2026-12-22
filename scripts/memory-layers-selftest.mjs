/**
 * 经历记忆分层自测：7 天细节 / 7–60 天概要 / 60 天以上淡出默认；偏好与未完成保留。
 */
import { readFileSync } from 'node:fs'
import { layerOf, isKeptMemory, summarize, renderChunk, applyLayers, layerStats, LAYER_DEFAULTS } from '../src/memoryLayers.js'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

const DAY = 86400000
const NOW = new Date('2026-12-19T20:00:00+08:00').getTime()
const chunk = (x, ageDays, r = 'user') => ({ id: 1, r, x, t: NOW - ageDays * DAY })

console.log('=== 1. 三层划分 ===')
{
  check('1 天前 → detail', layerOf(chunk('a', 1), NOW) === 'detail')
  check('7 天整 → summary（到边界就升级）', layerOf(chunk('a', 7), NOW) === 'summary')
  check('30 天前 → summary', layerOf(chunk('a', 30), NOW) === 'summary')
  check('60 天整 → faded', layerOf(chunk('a', 60), NOW) === 'faded')
  check('100 天前 → faded', layerOf(chunk('a', 100), NOW) === 'faded')
  check('自定义阈值：detailDays=3 时 5 天前 → summary', layerOf(chunk('a', 5), NOW, { ...LAYER_DEFAULTS, detailDays: 3, fadeDays: 60 }) === 'summary')
}

console.log('')
console.log('=== 2. 保留类：偏好/未完成/重要/note 永远 detail ===')
{
  check('「我最喜欢红烧肉」→ 保留', layerOf(chunk('我最喜欢红烧肉', 200), NOW) === 'detail')
  check('「我不吃香菜」→ 保留', isKeptMemory(chunk('我不吃香菜', 200)).kept === true)
  check('「这个功能还没做完」→ 保留', isKeptMemory(chunk('这个功能还没做完', 200, 'assistant')).kept === true)
  check('「记住，我的生日是十月」→ 保留', isKeptMemory(chunk('记住，我的生日是十月', 200)).kept === true)
  check('note 角色 → 保留', isKeptMemory(chunk('一条普通笔记', 200, 'note')).kept === true)
  check('普通闲聊不保留', isKeptMemory(chunk('今天天气不错啊', 200)).kept === false)
  check('保留类的 reason', isKeptMemory(chunk('我最喜欢钢琴', 10)).reason === 'preference')
  check('20 天前的偏好仍是 detail 层', layerOf(chunk('我最喜欢钢琴', 20), NOW) === 'detail')
  check('叙述性「什么都不记得了」不算要事', isKeptMemory(chunk('很久很久以前的经历，什么都不记得了', 100)).kept === false)
}

console.log('')
console.log('=== 3. 概要：截断并标注 ===')
{
  const long = '很长的一段话'.repeat(20)
  const s = summarize(long, 20)
  check('概要不超过上限+省略号', s.length <= 20 + 2, String(s.length))
  check('短句不被截断', summarize('短短一句', 60) === '短短一句')
}

console.log('')
console.log('=== 4. renderChunk 按层露多少 ===')
{
  const recent = renderChunk(chunk('完整内容', 1), NOW)
  check('detail：原文完整', recent.text === '完整内容' && recent.layer === 'detail')
  const mid = renderChunk(chunk('这是一条比较久的经历内容，用来测试概要层', 30), NOW)
  check('summary：带「（概要）」前缀', mid.text.startsWith('（概要）') && mid.layer === 'summary')
  const old = renderChunk(chunk('很久很久以前的经历内容，什么都不记得了', 100), NOW)
  check('faded：带淡出提醒前缀', old.text.includes('淡出回忆') && old.layer === 'faded')
  const keptOld = renderChunk(chunk('我最喜欢吃红烧肉', 100), NOW)
  check('保留类老记忆：原文完整展示', keptOld.text === '我最喜欢吃红烧肉' && keptOld.kept === true)
}

console.log('')
console.log('=== 5. applyLayers：detail/summary 显示，faded 默认隐藏；保留项始终可见 ===')
{
  const hits = [
    { ...chunk('新的经历', 1), id: 1 },
    { ...chunk('半年前的经历一段', 30), id: 2 },
    { ...chunk('很久以前的旧话', 100), id: 3 },
    { ...chunk('我最喜欢红烧肉', 100), id: 4 },
  ]
  const r = applyLayers(hits, NOW)
  check('默认隐藏渐淡层（1 条）', r.hiddenFaded === 1 && r.visible.length === 3, JSON.stringify({ hidden: r.hiddenFaded, visible: r.visible.length }))
  check('detail 项原样', r.visible[0].text === '新的经历')
  check('summary 项是概要', r.visible[1].text.startsWith('（概要）'))
  check('保留类项在可见里', r.visible.some((h) => h.text === '我最喜欢红烧肉'))
  check('counts 正确', r.counts.detail === 2 && r.counts.summary === 1 && r.counts.faded === 1, JSON.stringify(r.counts))
  const withFaded = applyLayers(hits, NOW, { includeFaded: true })
  check('includeFaded=true 时全部显示', withFaded.visible.length === 4 && withFaded.hiddenFaded === 0)
}

console.log('')
console.log('=== 6. layerStats ===')
{
  const chunks = [chunk('a', 1), chunk('b', 30), chunk('c', 100), chunk('我最喜欢猫', 100)]
  const st = layerStats(chunks, NOW)
  check('total=4', st.total === 4)
  check('detail=2（新的 + 保留）', st.detail === 2, JSON.stringify(st))
  check('summary=1', st.summary === 1)
  check('faded=1', st.faded === 1)
  check('kept=1', st.kept === 1)
}

console.log('')
console.log('=== 7. index.js 接线检查 ===')
{
  const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  check('import memoryLayers', (src.includes("from './src/memoryLayers.js'") || src.includes("loadSrc('memoryLayers.js')")))
  check('memoryText 用 applyLayers', /applyLayers\(hits/.test(src))
  check('有 layers 默认设置', /layers: \{ enabled: true, detailDays: 7, fadeDays: 60 \}/.test(src))
  check('概要层有标注', /marks\.push\('概要'\)/.test(src))
  check('/state 带 layers', /memory: \{ \.\.\.memory\.stats\(\), layers: layerStats\(/.test(src))
}

console.log('')
console.log('=== 8. memory.search() 的命中（text/time/role，没有 x/r/t）也要能渲染 ===')
{
  // 以前 renderChunk 只读 x，search() 返回的命中全是 text → 召回 6 条、注入 6 个空括号
  const hit = { id: 7, sessionId: 's1', seq: 1, time: NOW - 1 * DAY, role: 'assistant', text: '去抖音翻了 5 条：《看！#日落》《熊出没》' }
  const r = renderChunk(hit, NOW)
  check('search 命中（text）原样渲染出正文', r.text === hit.text && r.text.length > 10, r.text)
  check('search 命中按 time 分层：1 天前是 detail', r.layer === 'detail')
  const mid = renderChunk({ ...hit, time: NOW - 30 * DAY }, NOW)
  check('search 命中 30 天前 → summary，带（概要）', mid.layer === 'summary' && mid.text.startsWith('（概要）') && mid.text.includes('去抖音翻了 5 条'))
  const old = applyLayers([{ ...hit, time: NOW - 100 * DAY }], NOW)
  check('search 命中 100 天前 → faded 默认不出现', old.hiddenFaded === 1 && old.visible.length === 0)
  const kept = renderChunk({ ...hit, role: 'learned', time: NOW - 100 * DAY }, NOW)
  check('search 命中 role=learned → 保留，按细节原文', kept.layer === 'detail' && kept.text === hit.text)
  check('search 命中 role=note 也保留', isKeptMemory({ role: 'note', text: '一条笔记' }).kept === true)
  check('存储块（x/r/t）照旧', renderChunk({ x: '旧的存储块', r: 'user', t: NOW }, NOW).text === '旧的存储块')
  check('x 为空串、只有 text 时用 text', renderChunk({ x: '', text: '只有 text', role: 'user', time: NOW }, NOW).text === '只有 text')
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
