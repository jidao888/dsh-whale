/**
 * QQ 入站消息（OneBot 11 事件）—— 以前只能发，现在也能听。
 *
 * 一条 OneBot 私聊事件长这样：
 *   { post_type:'message', message_type:'private', user_id:255295226, self_id:1414188005,
 *     time:1797..., message_id:123, message:[{type:'text', data:{text:'在吗'}}] }
 * 我们只收「私聊 + 主人（ownerId）发来的」文字，其它（群聊/自己发的/图片/表情）忽略或只取文字。
 *
 * 另有一个简单的「未读收件箱」：主人发来的话先记下来；下一轮模型醒来时看到，处理完标已读。
 *
 * 纯函数为主，可自测。
 *
 * @module src/inbox
 */

/** 从 OneBot 消息段里取纯文字（text 段；其它段忽略）。 */
export function oneBotText(message) {
  if (typeof message === 'string') return message.trim()
  if (!Array.isArray(message)) return ''
  const parts = []
  for (const seg of message) {
    if (!seg || typeof seg !== 'object') continue
    if (seg.type === 'text' && seg.data && typeof seg.data.text === 'string') parts.push(seg.data.text)
  }
  return parts.join('').trim()
}

/**
 * 解析一条 OneBot 事件。只认「主人私聊的文字消息」。
 * @returns {{ kind:'private-message', userId:string, text:string, at:number, messageId:string } | null}
 */
export function parseOneBotEvent(event, { selfId = '', ownerId = '' } = {}) {
  if (!event || typeof event !== 'object') return null
  if (event.post_type !== 'message') return null
  if (event.message_type !== 'private') return null
  const userId = String(event.user_id ?? '')
  if (!userId) return null
  if (ownerId && userId !== String(ownerId)) return null
  if (selfId && userId === String(selfId)) return null
  const text = oneBotText(event.message ?? event.raw_message ?? '')
  if (!text) return null
  return {
    kind: 'private-message',
    userId,
    text,
    at: Number(event.time) > 0 ? Number(event.time) * 1000 : Date.now(),
    messageId: String(event.message_id ?? ''),
  }
}

/** 未读收件箱。 */
export function createInbox(now = Date.now()) {
  return { items: [], updatedAt: now }
}

/** 收一条消息进未读收件箱（同 messageId 去重，最多 20 条）。 */
export function pushInbox(inbox, item, now = Date.now()) {
  if (!inbox || typeof inbox !== 'object') inbox = createInbox(now)
  if (!Array.isArray(inbox.items)) inbox.items = []
  if (!item || !item.text) return false
  if (item.messageId && inbox.items.some((x) => x.messageId === item.messageId)) return false
  inbox.items.push({ text: String(item.text).slice(0, 500), userId: String(item.userId ?? ''), messageId: String(item.messageId ?? ''), at: Number(item.at) || now })
  if (inbox.items.length > 20) inbox.items.splice(0, inbox.items.length - 20)
  inbox.updatedAt = now
  return true
}

/** 还没读的。 */
export function unreadInbox(inbox) {
  return (inbox?.items ?? []).filter((x) => !x.read)
}

/** 标成已读（本轮模型看到以后）。返回标了几条。 */
export function ackInbox(inbox, now = Date.now()) {
  let n = 0
  for (const x of inbox?.items ?? []) {
    if (!x.read) { x.read = true; x.readAt = now; n += 1 }
  }
  if (inbox) inbox.updatedAt = now
  return n
}

/** 渲染未读消息为提示词段（没有就不输出）。 */
export function renderInbox(inbox) {
  const items = unreadInbox(inbox)
  if (items.length === 0) return ''
  const lines = items.slice(-3).map((x) => `- ${new Date(x.at).toLocaleString('zh-CN', { hour12: false })}：${x.text}`)
  return `主人刚在 QQ 上对你说的话（还没回）：\n${lines.join('\n')}`
}

/** 摘要（给 /state）。 */
export function inboxSummary(inbox) {
  const items = inbox?.items ?? []
  return { total: items.length, unread: items.filter((x) => !x.read).length, last: items.length ? items[items.length - 1].text.slice(0, 60) : '' }
}
