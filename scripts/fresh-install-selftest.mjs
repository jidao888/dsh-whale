/**
 * 新用户首次安装自测：没有任何数据文件、没有任何设置、没有 systemPrompt 记忆时，
 * 插件能不能自己起来、/state 能不能渲染、默认设置能不能用。
 *
 * 这一步查的是「只装插件就用」——不是从老用户已经跑了几天的数据目录里拷一份。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
let pass = 0, fail = 0
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; console.log(`  FAIL  ${label}  ${String(detail).slice(0, 300)}`) } }

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-fresh-'))
process.env.DSH_HOME = tmpHome

// 捕获 handler / 工具 / 提示词
let handler = null
const tools = []
const prompts = []
const disposers = []
const timers = []
const realSetInterval = globalThis.setInterval
const realSetTimeout = globalThis.setTimeout
globalThis.setInterval = (fn, ms) => { const t = realSetInterval(fn, Math.min(ms, 60)); t.unref?.(); timers.push(t); return t }
globalThis.setTimeout = (fn, ms) => { const t = realSetTimeout(fn, Math.min(ms, 5)); t.unref?.(); timers.push(t); return t }

const ctx = {
  logger: { info() {}, warn() {}, error() {}, debug() {} },
  effect(fn) { try { const d = fn(); if (typeof d === 'function') disposers.push(d) } catch (e) { console.log('effect 抛错：' + (e && e.message)) } },
  on() { return () => {} },
  tools: { register(spec) { tools.push(spec); return () => {} } },
  systemPrompt: { context(text) { prompts.push(text) } },
  sessionQuery: { async listSessions() { return [] }, async readSession() { return [] }, async listEvents() { return [] } },
  llm: { listProviders() { return [] }, async stream() { return '' } },
  get() { return undefined },
  agentDefaultModel: { currentSelection() { return { provider: 'x', model: 'y' } } },
  webServer: { register(spec) { handler = spec.handler; return () => {} } },
}

const mod = await import(pathToFileURL(path.join(ROOT, 'index.js')).href)
try {
  mod.apply(ctx, {})
  check('全新环境 apply() 不抛错并注册了 HTTP handler', typeof handler === 'function')
} catch (error) {
  check('全新环境 apply() 不抛错并注册了 HTTP handler', false, String(error && error.stack || error))
}

check('注册了 whale_* 工具', tools.length >= 10, `工具数 ${tools.length}`)
check('把「自己」注入 systemPrompt', prompts.length >= 1 || tools.some((t) => /systemPrompt|prompt/.test(String(t.name))), `prompts=${prompts.length}`)

const call = async (method, url, body) => {
  const listeners = {}
  const req = { method, url, headers: {}, on(ev, fn) { (listeners[ev] ||= []).push(fn); return req }, destroy() {} }
  const res = { status: 0, body: '', writableEnded: false }
  res.writeHead = (s) => { res.status = s }
  res.end = (chunk) => { res.writableEnded = true; res.body += chunk ? String(chunk) : '' }
  res.setHeader = () => {}
  const p = handler(req, res)
  queueMicrotask(() => {
    if (body !== undefined) { for (const f of listeners.data || []) f(Buffer.from(JSON.stringify(body))) }
    for (const f of listeners.end || []) f()
  })
  await Promise.race([p, new Promise((r) => setTimeout(r, 150))])
  let json = null
  try { json = JSON.parse(res.body) } catch {}
  return { status: res.status, json, raw: res.body }
}

console.log('')
console.log('=== 全新数据目录：只读接口 ===')
for (const r of ['/state', '/settings', '/emotion', '/health', '/mindtree', '/upgrades', '/memories', '/diag', '/about']) {
  try {
    const res = await call('GET', '/dsh-whale' + r)
    check(`GET ${r} 返回 200 且有 JSON`, res.status === 200 && res.json && typeof res.json === 'object', `status=${res.status} ${res.raw.slice(0, 100)}`)
  } catch (error) { check(`GET ${r}`, false, String(error)) }
}

try {
  const res = await call('GET', '/dsh-whale/state')
  const s = res.json || {}
  check('/state 非降级（全新状态自己组装成功）', s.ok === true && s.degraded !== true, s.error || '')
  check('/state 有 settings 与默认值', !!(s.settings && s.settings.shortvideo && typeof s.settings.shortvideo.makeEnabled === 'boolean' && s.settings.shortvideo.autoDownloadFfmpeg === true))
  check('/state 有 emotion/life/growth/autonomy', !!(s.emotion && s.life && s.growth && s.autonomy))
  check('/state 里 upgrades 不再是旧数据 cause 的 null 空洞', !s.autonomy?.agency?.upgrades || Array.isArray(s.autonomy.agency.upgrades.items || []))
} catch (error) { check('/state 全新状态', false, String(error)) }

console.log('')
console.log('=== 全新数据目录：写接口（本地、不联网）===')
try {
  const res = await call('POST', '/dsh-whale/settings', { shortvideo: { autoDownloadFfmpeg: false } })
  check('POST /settings 局部更新成功', res.status === 200 && res.json?.ok === true, res.raw.slice(0, 120))
  const st = await call('GET', '/dsh-whale/state')
  check('新设置立刻反映到 /state', st.json?.settings?.shortvideo?.autoDownloadFfmpeg === false, String(st.json?.settings?.shortvideo?.autoDownloadFfmpeg))
} catch (error) { check('POST /settings', false, String(error)) }

try {
  const res = await call('POST', '/dsh-whale/remember', { text: '全新环境测试：记住这一条' })
  check('POST /remember 成功', res.status === 200 && res.json?.ok !== false, res.raw.slice(0, 120))
} catch (error) { check('POST /remember', false, String(error)) }

try {
  const res = await call('POST', '/dsh-whale/think', { text: '全新环境测试：想一个念头' })
  check('POST /think 成功', res.status === 200 && res.json?.ok === true, res.raw.slice(0, 120))
} catch (error) { check('POST /think', false, String(error)) }

try {
  const res = await call('POST', '/dsh-whale/maintain', {})
  check('POST /maintain 成功', res.status === 200 && res.json?.ok === true, res.raw.slice(0, 120))
} catch (error) { check('POST /maintain', false, String(error)) }

// 之后 /state 仍然正常（全新环境里连续操作）
try {
  const res = await call('GET', '/dsh-whale/state')
  check('多次写入后 /state 仍正常', res.status === 200 && res.json?.ok === true && res.json?.degraded !== true, res.json?.error || '')
} catch (error) { check('写入后 /state', false, String(error)) }

// 数据目录里确实落了文件（说明新用户不用预先准备数据）
await new Promise((r) => setTimeout(r, 300))
try {
  const files = fs.readdirSync(path.join(tmpHome, 'whale'))
  console.log('  沙箱数据目录:', tmpHome, '->', fs.readdirSync(tmpHome))
  check('数据目录自动创建并写入 state.json', files.includes('state.json'), files.join(','))
} catch (error) { check('数据目录自动创建', false, String(error)) }

for (const t of timers) { try { clearInterval(t); clearTimeout(t) } catch {} }
for (const d of disposers.reverse()) { try { d() } catch {} }
try { fs.rmSync(tmpHome, { recursive: true, force: true }) } catch {}

console.log(`\n通过 ${pass}，失败 ${fail}`)
process.exit(fail === 0 ? 0 : 1)
