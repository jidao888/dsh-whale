/**
 * 说话真实感自测：能验真的才发；演身体/空话/无来由 → 不算话。
 */
import { readFileSync } from 'node:fs'
import { verifyVoice, explainVoice, contentTokens, overlapTokens } from '../src/credible.js'

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail) => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) } }
const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')

const SOURCES = {
  recent: [{ role: 'user', text: '你先发的问号' }, { role: 'assistant', text: '我刚翻到上次那个 QQ 的事' }],
  notes: [{ text: '我发现 QQ 的消息格式有问题，缺了 source 字段' }],
  memories: ['以前聊过插件很卡的事'],
}

console.log('=== 1. 拦住演出来的话 ===')
{
  const body = [
    '刚饿得不行，脑子里蹦出一堆东西想说——先问你吃了没？',
    '我这边空着肚子，想听你讲讲今天吃了什么好的，馋一馋我也行。',
    '困得睁不开眼了，先睡了。',
    '好累啊今天。',
  ]
  for (const t of body) check(`身体表演被拦：${t.slice(0, 12)}…`, verifyVoice(t, SOURCES).ok === false && verifyVoice(t, SOURCES).reason === 'body-performance')
  const empty = ['有什么可以帮你的吗', '您好，请问需要什么', '祝你今天开心', '在吗', '晚安', '有点想你']
  for (const t of empty) check(`空话/客服腔被拦：${t}`, verifyVoice(t, SOURCES).ok === false)
  check('空串被拦', verifyVoice('', SOURCES).reason === 'empty')
  check('太长被拦', verifyVoice('说'.repeat(300), SOURCES).reason === 'too-long')
}

console.log('')
console.log('=== 2. 有来由才放行 ===')
{
  const r1 = verifyVoice('你刚问我先发的问号，我翻了翻——好像真是我这边先冒出来的。', SOURCES)
  check('接上最近聊的 → 放行', r1.ok === true && r1.evidence.startsWith('recent:'), JSON.stringify(r1))
  const r2 = verifyVoice('我还在想 QQ 消息格式的问题，缺了 source 字段就回空。', SOURCES)
  check('接上自己想的 → 放行', r2.ok === true && (r2.evidence.startsWith('note:') || r2.evidence.startsWith('recent:')), JSON.stringify(r2))
  const r3 = verifyVoice('你上次说过那个插件很卡的事，我记着呢。', SOURCES)
  check('接上旧记忆 → 放行', r3.ok === true && r3.evidence.length > 0, JSON.stringify(r3))
  const withResearch = { ...SOURCES, research: { query: '鲸鱼唱歌', results: [{ title: '座头鲸为什么唱歌', snippet: '可能与求偶有关' }] } }
  const r4 = verifyVoice('我查了下，座头鲸唱歌可能真跟求偶有关系。', withResearch)
  check('接上查到的 → 放行', r4.ok === true && r4.evidence.startsWith('research:'), JSON.stringify(r4))
  const r5 = verifyVoice('今天月亮好圆啊，我忽然想到要买个新键盘。', SOURCES)
  check('跟真事接不上 → 拦', r5.ok === false && r5.reason === 'ungrounded', JSON.stringify(r5))
  check('没有来由 → 拦', verifyVoice('随便说一句有内容的话', {}).reason === 'no-source')
  check('有来由但全是虚词 → no-content', verifyVoice('我们你们这个那个', SOURCES).reason === 'no-content')
}

console.log('')
console.log('=== 3. explainVoice / tokens ===')
{
  check('说得清为什么', explainVoice({ ok: false, reason: 'body-performance' }).includes('演'))
  check('说得清为什么放行', explainVoice({ ok: true, evidence: 'note:QQ' }).includes('有来由'))
  check('extract 中文词（二字组）', contentTokens('QQ 的消息格式有问题').has('消息') && contentTokens('QQ 的消息格式有问题').has('格式'))
  check('全是虚字 → 没有实词', contentTokens('我们这就是一个').size === 0)
  check('重叠能找到', overlapTokens('QQ 的消息格式缺字段', '消息格式有问题') !== '')
  check('不重叠是空', overlapTokens('月亮很圆', '消息格式有问题') === '')
}

console.log('')
console.log('=== 4. index.js 接线：验真才发、没过的不发并留证 ===')
{
  check('import credible', (src.includes("from './src/credible.js'") || src.includes("loadSrc('credible.js')")))
  check('发之前验真', /const check = verifyVoice\(message, sources\)/.test(src) && /if \(!check\.ok\) \{/.test(src))
  check('没过的不发，记 unreal- 原因', /skipped: `unreal-\$\{check\.reason\}`/.test(src))
  check('没过的进 voiceAudit', /audit\(\{ text: message\.slice\(0, 120\), ok: false, reason: check\.reason/.test(src))
  check('放行的记 evidence', /evidence: check\.evidence/.test(src) && /return \{ ok: true, platform, text: message, evidence: check\.evidence \}/.test(src))
  check('源里有 recent/notes/memories/research', /const sources = \{ recent, notes, memories, research: stateStore\.value\.research \?\? undefined \}/.test(src))
  check('/state 暴露 voiceAudit', /voiceAudit: \(stateStore\.value\.voiceAudit \?\? \[\]\)\.slice\(-6\)/.test(src))
}

console.log('')
if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f); process.exit(1) }
console.log(`通过 ${pass}，失败 0`)
