/**
 * QQ 专用对话通道自测：历史 / 系统提示词 / 流式拼文本。
 */
import { createQqHistory, pushQqHistory, buildQqSystem, toModelMessages, collectStreamText, trimReply, QQ_HISTORY_LIMIT } from '../src/qqchat.js'

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail) => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) } }

console.log('=== 1. 历史 ===')
{
  const h = createQqHistory()
  pushQqHistory(h, 'user', '接着弄吧')
  pushQqHistory(h, 'assistant', '好呀，我接着来')
  check('历史 2 条', h.messages.length === 2)
  check('角色对', h.messages[0].role === 'user' && h.messages[1].role === 'assistant')
  check('空文本不入历史', pushQqHistory(h, 'user', '   ') === h && h.messages.length === 2)
  for (let i = 0; i < 30; i++) pushQqHistory(h, 'user', '消息' + i)
  check('历史有上限', h.messages.length === QQ_HISTORY_LIMIT, String(h.messages.length))
}

console.log('')
console.log('=== 2. 系统提示词 ===')
{
  const sys = buildQqSystem({ persona: '你是大肥鱼阿栖', mood: '此刻的情绪：喜', life: '此刻：困倦 3/10' })
  check('含人格', sys.includes('你是大肥鱼阿栖'))
  check('含情绪', sys.includes('喜'))
  check('含 QQ 场景说明', sys.includes('QQ'))
  check('说了一句「别编」', sys.includes('不知道就说不知道'))
  check('有没有空段都行', buildQqSystem({}).includes('QQ'))
}

console.log('')
console.log('=== 3. 转模型消息 ===')
{
  const h = createQqHistory()
  pushQqHistory(h, 'user', '你在吗')
  pushQqHistory(h, 'assistant', '在呀')
  const msgs = toModelMessages(h, '今天干嘛了')
  check('历史 2 条 + 新 1 条 = 3 条', msgs.length === 3)
  check('第一条 role=user', msgs[0].role === 'user')
  check('最后一条是新的用户消息', msgs[2].role === 'user' && msgs[2].content[0].text === '今天干嘛了')
  check('content 是 text block 数组', Array.isArray(msgs[0].content) && msgs[0].content[0].type === 'text')
  check('user 消息带 source.kind=user', msgs[0].source && msgs[0].source.kind === 'user')
  const sw = toModelMessages(h, 'x', { provider: 'p1', model: 'm1' })
  check('assistant 消息带 source.kind=model + provider/model', sw[1].source.kind === 'model' && sw[1].source.provider === 'p1' && sw[1].source.model === 'm1', JSON.stringify(sw[1].source))
  check('新 user 消息也带 source', sw[2].source.kind === 'user')
}

console.log('')
console.log('=== 4. 拼流式文本 ===')
{
  const chunks = [
    { type: 'reasoning-delta', text: '这是一段思考，不该出现在回复里' },
    { type: 'text-delta', text: '在呀，' },
    { type: 'text-delta', text: '今天挺饿的。' },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
  check('只拼 text-delta', collectStreamText(chunks) === '在呀，今天挺饿的。', collectStreamText(chunks))
  check('空流 → 空串', collectStreamText([]) === '')
  check('trimReply 截断', trimReply('长'.repeat(600), 500).length === 500)
}

console.log('')
console.log('=== 5. askModel：429 不是「空回复」 ===')
{
  const { askModel } = await import('../src/qqchat.js')
  const llmWith = (reason) => ({ async *stream() { yield { type: 'finish', reason } } })
  const errOf = async (llm) => { try { await askModel(llm, { provider: 'p', model: 'm', system: 's', messages: [] }); return '' } catch (e) { return String(e.message) } }
  const limit = '429: {"message":"Daily usage limit exceeded: at most 5 pts per day (Beijing time) for this key. It resets at 2026-12-23 16:00 UTC (2026-12-24 00:00 Beijing time)."}'
  const e1 = await errOf(llmWith({ kind: 'error', failure: { message: limit } }))
  check('额度用完：错误话里说「额度用完」+ 北京时间恢复点 12-24 00:00', e1.includes('模型额度用完') && e1.includes('2026-12-24 00:00'), e1)
  check('额度用完不再说成「空回复」', !e1.includes('空回复'), e1)
  const e2 = await errOf(llmWith({ kind: 'error', failure: { message: '429: {"detail":{"error":{"message":"Model \'x\' is at capacity; please retry in 7 seconds."}}}' } }))
  check('at capacity：说「模型太忙（429），等一会儿再试」', e2.includes('模型太忙') && e2.includes('等一会儿'), e2)
  const e3 = await errOf(llmWith({ kind: 'stop' }))
  check('真的空回复（stop）照旧说「模型空回复（finish=stop）」', e3.includes('模型空回复') && e3.includes('finish=stop'), e3)
  const ok = await askModel({ async *stream() { yield { type: 'text-delta', text: '在。' }; yield { type: 'finish', reason: { kind: 'stop' } } } }, { provider: 'p', model: 'm', system: 's', messages: [] })
  check('正常回复照旧返回文本', ok === '在。', ok)
}

console.log('')
if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f); process.exit(1) }
console.log(`通过 ${pass}，失败 0`)