/**
 * 「说好了要告诉他、可这回没送到」的话不丢——攒着，下回再送。
 *
 * 以前 contact 的「自我表达」三件套（stashExpression / pickExpression / markExpressionSaid）
 * 只被 import 进 index.js，没有任何调用处，真机 contact.expressions 永远是空的，
 * 「隔多久想跟主人分享（小时）」这项设置也就无从生效。
 *
 * 用假 OneBot（假 fetch + 假 WebSocket）、假 LLM、沙箱数据目录，直接 POST /autonomy {act:true}：
 *   A. 第一次发 QQ 失败（协议端 500）→ 那句已经验过是真的话被攒进 contact.expressions；
 *      第二次发出成功 → 送的是攒下的那句原文（没有重新问模型）。
 *   B. 攒着的那句是 1 小时前说过的（6 小时内）→ 不会再送。
 *   C. 攒着的那句已经跟最近说过的话撞了（repeatSaid）→ 清掉，不发。
 * 不碰真 QQ、不调真模型、不写真实数据目录。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const CASE = ['A', 'B', 'C'].includes(process.env.WHALE_STASH_CASE) ? process.env.WHALE_STASH_CASE : 'A'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), `whale-stash-e2e-${CASE}-`))
process.env.DSH_HOME = tmpHome

const LINE = '那两篇动物实验原文我还没去翻，说好了今天翻不到就一直翻——要不现在一起？我盯着睡眠剥夺组和对照组的进食量那块，下丘脑食欲素到底测没测，答案应该就在里面。'
const OLD_LINE = '昨天傍晚说的那句话，隔了一小时还惦记着。'

const now = Date.now()
let failFirst = CASE === 'A'
let mid = 5000
const sentQq = []
const realFetch = globalThis.fetch
globalThis.fetch = async (url, init = {}) => {
  const u = String(url)
  const body = init.body ? JSON.parse(String(init.body)) : {}
  if (u.endsWith('/get_login_info')) return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: { user_id: 1414188005, nickname: '阿栖' } }), { status: 200, headers: { 'content-type': 'application/json' } })
  if (u.endsWith('/send_private_msg')) {
    if (failFirst) {
      failFirst = false
      return new Response(JSON.stringify({ status: 'failed', retcode: 500, data: null }), { status: 500, headers: { 'content-type': 'application/json' } })
    }
    mid += 1
    sentQq.push({ to: body.user_id, text: body.message, mid })
    return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: { message_id: mid } }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } })
}

const sockets = []
class FakeWebSocket {
  constructor(url) { this.url = url; this.listeners = {}; this.closed = false; sockets.push(this) }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn) }
  close() { this.closed = true }
  send() {}
}
globalThis.WebSocket = FakeWebSocket

const seenPrompts = []
let llmCalls = 0
const fakeLlm = {
  listProviders() { return [] },
  async *stream(opts) {
    llmCalls += 1
    seenPrompts.push(JSON.stringify(opts.messages ?? []))
    yield { type: 'text-delta', text: LINE.slice(0, 24) }
    yield { type: 'text-delta', text: LINE.slice(24) }
    yield { type: 'finish', reason: { kind: 'stop' } }
  },
}

let handler = null
const disposers = []
const ctx = {
  logger: { info() {}, warn() {}, error() {}, debug() {} },
  effect(fn) { try { const d = fn(); if (typeof d === 'function') disposers.push(d) } catch {} },
  on() { return () => {} },
  tools: { register() { return () => {} } },
  systemPrompt: { context() {} },
  sessionQuery: { async listSessions() { return [] }, async readSession() { return [] }, async listEvents() { return [] } },
  llm: fakeLlm,
  get() { return undefined },
  agentDefaultModel: { currentSelection() { return { provider: 'fake', model: 'fake-model' } } },
  webServer: { register(spec) { handler = spec.handler; return () => {} } },
  inject(names, cb) { if (Array.isArray(names) && names.includes('agents')) cb({ agents: { list: () => [] } }) },
}

const stateFile = path.join(tmpHome, 'whale', 'state.json')
fs.mkdirSync(path.dirname(stateFile), { recursive: true })
const baseContact = { sent: [], lastIncomingAt: 0, unanswered: 0, expressions: [], updatedAt: now }
const seeded = {
  emotion: {
    at: now,
    emotions: { joy: 0.3, anger: 0.1, sorrow: 0.1, fear: 0.1, love: 0.4, disgust: 0.1, desire: 0.4 },
    drives: { curiosity: 0.2, expression: 0.95, connection: 0.3, rest: 0.1, novelty: 0.2, control: 0.2 },
  },
  growth: { traits: {}, events: [] },
  autonomy: { lastRunAt: 0, runs: [], intents: [] },
  notebook: [
    { at: now - 3 * 3600 * 1000, kind: 'thought', text: '那两篇测下丘脑食欲素的动物实验原文还没翻，说好了今天去查睡眠剥夺组和对照组的进食量。' },
  ],
  qqHistory: { messages: [], updatedAt: 0 },
  voiceAudit: [],
  failures: { events: [], counts: {} },
  contact: baseContact,
  life: { asleep: false },
}
if (CASE === 'B') {
  // 攒着的话是 1 小时前送的：6 小时窗口内不该再送
  seeded.contact.expressions = [{ text: LINE, at: now - 3600000, said: true, saidAt: now - 3600000 }]
} else if (CASE === 'C') {
  // 攒着的话已经跟小本子里 1 小时前说的是同一句：该作废
  seeded.contact.expressions = [{ text: LINE, at: now - 3600000, said: false, saidAt: 0 }]
  seeded.notebook.push({ at: now - 3600000, kind: 'said', text: LINE })
}
fs.writeFileSync(stateFile, JSON.stringify(seeded, null, 2), 'utf8')
const readState = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'))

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
  mod.apply(ctx, { enabled: true, rhythm: { enabled: false }, contact: { enabled: false }, chat: { enabled: true, autoReply: true, defaultPlatform: 'qq', onebot: { baseURL: 'http://fake-onebot', wsUrl: 'ws://fake-onebot', ownerId: '10001' } } })
} catch (e) { applied = false; threw = String(e?.stack || e) }
check('apply 成功', applied, threw)

if (applied) {
  if (CASE === 'A') {
    const r1 = await call('POST', '/dsh-whale/autonomy', { act: true })
    await sleep(700)
    const s1 = readState()
    const stash1 = (s1.contact?.expressions || []).filter((e) => !e.said)
    check('第一次发 QQ 失败：没说成（skipped=send-failed）', r1.json?.result?.ok === false && /send-failed/.test(String(r1.json?.result?.skipped || '')), JSON.stringify(r1.json?.result || null).slice(0, 220))
    check('第一次没送到：那句验过的话被攒起来了（原文）', stash1.length === 1 && stash1[0].text === LINE, JSON.stringify(s1.contact?.expressions || []).slice(0, 260))
    check('第一次：voiceAudit 记了 stashed-undelivered', (s1.voiceAudit || []).some((a) => a.reason === 'stashed-undelivered'), JSON.stringify(s1.voiceAudit || []).slice(-220))
    check('第一次：没把没送到当成已经说过（小本子没有 said）', !(s1.notebook || []).some((n) => n.kind === 'said'))
    check('第一次：模型被叫了 1 次', llmCalls === 1, String(llmCalls))

    llmCalls = 0
    const r2 = await call('POST', '/dsh-whale/autonomy', { act: true })
    await sleep(700)
    const s2 = readState()
    check('第二次：把攒下的那句送出去了（同一个原文）', sentQq.length === 1 && sentQq[0].text === LINE, JSON.stringify(sentQq).slice(0, 300))
    check('第二次：没有为了这句再问一次模型', llmCalls === 0, `llmCalls=${llmCalls}`)
    check('第二次：结果里 from=expression', r2.json?.result?.ok === true && r2.json?.result?.from === 'expression', JSON.stringify(r2.json?.result || null).slice(0, 220))
    check('第二次：那条标成已说', (s2.contact?.expressions || []).length === 1 && s2.contact.expressions[0].said === true)
    check('第二次：进了 QQ 历史和小本子', (s2.qqHistory?.messages || []).some((m) => m.role === 'assistant' && m.text === LINE) && (s2.notebook || []).some((n) => n.kind === 'said' && n.text === LINE))
    // 真机 22:44：攒的那句真发出去了，可心跳里「QQ 回话」还停在昨天 10:58——因为只有「收到消息→回话」才记 beat。
    // 现在不管走哪条路真发出去都要记一笔，不然设置页看着像 QQ 一天没动。
    const qqBeat2 = Number(s2.heartbeat?.beats?.qq || 0)
    check('第二次：补送成功后心跳 QQ 回话记上了（不再是昨天的）', qqBeat2 >= now && qqBeat2 <= Date.now(), `qq=${qqBeat2}`)
  } else if (CASE === 'B') {
    // 攒着的那条 1 小时前已经送过：窗口内不该发；但这轮会照常问模型写新的一句（并成功送出）。
    const r = await call('POST', '/dsh-whale/autonomy', { act: true })
    await sleep(700)
    const st = readState()
    check('B：6 小时内不重复送旧的那句（没有再发一条一样的）', !sentQq.some((x) => x.text === OLD_LINE) && sentQq.every((x) => x.text !== OLD_LINE), JSON.stringify(sentQq).slice(0, 240))
    check('B：这一轮照常出了一条新话（模型被叫 1 次）', llmCalls === 1 && sentQq.length === 1 && sentQq[0].text === LINE, `llm=${llmCalls} sent=${JSON.stringify(sentQq).slice(0, 200)}`)
    check('B：旧那条还留着、没丢', (st.contact?.expressions || []).some((e) => e.text === LINE && e.said === true) === true, JSON.stringify(st.contact?.expressions || []).slice(0, 240))
    const qqBeatB = Number(st.heartbeat?.beats?.qq || 0)
    check('B：主动开口（刚写好那句）发出后也记心跳 QQ 回话', qqBeatB >= now && qqBeatB <= Date.now(), `qq=${qqBeatB}`)
  } else {
    // C：攒着的那句已经和最近说出来的一样：作废，不重发，直接走新的一句（不，是同一句的话会被 repeatSaid 拦；这里一样也拦）。
    const r = await call('POST', '/dsh-whale/autonomy', { act: true })
    await sleep(700)
    const st = readState()
    check('C：不重复发那句旧的', sentQq.length === 0, JSON.stringify(sentQq).slice(0, 240))
    check('C：该条被标成已处理（不再排着）', !(st.contact?.expressions || []).some((e) => !e.said), JSON.stringify(st.contact?.expressions || []).slice(0, 240))
  }
  cleanup()
  console.log('')
  console.log(`通过 ${pass}，失败 ${fail}`)
  if (fail === 0 && !process.env.WHALE_STASH_CASE) {
    for (const c of ['B', 'C']) {
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { encoding: 'utf8', env: { ...process.env, WHALE_STASH_CASE: c }, timeout: 120000 })
      process.stdout.write((r.stdout ?? '') + (r.stderr ?? ''))
      if (r.status !== 0) { console.log(`失败（子场景 ${c}）`); process.exit(1) }
    }
  }
  process.exit(fail === 0 ? 0 : 1)
} else {
  cleanup()
  process.exit(1)
}
