/**
 * 「说了要去翻短视频 → 真去翻 → 回来报结果」这条链里「回报发不出去」的沙箱自测。
 *
 * 走真的 apply()，只把 QQ HTTP 和 WebSocket 换成假的；短视频模块在配置里关掉，
 * 这样 runBrowseTask 会立刻走到「没翻成」那条分支（不启动浏览器、不等滚动）。
 * 验证的是：
 *   - 没翻成的原因写在 task.error 里；
 *   - 回报发送失败时不会把这个原因改写成「回话没发出去」，而是另记 reportError、reported=false；
 *   - 退避（15s 起）后自动重发成功：reported=true、reportError 清空，QQ 只收到一条；
 *   - 同一任务同时只发一条（互斥）。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
let pass = 0, fail = 0
const failures = []
const check = (l, c, d = '') => { if (c) { pass++; console.log(`  PASS  ${l}`) } else { fail++; failures.push(l); console.log(`  FAIL  ${l}  ${String(d).slice(0, 300)}`) } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const waitFor = async (fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (fn()) return true } catch {} await sleep(40) } return false }

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-browse-e2e-'))
process.env.DSH_HOME = tmpHome

const sentQq = []
let mid = 700
let sendCalls = 0
let failOnCall = -1 // 只让第 N 次 send_private_msg 返回 500（1 是承诺回复，2 是浏览回报）
const realFetch = globalThis.fetch
globalThis.fetch = async (url, init = {}) => {
  const u = String(url)
  const body = init.body ? JSON.parse(String(init.body)) : {}
  if (u.endsWith('/get_login_info')) return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: { user_id: 1414188005, nickname: '阿栖' } }), { status: 200, headers: { 'content-type': 'application/json' } })
  if (u.endsWith('/send_private_msg')) {
    sendCalls += 1
    if (sendCalls === failOnCall) return new Response('boom', { status: 500 })
    sentQq.push({ text: body.message, mid: ++mid })
    return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: { message_id: mid } }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } })
}

const sockets = []
class FakeWebSocket {
  constructor(url) { this.url = url; this.listeners = {}; sockets.push(this) }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn) }
  emit(type, ev) { for (const fn of this.listeners[type] || []) { try { fn(ev) } catch {} } }
  close() {}
}
globalThis.WebSocket = FakeWebSocket

const PROMISE_REPLY = '行，我这就去翻抖音。翻完了回来告诉你我学着了啥。'
const fakeLlm = {
  listProviders() { return [] },
  async *stream(opts) {
    const ask = JSON.stringify(opts.messages ?? [])
    const text = ask.includes('放马过来') ? PROMISE_REPLY : '嗯。'
    yield { type: 'text-delta', text }
    yield { type: 'finish', reason: { kind: 'stop' } }
  },
}

const disposers = []
const tools = []
let handler = null
const ctx = {
  logger: { info(x) { if (process.env.WHALE_E2E_LOG) console.log('[log]', String(x).slice(0, 200)) }, warn() {}, error() {}, debug() {} },
  effect(fn) { try { const d = fn(); if (typeof d === 'function') disposers.push(d) } catch {} },
  on() { return () => {} },
  tools: { register(s) { tools.push(s); return () => {} } },
  systemPrompt: { context() {} },
  sessionQuery: { async listSessions() { return [] }, async readSession() { return [] }, async listEvents() { return [] } },
  llm: fakeLlm,
  get() { return undefined },
  agentDefaultModel: { currentSelection() { return { provider: 'fake', model: 'fake-model' } } },
  webServer: { register(s) { handler = s.handler; return () => {} } },
  inject() {},
}

const mod = await import(pathToFileURL(path.join(ROOT, 'index.js')).href)
mod.apply(ctx, {
  shortvideo: { enabled: false, defaultPlatform: 'douyin', autoDownloadFfmpeg: false },
  chat: { enabled: true, autoReply: true, onebot: { baseURL: 'http://fake-onebot', wsUrl: 'ws://fake-onebot', ownerId: '10001' } },
  memory: { enabled: false }, mood: { enabled: false }, growth: { enabled: false }, learning: { enabled: false },
  affect: { enabled: false }, human: { enabled: false }, autonomy: { think: false, act: false }, agency: { enabled: false, research: false },
  eighteen: { enabled: false }, projects: { enabled: false }, contact: { enabled: false }, upgrade: { enabled: false },
})
check('apply 注册了 HTTP handler', typeof handler === 'function')

const stateFile = path.join(tmpHome, 'whale', 'state.json')
const readState = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'))
await sleep(700)
const sock = sockets[sockets.length - 1]
check('连上了假 OneBot WebSocket', !!sock)

console.log('')
console.log('=== A. 翻不成 → 回报发不出去 → 不覆盖原错因 → 退避后自动重发 ===')
failOnCall = 2 // 承诺回复正常发出；紧接着那条浏览回报失败
sock.emit('message', { data: JSON.stringify({
  post_type: 'message', message_type: 'private', self_id: 1414188005, user_id: 10001, message_id: 901,
  time: Math.floor(Date.now() / 1000),
  message: [{ type: 'text', data: { text: '放马过来：你刚说要去刷抖音的，刷了吗' } }],
}) })
const replied = await waitFor(() => sentQq.some((m) => m.text === PROMISE_REPLY))
check('QQ 先收到了那句承诺（我这就去翻抖音…）', replied, JSON.stringify(sentQq))

// 等浏览任务真的跑起来并失败（短视频模块关着 → 马上失败）
const failedTask = await waitFor(() => (readState().browseTasks || []).some((t) => t.status === 'failed'), 8000)
check('「去翻」真跑了并且如实失败：browseTasks 里有一条 failed', failedTask)
if (!failedTask) { console.log('state.browseTasks:', JSON.stringify(readState().browseTasks)); process.exit(1) }

const gotReportError = await waitFor(() => (readState().browseTasks || []).some((t) => t.status === 'failed' && t.reportError), 6000)
const st1 = readState()
const t1 = (st1.browseTasks || []).find((t) => t.status === 'failed') || {}
if (!gotReportError) console.log('browseTasks after wait:', JSON.stringify(st1.browseTasks).slice(0, 500))
check('回报发送失败：另记 reportError（OneBot HTTP 500），reported=false', gotReportError && t1.reported === false && /OneBot HTTP 500|回话没发出去/.test(t1.reportError || ''), JSON.stringify(t1).slice(0, 400))
check('没翻成的原因（task.error）没被覆盖：仍是「短视频模块没开」', /短视频模块没开/.test(t1.error || ''), t1.error)
check('重试次数记上了（reportTries >= 1）', Number(t1.reportTries) >= 1, String(t1.reportTries))
check('第一次没发出去：QQ 里还没有那条「没翻成」的回报', !sentQq.some((m) => m.text.includes('没翻成')), JSON.stringify(sentQq))

// 退避 15 秒后自动重发成功
const retried = await waitFor(() => { const t = (readState().browseTasks || []).find((x) => x.status === 'failed'); return t && t.reported === true }, 30000)
await sleep(500)
const st2 = readState()
const t2 = (st2.browseTasks || []).find((t) => t.status === 'failed') || {}
check('退避到点后自动重发成功：reported=true、reportError 清空', retried && t2.reported === true && (t2.reportError || '') === '', JSON.stringify({ reported: t2.reported, reportError: t2.reportError, tries: t2.reportTries }))
const failReports = sentQq.filter((m) => m.text.includes('没翻成'))
check('QQ 收到一条「没翻成」的实话，说明了原因', failReports.length === 1 && /本来要去抖音翻，没翻成：短视频模块没开/.test(failReports[0].text), JSON.stringify(failReports))
check('没翻成的那条不是「翻完了」（不编结果）', !sentQq.some((m) => m.text.includes('翻完了，抖音这')), JSON.stringify(sentQq.map((m) => m.text.slice(0, 30))))

console.log('')
if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f) } else console.log(`通过 ${pass}，失败 0`)
globalThis.fetch = realFetch
for (const d of disposers.reverse()) { try { d() } catch {} }
try { fs.rmSync(tmpHome, { recursive: true, force: true }) } catch {}
process.exit(fail === 0 ? 0 : 1)
