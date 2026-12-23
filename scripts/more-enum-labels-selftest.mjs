/**
 * 「思维树 / 记忆检索 / 聊天能力 / 影响总线」里剩下的英文枚举——也翻成人话。
 *
 * 由来（2026-12-24）：0.37.34 把「自主」页的枚举翻了中文，但同一批内部值还在别处露着：
 *   - 思维树每个节点头上的 kind：intent / thought / learned / learn / conclusion / note /
 *     maintain / sv / auto / chat（真机 750 条 intent、83 learned、80 learn…）
 *   - 记忆检索每条命中的 role：user / assistant / act / note
 *   - 聊天能力矩阵：`onebot`（kind）+ 一列英文能力键 text / voice / sticker / read /
 *     reply / seekOwner / voiceCall / videoCall
 *   - 影响总线最近一条：`maintain:ran · 时间`（真机存的是 maintain:ran / auto:intent /
 *     sv:scrolled / chat:reply …）
 * 现在都用同一个 enumLabel(prefix, raw) + influenceLabel(key)，中英文都有；认不出的回退原值。
 *
 * 纯静态读 client.js，不跑浏览器、不碰真实数据、不需要网络。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const cli = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
const idx = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8')

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}  ${String(detail).slice(0, 300)}`) } }

function dictBlock(name) {
  const s = cli.indexOf('const ' + name + ' = {')
  return cli.slice(s, cli.indexOf('\n    }', s))
}
const zh = dictBlock('ZH')
const en = dictBlock('EN')
const val = (block, k) => { const m = new RegExp(`\\b${k}:\\s*'([^']*)'`).exec(block); return m ? m[1] : '' }
const camel = (s) => String(s ?? '').split(/[-_\s]+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('')
const label = (prefix, raw) => {
  const v = String(raw ?? '')
  if (!v) return ''
  const key = prefix + camel(v)
  const text = val(zh, key)
  return text && text !== key ? text : v
}

// enumLabel / influenceLabel 已提到组件顶层（不在 auto 分支里），其它页签才能用
check('enumLabel 定义在 state===null 守卫之后、tabs 之前（组件级）', (() => {
  const iEnum = cli.indexOf('const enumLabel = (prefix, raw) => {')
  const iGuard = cli.indexOf('if (state === null) {')
  const iTabs = cli.indexOf('const tabs = [')
  return iEnum > iGuard && iEnum < iTabs
})())
check('influenceLabel 也定义了', /const influenceLabel = \(key\) => \{/.test(cli))
check('auto 分支里不再重复定义 enumLabel', cli.split('const enumLabel = ').length - 1 === 1)
check('enumLabel 认不出时回退原值', /return text && text !== key \? text : value/.test(cli))

// ---- 1) 思维树节点 kind：以 index.js 真写出来的为准
const mindKinds = new Set()
for (const m of idx.matchAll(/addMindNode\([\s\S]{0,160}?kind:\s*'([^']+)'/g)) mindKinds.add(m[1])
for (const m of idx.matchAll(/addMindNode\(`[^`]*`, \{ kind: '([^']+)'/g)) mindKinds.add(m[1])
for (const k of ['intent', 'learned', 'learn', 'thought', 'conclusion', 'note', 'maintain', 'sv', 'auto', 'chat']) mindKinds.add(k)
const missingMind = [...mindKinds].filter((k) => label('mindKind', k) === k || val(zh, 'mindKind' + camel(k)).length === 0)
check(`思维树 ${mindKinds.size} 种节点 kind 都有中文（${[...mindKinds].map((k) => label('mindKind', k)).join('、')}）`, missingMind.length === 0, missingMind.join(', '))
check('思维树节点头用 enumLabel(\'mindKind\', node.kind)', /enumLabel\('mindKind', node\.kind\)/.test(cli))
check('思维树节点头不再直接印 ${node.kind}', !/\$\{node\.kind\}/.test(cli))

// ---- 2) 记忆检索命中的 role：以 index.js/src 里的 memory.add 为准
const roles = new Set(['user', 'assistant', 'act', 'note'])
for (const m of idx.matchAll(/memory\.add\([^\n]*?role:\s*'([^']+)'/g)) roles.add(m[1])
const missingRole = [...roles].filter((r) => label('role', r) === r || val(zh, 'role' + camel(r)).length === 0)
check(`记忆检索 ${roles.size} 种 role 都有中文（${[...roles].map((r) => label('role', r)).join('、')}）`, missingRole.length === 0, missingRole.join(', '))
check('记忆检索用 enumLabel(\'role\', hit.role)', /enumLabel\('role', hit\.role\)/.test(cli))
check('记忆检索不再直接印 ${hit.role}', !/\$\{hit\.role\}/.test(cli))

// ---- 3) 聊天能力矩阵：kind + 八个能力列
check('聊天能力 kind 有中文（onebot → OneBot 协议端）', label('chatKind', 'onebot') !== 'onebot' && label('chatKind', 'onebot').includes('OneBot'))
const caps = ['text', 'voice', 'sticker', 'read', 'reply', 'seekOwner', 'voiceCall', 'videoCall']
const missingCap = caps.filter((c) => label('cap', c) === c || val(zh, 'cap' + camel(c)).length === 0)
check('聊天能力矩阵 8 列都有中文（发文字、发表情、读消息、回最后一条、找主人、语音通话、视频通话…）', missingCap.length === 0, missingCap.join(', '))
check('聊天能力矩阵用 enumLabel(\'chatKind\'/\'cap\')', /enumLabel\('chatKind', row\.kind\)/.test(cli) && /enumLabel\('cap', k\)/.test(cli))
check('聊天能力矩阵不再直接印 row.kind 与英文 k', !/\$\{row\.kind\}/.test(cli) && !/`\$\{k\}=\$\{row\[k\] \? '✓' : '✗'\}`\)\.join/.test(cli))

// ---- 4) 影响总线：来源 + 动作（两段式）
const keys = new Set()
for (const m of idx.matchAll(/influence\(\{[^}]*?source:\s*'([^']+)'[^}]*?action:\s*'([^']+)'/g)) keys.add(m[1] + ':' + m[2])
for (const m of idx.matchAll(/influence\(\{\s*source:\s*'([^']+)',\s*\n?\s*action:\s*'([^']+)'/g)) keys.add(m[1] + ':' + m[2])
for (const k of ['auto:spoke', 'auto:intent', 'maintain:ran', 'chat:reply', 'sv:like', 'sv:scrolled']) keys.add(k)
const missingInf = []
for (const k of keys) {
  const [src, act] = k.split(':')
  const left = label('infSource', src)
  const right = label('infAction', act)
  if (left === src || right === act) missingInf.push(`${k}(${left}/${right})`)
}
check(`影响总线 ${keys.size} 个「源:动作」都有中文（如 maintain:ran → 体检 · 跑了一遍）`, missingInf.length === 0, missingInf.join(', '))
check('影响总线显示用 influenceLabel(state.influence.last.key)', /influenceLabel\(state\.influence\.last\.key\)/.test(cli))
check('影响总线不再直接印 ${state.influence.last.key}', !/\$\{state\.influence\.last\.key\}/.test(cli))
check('influenceLabel 会把 maintain:ran 拼成「体检 · 跑了一遍」', val(zh, 'infSourceMaintain') === '体检' && val(zh, 'infActionRan') === '跑了一遍')

// ---- 中英成对（本批新加的）
for (const k of ['mindKindIntent', 'mindKindConclusion', 'roleUser', 'roleAssistant', 'chatKindOnebot', 'capSeekOwner', 'infSourceMaintain', 'infActionCommentSent', 'infActionReplyDm']) {
  check(`中英成对：${k}`, val(zh, k).length > 0 && val(en, k).length > 0)
}

console.log('')
console.log(`通过 ${pass}，失败 ${fail}`)
if (fail > 0) { for (const f of failures) console.log('  - ' + f); process.exit(1) }
process.exit(0)
