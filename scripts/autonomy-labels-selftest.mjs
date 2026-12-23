/**
 * 「自主」页里那些直接印出来的英文枚举值——要翻成人话。
 *
 * 由来（2026-12-24）：设置页「自主」页看得到
 *   - 最近念头：`[expression] 攒了不少想法，想说出来`、`[curiosity] …`
 *   - 线索步骤：`research: …`、`thought: …`、`stuck: …`
 *   - 心跳：`maintain: 123s 前`、`autonomy: 45s 前`、`qq: 9s 前`
 *   - 失败账本：`[qq-reply] …`、`[speak] …`
 *   - 验真结果：`✗  body-performance`（没点开 why 时最显眼的那个词）
 * 全是内部枚举名，中文用户看不懂。现在用 enumLabel('drive'|'step'|'beat'|'where'|'voiceReason', raw)
 * 翻成中文（英文界面是英文），认不出的才回退原值——不会丢信息、不会变空白。
 *
 * 纯静态读 client.js 源码 + 少量字符串判定，不跑浏览器、不碰真实数据、不需要网络。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const cli = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}  ${String(detail).slice(0, 300)}`) } }

// ---- 字典
function dictBlock(name) {
  const s = cli.indexOf('const ' + name + ' = {')
  return cli.slice(s, cli.indexOf('\n    }', s))
}
const zh = dictBlock('ZH')
const en = dictBlock('EN')
const val = (block, k) => { const m = new RegExp(`\\b${k}:\\s*'([^']*)'`).exec(block); return m ? m[1] : '' }

// ---- enumLabel 的定义（跟 client.js 里同一套：连字符/下划线/空格转大驼峰）
const camel = (s) => String(s ?? '').split(/[-_\s]+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('')
function effective(raw) {
  const key = 'x' + camel(raw)
  return val(zh, key)
}
// 直接抄一份 client 里 enumLabel 的核心语义来验
const label = (prefix, raw) => {
  const v = String(raw ?? '')
  const key = prefix + camel(v)
  const text = val(zh, key)
  return text && text !== key ? text : v
}

check('client.js 有 enumLabel 定义', /const enumLabel = \(prefix, raw\) => \{/.test(cli))
check('enumLabel 认不出时回退原值（不返回空）', /return text && text !== key \? text : value/.test(cli))

// ---- 1) 想法驱动（inner.js 的六个 drive）
for (const d of ['curiosity', 'expression', 'connection', 'rest', 'novelty', 'control']) {
  check(`想法驱动 ${d} 有中文（${label('drive', d)}）`, label('drive', d) !== d && val(zh, 'drive' + camel(d)).length > 0)
  check(`想法驱动 ${d} 英文界面有对应词`, val(en, 'drive' + camel(d)).length > 0)
}
check('最近念头那行用 enumLabel(\'drive\', intent.drive)', /enumLabel\('drive', intent\.drive\)/.test(cli))
check('最近念头不再直接印 [${intent.drive}]', !/\[\$\{intent\.drive\}\]/.test(cli))

// ---- 2) 线索步骤（agenda.js 里 kind 的所有取值）
for (const k of ['thought', 'research', 'stuck', 'done', 'question', 'note']) {
  check(`步骤 ${k} 有中文（${label('step', k)}）`, label('step', k) !== k && val(zh, 'step' + camel(k)).length > 0)
}
check('步骤行用 enumLabel(\'step\', st.kind)', /enumLabel\('step', st\.kind\)/.test(cli))
check('步骤行不再直接印 ${st.kind}:', !/\$\{st\.kind\}:/.test(cli))

// ---- 3) 心跳（index.js beat(...) 的三个）
for (const b of ['maintain', 'autonomy', 'qq']) {
  check(`心跳 ${b} 有中文（${label('beat', b)}）`, label('beat', b) !== b && val(zh, 'beat' + camel(b)).length > 0)
}
check('心跳用 enumLabel(\'beat\', k)', /enumLabel\('beat', k\)/.test(cli))
check('心跳不再印「maintain: xx s 前」原样英文键', !/map\(\(\[k, v\]\) => `\$\{k\}: \$\{v\.agoSec\}s 前`\)/.test(cli))
// 0.37.40：真机上「QQ 回话」一分钟前显示成 62008 秒前——原始秒数没人读得出来。改成刚刚 / 分钟 / 小时 / 天。
check('心跳的多久以前用 agoText，不再直接印 agoSec 秒前', /agoText\(v\.agoSec\)/.test(cli) && !/\$\{v\.agoSec\}\s*秒前/.test(cli))
check('agoText 有 刚刚 / 分钟前 / 小时前 / 天前 四档', /刚刚/.test(cli) && /分钟前/.test(cli) && /小时前/.test(cli) && /天前/.test(cli) && /const agoText = \(agoSec\) => \{/.test(cli))
check('agoText 按阈值分档（<60 / <3600 / <86400）', /s < 60/.test(cli) && /s < 3600/.test(cli) && /s < 86400/.test(cli))
check('心跳 qq 改叫「QQ 回话」（这个 beat 是成功回了一条才记，不是收到入站消息）', val(zh, 'beatQq') === 'QQ 回话' && val(en, 'beatQq') === 'QQ reply')

// ---- 4) 失败账本来源（index.js noteFail('think'|'speak'|'research'|'question') + recordFail where:'qq-reply'）
for (const w of ['think', 'speak', 'research', 'question', 'qq-reply']) {
  check(`失败来源 ${w} 有中文（${label('where', w)}）`, label('where', w) !== w && val(zh, 'where' + camel(w)).length > 0)
}
check('失败账本用 enumLabel(\'where\', f.where)', /enumLabel\('where', f\.where\)/.test(cli))
check('失败账本不再直接印 [${f.where}]', !/\[\$\{f\.where\}\]/.test(cli))

// ---- 5) 验真结果 reason（credible.js 的全部 + index 自己记的几个）
const reasons = ['grounded', 'body-performance', 'empty', 'empty-talk', 'no-content', 'no-source', 'too-long', 'ungrounded', 'claim-without-action', 'repeat-said', 'stashed-undelivered', 'expression']
const missingReasons = []
for (const r of reasons) {
  const k = 'voiceReason' + camel(r)
  if (label('voiceReason', r) === r || val(zh, k).length === 0) missingReasons.push(r)
  if (val(en, k).length === 0) missingReasons.push(r + '(EN)')
}
check('验真结果所有 reason 都有中文标签（含 claim-without-action / repeat-said / stashed-undelivered / expression）', missingReasons.length === 0, missingReasons.join(', '))
check('验真结果用 enumLabel(\'voiceReason\', a.reason)', /enumLabel\('voiceReason', a\.reason\)/.test(cli))
check('验真结果不再直接印 a.reason 原文', !/a\.evidence \|\| a\.why \|\| a\.reason \|\| ''/.test(cli))
check('「演身体感觉，拦下」这种白话真在字典里', zh.includes('演身体感觉，拦下'))
check('「有来由，放行」真在字典里', zh.includes('有来由，放行'))

// ---- PH/EN 成对（本文件新加的；text-selftest 也查全部字典）
for (const k of ['driveCuriosity', 'stepResearch', 'beatMaintain', 'whereQqReply', 'voiceReasonBodyPerformance', 'voiceReasonRepeatSaid']) {
  check(`中英成对：${k}`, val(zh, k).length > 0 && val(en, k).length > 0)
}

console.log('')
console.log(`通过 ${pass}，失败 ${fail}`)
if (fail > 0) { for (const f of failures) console.log('  - ' + f); process.exit(1) }
process.exit(0)
