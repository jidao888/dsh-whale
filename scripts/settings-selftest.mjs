/**
 * 设置面板写入路径自测。
 *
 * 目标第 5 项要求「完整设置面板且所有功能可设置」。光有控件不算数，
 * 得证明：界面发来的小片段能正确落到完整设置上，不冲掉同层别的字段。
 *
 * 做法：直接用生产代码的 withDefaults + DEFAULT_SETTINGS，
 * 模拟设置页真实会发的每一种 patch 形状。
 */
import fs from 'node:fs'
import { withDefaults, leafPaths } from '../src/settings.js'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

// ── 从 index.js 抽出 DEFAULT_SETTINGS 的真实值 ──
const indexText = fs.readFileSync('E:/DSH/whale/index.js', 'utf8')
const start = indexText.indexOf('const DEFAULT_SETTINGS = {')
let depth = 0
let end = start
for (let i = indexText.indexOf('{', start); i < indexText.length; i += 1) {
  if (indexText[i] === '{') depth += 1
  else if (indexText[i] === '}') { depth -= 1; if (depth === 0) { end = i + 1; break } }
}
const literal = indexText.slice(start, end).replace('const DEFAULT_SETTINGS = ', 'return ')
const DEFAULTS = new Function('DEFAULT_PERSONA', literal)('<persona>')

console.log(`DEFAULT_SETTINGS 叶子字段: ${leafPaths(DEFAULTS).length} 个`)
console.log('')

console.log('=== 1. 只改一个子字段，同层其他字段不许丢 ===')
{
  const patch = { memory: { recallLimit: 9 } }
  const merged = withDefaults(DEFAULTS, patch)
  check('改了 recallLimit', merged.memory.recallLimit === 9, String(merged.memory.recallLimit))
  check('memory.enabled 还在', merged.memory.enabled === DEFAULTS.memory.enabled)
  check('memory.maxChars 还在', merged.memory.maxChars === DEFAULTS.memory.maxChars)
  check('memory.backfill 还在', merged.memory.backfill === DEFAULTS.memory.backfill)
  check('memory.maxSessions 还在', merged.memory.maxSessions === DEFAULTS.memory.maxSessions)
  check('其他模块没被动（pool）', merged.pool.minAvailable === DEFAULTS.pool.minAvailable)
  check('其他模块没被动（chat）', merged.chat.ownerOnlineWindowMinutes === DEFAULTS.chat.ownerOnlineWindowMinutes)
}

console.log('')
console.log('=== 2. 顶层标量能改 ===')
{
  const merged = withDefaults(DEFAULTS, { enabled: false })
  check('enabled 改成 false', merged.enabled === false)
  check('persona 未受影响', merged.persona === DEFAULTS.persona)
}

console.log('')
console.log('=== 3. 字符串能改（路径类）===')
{
  const p = 'D:\\\\tools\\\\chrome.exe'
  const merged = withDefaults(DEFAULTS, { shortvideo: { chromePath: p } })
  check('chromePath 写入', merged.shortvideo.chromePath === p, merged.shortvideo.chromePath)
  check('shortvideo.port 未丢', merged.shortvideo.port === DEFAULTS.shortvideo.port)
  check('shortvideo.makeEnabled 未丢', merged.shortvideo.makeEnabled === DEFAULTS.shortvideo.makeEnabled)
}

console.log('')
console.log('=== 4. 布尔与数字混改 ===')
{
  const merged = withDefaults(DEFAULTS, {
    pool: { autoRefill: false, maxFails: 5 },
    autonomy: { maxPerHour: 7 },
    chat: { ownerOnlineWindowMinutes: 30 },
  })
  check('pool.autoRefill=false', merged.pool.autoRefill === false)
  check('pool.maxFails=5', merged.pool.maxFails === 5)
  check('pool.minAvailable 未丢', merged.pool.minAvailable === DEFAULTS.pool.minAvailable)
  check('autonomy.maxPerHour=7', merged.autonomy.maxPerHour === 7)
  check('autonomy.intervalSeconds 未丢', merged.autonomy.intervalSeconds === DEFAULTS.autonomy.intervalSeconds)
  check('chat.ownerOnlineWindowMinutes=30', merged.chat.ownerOnlineWindowMinutes === 30)
  check('chat.allowVoice 未丢', merged.chat.allowVoice === DEFAULTS.chat.allowVoice)
}

console.log('')
console.log('=== 5. 连续多次保存要能累积，不互相覆盖 ===')
{
  let cur = DEFAULTS
  cur = withDefaults(cur, { memory: { recallLimit: 8 } })
  cur = withDefaults(cur, { pool: { minAvailable: 4 } })
  cur = withDefaults(cur, { chat: { ownerOnlineWindowMinutes: 15 } })
  check('第一次改动还在', cur.memory.recallLimit === 8)
  check('第二次改动还在', cur.pool.minAvailable === 4)
  check('第三次改动还在', cur.chat.ownerOnlineWindowMinutes === 15)
  check('默认值没被抹掉', cur.memory.maxChars === DEFAULTS.memory.maxChars)
}

console.log('')
console.log('=== 6. 全部 42 个字段逐个写入都能落地 ===')
{
  const leaves = leafPaths(DEFAULTS)
  let ok = 0
  const broken = []
  for (const leaf of leaves) {
    const parts = leaf.split('.')
    // 造一个和默认值不同类型的值，确认它真被写进去
    const original = parts.reduce((acc, k) => (acc == null ? acc : acc[k]), DEFAULTS)
    let probe
    if (typeof original === 'boolean') probe = !original
    else if (typeof original === 'number') probe = original + 7
    else if (typeof original === 'string') probe = original + '-probe'
    else probe = 'probe'

    // 造嵌套 patch
    const patch = {}
    let cursor = patch
    for (let i = 0; i < parts.length - 1; i += 1) {
      cursor[parts[i]] = {}
      cursor = cursor[parts[i]]
    }
    cursor[parts[parts.length - 1]] = probe

    const merged = withDefaults(DEFAULTS, patch)
    const actual = parts.reduce((acc, k) => (acc == null ? acc : acc[k]), merged)
    if (actual === probe) ok += 1
    else broken.push(`${leaf}: 期望 ${JSON.stringify(probe)} 实际 ${JSON.stringify(actual)}`)
  }
  check(`全部 ${leaves.length} 个字段都能单独写入`, broken.length === 0, broken.slice(0, 5).join(' | '))
  console.log(`  → ${ok}/${leaves.length} 个字段写入成功`)
}

console.log('')
console.log('=== 7. 异常输入不许把设置搞坏 ===')
{
  const a = withDefaults(DEFAULTS, null)
  check('patch=null 时原样返回', a === DEFAULTS)
  const b = withDefaults(DEFAULTS, undefined)
  check('patch=undefined 时原样返回', b === DEFAULTS)
  // 子对象传 null 时保留默认值而不是置空 —— 置空会让后续 settings().pool.enabled 直接崩。
  // 这是防御性行为，不是吞掉错误：恶意/损坏的写入不能把插件搞挂。
  const c = withDefaults(DEFAULTS, { pool: null })
  check('子对象传 null 时保留默认值（不置空、不崩）', c.pool !== null && c.pool.minAvailable === DEFAULTS.pool.minAvailable,
    JSON.stringify(c.pool))
  const d = withDefaults(DEFAULTS, { memory: {} })
  check('空对象 patch 保留默认值', d.memory.recallLimit === DEFAULTS.memory.recallLimit)
  const e = withDefaults(DEFAULTS, { unknownField: 1 })
  check('未知字段被保留（向前兼容）', e.unknownField === 1)
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
