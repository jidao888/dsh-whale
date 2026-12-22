/**
 * 检查对外文案：名字是否统一为「大肥鱼阿栖」，且不再出现「看门狗」。
 * 只扫源码与文档，不碰运行时数据（state.json / memory.json）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// 从脚本自己的位置推仓库根，别的机器克隆到哪都能跑（以前写死了 E:/DSH/whale）
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const SKIP_DIRS = new Set(['node_modules', '.git', 'browser-profile', '.browser-profile', 'vendor', 'spill'])
// 自测脚本自己要写出禁用词，扫它只会自我命中，跳过。
const SKIP_FILES = new Set(['state.json', 'memory.json', 'mindtree.json', 'backfill.json', 'text-selftest.mjs'])
// 更新日志必须能写清"删掉了什么"，禁用词检查对它放行；其他检查照旧。
const BANNED_EXEMPT = new Set(['CHANGELOG.md'])
const EXTS = new Set(['.js', '.mjs', '.json', '.md', '.yml'])

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name), out)
      continue
    }
    if (SKIP_FILES.has(entry.name)) continue
    if (!EXTS.has(path.extname(entry.name))) continue
    out.push(path.join(dir, entry.name))
  }
  return out
}

const files = walk(ROOT)
const problems = []

// 1) 不该再出现的词
const BANNED = ['看门狗', 'watchdog']
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8')
  const lines = text.split(/\r?\n/)
  const bannedExempt = BANNED_EXEMPT.has(path.basename(file))
  for (let i = 0; i < lines.length; i += 1) {
    if (bannedExempt) break
    for (const word of BANNED) {
      if (lines[i].includes(word)) {
        problems.push(`[禁用词 ${word}] ${path.relative(ROOT, file)}:${i + 1}  ${lines[i].trim().slice(0, 90)}`)
      }
    }
  }
}

// 2) 设置页里必须叫「大肥鱼阿栖」，不能再叫「鲸鱼 / 成长型鲸鱼」当插件名
const client = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
const zhStart = client.indexOf('const ZH = {')
const enStart = client.indexOf('const EN = {')
const zhBlock = client.slice(zhStart, client.indexOf('\n    }', zhStart))
const enBlock = client.slice(enStart, client.indexOf('\n    }', enStart))

function readKey(block, key) {
  const re = new RegExp(`\\s${key}:\\s*'([^']*)'`)
  const m = block.match(re)
  return m ? m[1] : null
}

const checks = [
  ['ZH nav', readKey(zhBlock, 'nav'), '大肥鱼阿栖'],
  ['ZH title', readKey(zhBlock, 'title'), '大肥鱼阿栖'],
  ['EN nav', readKey(enBlock, 'nav'), 'Aqi'],
  ['EN title', readKey(enBlock, 'title'), 'Big Fat Fish Aqi'],
]
for (const [label, actual, expected] of checks) {
  if (actual !== expected) problems.push(`[名字] ${label} 期望 "${expected}"，实际 "${actual}"`)
}

// 3) locale 元数据
for (const [file, expected] of [['locale/zh.json', '大肥鱼阿栖'], ['locale/en.json', 'Big Fat Fish Aqi']]) {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'))
  if (meta.meta?.title !== expected) {
    problems.push(`[名字] ${file} title 期望 "${expected}"，实际 "${meta.meta?.title}"`)
  }
}

// 4) 中英文字典键必须一一对应
//    ⚠ 以前用 /^\s+([A-Za-z]\w*):/gm 只抓「行首第一个键」：growthKey_* 那两行各写了 6 个键，
//    ZH/EN 都会被少数 11 个——两边一起少算，缺键、错键都看不出来。现在按逗号/花括号后的键位逐个抓。
const keyOf = (block) => [...block.matchAll(/(?:^|[,{])\s*([A-Za-z][A-Za-z0-9_]*):\s*'/gm)].map((m) => m[1])
const zhKeys = keyOf(zhBlock)
const enKeys = keyOf(enBlock)
if (zhKeys.length !== enKeys.length) {
  problems.push(`[字典] 键数不一致 ZH=${zhKeys.length} EN=${enKeys.length}`)
}
for (const k of zhKeys) if (!enKeys.includes(k)) problems.push(`[字典] EN 缺键 ${k}`)
for (const k of enKeys) if (!zhKeys.includes(k)) problems.push(`[字典] ZH 缺键 ${k}`)
if (new Set(zhKeys).size !== zhKeys.length) problems.push('[字典] ZH 里有重复键')
if (new Set(enKeys).size !== enKeys.length) problems.push('[字典] EN 里有重复键')

// 5) 页面用到的 t('key') 必须在字典里——漏了会直接把 key 原样显示给人看
//    （以前只查 ZH/EN 键数对齐，不查「代码里写的键有没有」）
{
  const used = new Set([...client.matchAll(/\bt\(\s*'([A-Za-z][A-Za-z0-9_]*)'\s*\)/g)].map((m) => m[1]))
  for (const k of used) {
    if (!zhKeys.includes(k)) problems.push(`[字典] 页面用了 t('${k}')，ZH 里没有这个键`)
    if (!enKeys.includes(k)) problems.push(`[字典] 页面用了 t('${k}')，EN 里没有这个键`)
  }
  // 动态拼的键：'human_' + k（六边形五组）和 'status' + Open/Done/…（待办状态）
  for (const k of ['human_sins', 'human_poisons', 'human_desires', 'human_fasts', 'human_thieves', 'statusOpen', 'statusDone', 'statusDropped', 'statusArchived']) {
    if (!zhKeys.includes(k) || !enKeys.includes(k)) problems.push(`[字典] 动态拼的键 ${k} 缺了`)
  }
  console.log(`  页面 t('…') 字面量用到 ${used.size} 个键`)
}

console.log(`扫描 ${files.length} 个文件，字典 ZH=${zhKeys.length} / EN=${enKeys.length}`)
if (problems.length === 0) {
  console.log('全部通过')
  process.exit(0)
}
console.log('')
for (const p of problems) console.log('  ' + p)
console.log(`\n共 ${problems.length} 个问题`)
process.exit(1)
