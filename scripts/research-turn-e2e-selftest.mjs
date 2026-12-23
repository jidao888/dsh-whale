/**
 * 「好奇心 → 真上网查 → 线索记成 research 一步」整条路走一遍——沙箱端到端自测。
 *
 * 为什么要有：0.37.41 把 searchOnce 的「对题」标准从 resultsRelevant（任意一个实词命中）
 * 改成 researchMatches（实词覆盖率 ≥ 0.2），跟 index 的 stale 判定用同一把尺。
 * 纯函数单测只证明 searchWeb 会换 360；这里要证明真机上那条路也对：
 *   POST /dsh-whale/autonomy {act:true} → 好奇心驱动 → thinkAboutIntent
 *   → Bing 回一堆「睡眠」百科（不算对题）→ 换 360 拿到《食欲素与睡眠的实验研究》
 *   → research 记的 engine 是 so、relevant=true → 线索记一步 research（不是 stuck）。
 *   反例 CASE=B：两个引擎都只有睡眠百科 → ok=false → 线索记 stuck；research.relevant=false。
 *
 * 做法全假：假 fetch（Bing/360 固定 HTML）、假 LLM、沙箱数据目录。不碰真 QQ、不调真模型、不写真实数据。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const CASE = process.env.WHALE_RESEARCH_CASE === 'B' ? 'B' : 'A'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), `whale-research-e2e-${CASE}-`))
process.env.DSH_HOME = tmpHome

const TITLE = '弄明白：睡眠剥夺后下丘脑食欲素神经元激活和进食量增加是什么关系'

const BING_SLEEP_JUNK = `<html><body><ol id="b_results">
<li class="b_algo"><h2><a href="https://baike.baidu.com/item/睡眠">睡眠（医学名词）_百度百科</a></h2><p>睡眠（sleep），人一生中有三分之一的时间是在睡眠中度过，睡眠是生命的需要，人不能没有睡眠。</p></li>
<li class="b_algo"><h2><a href="https://example.com/sleep2">睡眠建议：改善睡眠的 6 个步骤</a></h2><p>从工作压力和家庭责任再到疾病，有许多因素都可能影响一夜安眠。</p></li>
</ol></body></html>`

const SO_OREXIN = `<html><body><ul>
<li class="res-list"><h3 class="res-title "><a href="https://so.example/orexin1">大鼠正常睡眠和睡眠剥夺后食欲素原mRNA的表达</a></h3><p class="res-desc"><span>睡眠剥夺后下丘脑食欲素神经元激活与进食量增加的关系研究。</span></p></li>
<li class="res-list"><h3 class="res-title "><a href="https://so.example/orexin2">食欲素与睡眠的实验研究</a></h3><p class="res-desc"><span>睡眠剥夺后下丘脑食欲素神经元激活、进食量增加。</span></p></li>
</ul></body></html>`

const fetchedUrls = []
const realFetch = globalThis.fetch
globalThis.fetch = async (url, init = {}) => {
  const u = String(url)
  fetchedUrls.push(u)
  if (u.includes('bing.com')) return new Response(BING_SLEEP_JUNK, { status: 200, headers: { 'content-type': 'text/html' } })
  if (u.includes('so.com')) return new Response(CASE === 'B' ? BING_SLEEP_JUNK : SO_OREXIN, { status: 200, headers: { 'content-type': 'text/html' } })
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
}

// 她看完搜索结果写下的想法：A 里是真看到了食欲素的资料（不能出现「没查到/不对题」——那是 stuck 信号）
const THOUGHT_A = '翻到正经研究了：大鼠睡眠剥夺后食欲素原mRNA表达有变化，下丘脑食欲素神经元激活跟进食量增加确实连着，比之前那些睡眠百科靠谱多了。'
const THOUGHT_B = '还是那堆睡眠百科，一条都没沾到食欲素，白翻了。下回真得换个法子。'

const seenPrompts = []
const fakeLlm = {
  listProviders() { return [] },
  async *stream(opts) {
    seenPrompts.push(JSON.stringify(opts.messages ?? []))
    const text = CASE === 'A' ? THOUGHT_A : THOUGHT_B
    yield { type: 'text-delta', text }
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
const now = Date.now()
const seeded = {
  emotion: {
    at: now,
    emotions: { joy: 0.3, anger: 0.1, sorrow: 0.1, fear: 0.1, love: 0.3, disgust: 0.1, desire: 0.4 },
    drives: { curiosity: 0.95, expression: 0.25, connection: 0.2, rest: 0.1, novelty: 0.2, control: 0.2 },
  },
  growth: { traits: {}, events: [] },
  autonomy: { lastRunAt: 0, runs: [], intents: [] },
  notebook: [],
  qqHistory: { messages: [], updatedAt: 0 },
  voiceAudit: [],
  failures: { events: [], counts: {} },
  contact: null,
  life: { asleep: false },
  agenda: { items: [{ id: 'agtest', title: TITLE, why: '自己冒出来的好奇心', tags: ['curiosity'], status: 'open', openedAt: now - 3600 * 1000, lastStepAt: now - 3600 * 1000, steps: [], result: '', stuck: 0 }], updatedAt: now },
  mindTree: { nodes: [] },
  research: null,
  heartbeat: {},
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
  const done = await Promise.race([p.then(() => true), sleep(20000).then(() => false)])
  let json = null
  try { json = JSON.parse(res.body) } catch {}
  return { status: res.status, json, raw: res.body, done }
}

const mod = await import(pathToFileURL(path.join(ROOT, 'index.js')).href)
let applied = true, threw = ''
try {
  mod.apply(ctx, { enabled: true, rhythm: { enabled: false }, contact: { enabled: false }, chat: { enabled: false }, autonomy: { think: true, act: true, intervalSeconds: 60, maxPerHour: 5, minMotivation: 0.5 }, agency: { enabled: true, research: true } })
} catch (e) { applied = false; threw = String(e?.stack || e) }
check('apply 成功', applied, threw)

if (applied) {
  const res = await call('POST', '/dsh-whale/autonomy', { act: true })
  check('POST /autonomy {act:true} 正常返回', res.status === 200 && res.json && res.json.ok === true && res.done, `status=${res.status} done=${res.done} body=${res.raw.slice(0, 240)}`)
  check('走的是好奇心这条路（curiosity → thinkAboutIntent）', res.json?.intent?.drive === 'curiosity', JSON.stringify(res.json?.intent || null))
  check('真去搜了：请求过 bing.com 和 so.com', fetchedUrls.some((u) => u.includes('bing.com')) && fetchedUrls.some((u) => u.includes('so.com')), JSON.stringify(fetchedUrls).slice(0, 300))
  await sleep(500)
  const st = readState()
  const item = (st.agenda?.items ?? []).find((a) => a.id === 'agtest') || {}
  const steps = item.steps || []
  const research = st.research || {}

  if (CASE === 'A') {
    check('A：research 记的是 360 的结果（Bing 的睡眠百科没被收）', research.engine === 'so' && research.ok === true, JSON.stringify({ engine: research.engine, ok: research.ok, err: research.error }))
    check('A：research.relevant=true', research.relevant === true)
    check('A：results 里是食欲素的结果', (research.results || []).some((r) => String(r.title).includes('食欲素')), JSON.stringify((research.results || []).map((r) => r.title)).slice(0, 240))
    check('A：线索记了一步 research（不是 stuck）', steps.length === 1 && steps[0].kind === 'research', JSON.stringify(steps).slice(0, 240))
    check('A：线索没被记成卡住（stuck 还是 0、还开着）', item.status === 'open' && Number(item.stuck || 0) === 0, JSON.stringify({ status: item.status, stuck: item.stuck }))
    check('A：给模型看的提示词里有食欲素的结果', seenPrompts.some((p) => p.includes('食欲素')), String(seenPrompts[0] || '').slice(0, 300))
  } else {
    check('B：两个引擎都只有睡眠百科 → ok=false、relevant=false', research.ok === false && research.relevant === false, JSON.stringify({ ok: research.ok, relevant: research.relevant, engine: research.engine }))
    check('B：线索记成 stuck（不是 research）', steps.length === 1 && steps[0].kind === 'stuck', JSON.stringify(steps).slice(0, 240))
    check('B：没有把睡眠百科当成查到（没进 research 步骤）', !steps.some((s) => s.kind === 'research'))
    check('B：提示词说的是没查到', seenPrompts.some((p) => p.includes('没查到')), String(seenPrompts[0] || '').slice(0, 300))
  }

  cleanup()
  if (fail === 0) {
    console.log(`  PASS  ${CASE} 场景通过`)
    if (!process.env.WHALE_RESEARCH_CASE) {
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { encoding: 'utf8', env: { ...process.env, WHALE_RESEARCH_CASE: 'B' }, timeout: 120000 })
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
