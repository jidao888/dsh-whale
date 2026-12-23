/**
 * QQ 接入：OneBot 11 协议的 HTTP 适配器。
 *
 * 为什么走 OneBot：浏览器自动化（网页版/UI 自动化）接桌面 QQ 一直不稳；开源圈（NapCat 12k★、
 * LLOneBot 4k★、Lagrange、GreenOnions）的事实标准是 OneBot 11 —— 一个 QQ 协议端
 * 把 QQ 账号的能力暴露成 HTTP/WebSocket API，机器人程序只调这些 API：
 *   - get_login_info      看有没有登录（返回 user_id / nickname）
 *   - send_private_msg    发私聊消息（user_id + message）
 *   - send_group_msg      发群消息
 *   - get_friend_list     好友列表（找主人 QQ 号）
 *   - get_msg             读消息
 * 常见的「协议端」有 NapCat（NTQQ 插件）/ LLOneBot / Lagrange.Core。用户在我们这边
 * 只要配好端口（默认 http://127.0.0.1:3000）和一个 access token 就行。
 *
 * 这个适配器与 src/chat.js 的 ChatAdapter 接口对齐（checkLogin / sendText / readMessages /
 * seekOwner / platforms 等），但完全不依赖浏览器。
 *
 * 依赖：Node 内置 fetch（Node 18+；本环境是 22/24）。
 *
 * @module src/onebot
 */

/** OneBot 11 HTTP 端默认地址与常见端口提示。 */
export const ONEBOT_DEFAULTS = {
  baseURL: 'http://127.0.0.1:3000',
  accessToken: '',
  /** 主人的 QQ 号（发消息的对象）；空则从 friend list 第一个或用配置里的 ownerQQ */
  ownerId: '',
}

/** 规范化 baseURL（去掉结尾斜杠）。 */
function normalizeBase(baseURL) {
  const raw = String(baseURL ?? '').trim() || ONEBOT_DEFAULTS.baseURL
  return raw.replace(/\/+$/, '')
}

/** 取出 OneBot 响应里的 data。约定：HTTP 200 + { status:'ok', data }，否则 throw。 */
async function callAction(baseURL, action, payload = {}, { accessToken = '', timeoutMs = 8000 } = {}) {
  const base = normalizeBase(baseURL)
  const url = `${base}/${action}`
  const headers = { 'content-type': 'application/json' }
  if (accessToken) headers.authorization = `Bearer ${accessToken}`
  let response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload ?? {}),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    return { ok: false, error: `连不上 OneBot（${base}）：${String(error && error.message ? error.message : error)}` }
  }
  if (!response.ok) {
    return { ok: false, error: `OneBot HTTP ${response.status}` }
  }
  let body
  try { body = await response.json() } catch { return { ok: false, error: 'OneBot 返回不是 JSON' } }
  if (!body || body.status === 'failed' || body.status === 'error') {
    return { ok: false, error: `OneBot ${action} 失败：${String(body?.wording ?? body?.message ?? body?.retcode ?? 'unknown')}` }
  }
  return { ok: true, data: body.data ?? body, raw: body }
}

/** OneBot 11 适配器：与 chat.js 的 ChatAdapter 能力对齐。 */
export class OneBotAdapter {
  /**
   * @param {{baseURL?: string, accessToken?: string, ownerId?: string, log?: (m:string)=>void}} opts
   */
  constructor(opts = {}) {
    this.baseURL = normalizeBase(opts.baseURL)
    this.accessToken = String(opts.accessToken ?? '')
    this.ownerId = String(opts.ownerId ?? '')
    this.log = opts.log ?? (() => {})
    this.platform = 'qq'
    this.label = 'QQ（OneBot）'
    // 和 chat.js 的 ChatAdapter 同一个字段：chat.ownerOnlineWindowMinutes（分钟）。
    // OneBot 的 seekOwner 目前直接发（没有历史可读），先留着字段，能力不变。
    const minutes = Number(opts.onlineWindowMinutes)
    this.onlineWindowMs = (Number.isFinite(minutes) && minutes >= 1 ? Math.min(720, minutes) : 5) * 60 * 1000
  }

  /** 看有没有登录：get_login_info 返回 user_id。 */
  async checkLogin() {
    const r = await callAction(this.baseURL, 'get_login_info', {}, { accessToken: this.accessToken })
    if (!r.ok) return { ok: true, loggedIn: false, hint: r.error, platform: 'qq' }
    const userId = String(r.data?.user_id ?? r.data?.userId ?? '')
    const nickname = String(r.data?.nickname ?? r.data?.nickName ?? '')
    return { ok: true, loggedIn: userId.length > 0, platform: 'qq', userId, nickname, how: 'onebot-get_login_info' }
  }

  /** 好友列表（找人用）。 */
  async listFriends() {
    const r = await callAction(this.baseURL, 'get_friend_list', {}, { accessToken: this.accessToken })
    return r.ok ? (Array.isArray(r.data) ? r.data : []) : []
  }

  /** 解析给谁发：优先传入 user_id → ownerId → 好友列表第一个。 */
  async resolveTarget(targetId) {
    if (targetId !== undefined && targetId !== null && String(targetId).trim().length > 0) return String(targetId).trim()
    if (this.ownerId) return this.ownerId
    const friends = await this.listFriends()
    const first = friends[0]
    const id = first && (first.user_id ?? first.userId)
    return id ? String(id) : ''
  }

  /**
   * 发私聊文字。user_id 省略 → 用 ownerId / 好友列表第一个。
   * 返回 { ok, sent, userId, messageId, error? }；发送后核对 message_id 存在。
   */
  async sendText(text, targetId) {
    const message = String(text ?? '').trim()
    if (message.length === 0) return { ok: false, error: '文本为空' }
    const userId = await this.resolveTarget(targetId)
    if (!userId) return { ok: false, error: '不知道发给谁：请设置 ownerQQ（主人的 QQ 号）' }
    const r = await callAction(this.baseURL, 'send_private_msg', { user_id: Number(userId) || userId, message }, { accessToken: this.accessToken })
    if (!r.ok) return { ok: false, error: r.error }
    const messageId = r.data?.message_id ?? r.data?.messageId ?? null
    // 核对：send_private_msg 成功应带回 message_id；没有就如实降级为「已调用但未核对」
    if (messageId === null || messageId === undefined) {
      return { ok: true, sent: true, userId, verified: false, note: 'OneBot 未返回 message_id，只确认接口调用成功' }
    }
    return { ok: true, sent: true, userId, messageId, verified: true }
  }

  /** 发群消息（群号传入）。 */
  async sendGroupText(groupId, text) {
    const message = String(text ?? '').trim()
    if (message.length === 0) return { ok: false, error: '文本为空' }
    if (!groupId) return { ok: false, error: '需要群号 groupId' }
    const r = await callAction(this.baseURL, 'send_group_msg', { group_id: Number(groupId) || groupId, message }, { accessToken: this.accessToken })
    if (!r.ok) return { ok: false, error: r.error }
    return { ok: true, sent: true, groupId: String(groupId), messageId: r.data?.message_id ?? null }
  }

  /** 读最近消息：OneBot get_group_msg_history / 无标准私聊历史，这里做能力声明。 */
  async readMessages() {
    return { ok: false, error: 'OneBot 11 没有标准的私聊历史读取 API；需要就装 NapCat 的扩展接口' }
  }

  /** 主动找主人：等于给 ownerId 发私聊。 */
  async seekOwner(text) {
    const r = await this.sendText(text)
    if (!r.ok) return r
    return { ...r, seeked: true }
  }

  /** 能力声明（给设置页/能力矩阵用）。 */
  capabilities() {
    return {
      platform: 'qq', label: this.label, kind: 'onebot',
      text: true, voice: false, sticker: false, read: false, reply: false, seekOwner: true,
      voiceCall: false, videoCall: false, moments: false,
      selectorStatus: 'onebot-http',
    }
  }
}

/** 建一个 OneBot 适配器（用设置里的 qq 配置）。 */
export function createOneBotAdapter(opts = {}) {
  return new OneBotAdapter(opts)
}

/** 探一下 OneBot 端是否活着（给设置页的诊断用）。 */
export async function probeOneBot(baseURL, accessToken = '') {
  const login = await new OneBotAdapter({ baseURL, accessToken }).checkLogin()
  return login
}
