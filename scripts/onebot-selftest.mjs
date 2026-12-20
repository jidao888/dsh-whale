/**
 * OneBot 11 适配器自测（不联网：替换 globalThis.fetch）。
 *
 * 守住：
 *   - 登录态：握手失败/未登录都不许 loggedIn:true
 *   - 发送：成功要带回 message_id（verified）；失败如实返回 ok:false + error
 *   - 没有 owner 也没有好友 → 明确报错，不假装发出
 */
import { OneBotAdapter, createOneBotAdapter, probeOneBot } from '../src/onebot.js'
import { CHAT_PLATFORMS } from '../src/chat.js'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

const calls = []
let mode = 'ok'
globalThis.fetch = async (url, init) => {
  calls.push({ url: String(url), body: init?.body, auth: init?.headers?.authorization })
  if (mode === 'down') throw new Error('connect ECONNREFUSED')
  const action = String(url).split('/').filter(Boolean).pop()
  const data = action === 'get_login_info' ? { user_id: 123456, nickname: '阿栖' }
    : action === 'send_private_msg' ? { message_id: 999 }
    : action === 'get_friend_list' ? [{ user_id: 123456, nickname: '主人' }]
    : {}
  return { ok: true, status: 200, json: async () => ({ status: 'ok', retcode: 0, data }) }
}

console.log('=== 1. 登录态 ===')
{
  mode = 'ok'
  const a = createOneBotAdapter({ baseURL: 'http://127.0.0.1:3000/' })
  const r = await a.checkLogin()
  check('get_login_info 有 user_id → loggedIn', r.loggedIn === true && r.userId === '123456', JSON.stringify(r))
  check('baseURL 尾部斜杠被去掉', a.baseURL === 'http://127.0.0.1:3000')
  check('请求打到 /get_login_info', calls.some((c) => c.url === 'http://127.0.0.1:3000/get_login_info'))
  mode = 'down'
  const d = await a.checkLogin()
  check('连不上 → ok:true 但 loggedIn:false + 提示', d.ok === true && d.loggedIn === false && /连不上/.test(d.hint || ''), JSON.stringify(d))
  mode = 'ok'
}

console.log('')
console.log('=== 2. 发送私聊 ===')
{
  calls.length = 0
  mode = 'ok'
  const a = new OneBotAdapter({ baseURL: 'http://127.0.0.1:3000', accessToken: 'tok', ownerId: '123456' })
  const r = await a.sendText('你好呀')
  check('sendText 成功', r.ok === true && r.sent === true, JSON.stringify(r))
  check('带 message_id 且 verified', r.messageId === 999 && r.verified === true)
  const send = calls.find((c) => c.url.endsWith('/send_private_msg'))
  check('请求到 /send_private_msg', Boolean(send))
  check('带了 Bearer token', send && send.auth === 'Bearer tok', send && send.auth)
  check('payload 有 user_id + message', send && JSON.parse(send.body).user_id === 123456 && JSON.parse(send.body).message === '你好呀')
  // 空文本
  const empty = await a.sendText('   ')
  check('空文本如实失败', empty.ok === false && /文本为空/.test(empty.error || ''))
  // 没有 owner 也没有好友 → 报错
  mode = 'nofriends'
  const oldFetch = globalThis.fetch
  globalThis.fetch = async (url) => {
    const action = String(url).split('/').filter(Boolean).pop()
    return { ok: true, status: 200, json: async () => ({ status: 'ok', data: action === 'get_friend_list' ? [] : {} }) }
  }
  const b = new OneBotAdapter({ baseURL: 'http://127.0.0.1:3000' })
  const nr = await b.sendText('喂')
  check('没有发送对象 → 明确报错', nr.ok === false && /不知道发给谁/.test(nr.error || ''), JSON.stringify(nr))
  globalThis.fetch = oldFetch
  mode = 'ok'
}

console.log('')
console.log('=== 3. OneBot 返回失败时如实报错 ===')
{
  const oldFetch = globalThis.fetch
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ status: 'failed', retcode: 102, wording: 'bot offline' }) })
  const a = new OneBotAdapter({ baseURL: 'http://127.0.0.1:3000', ownerId: '1' })
  const r = await a.sendText('在吗')
  check('status=failed → ok:false', r.ok === false, JSON.stringify(r))
  check('错误里带 wording', /bot offline/.test(r.error || ''), r.error)
  globalThis.fetch = oldFetch
}

console.log('')
console.log('=== 4. 平台表：QQ 走 OneBot、微信已取消 ===')
{
  const qq = CHAT_PLATFORMS.qq
  check('CHAT_PLATFORMS 有 qq 无 wechat', Boolean(qq) && !CHAT_PLATFORMS.wechat)
  check('qq kind = onebot', qq.kind === 'onebot')
  check('qq 默认 baseURL', qq.onebot.baseURL === 'http://127.0.0.1:3000')
  check('capabilities 如实声明', (() => { const c = new OneBotAdapter({}).capabilities(); return c.text === true && c.seekOwner === true && c.voice === false && c.voiceCall === false })())
  const l = await probeOneBot('http://127.0.0.1:3000')
  check('probeOneBot 能返回登录状态', typeof l.loggedIn === 'boolean')
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
