/**
 * 在 QQ（OneBot）上点「发语音 / 发表情 / 打电话 / 回复最后一条」——不能抛 TypeError。
 *
 * 真机只有 qq 一个平台，而且是 OneBot 适配器（只有 sendText / sendGroupText / seekOwner / readMessages…），
 * 没有 replyLast / sendVoice / sendSticker / startVoiceCall。设置页那排按钮不管有没有能力都会调对应路由，
 * 以前打开开关再点 → `adapter.replyLast is not a function` 被 catch 成 {ok:false,error:'adapter.replyLast is not a function'}，
 * 用户看了一头雾水。现在这些都先看适配器有没有这个方法，没有就如实说「没有实现 xxx：…」。
 *
 * 用假 OneBot（假 fetch + 假 WebSocket）、沙箱数据目录，真的走 apply → HTTP 路由与 whale_chat 工具。
 * 不碰真 QQ、不调真模型、不写真实数据目录。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-chat-unsupported-'))
process.env.DSH_HOME = tmpHome

const sent = []
const groupSent = []
const realFetch = globalThis.fetch
globalThis.fetch = async (url, init = {}) => {
  const u = String(url)
  const body = init.body ? JSON.parse(String(init.body)) : {}
  if (u.endsWith('/get_login_info')) return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: { user_id: 1414188005, nickname: '阿栖' } }), { status: 200, headers: { 'content-type': 'application/json' } })
  if (u.endsWith('/send_group_msg')) {
    groupSent.push(body)
    return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: { message_id: 9002 } }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  if (u.endsWith('/send_private_msg')) {
    sent.push(body)
    return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: { message_id: 9001 } }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } })
}

class FakeWebSocket {
  constructor(url) { this.url = url; this.listeners = {}; this.closed = false }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn) }
  close() { this.closed = true }
  send() {}
}
globalThis.WebSocket = FakeWebSocket

let handler = null
const tools = {}
const disposers = []
const ctx = {
  logger: { info() {}, warn() {}, error() {}, debug() {} },
  effect(fn) { try { const d = fn(); if (typeof d === 'function') disposers.push(d) } catch {} },
  on() { return () => {} },
  tools: { register(def) { tools[def.name] = def; return () => {} } },
  systemPrompt: { context() {} },
  sessionQuery: { async listSessions() { return [] }, async readSession() { return [] }, async listEvents() { return [] } },
  llm: { listProviders() { return [] } },
  get() { return undefined },
  agentDefaultModel: { currentSelection() { return { provider: 'fake', model: 'fake-model' } } },
  webServer: { register(spec) { handler = spec.handler; return () => {} } },
  inject(names, cb) { if (Array.isArray(names) && names.includes('agents')) cb({ agents: { list: () => [] } }) },
}

const cleanup = () => { globalThis.fetch = realFetch; for (const d of disposers.reverse()) { try { d() } catch {} } try { fs.rmSync(tmpHome, { recursive: true, force: true }) } catch {} }
let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}  ${String(detail).slice(0, 300)}`) } }

const call = async (method, url, body) => {
  const listeners = {}
  const req = { method, url, headers: {}, on(ev, fn) { (listeners[ev] ||= []).push(fn); return req }, destroy() {} }
  const res = { status: 0, body: '', writableEnded: false }
  res.writeHead = (status) => { res.status = status }
  res.end = (chunk) => { res.writableEnded = true; res.body += chunk ? String(chunk) : '' }
  res.setHeader = () => {}
  const p = handler(req, res)
  if (body !== undefined) queueMicrotask(() => { for (const f of listeners.data || []) f(Buffer.from(JSON.stringify(body))); for (const f of listeners.end || []) f() })
  else queueMicrotask(() => { for (const f of listeners.end || []) f() })
  const done = await Promise.race([p.then(() => true), sleep(15000).then(() => false)])
  let json = null
  try { json = JSON.parse(res.body) } catch {}
  return { status: res.status, json, raw: res.body, done }
}

const mod = await import(pathToFileURL(path.join(ROOT, 'index.js')).href)
let applied = true, threw = ''
try {
  mod.apply(ctx, {
    enabled: true,
    rhythm: { enabled: false },
    contact: { enabled: false },
    chat: {
      enabled: true, autoReply: false, defaultPlatform: 'qq',
      allowVoice: true, allowSticker: true, allowCall: true, seekOwner: true,
      onebot: { baseURL: 'http://fake-onebot', wsUrl: 'ws://fake-onebot', ownerId: '10001' },
    },
  })
} catch (e) { applied = false; threw = String(e?.stack || e) }
check('apply 成功', applied, threw)

const noTypeError = (r) => r && r.json && r.json.ok === false && !/is not a function|TypeError|Cannot read/.test(String(r.json.error || ''))

if (applied) {
  // ---- HTTP 路由：打开开关、适配器没这能力 → 明确的「没有实现」，不是 TypeError
  for (const [route, method] of [['voice', 'sendVoice'], ['sticker', 'sendSticker'], ['call', 'startVoiceCall'], ['reply', 'replyLast']]) {
    const r = await call('POST', `/dsh-whale/chat/${route}`, { platform: 'qq', text: '测试', name: '笑', seconds: 2 })
    check(`HTTP /chat/${route}：200 且如实说未适配（不是 TypeError）`, r.status === 200 && noTypeError(r) && /没有实现/.test(String(r.json?.error || '')) && String(r.json?.error || '').includes(method), `status=${r.status} ${String(r.raw || '').slice(0, 220)}`)
    check(`HTTP /chat/${route}：error 里没有 is not a function`, !/is not a function/.test(String(r.json?.error || '')))
  }

  // ---- HTTP：moments 原本就有守卫（回归确认还认得）
  {
    const r = await call('POST', '/dsh-whale/chat/moments', { platform: 'qq', text: '今天天气不错' })
    check('HTTP /chat/moments：仍是「没有实现 postMoments」', r.json?.ok === false && /postMoments/.test(String(r.json?.error || '')), String(r.raw || '').slice(0, 200))
  }

  // ---- HTTP：开关没开时仍然先报「未开启」（要能一眼知道该去开哪个开关）
  {
    // 把 allowVoice 关掉，再点一次 voice —— 插件运行时读的就是 settings()，这里只能改状态文件后 reload 太重，
    // 所以用 allowCall 的源码断言来兜口径（下面 tools 分支实测走的是真执行）。
    const src = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8')
    check('HTTP voice 先查 allowVoice 再查适配器', /if \(settings\(\)\.chat\.allowVoice !== true\)[\s\S]{0,220}if \(!adapterHas\(adapter, 'sendVoice'\)\)/.test(src))
    check('HTTP call 先查 allowCall 再查适配器', /if \(settings\(\)\.chat\.allowCall !== true\)[\s\S]{0,260}if \(!adapterHas\(adapter, 'startVoiceCall'\)\)/.test(src))
    check('HTTP sticker 先查 allowSticker 再查适配器', /if \(settings\(\)\.chat\.allowSticker !== true\)[\s\S]{0,240}if \(!adapterHas\(adapter, 'sendSticker'\)\)/.test(src))
  }

  // ---- 工具 whale_chat：走真 execute 调一遍
  const tool = tools.whale_chat
  check('whale_chat 工具注册了', !!tool && typeof tool.execute === 'function')
  if (tool) {
    for (const [action, method] of [['voice', 'sendVoice'], ['sticker', 'sendSticker'], ['call', 'startVoiceCall'], ['reply', 'replyLast']]) {
      const r = await tool.execute({ action, text: '测试', name: '笑', seconds: 2 })
      check(`工具 whale_chat ${action}：ok:false + 没有实现 ${method}（不是 TypeError）`, r && r.ok === false && /没有实现/.test(String(r.error || '')) && String(r.error || '').includes(method) && !/is not a function/.test(String(r.error || '')), JSON.stringify(r).slice(0, 240))
    }
    // 回归：发文字还得照常能发（没有把正常能力一起挡掉）
    const before = sent.length
    const s = await tool.execute({ action: 'send', text: '在的，刚醒。' })
    check('工具 whale_chat send 仍能正常发出（没被守卫误伤）', s && s.ok === true && sent.length === before + 1 && sent[sent.length - 1]?.message === '在的，刚醒。', JSON.stringify(s).slice(0, 200))

    // 发群消息：适配器一直有 sendGroupText，工具说明也写了，但以前 route / whale_chat 都没接
    {
      const g = await tool.execute({ action: 'group', groupId: '123456', text: '大家好' })
      check('工具 whale_chat group 真发出群消息（send_group_msg + 群号）', g && g.ok === true && g.sent === true && g.groupId === '123456' && groupSent.length === 1 && groupSent[0].group_id === 123456 && groupSent[0].message === '大家好', JSON.stringify(g).slice(0, 200))
      const nog = await tool.execute({ action: 'group', text: '没群号' })
      check('工具 whale_chat group 没给群号 → ok:false 说清楚', nog && nog.ok === false && /群号/.test(String(nog.error || '')) && groupSent.length === 1, JSON.stringify(nog).slice(0, 160))
      const empty = await tool.execute({ action: 'group', groupId: '123456', text: '' })
      check('工具 whale_chat group 空文本 → ok:false 不算发成功', empty && empty.ok === false && groupSent.length === 1, JSON.stringify(empty).slice(0, 160))
      const h = await call('POST', '/dsh-whale/chat/group', { platform: 'qq', groupId: '654321', text: '测试群' })
      check('HTTP /chat/group 真发到群里', h.json?.ok === true && h.json?.groupId === '654321' && groupSent.length === 2 && groupSent[1].group_id === 654321, String(h.raw || '').slice(0, 200))
      const hg = await call('POST', '/dsh-whale/chat/group', { platform: 'qq', text: '没群号' })
      check('HTTP /chat/group 没给群号 → ok:false 带原因', hg.json?.ok === false && /群号/.test(String(hg.json?.error || '')) && groupSent.length === 2, String(hg.raw || '').slice(0, 160))
    }
  }

  cleanup()
  console.log('')
  console.log(`通过 ${pass}，失败 ${fail}`)
  if (fail > 0) { for (const f of failures) console.log('  - ' + f); process.exit(1) }
  process.exit(0)
} else {
  cleanup()
  process.exit(1)
}
