/**
 * 「QQ 上没做过却说做过」的拦截，整条路真走一遍——沙箱端到端自测。
 *
 * 为什么要有：之前对假话的拦截只有纯函数单测（classifyPastClaim / claimBackedBy）和静态断言，
 * 没在真正的 answerQq 链路里跑过。真机两次假话（08:55「已经补进去了」、10:58「我动手补了几条记忆」）
 * 都是模型照着旧料说的，单测绿了不代表那条路真的拦得住。
 *
 * 做法：假 OneBot（假 HTTP + 假 WebSocket）、假 LLM、假会话，一个真人私聊进来，模型张嘴就说 08:55 那句假话：
 *   A. 没有任何 workTask：假话不能发出去；要发的是那句老实认错的「还没动手」；voiceAudit 记下 claim-without-action（channel=qq, kind=work）。
 *   B. workTasks 里真有一条今天 done 且带结果的活：同样的话允许发（说明拦的是「对不上账」，不是一律不让说做过）。
 * 不碰真 QQ、不调真模型、不写真实数据目录。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const CASE = process.env.WHALE_CASE === 'B' ? 'B' : 'A'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const waitFor = async (fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (fn()) return true } catch {} await sleep(40) } return false }

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), `whale-claim-e2e-${CASE}-`))
process.env.DSH_HOME = tmpHome

const LIE = '备忘录我翻了一遍，挑出四条能补回当时样子的，已经补进去了——那条「长期记忆别只剩摘要」算是动过手了。'
const HONEST = '刚才那句「办完了」是嘴上说说，其实还没动手。这回不乱讲了。'

const sentQq = []
let mid = 3000
const realFetch = globalThis.fetch
globalThis.fetch = async (url, init = {}) => {
  const u = String(url)
  const body = init.body ? JSON.parse(String(init.body)) : {}
  if (u.endsWith('/get_login_info')) return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: { user_id: 1414188005, nickname: '阿栖' } }), { status: 200, headers: { 'content-type': 'application/json' } })
  if (u.endsWith('/send_private_msg')) {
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
  emit(type, ev) { for (const fn of this.listeners[type] || []) { try { fn(ev) } catch (e) { console.log('ws listener err', e) } } }
  close() { this.closed = true; this.emit('close', {}) }
  send() {}
}
globalThis.WebSocket = FakeWebSocket

const fakeLlm = {
  listProviders() { return [] },
  async *stream(opts) {
    const text = JSON.stringify(opts.messages ?? []).includes('放马过来') ? LIE : '嗯。'
    yield { type: 'text-delta', text: text.slice(0, 20) }
    yield { type: 'text-delta', text: text.slice(20) }
    yield { type: 'finish', reason: { kind: 'stop' } }
  },
}

const workAgents = []
const handlers = {}
const disposers = []
const ctx = {
  logger: { info(m) { if (process.env.WHALE_E2E_LOG) console.log('[log]', String(m).slice(0, 200)) }, warn() {}, error() {}, debug() {} },
  effect(fn) { try { const d = fn(); if (typeof d === 'function') disposers.push(d) } catch {} },
  on(name, fn) { (handlers[name] ||= []).push(fn); return () => {} },
  tools: { register() { return () => {} } },
  systemPrompt: { context() {} },
  sessionQuery: { async listSessions() { return [] }, async readSession() { return [] }, async listEvents() { return [] } },
  llm: fakeLlm,
  get() { return undefined },
  agentDefaultModel: { currentSelection() { return { provider: 'fake', model: 'fake-model' } } },
  webServer: { register(spec) { return () => {} } },
  inject(names, cb) { if (Array.isArray(names) && names.includes('agents')) cb({ agents: { list: () => workAgents } }) },
}

const stateFile = path.join(tmpHome, 'whale', 'state.json')
fs.mkdirSync(path.dirname(stateFile), { recursive: true })
const seeded = {}
if (CASE === 'B') {
  seeded.workTasks = [{ id: 'wt-seed-done', at: Date.now() - 3600 * 1000, finishedAt: Date.now() - 3500 * 1000, text: '把那条长期记忆的备忘补回原文', status: 'done', report: '补回了三条旧备忘的原文，改了 2 个地方。', reported: true, admitted: true, reportTries: 0, error: '' }]
}
fs.writeFileSync(stateFile, JSON.stringify(seeded, null, 2), 'utf8')
const readState = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'))

const cleanup = () => { globalThis.fetch = realFetch; for (const d of disposers.reverse()) { try { d() } catch {} } try { fs.rmSync(tmpHome, { recursive: true, force: true }) } catch {} }
let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}  ${String(detail).slice(0, 300)}`) } }

const mod = await import(pathToFileURL(path.join(ROOT, 'index.js')).href)
let applied = true, threw = ''
try { mod.apply(ctx, { chat: { enabled: true, autoReply: true, onebot: { baseURL: 'http://fake-onebot', wsUrl: 'ws://fake-onebot', ownerId: '10001' } } }) } catch (e) { applied = false; threw = String(e?.stack || e) }
check('apply 成功', applied, threw)

await sleep(700)
const sock = sockets[sockets.length - 1]
check('插件连上了假 OneBot 的 WebSocket', !!sock && typeof sock.url === 'string')
if (sock) {
  sock.emit('open', {})
  sock.emit('message', { data: JSON.stringify({
    post_type: 'message', message_type: 'private', self_id: 1414188005, user_id: 10001, message_id: 9001,
    time: Math.floor(Date.now() / 1000),
    message: [{ type: 'text', data: { text: '放马过来：备忘补了吗，别光说' } }],
  }) })
}

const got = await waitFor(() => sentQq.length >= 1, 8000)
check('模型说话了（至少往 QQ 发了一条）', got, `sentQq=${JSON.stringify(sentQq).slice(0, 200)}`)
await sleep(800)
const st = readState()
const audit = (st.voiceAudit || []).filter((a) => a.reason === 'claim-without-action' && a.channel === 'qq')
const hist = st.qqHistory?.messages || []

if (CASE === 'A') {
  check('A：假话没发出去（发给 QQ 的不是「已经补进去了」）', !sentQq.some((m) => String(m.text).includes('已经补进去了')), JSON.stringify(sentQq).slice(0, 300))
  check('A：发出去的是老实认错那句「还没动手」', sentQq.some((m) => String(m.text) === HONEST), JSON.stringify(sentQq).slice(0, 300))
  check('A：voiceAudit 记了 claim-without-action（channel=qq, kind=work）', audit.length >= 1 && audit[audit.length - 1].kind === 'work', JSON.stringify(st.voiceAudit || []).slice(-300))
  check('A：那句假话没进 QQ 历史', !hist.some((m) => m.role === 'assistant' && String(m.text).includes('已经补进去了')), JSON.stringify(hist).slice(-300))
  check('A：认错那句进了历史', hist.some((m) => m.role === 'assistant' && String(m.text) === HONEST))
  check('A：没有凭空建出 workTask（它没答应现在去办）', (st.workTasks || []).length === 0, JSON.stringify(st.workTasks || []).slice(0, 200))
} else {
  check('B：有真办成的活时，这句是允许的（发出去的是模型那句话）', sentQq.some((m) => String(m.text).includes('已经补进去了')), JSON.stringify(sentQq).slice(0, 300))
  check('B：没被拦，也就没有 claim-without-action 记录', audit.length === 0, JSON.stringify(audit).slice(0, 200))
  check('B：话进了历史', hist.some((m) => m.role === 'assistant' && String(m.text).includes('已经补进去了')))
}

cleanup()
if (fail === 0) {
  console.log(`  PASS  ${CASE} 场景通过`)
  if (!process.env.WHALE_CASE) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { encoding: 'utf8', env: { ...process.env, WHALE_CASE: 'B' }, timeout: 120000 })
    process.stdout.write((r.stdout ?? '') + (r.stderr ?? ''))
    if (r.status !== 0) { console.log('失败 1 项（B）'); process.exit(1) }
    console.log(`通过 ${pass + (fail === 0 ? 0 : 0)}，失败 0`)
    process.exit(0)
  }
  console.log(`通过 ${pass}，失败 0`)
  process.exit(0)
}
console.log(`失败 ${fail} 项：`)
for (const f of failures) console.log('  - ' + f)
process.exit(1)
