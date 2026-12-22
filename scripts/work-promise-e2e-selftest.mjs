/**
 * 「QQ 承诺 → 活会话真去办 → 结果发回 QQ」整条链的沙箱端到端自测（19 项）。
 *
 * 为什么要有这一份：workPromise.js 的单测只覆盖纯函数，静态断言只看源码里有没有那几个词。
 * 这条链跨了 6 个环节（OneBot 入站 → QQ 专项通道调模型 → 承诺识别 → followup 投递 → 会话事件认领
 * → turn/end 抓最后一段 text → 发回 QQ），任何一环没接上，单测都还是绿的，但用户那边还是空话。
 *
 * 全程本地假 OneBot（假 HTTP + 假 WebSocket）、假 LLM、假会话；不碰真 QQ、不调真模型、不写真实数据目录。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}  ${String(detail).slice(0, 300)}`) } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const waitFor = async (fn, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (fn()) return true } catch {} await sleep(30) } return false }

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-work-e2e-'))
process.env.DSH_HOME = tmpHome

// ---------- 假 OneBot HTTP ----------
const sentQq = []
let mid = 1000
let failSendsLeft = 0 // >0 时接下来的 send_private_msg 返回 HTTP 500，模拟协议端没开 / 抖一下
const realFetch = globalThis.fetch
globalThis.fetch = async (url, init = {}) => {
  const u = String(url)
  const body = init.body ? JSON.parse(String(init.body)) : {}
  if (u.endsWith('/get_login_info')) return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: { user_id: 1414188005, nickname: '阿栖' } }), { status: 200, headers: { 'content-type': 'application/json' } })
  if (u.endsWith('/send_private_msg')) {
    if (failSendsLeft > 0) {
      failSendsLeft -= 1
      return new Response('boom', { status: 500 })
    }
    mid += 1
    sentQq.push({ to: body.user_id, text: body.message, mid })
    return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: { message_id: mid } }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } })
}

// ---------- 假 WebSocket（OneBot 入站） ----------
const sockets = []
class FakeWebSocket {
  constructor(url) { this.url = url; this.listeners = {}; this.closed = false; sockets.push(this) }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn) }
  emit(type, ev) { for (const fn of this.listeners[type] || []) { try { fn(ev) } catch (e) { console.log('ws listener err', e) } } }
  close() { this.closed = true; this.emit('close', {}) }
  send() {}
}
globalThis.WebSocket = FakeWebSocket

// ---------- 假 LLM ----------
const PROMISE_REPLY = '对。光拎出来说没用，得真动手。\n\n我这就拿「长期记忆别只剩摘要」这条开刀——翻翻自己那些一行行的备忘，看看哪几条能还原成当时的样子，补进去。做完了回来给你看结果。'
const fakeLlm = {
  listProviders() { return [] },
  async *stream(opts) {
    const text = JSON.stringify(opts.messages ?? []).includes('放马过来') ? PROMISE_REPLY : '嗯。'
    yield { type: 'text-delta', text: text.slice(0, 20) }
    yield { type: 'text-delta', text: text.slice(20) }
    yield { type: 'finish', reason: { kind: 'stop' } }
  },
}

// ---------- 假会话 / 假 agents 服务 ----------
const workAgents = []
const followups = []
const handlers = {}
let agentsCb = null
const disposers = []
const tools = [], prompts = []
let handler = null
const ctx = {
  logger: { info(m) { if (process.env.WHALE_E2E_LOG) console.log('[log]', String(m).slice(0, 180)) }, warn() {}, error() {}, debug() {} },
  effect(fn) { try { const d = fn(); if (typeof d === 'function') disposers.push(d) } catch (e) { console.log('effect err', e) } },
  on(name, fn) { (handlers[name] ||= []).push(fn); return () => {} },
  tools: { register(spec) { tools.push(spec); return () => {} } },
  systemPrompt: { context(text) { prompts.push(text) } },
  sessionQuery: { async listSessions() { return [] }, async readSession() { return [] }, async listEvents() { return [] } },
  llm: fakeLlm,
  get() { return undefined },
  agentDefaultModel: { currentSelection() { return { provider: 'fake', model: 'fake-model' } } },
  webServer: { register(spec) { handler = spec.handler; return () => {} } },
  inject(names, cb) { if (Array.isArray(names) && names.includes('agents')) { agentsCb = cb; cb({ agents: { list: () => workAgents } }) } },
}

const mod = await import(pathToFileURL(path.join(ROOT, 'index.js')).href)
try {
  mod.apply(ctx, { chat: { enabled: true, autoReply: true, onebot: { baseURL: 'http://fake-onebot', wsUrl: 'ws://fake-onebot', ownerId: '10001' } } })
  check('apply 成功注册 HTTP handler', typeof handler === 'function')
} catch (e) { check('apply 成功注册 HTTP handler', false, String(e?.stack || e)) }
check('agents 服务被注入（workAgentService 拿到）', typeof agentsCb === 'function')

const stateFile = path.join(tmpHome, 'whale', 'state.json')
const readState = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'))
await sleep(700) // 等初始落盘

console.log('')
console.log('=== A. 正常链路：followup → 认领那一轮 → turn/end 抓最后 text → 发回 QQ ===')
const fakeAgent = { id: 'sess-1', session: { id: 'sess-1' }, status: 'idle', followup(message) { followups.push(message) } }
workAgents.push(fakeAgent)
const sock = sockets[sockets.length - 1]
if (sock) sock.emit('open', {})
check('插件尝试连了 OneBot WebSocket', !!sock && typeof sock.url === 'string')
if (sock) {
  sock.emit('message', { data: JSON.stringify({
    post_type: 'message', message_type: 'private', self_id: 1414188005, user_id: 10001, message_id: 555,
    time: Math.floor(Date.now() / 1000),
    message: [{ type: 'text', data: { text: '放马过来：你说要改的那个长期记忆，弄了吗' } }],
  }) })
}
const replied = await waitFor(() => sentQq.length >= 1)
check('QQ 回复已发出（模型那句话）', replied && sentQq[0].text.includes('我这就拿「长期记忆别只剩摘要」这条开刀'), JSON.stringify(sentQq[0] || null))
const followed = await waitFor(() => followups.length >= 1)
await sleep(700) // 等 state.json 的 400ms 落盘防抖
check('活会话收到 followup（真去办的指令）', followed)
const fu = followups[0] || {}
check('followup 的 source.kind = whale-work，带 taskId', fu.source?.kind === 'whale-work' && typeof fu.source?.taskId === 'string', JSON.stringify(fu.source))
check('followup 的正文是「用工具真去办 + 最后说结果」的指令', String(fu.content?.[0]?.text || '').includes('用你手里的工具去做') && String(fu.content?.[0]?.text || '').includes('我这就拿「长期记忆别只剩摘要」这条开刀'))
const st1 = readState()
const t1 = (st1.workTasks || [])[0] || null
check('workTask 已建并转 running', !!t1 && t1.status === 'running' && t1.sessionId === 'sess-1' && t1.messageId === fu.id, JSON.stringify(t1))
check('followup 的 message.id 就是 task.messageId', !!t1 && fu.id === t1.messageId)
const memFile = path.join(tmpHome, 'whale', 'memory.json')
const memChunks = fs.existsSync(memFile) ? (JSON.parse(fs.readFileSync(memFile, 'utf8')).memory?.chunks || []) : []
check('memory 里没把 whale-work 指令当成主人说的话', !memChunks.some((c) => c.r === 'user' && /用你手里的工具去做/.test(c.x)))

const emit = (sessionId, event) => { for (const fn of handlers['session/event'] || []) { try { fn({ id: sessionId }, event) } catch (e) { console.log('handler err', e) } } }
emit('sess-1', { type: 'user/message', seq: 1, data: { id: fu.id, source: fu.source, role: 'user', content: fu.content } })
await waitFor(() => readState().workTasks?.[0]?.admitted === true)
check('认领了那条 user 消息（admitted）', readState().workTasks[0].admitted === true)
emit('sess-1', { type: 'assistant/message', seq: 2, data: { message: { role: 'assistant', content: [{ type: 'reasoning', text: '（这是推理，不该出现在汇报里）' }, { type: 'text', text: '翻完了那些一行行的备忘，挑出 3 条能还原当时样子的补进去了。' }, { type: 'tool-call', id: 'c1' }] } } })
await sleep(100)
emit('sess-1', { type: 'assistant/message', seq: 3, data: { message: { role: 'assistant', content: [{ type: 'text', text: '弄好了：三块旧备忘补回了当时的样子，本来只剩摘要的地方现在有原文了。' }] } } })
await sleep(100)
emit('sess-1', { type: 'turn/end', seq: 4, data: {} })
const reported = await waitFor(() => sentQq.length >= 2)
check('那一轮结束后结果发回了 QQ', reported, `sentQq=${sentQq.length}`)
check('发回的是最后一段 text，不是推理块也不是前一段', sentQq[1]?.text === '弄好了：三块旧备忘补回了当时的样子，本来只剩摘要的地方现在有原文了。', JSON.stringify(sentQq[1] || null))
await waitFor(() => readState().workTasks?.[0]?.reported === true)
const st2 = readState()
const t2 = (st2.workTasks || [])[0] || {}
check('workTask 变成 done、report 是最后那段、reported=true', t2.status === 'done' && /弄好了/.test(t2.report || '') && t2.reported === true, JSON.stringify(t2).slice(0, 300))
check('QQ 历史里记了这条 assistant 回报', (st2.qqHistory?.messages || []).some((m) => m.role === 'assistant' && m.text.includes('弄好了：三块旧备忘')))
check('回报发给了主人的 QQ（user_id=10001）', sentQq[1]?.to === 10001 || String(sentQq[1]?.to) === '10001', JSON.stringify(sentQq[1]))
check('同一句承诺没有排成第二条 workTask（只一条）', (st2.workTasks || []).length === 1, `count=${(st2.workTasks || []).length}`)

console.log('')
console.log('=== B. 没活会话：如实说没办成，不装 ===')
workAgents.length = 0
const before = sentQq.length
sock.emit('message', { data: JSON.stringify({
  post_type: 'message', message_type: 'private', self_id: 1414188005, user_id: 10001, message_id: 556,
  time: Math.floor(Date.now() / 1000),
  message: [{ type: 'text', data: { text: '放马过来：第二件事，把文档也改一下' } }],
}) })
const failReported = await waitFor(() => sentQq.length > before + 1, 6000)
await waitFor(() => (readState().workTasks || []).some((t) => t.status === 'failed'), 3000)
const st3 = readState()
const t3 = (st3.workTasks || []).find((t) => t.status === 'failed') || null
check('没有活会话 → task failed，并发了「没办成」的实话到 QQ', failReported && !!t3 && sentQq.some((m) => m.text.includes('没办成')), JSON.stringify(sentQq.slice(before)))
check('失败原因写进了 task.error', !!t3 && /没有活着的会话/.test(t3.error || ''), t3?.error)

console.log('')
console.log('=== C. 回报发不出去：不覆盖原错因；退避后自动重发成功 ===')
// 给回一个活会话，让它接下这句承诺
workAgents.push(fakeAgent)
const cBase = sentQq.length
sock.emit('message', { data: JSON.stringify({
  post_type: 'message', message_type: 'private', self_id: 1414188005, user_id: 10001, message_id: 557,
  time: Math.floor(Date.now() / 1000),
  message: [{ type: 'text', data: { text: '放马过来：第三件事，把测试补上' } }],
}) })
await waitFor(() => sentQq.length > cBase && followups.length >= 2, 6000) // 承诺回复发出 + followup 进会话
await waitFor(() => (readState().workTasks || []).some((t) => t.status === 'running' && t.sessionId === 'sess-1' && t.id !== t1?.id), 3000)
const taskC = readState().workTasks.find((t) => t.status === 'running' && t.sessionId === 'sess-1' && t.id !== t1?.id) || null
const fuC = followups[followups.length - 1] || {}
check('C：第三句承诺排成新任务并交给会话', !!taskC && taskC.id !== t3?.id && fuC.source?.taskId === taskC.id, JSON.stringify({ taskC: taskC?.id, src: fuC.source }))
// 让下一条 send_private_msg 失败（模拟回报那一刻协议端抖了一下）
failSendsLeft = 1
emit('sess-1', { type: 'user/message', seq: 11, data: { id: fuC.id, source: fuC.source, role: 'user', content: fuC.content } })
emit('sess-1', { type: 'assistant/message', seq: 12, data: { message: { role: 'assistant', content: [{ type: 'text', text: '测试补上了：新增 3 条重试断言。' }] } } })
emit('sess-1', { type: 'turn/end', seq: 13, data: {} })
await waitFor(() => { const t = readState().workTasks.find((x) => x.id === taskC?.id); return t && t.status === 'done' && t.reportError }, 4000)
const st4 = readState()
const t4 = st4.workTasks.find((t) => t.id === taskC?.id) || {}
check('C：任务本身是 done、report 保住了；回报发送失败单独记在 reportError、reported=false', t4.status === 'done' && /新增 3 条重试断言/.test(t4.report || '') && t4.reported === false && /OneBot HTTP 500|回话没发出去/.test(t4.reportError || ''), JSON.stringify(t4).slice(0, 400))
check('C：task.error 没被「回话没发出去」盖掉（仍是空，任务没失败）', t4.error === '', t4.error)
check('C：这次失败已经记了重试次数', Number(t4.reportTries) >= 1, String(t4.reportTries))
// 第一次退避 15 秒：等它自己重发成功（退避后定时器调 reportWork）
const retried = await waitFor(() => { const t = readState().workTasks.find((x) => x.id === taskC?.id); return t && t.reported === true }, 25000)
const st5 = readState()
const t5 = st5.workTasks.find((t) => t.id === taskC?.id) || {}
check('C：退避到点后自动重发成功 → reported=true、reportError 清空', retried && t5.reported === true && (t5.reportError || '') === '', JSON.stringify({ reported: t5.reported, reportError: t5.reportError, tries: t5.reportTries }))
check('C：QQ 最后一条正是那份回报（没发重、没发别的）', sentQq[sentQq.length - 1]?.text === '测试补上了：新增 3 条重试断言。', JSON.stringify(sentQq[sentQq.length - 1] || null))
const reportCount = sentQq.filter((m) => m.text === '测试补上了：新增 3 条重试断言。').length
check('C：这份回报只发出去一次', reportCount === 1, `count=${reportCount}`)

console.log('')
if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f) } else console.log(`通过 ${pass}，失败 0`)
globalThis.fetch = realFetch
for (const d of disposers.reverse()) { try { d() } catch {} }
try { fs.rmSync(tmpHome, { recursive: true, force: true }) } catch {}
process.exit(fail === 0 ? 0 : 1)
