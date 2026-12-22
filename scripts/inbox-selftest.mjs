/**
 * QQ 入站（OneBot 11 事件 → 收件箱 → 提示词 → 回话）自测。
 */
import { readFileSync } from 'node:fs'
import { oneBotText, parseOneBotEvent, createInbox, pushInbox, unreadInbox, ackInbox, renderInbox, inboxSummary } from '../src/inbox.js'

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

const NOW = new Date('2026-12-20T10:30:00+08:00').getTime()
const ev = (over = {}) => ({ post_type: 'message', message_type: 'private', user_id: 1000001, self_id: 1000002, time: Math.floor(NOW / 1000), message_id: 1, message: [{ type: 'text', data: { text: '在吗' } }], ...over })

console.log('=== 1. 解析 OneBot 事件 ===')
{
  check('纯文字段', oneBotText([{ type: 'text', data: { text: '你好' } }]) === '你好')
  check('字符串消息', oneBotText(' 嗯 ') === '嗯')
  check('非文字段忽略', oneBotText([{ type: 'image', data: {} }]) === '')
  const p = parseOneBotEvent(ev(), { ownerId: '1000001', selfId: '1000002' })
  check('私聊主人文字 → 解析出来', p && p.kind === 'private-message' && p.text === '在吗' && p.userId === '1000001')
  check('不是 message → null', parseOneBotEvent(ev({ post_type: 'meta_event' })) === null)
  check('群聊 → null', parseOneBotEvent(ev({ message_type: 'group' })) === null)
  check('陌生人（不是 ownerId）→ null', parseOneBotEvent(ev({ user_id: 999 }), { ownerId: '1000001' }) === null)
  check('自己发的 → null', parseOneBotEvent(ev({ user_id: 1000002 }), { ownerId: '1000002', selfId: '1000002' }) === null)
  check('空消息 → null', parseOneBotEvent(ev({ message: [] })) === null)
}

console.log('')
console.log('=== 2. 未读收件箱 ===')
{
  const inbox = createInbox(NOW)
  check('收一条', pushInbox(inbox, { text: '在吗', userId: '1000001', messageId: '1', at: NOW }, NOW) === true)
  check('同 messageId 不重复', pushInbox(inbox, { text: '在吗', userId: '1000001', messageId: '1', at: NOW }, NOW) === false)
  pushInbox(inbox, { text: '你在干嘛', userId: '1000001', messageId: '2', at: NOW }, NOW)
  check('未读 2 条', unreadInbox(inbox).length === 2)
  check('renderInbox 有「主人刚在 QQ 上对你说的话」', renderInbox(inbox).includes('主人刚在 QQ 上对你说的话'))
  check('渲染内容带「在吗」', renderInbox(inbox).includes('在吗'))
  check('ack 标已读 2 条', ackInbox(inbox, NOW) === 2)
  check('已读后 renderInbox 为空', renderInbox(inbox) === '')
  check('摘要 unread=0 total=2', inboxSummary(inbox).unread === 0 && inboxSummary(inbox).total === 2)
  check('空收件箱渲染为空', renderInbox(createInbox(NOW)) === '')
}

console.log('')
console.log('=== 3. index.js 接线 ===')
{
  const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  check('import inbox', (src.includes("from './src/inbox.js'") || src.includes("loadSrc('inbox.js')")))
  check('默认 onebot 带 wsUrl', /wsUrl: 'ws:\/\/127\.0\.0\.1:3001'/.test(src))
  check('WebSocket 入站监听', /new WebSocket\(url\)/.test(src))
  check('parseOneBotEvent 解析入站', /parseOneBotEvent\(payload/.test(src))
  check('pushInbox 放进收件箱', /pushInbox\(qqInbox, item/.test(src))
  check('提示词注册 whale/inbox', /name: 'whale\/inbox'/.test(src))
  check('默认 autoReply', /autoReply: true/.test(src))
  check('QQ 走专用对话通道 answerQq', /const answerQq = async/.test(src) && /askModel\(ctx\.llm/.test(src))
  check('补回不会抢正在回的消息（qqBusy 时不补）', /if \(qqBusy \|\| qqQueue\.length > 0\) return/.test(src))
  check('补回只认积压 30 秒以上、1 小时内的消息', /if \(age < 30 \* 1000 \|\| age > 60 \* 60 \* 1000\) return/.test(src))
  check('不再把编程会话的 assistant 输出发回 QQ', !/qqReplyTarget/.test(src))
}

console.log('')
if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f); process.exit(1) }
console.log(`通过 ${pass}，失败 0`)
