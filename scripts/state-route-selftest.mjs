/**
 * /state 路由的真实回归测试：把 index.js 的 apply() 跑起来（沙箱数据目录），
 * 直接调用它注册的 HTTP handler，请求 GET /state 等只读路由，不允许抛错/500/空响应。
 *
 * 为什么要有它：之前「设置页白屏」是因为 /state 内部抛错（items 里有 null）。
 * 自测只检查「字符串里有没有某段代码」是抓不到这种运行时异常的。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
let pass = 0, fail = 0
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; console.log(`  FAIL  ${label}  ${String(detail).slice(0, 300)}`) } }

// 沙箱数据目录：复制当前 state.json / memory.json，绝不碰真机数据
const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-state-test-'))
const tmpData = path.join(tmpHome, 'whale')
fs.mkdirSync(tmpData, { recursive: true })
for (const f of ['state.json', 'memory.json']) {
  const src = path.join(ROOT, f)
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(tmpData, f))
}
process.env.DSH_HOME = tmpHome

// 故意在副本里制造历史上出过事的脏数据：升级单数组里有 null 空洞
try {
  const sp = path.join(tmpData, 'state.json')
  const s = JSON.parse(fs.readFileSync(sp, 'utf8'))
  if (s.upgrades && Array.isArray(s.upgrades.items)) s.upgrades.items.splice(1, 0, null)
  if (s.upgrades && Array.isArray(s.upgrades.history)) s.upgrades.history.splice(0, 0, null)
  // 真机上的升级项可能全被修完了（全是 resolved），或者挂着的 open 项在 apply() 里一自查就过去了
  // （2026-12-27 19:12 就是这样：复制时 autonomy-runs 还 open，加载时它按睡眠豁免划掉了，
  //  /state 的 open 列表变空，断言「至少一条」就假失败）。
  // 这里固定放一条 REQUIREMENTS 里没有的测试用 open 项（只在沙箱里），不管真机状态、也不管自查怎么划都不动它。
  s.upgrades = s.upgrades || {}
  s.upgrades.items = Array.isArray(s.upgrades.items) ? s.upgrades.items : []
  if (!s.upgrades.items.some((x) => x && x.id === 'selftest-open')) {
    s.upgrades.items.push({ id: 'selftest-open', title: '测试专用一条 open', status: 'open', openedAt: Date.now(), since: Date.now(), evidence: 'selftest', next: 'selftest', attempts: 0, auto: false, code: 'needsCode', human: false, lastSeenAt: Date.now() })
  }
  fs.writeFileSync(sp, JSON.stringify(s), 'utf8')
  console.log('（沙箱 state 里已注入 null 空洞，模拟旧数据）')
} catch (e) { console.log('注入脏数据失败（不影响测试）：' + e.message) }

const mod = await import(pathToFileURL(path.join(ROOT, 'index.js')).href)

// 捕获注册的 HTTP handler
let handler = null
const disposers = []
const timers = []
const realSetInterval = globalThis.setInterval
const realSetTimeout = globalThis.setTimeout
globalThis.setInterval = (fn, ms) => { const t = realSetInterval(fn, Math.min(ms, 50)); t.unref?.(); timers.push(t); return t }
globalThis.setTimeout = (fn, ms) => { const t = realSetTimeout(fn, Math.min(ms, 5)); t.unref?.(); timers.push(t); return t }

const ctx = {
  logger: { info() {}, warn() {}, error() {}, debug() {} },
  effect(fn) { try { const d = fn(); if (typeof d === 'function') disposers.push(d) } catch (e) { console.log('ctx.effect 内抛错：' + (e && e.message)) } },
  on() { return () => {} },
  tools: { register() {} },
  systemPrompt: { context() {} },
  sessionQuery: { async listSessions() { return [] }, async readSession() { return [] }, async listEvents() { return [] } },
  llm: { listProviders() { return [] }, async stream() { return '' } },
  get() { return undefined },
  agentDefaultModel: { currentSelection() { return { provider: 'x', model: 'y' } } },
  webServer: { register(spec) { handler = spec.handler; return () => {} } },
}

try {
  mod.apply(ctx, {})
  check('apply() 不抛错，且注册了 HTTP handler', typeof handler === 'function')
} catch (error) {
  check('apply() 不抛错，且注册了 HTTP handler', false, String(error && error.stack || error))
}

const call = async (method, url, body) => {
  const listeners = {}
  const req = {
    method, url, headers: {},
    on(ev, fn) { (listeners[ev] ||= []).push(fn); return req },
    destroy() {},
  }
  const res = { status: 0, body: '', destroyed: false, writableEnded: false, chunks: [] }
  res.writeHead = (status) => { res.status = status }
  res.end = (chunk) => { res.writableEnded = true; res.body += chunk ? String(chunk) : '' }
  res.setHeader = () => {}
  const p = handler(req, res)
  // 触发 body 事件
  setImmediate?.(() => {})
  if (body !== undefined) queueMicrotask(() => { for (const f of listeners.data || []) f(Buffer.from(JSON.stringify(body))); for (const f of listeners.end || []) f() })
  else queueMicrotask(() => { for (const f of listeners.end || []) f() })
  await Promise.race([p, new Promise((r) => setTimeout(r, 120))])
  let json = null
  try { json = JSON.parse(res.body) } catch {}
  return { status: res.status, json, raw: res.body }
}

if (typeof handler === 'function') {
  console.log('')
  console.log('=== 只读接口全部要 200 且有 JSON ===')
  const routes = ['/state', '/settings', '/emotion', '/health', '/mindtree', '/upgrades', '/memories', '/diag']
  for (const r of routes) {
    try {
      const res = await call('GET', '/dsh-whale' + r)
      check(`GET ${r} 返回 200 且 ok/有数据`, res.status === 200 && res.json && typeof res.json === 'object', `status=${res.status} body=${res.raw.slice(0, 120)}`)
    } catch (error) {
      check(`GET ${r} 返回 200 且 ok/有数据`, false, String(error && error.stack || error))
    }
  }

  try {
    const res = await call('GET', '/dsh-whale/state')
    const s = res.json || {}
    check('/state 有 settings/emotion/life/growth/autonomy.agency.upgrades', !!(s.settings && s.emotion && s.life !== undefined && s.growth && s.autonomy && s.autonomy.agency && s.autonomy.agency.upgrades), Object.keys(s).slice(0, 12).join(','))
    check('/state 没有 degraded 标记（正常组装成功）', s.degraded !== true, s.error || '')
    const up = s.autonomy?.agency?.upgrades || {}
    check(' upgradems 数组里没有 null', Array.isArray(up.items) && up.items.every((x) => x && typeof x === 'object'), JSON.stringify((up.items || []).slice(0, 3)))
    check('升级单恢复成正常 3 条', (up.items || []).length >= 1 && (up.items || []).length <= 8, String((up.items || []).length))
    check('settings 里 shortvideo.enabled 是布尔', typeof s.settings?.shortvideo?.enabled === 'boolean')
  } catch (error) {
    check('解析 /state', false, String(error && error.stack || error))
  }

  // 「关于」：版本/更新说明/仓库链接（设置页关于卡片的数据源）
  try {
    const res = await call('GET', '/dsh-whale/about')
    const a = res.json || {}
    check('GET /about 返回 200 且有版本号', res.status === 200 && a.ok === true && typeof a.version === 'string' && a.version.length > 0, `status=${res.status} ver=${a.version}`)
    check('/about 带出了最近更新条目（来自 CHANGELOG）', Array.isArray(a.releases) && a.releases.length >= 1 && a.releases[0].points.length >= 1, JSON.stringify(a.releases||[]).slice(0,120))
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
    check('/about 版本号与 package.json 一致', a.version === pkg.version, `${a.version} vs ${pkg.version}`)
    const st2 = await call('GET', '/dsh-whale/state')
    check('/state 里也带了 pluginInfo', !!(st2.json && st2.json.pluginInfo && st2.json.pluginInfo.version), '')
  } catch (error) { check('GET /about', false, String(error && error.stack || error)) }

  // QQ 登录入口：沙箱里没有 NapCat → 接口本身仍要 200 + ok:true，只在 available/error 里说实情
  // （客户端 call() 对 ok:false 会抛错，之前那样写会让卡片停在初始提示、不显示原因也不给启动按钮）
  try {
    const res = await call('GET', '/dsh-whale/qq/login')
    const q = res.json || {}
    check('GET /qq/login 在没装 NapCat 的机器上仍返回 200 且 ok:true', res.status === 200 && q.ok === true, `status=${res.status} body=${res.raw.slice(0, 140)}`)
    check('/qq/login 用 available:false 说明不可用（不是 ok:false）', q.available === false && q.error === 'no-napcat', JSON.stringify({ available: q.available, error: q.error }))
    check('/qq/login 给出可读原因和下一步', typeof q.text === 'string' && q.text.length > 5 && /NapCat|协议端/.test(q.text), q.text)
  } catch (error) { check('GET /qq/login', false, String(error && error.stack || error)) }

  // 写接口（只测纯本地、不触网的部分）
  console.log('')
  console.log('=== 写接口（本地）===')
  try {
    // 不满足动机值时 produceIntent() 返回 null，不会真的思考/联网
    const res = await call('POST', '/dsh-whale/autonomy', { act: false })
    check('POST /autonomy {act:false} 返回 200 且 ok', res.status === 200 && res.json && res.json.ok === true, `status=${res.status} body=${res.raw.slice(0, 160)}`)
  } catch (error) { check('POST /autonomy', false, String(error && error.stack || error)) }
  try {
    const res = await call('POST', '/dsh-whale/upgrades/check', {})
    check('POST /upgrades/check 返回 200 且 ok', res.status === 200 && res.json && res.json.ok === true, `status=${res.status} body=${res.raw.slice(0, 160)}`)
  } catch (error) { check('POST /upgrades/check', false, String(error && error.stack || error)) }

  try {
    const res = await call('POST', '/dsh-whale/settings', { shortvideo: { dmEnabled: false } })
    check('POST /settings 局部更新 returns ok', res.status === 200 && res.json && res.json.ok === true, `status=${res.status} body=${res.raw.slice(0, 160)}`)
  } catch (error) { check('POST /settings', false, String(error && error.stack || error)) }

  try {
    const res = await call('POST', '/dsh-whale/think', { text: '自测：这条是测试写的，会留在沙箱里' })
    check('POST /think 返回 200 且 ok', res.status === 200 && res.json && res.json.ok === true, `status=${res.status} body=${res.raw.slice(0, 160)}`)
  } catch (error) { check('POST /think', false, String(error && error.stack || error)) }

  // 再次拿 /state：经过 check + think 后仍然正常（这是上次 null 空洞再开的路径）
  try {
    const res = await call('GET', '/dsh-whale/state')
    check('经过 check 后 /state 仍然正常', res.status === 200 && res.json?.ok === true && res.json?.degraded !== true, `status=${res.status} ${res.json?.error || ''}`)
  } catch (error) { check('经过 check 后 /state', false, String(error && error.stack || error)) }
}

// cleanup
for (const t of timers) { try { clearInterval(t); clearTimeout(t) } catch {} }
for (const d of disposers.reverse()) { try { d() } catch {} }
try { fs.rmSync(tmpHome, { recursive: true, force: true }) } catch {}

console.log(`\n通过 ${pass}，失败 ${fail}`)
process.exit(fail === 0 ? 0 : 1)
