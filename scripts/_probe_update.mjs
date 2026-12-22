// 临时探针：把插件复制成「装出来的旧版本」（无 .git、version 改小），真走一次 /upgrades/pull，
// 看是不是真的比出有新版、并给出给用户看的提示。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = 'E:/DSH/whale'
const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-upd-'))
const pluginCopy = path.join(tmpHome, 'plugins', 'dsh-whale')
fs.mkdirSync(pluginCopy, { recursive: true })
for (const f of ['index.js', 'client.js', 'package.json', 'CHANGELOG.md', 'cordis.patch.yml', 'icon.svg']) fs.copyFileSync(path.join(ROOT, f), path.join(pluginCopy, f))
for (const d of ['src', 'docs', 'locale']) fs.cpSync(path.join(ROOT, d), path.join(pluginCopy, d), { recursive: true })
// 改版本号成一个旧版
const pj = path.join(pluginCopy, 'package.json')
const pkg = JSON.parse(fs.readFileSync(pj, 'utf8'))
pkg.version = '0.31.0'
fs.writeFileSync(pj, JSON.stringify(pkg, null, 2))
process.env.DSH_HOME = tmpHome
console.log('old version copy ready, .git?', fs.existsSync(path.join(pluginCopy, '.git')))

let handler = null
const timers = []
const realSetInterval = globalThis.setInterval
const realSetTimeout = globalThis.setTimeout
globalThis.setInterval = (fn, ms) => { const t = realSetInterval(fn, Math.min(ms, 120)); t.unref?.(); timers.push(t); return t }
globalThis.setTimeout = (fn, ms) => { const t = realSetTimeout(fn, Math.min(ms, 10)); t.unref?.(); timers.push(t); return t }
const disposers = []
const ctx = {
  logger: { info() {}, warn() {}, error() {}, debug() {} },
  effect(fn) { try { const d = fn(); if (typeof d === 'function') disposers.push(d) } catch {} },
  on() { return () => {} }, tools: { register() {} }, systemPrompt: { context() {} },
  sessionQuery: { async listSessions() { return [] }, async readSession() { return [] }, async listEvents() { return [] } },
  llm: { listProviders() { return [] }, async stream() { return '' } }, get() { return undefined },
  agentDefaultModel: { currentSelection() { return { provider: 'x', model: 'y' } } },
  webServer: { register(spec) { handler = spec.handler; return () => {} } },
}
const mod = await import(pathToFileURL(path.join(pluginCopy, 'index.js')).href)
mod.apply(ctx, {})
const call = async (method, url, body) => {
  const listeners = {}
  const req = { method, url, headers: {}, on(ev, fn) { (listeners[ev] ||= []).push(fn); return req }, destroy() {} }
  const res = { status: 0, body: '' }
  res.writeHead = (s) => { res.status = s }; res.end = (c) => { res.body += c ? String(c) : '' }; res.setHeader = () => {}
  const p = handler(req, res)
  queueMicrotask(() => { if (body !== undefined) for (const f of listeners.data || []) f(Buffer.from(JSON.stringify(body))); for (const f of listeners.end || []) f() })
  await Promise.race([p, new Promise((r) => realSetTimeout(r, 15000))])
  let json = null; try { json = JSON.parse(res.body) } catch {}
  return { status: res.status, json }
}
await call('POST', '/dsh-whale/settings', { upgrade: { pull: true } })
const t0 = Date.now()
const res = await call('POST', '/dsh-whale/upgrades/pull', {})
console.log('pull ms:', Date.now() - t0, 'status', res.status)
console.log('upstream:', JSON.stringify(res.json?.upstream))
console.log('lastPull:', JSON.stringify(res.json?.lastPull))
const st = await call('GET', '/dsh-whale/state')
const up = st.json?.autonomy?.agency?.upgrades || {}
console.log('state sees: local', up.upstream?.local, 'remote', up.upstream?.remote, 'behind', up.upstream?.behind, 'source', up.upstream?.source)
console.log('banner conditions (render): behind===true ->', up.upstream?.behind === true)
for (const t of timers) { try { clearInterval(t); clearTimeout(t) } catch {} }
for (const d of disposers.reverse()) { try { d() } catch {} }
try { fs.rmSync(tmpHome, { recursive: true, force: true }) } catch {}
process.exit(0)
