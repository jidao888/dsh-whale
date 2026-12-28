/**
 * 「全部设置」的分组标题要有中文——不能满屏 memory.brain / chat.onebot / shortvideo。
 *
 * 由来：2026-12-24 把 DEFAULT_SETTINGS 的 86 个叶子逐个对了一遍，每个叶子都有中文标签
 * （SETTING_LABELS，只有一个 persona 除外——那是单独渲染的文本框）。但分组标题不是：
 * 代码里 `p.slice(0, p.lastIndexOf('.'))` 直接把前缀当标题显示，20 组里 19 组是英文键名。
 * 现在 client.js 给每个前缀配了中文/英文标题；这个自测从 DEFAULT_SETTINGS 自动枚举前缀，
 * 保证以后新增一组设置时不会又漏掉标题（只会在自测里报出来）。
 *
 * 纯静态读源码，不跑浏览器、不碰真实数据、不需要网络。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const idx = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8')
const cli = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}  ${String(detail).slice(0, 300)}`) } }

// ---- 从 DEFAULT_SETTINGS 解析出分组前缀（跟 client.js 里 walk() 的口径一致）
const start = idx.indexOf('const DEFAULT_SETTINGS')
check('index.js 里有 DEFAULT_SETTINGS', start >= 0)
const brace = idx.indexOf('{', start)
let depth = 0, end = -1
for (let i = brace; i < idx.length; i++) {
  const ch = idx[i]
  if (ch === '{') depth++
  else if (ch === '}') { depth--; if (depth === 0) { end = i; break } }
}
let objText = idx.slice(brace, end + 1)
objText = objText.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
let clean = objText.replace(/'((?:[^'\\]|\\.)*)'/g, (m) => (m.includes('\n') ? m : "'" + m.slice(1, -1).replace(/[{}:,]/g, '_') + "'"))
clean = clean.replace(/`[\s\S]*?`/g, "'S'")

function parse(txt) {
  let i = 0
  const out = []
  function skip() { while (i < txt.length && /[\s,]/.test(txt[i])) i++ }
  function value(pathSoFar) {
    skip()
    if (txt[i] === '{') {
      i++
      while (true) {
        skip()
        if (txt[i] === '}') { i++; break }
        const m = /^("[^"]*"|'[^']*'|[A-Za-z0-9_$]+)\s*:/.exec(txt.slice(i))
        if (!m) break
        const key = m[1].replace(/^['"]|['"]$/g, '')
        i += m[0].length
        value(pathSoFar ? pathSoFar + '.' + key : key)
        skip()
        if (txt[i] === ',') i++
      }
    } else {
      let d = 0, from = i
      while (i < txt.length) {
        const c = txt[i]
        if (c === '[' || c === '(' || c === '{') d++
        else if (c === ']' || c === ')' || c === '}') { if (d === 0) break; d-- }
        else if (c === ',' && d === 0) break
        i++
      }
      if (pathSoFar) out.push({ path: pathSoFar, raw: txt.slice(from, i).trim() })
    }
  }
  value('')
  return out
}

const leaves = parse(clean)
const sections = new Set()
for (const l of leaves) {
  if (l.path === 'persona') continue
  sections.add(l.path.includes('.') ? l.path.slice(0, l.path.lastIndexOf('.')) : '（总开关）')
}

// ---- client.js 里 SECTION_LABEL_KEYS 的映射
const mapStart = cli.indexOf('const SECTION_LABEL_KEYS = {')
check('client.js 里有 SECTION_LABEL_KEYS', mapStart >= 0)
const mapEnd = mapStart >= 0 ? cli.indexOf('\n          }', mapStart) : -1
const mapText = mapStart >= 0 && mapEnd > mapStart ? cli.slice(mapStart, mapEnd) : ''
const mapped = {}
for (const m of mapText.matchAll(/'?([\u4e00-\u9fa5A-Za-z0-9_.（）]+)'?\s*:\s*'([A-Za-z][A-Za-z0-9_]*)'/g)) mapped[m[1]] = m[2]

check(`从 DEFAULT_SETTINGS 自动枚举出 ${sections.size} 组设置（应 ≥ 15）`, sections.size >= 15, String(sections.size))

function dictBlock(name) {
  const s = cli.indexOf('const ' + name + ' = {')
  return cli.slice(s, cli.indexOf('\n    }', s))
}
const zh = dictBlock('ZH')
const en = dictBlock('EN')
const keyRe = (k) => new RegExp(`\\b${k}:\\s*'([^']*)'`)
const zhVal = (k) => { const m = keyRe(k).exec(zh); return m ? m[1] : '' }
const enVal = (k) => { const m = keyRe(k).exec(en); return m ? m[1] : '' }

const missing = []
for (const sec of sections) {
  const key = mapped[sec]
  if (!key) { missing.push(sec); continue }
  check(`「${sec}」有中文标题（${zhVal(key) || '空'}）`, zhVal(key).length > 0 && zhVal(key) !== key, `key=${key}`)
  check(`「${sec}」有英文标题`, enVal(key).length > 0 && enVal(key) !== key, `key=${key}`)
}
check('没有任何一组设置漏标题', missing.length === 0, missing.join(', '))

// ---- 没有多余、没用的映射（映射了却不在 DEFAULT_SETTINGS）
const extra = Object.keys(mapped).filter((k) => !sections.has(k))
check('SECTION_LABEL_KEYS 里没有多余的死条目', extra.length === 0, extra.join(', '))

// ---- 分组标题的渲染真的用了 sectionLabel，而不是 sec
check('全部设置的分组标题用 sectionLabel(sec)', /C\.label[^)]*sectionLabel\(sec\)/.test(cli) && !/\},\s*sec\),/.test(cli))

// ---- 所有叶子也都有中文标签（除了 persona 这个单独渲染的）
const labelBlock = cli.slice(cli.indexOf('const SETTING_LABELS = {'), cli.indexOf('\n    }', cli.indexOf('const SETTING_LABELS = {')))
const hasLabel = (p) => labelBlock.includes(`"${p}":`)
const leafMissing = leaves.filter((l) => l.path !== 'persona' && !hasLabel(l.path)).map((l) => l.path)
check('每个设置叶子都有中文标签（persona 单独渲染，除外）', leafMissing.length === 0, leafMissing.join(', '))

// ---- 每条设置项也要有英文标签，且键和中文的一一对应（英文界面别把中文说明直接摆出来）
{
  const enBlock = cli.slice(cli.indexOf('const SETTING_LABELS_EN = {'), cli.indexOf('\n    }', cli.indexOf('const SETTING_LABELS_EN = {')))
  const zhLabels = cli.slice(cli.indexOf('const SETTING_LABELS = {'), cli.indexOf('\n}', cli.indexOf('const SETTING_LABELS = {')))
  const keysOf = (t) => [...t.matchAll(/^\s*"([^"]+)":\s*"/gm)].map((m) => m[1])
  const zhKeys = keysOf(zhLabels)
  const enKeys = keysOf(enBlock)
  const enMissing = zhKeys.filter((k) => !enKeys.includes(k))
  check('每条中文设置标签都有英文标签（同一套键）', enMissing.length === 0 && enKeys.length === zhKeys.length, 'missing=' + enMissing.join(',') + ' en=' + enKeys.length + ' zh=' + zhKeys.length)
  const enValues = [...enBlock.matchAll(/:\s*"([^"]*)"/g)].map((m) => m[1])
  check('英文标签里没有一个汉字（不会中英混排）', enValues.every((v) => !/[\u4e00-\u9fff]/.test(v)), enValues.filter((v) => /[\u4e00-\u9fff]/.test(v)).join(' | '))
  check('英文界面标签真的走了 SETTING_LABELS_EN（按界面语言切换）', /const enUi = \/\^\[\\x20-\\x7E\]\+\$\/\.test\(t\('beatMaintain'\)/.test(cli.replace(/\\/g, '\\')) || cli.includes("(enUi && SETTING_LABELS_EN[path]) || SETTING_LABELS[path] || path"))
}

console.log('')
console.log(`通过 ${pass}，失败 ${fail}`)
if (fail > 0) { for (const f of failures) console.log('  - ' + f); process.exit(1) }
process.exit(0)
