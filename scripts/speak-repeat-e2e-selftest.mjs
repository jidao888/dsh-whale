/**
 * 「刚说过的话别又说一遍」的拦截，整条路真走一遍——沙箱端到端自测。
 *
 * 为什么要有：0.37.20 的 repeatSaid 只有纯函数单测和字符串断言。真机 13:30:41 / 16:02:39
 * 两条几乎一样的主动 QQ 消息（相似度 0.838）走的是 speakToOwner → 自主节拍。单测绿不代表那条路
 * 上真拦得住（重复检查要在发出去之前、且不误伤别的话）。
 *
 * 做法：假 OneBot（假 fetch + 假 WebSocket）、假 LLM、沙箱数据目录，直接调 POST /autonomy {act:true}：
 *   A. 小本子里 2 小时前有一条「说好了今天翻不到就一直翻——要不现在一起？」；模型这回回了一句
 *      改了俩字的同一句（「——现在一起？」）→ 不能发；voiceAudit 记 repeat-said；qqHistory 不新增；lastAct.skipped=repeat-said。
 *   B. 小本子里最近说过的是别的话题（10:58 那条）→ 同样这句放行，正常发到 QQ（说明不是一律禁言）。
 * 不碰真 QQ、不调真模型、不写真实数据目录。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const CASE = process.env.WHALE_REPEAT_CASE === 'B' ? 'B' : 'A'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), `whale-repeat-e2e-${CASE}-`))
process.env.DSH_HOME = tmpHome

const FIRST = '那两篇动物实验原文我还没去翻，说好了今天翻不到就一直翻——要不现在一起？我盯着睡眠剥夺组和对照组的进食量那块，下丘脑食欲素到底测没测，答案应该在里面。'
const AGAIN = '上次那两篇动物实验原文我还没去翻，说好了今天翻不到就一直翻——现在一起？我盯着睡眠剥夺组和对照组的进食量，下丘脑食欲素到底测没测，答案应该就在里面。'
const OTHER = '食欲素那条我想好了，下次不碰「睡眠」这词，直接搜「睡眠剥夺 进食 小鼠」。要是小鼠那条也翻不出正题，我就认这路走不通了。'

const sentQq = []
let mid = 5000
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
  close() { this.closed = true }
  send() {}
}
globalThis.WebSocket = FakeWebSocket

const seenPrompts = []
const fakeLlm = {
  listProviders() { return [] },
  async *stream(opts) {
    seenPrompts.push(JSON.stringify(opts.messages ?? []))
    yield { type: 'text-delta', text: AGAIN.slice(0, 24) }
    yield { type: 'text-delta', text: AGAIN.slice(24) }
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

// 沙箱 state：情绪里表达最高（会走到「攒了不少想法，想说出来」→ 开口说），小本子里有最近说过的话。
const stateFile = path.join(tmpHome, 'whale', 'state.json')
fs.mkdirSync(path.dirname(stateFile), { recursive: true })
const now = Date.now()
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
    CASE === 'A'
      ? { at: now - 2 * 3600 * 1000, kind: 'said', text: FIRST }
      : { at: now - 8 * 3600 * 1000, kind: 'said', text: OTHER },
  ],
  qqHistory: { messages: [], updatedAt: 0 },
  voiceAudit: [],
  failures: { events: [], counts: {} },
  contact: { enabled: false },
  life: { asleep: false },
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
  const res = await call('POST', '/dsh-whale/autonomy', { act: true })
  check('POST /autonomy {act:true} 正常返回', res.status === 200 && res.json && res.json.ok === true && res.done, `status=${res.status} done=${res.done} body=${res.raw.slice(0, 240)}`)
  check('走的是「开口说」这条路', res.json?.intent && ['expression', 'connection'].includes(res.json.intent.drive), JSON.stringify(res.json?.intent || null))
  check('模型被叫了一次（走了 speakToOwner）', seenPrompts.length === 1, String(seenPrompts.length))
  await sleep(900)
  const st = readState()
  const audit = (st.voiceAudit || []).filter((a) => a.reason === 'repeat-said')
  const hist = st.qqHistory?.messages || []
  const lastAct = st.autonomy?.lastAct || {}

  if (CASE === 'A') {
    check('A：重说的那句没发到 QQ', sentQq.length === 0, JSON.stringify(sentQq).slice(0, 260))
    check('A：回到调用方的是 skipped=repeat-said', res.json?.result?.skipped === 'repeat-said' && res.json?.result?.ok === false, JSON.stringify(res.json?.result || null))
    check('A：/state 的 inner 记了 skipped=repeat-said、ok=false', st.inner?.skipped === 'repeat-said' && st.inner?.ok === false, JSON.stringify(st.inner || null).slice(0, 200))
    check('A：voiceAudit 记了 repeat-said', audit.length === 1, JSON.stringify(st.voiceAudit || []).slice(-260))
    check('A：那句没进 QQ 历史', !hist.some((m) => m.role === 'assistant' && String(m.text || '').includes('动物实验')), JSON.stringify(hist).slice(-200))
    check('A：没把这次当成已经说过（小本子没新增 said）', (st.notebook || []).filter((n) => n.kind === 'said').length === 1)
    check('A：提示词里列出了 2 小时前说过的那句、并明说别再换个说法说第二遍', seenPrompts[0]?.includes('最近几小时你已经主动发给他的') && seenPrompts[0]?.includes('同一件事别再说第二遍') && seenPrompts[0]?.includes('要不现在一起'), String(seenPrompts[0] || '').slice(0, 200))
    check('A：这次没涨「表达」成长（没成功说出去）', !(st.growth?.events || []).some((e) => e.type === 'speak'), JSON.stringify((st.growth?.events || []).slice(-3)))
  } else {
    check('B：话题不相干时这句正常发出', sentQq.length === 1 && String(sentQq[0].text) === AGAIN, JSON.stringify(sentQq).slice(0, 300))
    check('B：结果是 ok=true、没有被拦', res.json?.result?.ok === true && res.json?.result?.skipped !== 'repeat-said', JSON.stringify(res.json?.result || null))
    check('B：没有 repeat-said 记录', audit.length === 0, JSON.stringify((st.voiceAudit || []).slice(-3)).slice(0, 200))
    check('B：发出的话进了 QQ 历史', hist.some((m) => m.role === 'assistant' && String(m.text || '') === AGAIN), JSON.stringify(hist).slice(-260))
    check('B：提示词里没有 6 小时前的旧话（10:58 那条已超窗）', !seenPrompts[0]?.includes('直接搜「睡眠剥夺 进食 小鼠」'), String(seenPrompts[0] || '').slice(0, 200))
  }

  cleanup()
  if (fail === 0) {
    console.log(`  PASS  ${CASE} 场景通过`)
    if (!process.env.WHALE_REPEAT_CASE) {
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { encoding: 'utf8', env: { ...process.env, WHALE_REPEAT_CASE: 'B' }, timeout: 120000 })
      process.stdout.write((r.stdout ?? '') + (r.stderr ?? ''))
      if (r.status !== 0) { console.log('失败 1 项（B）'); process.exit(1) }
      console.log(`通过 ${pass}，失败 0`)
      process.exit(0)
    }
    console.log(`通过 ${pass}，失败 0`)
    process.exit(0)
  }
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
} else {
  cleanup()
  process.exit(1)
}
