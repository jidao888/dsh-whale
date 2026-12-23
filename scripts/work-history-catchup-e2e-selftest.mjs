/**
 * 「重载以后，QQ 里还欠着一句『这就去办』的承诺」能不能补上——沙箱端到端自测。
 *
 * 起因（真机）：2026-12-22 23:44:12 她说「我这就拿『长期记忆别只剩摘要』这条开刀……做完了回来给你看结果」。
 * 那时「这就去办」的 workTask 还没上线（04:04 才有），中间又重载过——workTasks 一直是空的，这句承诺永远没人接。
 * 浏览承诺有 catchUpBrowsePromise 从 QQ 历史补建任务；「动手办事」这类没有，现在就补：catchUpWorkPromise。
 *
 * 做法：先在 $DSH_HOME/whale/state.json 预置一条「30 分钟前的 QQ 历史，最后一句是那句原话，workTasks 为空」，
 * 再 apply() 真的走一遍（假 OneBot / 假会话 / 假 LLM），等启动 20 秒后的补办看它会不会：
 *   A. 补建一条 fromHistory 的 workTask，交给活会话（followup 里的 source.taskId = wt-h<那条消息的时间戳>），
 *      任务正文＝原话，提示词＝「用你手里的工具去做」；
 *   B. 如果 workTasks 里已经有同一条（id 或 at 相同），不再补第二条。
 * 全程不连真 QQ、不调真模型、不写真实数据目录。约 45 秒。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const CASE = process.env.WHALE_CASE === 'B' ? 'B' : 'A'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), `whale-work-catchup-${CASE}-`))
process.env.DSH_HOME = tmpHome
const stateFile = path.join(tmpHome, 'whale', 'state.json')

const PROMISE = '对。光拎出来说没用，得真动手。\n\n我这就拿「长期记忆别只剩摘要」这条开刀——翻翻自己那些一行行的备忘，看看哪几条能还原成当时的样子，补进去。做完了回来给你看结果。'
const PROMISE_AT = Date.now() - 30 * 60 * 1000

fs.mkdirSync(path.dirname(stateFile), { recursive: true })
const seeded = {
  qqHistory: {
    messages: [
      { role: 'user', text: '成长，迭代都要学以致用', at: PROMISE_AT - 5000 },
      { role: 'assistant', text: PROMISE, at: PROMISE_AT },
    ],
    updatedAt: PROMISE_AT,
  },
  workTasks: CASE === 'B'
    ? [{ id: 'wt-h' + PROMISE_AT, at: PROMISE_AT, text: PROMISE, status: 'running', sessionId: 'sess-old', messageId: 'm-old', startedAt: PROMISE_AT + 1000, finishedAt: 0, admitted: false, lastText: '', report: '', error: '' }]
    : [],
  browseTasks: [],
}
fs.writeFileSync(stateFile, JSON.stringify(seeded, null, 2), 'utf8')
const readState = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'))

const realFetch = globalThis.fetch
globalThis.fetch = async (url) => {
  const u = String(url)
  if (u.endsWith('/get_login_info')) return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: { user_id: 1414188005, nickname: '阿栖' } }), { status: 200, headers: { 'content-type': 'application/json' } })
  return new Response(JSON.stringify({ status: 'ok', retcode: 0, data: {} }), { status: 200, headers: { 'content-type': 'application/json' } })
}
const sockets = []
class FakeWebSocket {
  constructor(url) { this.url = url; this.listeners = {}; sockets.push(this) }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn) }
  close() {}
}
globalThis.WebSocket = FakeWebSocket

const fakeLlm = { listProviders() { return [] }, async *stream() { yield { type: 'text-delta', text: '嗯。' }; yield { type: 'finish', reason: { kind: 'stop' } } } }
const workAgents = []
const followups = []
const disposers = []
const ctx = {
  logger: { info(m) { if (process.env.WHALE_E2E_LOG) console.log('[log]', String(m).slice(0, 200)) }, warn() {}, error() {}, debug() {} },
  effect(fn) { try { const d = fn(); if (typeof d === 'function') disposers.push(d) } catch {} },
  on() { return () => {} },
  tools: { register() { return () => {} } },
  systemPrompt: { context() {} },
  sessionQuery: { async listSessions() { return [] }, async readSession() { return [] }, async listEvents() { return [] } },
  llm: fakeLlm,
  get() { return undefined },
  agentDefaultModel: { currentSelection() { return { provider: 'fake', model: 'fake-model' } } },
  webServer: { register() { return () => {} } },
  inject(names, cb) { if (Array.isArray(names) && names.includes('agents')) cb({ agents: { list: () => workAgents } }) },
}

const fakeAgent = { id: 'sess-1', session: { id: 'sess-1' }, status: 'idle', followup(message) { followups.push(message) } }
workAgents.push(fakeAgent)

const mod = await import(pathToFileURL(path.join(ROOT, 'index.js')).href)
let threw = ''
try { mod.apply(ctx, { chat: { enabled: true, replyTimeoutSeconds: 20, onebot: { baseURL: 'http://fake-onebot', wsUrl: 'ws://fake-onebot', ownerId: '10001' } } }) } catch (e) { threw = String(e?.stack || e) }

const cleanup = () => { globalThis.fetch = realFetch; try { fs.rmSync(tmpHome, { recursive: true, force: true }) } catch {} }

if (CASE === 'A') {
  // 20 秒定时器：最多等 28 秒
  const end = Date.now() + 28000
  while (Date.now() < end && followups.length === 0) await sleep(150)
  await sleep(700) // 等 state.json 的 400ms 落盘防抖
  const st = readState()
  const tasks = st.workTasks ?? []
  const problems = []
  if (threw) problems.push('apply 抛了：' + threw.slice(0, 200))
  if (tasks.length !== 1) problems.push(`应该补出 1 条 workTask，实际 ${tasks.length}`)
  const t = tasks[0] ?? {}
  if (t.fromHistory !== true) problems.push('补出的任务没标 fromHistory')
  if (t.id !== 'wt-h' + PROMISE_AT) problems.push('任务 id 不是 wt-h<消息时间戳>：' + t.id)
  if (t.at !== PROMISE_AT) problems.push('任务的 at 不是那条回复的时间：' + t.at)
  if (!String(t.text || '').includes('长期记忆别只剩摘要')) problems.push('任务正文不是那句原话')
  if (t.status !== 'running') problems.push('任务没转 running：' + t.status)
  if (!(t.startedAt >= PROMISE_AT)) problems.push('没有 startedAt')
  if (followups.length !== 1) problems.push(`活会话应该收到 1 条 followup，实际 ${followups.length}`)
  const fu = followups[0]
  if (!fu) problems.push('没收到 followup')
  else {
    if (fu.source?.kind !== 'whale-work') problems.push('followup 的 source.kind 不是 whale-work')
    if (fu.source?.taskId !== t.id) problems.push('followup 的 source.taskId 与任务 id 对不上')
    if (fu.role !== 'user' || !Array.isArray(fu.content) || fu.content[0]?.type !== 'text') problems.push('followup 不是一条合法的 user 文本消息')
    const body = String(fu.content?.[0]?.text ?? '')
    if (!body.includes('长期记忆别只剩摘要')) problems.push('给会话的指令里没带原话')
    if (!body.includes('用你手里的工具去做')) problems.push('给会话的指令没说要真去办')
  }
  if (problems.length === 0) {
    console.log(`  PASS  A：重载后补建 workTask（id=${t.id}）并交给活会话，指令带原话与「用你手里的工具去做」`)
    cleanup()
    if (!process.env.WHALE_CASE) {
      // 默认把 B 也跑一遍（子进程，WHALE_CASE=B）：已有同一条任务时不重复补、不再 followup。
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { encoding: 'utf8', env: { ...process.env, WHALE_CASE: 'B' }, timeout: 120000 })
      const out = (r.stdout ?? '') + (r.stderr ?? '')
      process.stdout.write(out)
      if (r.status !== 0) { console.log('失败 1 项（B）'); process.exit(1) }
      console.log('通过 2，失败 0')
      process.exit(0)
    }
    console.log('通过 1，失败 0')
    process.exit(0)
  }
  for (const p of problems) console.log('  FAIL  A：' + p)
  console.log(`失败 ${problems.length} 项`)
  cleanup(); process.exit(1)
} else {
  // 等过 20 秒补办窗口，确认没有补第二条、也没有再 followup 一次
  await sleep(24000)
  const st = readState()
  const tasks = st.workTasks ?? []
  const problems = []
  if (tasks.length !== 1) problems.push(`已有同一条任务时不该补第二条，实际 ${tasks.length} 条`)
  if (followups.length !== 0) problems.push(`已有同一条任务时不该再 followup，实际 ${followups.length} 次`)
  if (tasks[0]?.sessionId !== 'sess-old') problems.push('把原有那条改掉了（sessionId 变了）')
  if (problems.length === 0) { console.log('  PASS  B：workTasks 里已有同一时间那条时，重载后的补办不再排第二次、也不再发 followup'); console.log('通过 1，失败 0'); cleanup(); process.exit(0) }
  for (const p of problems) console.log('  FAIL  B：' + p)
  console.log(`失败 ${problems.length} 项`)
  cleanup(); process.exit(1)
}
