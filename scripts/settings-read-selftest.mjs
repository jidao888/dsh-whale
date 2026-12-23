/**
 * 设置「必须真的有人读」自测。
 *
 * 由来（2026-12-24）：freeApi.enabled（「免费额度邀请显示」）摆了开关，客户端从没读过它，
 * 关了横幅照旧显示。同类问题在 0.1.0 时也出现过（25 个设置项没入口、maxPerHour 从没被读）。
 * 这里把 DEFAULT_SETTINGS 的每个叶子键抽出来，检查 index.js / src/*.js / client.js 里
 * 至少有一处按名字引用它（.key / ['key'] / 'key':）。
 *
 * 纯静态，不启动任何东西。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const idx = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8')
const client = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
const srcFiles = fs.readdirSync(path.join(ROOT, 'src')).filter((f) => f.endsWith('.js'))

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}  ${String(detail).slice(0, 300)}`) } }

// —— 从 DEFAULT_SETTINGS 里按花括号深度抽叶子键（不执行 index.js）——
const start = idx.indexOf('const DEFAULT_SETTINGS')
const open = idx.indexOf('{', start)
const stack = []
const leaves = []
let token = ''
let pendingKey = ''
let pos = open
let depth = 0
let inStr = false
let strCh = ''
while (pos < idx.length) {
  const ch = idx[pos]
  if (inStr) { if (ch === '\\') { pos += 2; continue } if (ch === strCh) inStr = false; pos++; continue }
  if (ch === "'" || ch === '"') { inStr = true; strCh = ch; pos++; continue }
  if (ch === '/' && idx[pos + 1] === '/') { while (pos < idx.length && idx[pos] !== '\n') pos++; continue }
  if (ch === '{') { stack.push(pendingKey || token.trim()); pendingKey = ''; token = ''; depth++; pos++; continue }
  if (ch === '}') { depth--; token = ''; pos++; if (depth === 0) break; stack.pop(); continue }
  if (ch === ',') { token = ''; pos++; continue }
  if (ch === '(') { // 跳过默认值里的函数调用
    let d = 1; pos++
    while (pos < idx.length && d > 0) { if (idx[pos] === '(') d++; else if (idx[pos] === ')') d--; pos++ }
    token = ''; continue
  }
  if (ch === ':') {
    const name = token.trim(); token = ''
    pendingKey = name
    let k = pos + 1
    while (' \t\r\n'.includes(idx[k])) k++
    if (idx[k] !== '{') {
      const parent = stack.map((s) => s.replace(/[^A-Za-z0-9_$]/g, '')).filter(Boolean)
      if (name) leaves.push([...parent, name].join('.'))
    }
    pos++; continue
  }
  token += ch
  pos++
}

check('能抽到 DEFAULT_SETTINGS 的叶子键（80+ 个）', leaves.length >= 80, `抽到 ${leaves.length}`)
check('抽出来的键里有 freeApi.enabled', leaves.includes('freeApi.enabled'))
check('抽出来的键里有 agency.bedMinutes', leaves.includes('agency.bedMinutes'))

const haystack = idx + '\n' + srcFiles.map((f) => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')).join('\n')
const clientText = client
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const readersOf = (leaf) => {
  const rx = new RegExp('\\.' + esc(leaf) + '\\b|\\[([\'"])' + esc(leaf) + '\\1\\]|([\'"])' + esc(leaf) + '\\2\\s*:')
  const out = []
  if (rx.test(haystack)) out.push('server')
  if (rx.test(clientText)) out.push('client')
  return out
}

const dead = leaves.filter((p) => readersOf(p.split('.').pop()).length === 0)
check(`全部 ${leaves.length} 个设置叶子都至少被读一次（没有「只有开关、没人用」的死设置）`, dead.length === 0, '没人读：' + dead.join(', '))

// 几条重点：开关必须真的被读，而不只是写在 DEFAULT_SETTINGS 里
check('freeApi.enabled 在 client.js 被读（横幅显示）', /settings\.freeApi\.enabled\s*===\s*false/.test(client))
check('freeApi.enabled 真在控制 inviteBanner 是否渲染', /inviteBanner/.test(client) && /\(settings\.freeApi && settings\.freeApi\.enabled === false\) \? null : inviteBanner/.test(client))
check('rhythm.enabled 的说明与实现一致（不再写「饥饿·困倦·睡眠」）', !client.includes('"rhythm.enabled": "生活节律（饥饿·困倦·睡眠）"'))
check('agency.enabled 的说明与实现一致（不再写「自己找事」）', !client.includes('"agency.enabled": "自主生活（睡·醒·自己找事）"'))
check('autonomy.maxPerHour 在 index.js 被读', /intentsLastHour\([\s\S]{0,200}?maxPerHour/.test(idx) || /\.maxPerHour\b/.test(idx))

console.log('')
console.log(`通过 ${pass}，失败 ${fail}`)
if (fail > 0) { for (const f of failures) console.log('  - ' + f); process.exit(1) }
process.exit(0)
