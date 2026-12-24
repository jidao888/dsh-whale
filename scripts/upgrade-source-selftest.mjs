/**
 * 升级看的必须是「代码目录」，不是「数据目录」。
 *
 * 典型新用户：在 DSH 插件面板填仓库地址装上 → 插件代码在 profile/node_modules 的某处（没有 .git），
 * 数据在 $DSH_HOME/whale。旧代码拿数据目录去 git，必然报「not a git repository」。
 * 这里把插件拷进一个**没有 .git** 的临时目录（模拟这种安装），验证：
 *   - /state.pluginInfo.version 读的是拷贝自己的 package.json
 *   - 开了 pull 之后，检查更新走「版本号对比」而不是对数据目录跑 git
 *   - 远端版本更高时：behind=true，并给出人话提示「不是 git 安装，请到插件面板更新并重启」
 *   - 已是最新时：behind=false
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
let pass = 0, fail = 0
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; console.log(`  FAIL  ${label}  ${String(detail).slice(0, 300)}`) } }

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-nongit-'))
const pluginCopy = path.join(tmpHome, 'plugins', 'dsh-whale')
fs.mkdirSync(pluginCopy, { recursive: true })
for (const f of ['index.js', 'client.js', 'package.json', 'CHANGELOG.md', 'cordis.patch.yml', 'icon.svg']) {
  fs.copyFileSync(path.join(ROOT, f), path.join(pluginCopy, f))
}
for (const d of ['src', 'docs', 'locale']) fs.cpSync(path.join(ROOT, d), path.join(pluginCopy, d), { recursive: true })
check('模拟的安装目录没有 .git（插件面板装的样子）', !fs.existsSync(path.join(pluginCopy, '.git')))

process.env.DSH_HOME = tmpHome

let handler = null
const timers = []
const realSetInterval = globalThis.setInterval
const realSetTimeout = globalThis.setTimeout
const realFetch = globalThis.fetch
globalThis.setInterval = (fn, ms) => { const t = realSetInterval(fn, Math.min(ms, 120)); t.unref?.(); timers.push(t); return t }
globalThis.setTimeout = (fn, ms) => { const t = realSetTimeout(fn, Math.min(ms, 10)); t.unref?.(); timers.push(t); return t }
const disposers = []
const ctx = {
  logger: { info() {}, warn() {}, error() {}, debug() {} },
  effect(fn) { try { const d = fn(); if (typeof d === 'function') disposers.push(d) } catch {} },
  on() { return () => {} },
  tools: { register() {} },
  systemPrompt: { context() {} },
  sessionQuery: { async listSessions() { return [] }, async readSession() { return [] }, async listEvents() { return [] } },
  llm: { listProviders() { return [] }, async stream() { return '' } },
  get() { return undefined },
  agentDefaultModel: { currentSelection() { return { provider: 'x', model: 'y' } } },
  webServer: { register(spec) { handler = spec.handler; return () => {} } },
}

let mod = null
try {
  mod = await import(pathToFileURL(path.join(pluginCopy, 'index.js')).href)
  mod.apply(ctx, {})
  check('拷贝目录里 apply() 不抛错且注册 handler', typeof handler === 'function')
} catch (error) {
  check('拷贝目录里 apply() 不抛错且注册 handler', false, String(error && error.stack || error))
}

const call = async (method, url, body) => {
  const listeners = {}
  const req = { method, url, headers: {}, on(ev, fn) { (listeners[ev] ||= []).push(fn); return req }, destroy() {} }
  const res = { status: 0, body: '' }
  res.writeHead = (s) => { res.status = s }
  res.end = (c) => { res.body += c ? String(c) : '' }
  res.setHeader = () => {}
  const p = handler(req, res)
  queueMicrotask(() => {
    if (body !== undefined) for (const f of listeners.data || []) f(Buffer.from(JSON.stringify(body)))
    for (const f of listeners.end || []) f()
  })
  await Promise.race([p, new Promise((r) => realSetTimeout(r, 4000))])
  let json = null
  try { json = JSON.parse(res.body) } catch {}
  return { status: res.status, json, raw: res.body }
}

const pkg = JSON.parse(fs.readFileSync(path.join(pluginCopy, 'package.json'), 'utf8'))

console.log('')
console.log('=== /state.pluginInfo 读拷贝自己的 package.json ===')
try {
  const res = await call('GET', '/dsh-whale/state')
  check('/state 正常（非降级）', res.status === 200 && res.json?.ok === true && res.json?.degraded !== true, res.json?.error || '')
  check('pluginInfo.version 等于拷贝的版本', res.json?.pluginInfo?.version === pkg.version, `${res.json?.pluginInfo?.version} vs ${pkg.version}`)
  // 数据目录里不该有 package.json（说明没有把数据目录当代码目录）
  check('数据目录 $DSH_HOME/whale 里没有 package.json', !fs.existsSync(path.join(tmpHome, 'whale', 'package.json')))
} catch (error) { check('/state.pluginInfo', false, String(error)) }

console.log('')
console.log('=== 开 pull：没有 .git → 走版本号对比，不能对数据目录跑 git ===')
try { await call('POST', '/dsh-whale/settings', { upgrade: { pull: true, checkEveryHours: 6 } }) } catch {}

// 假 fetch：只应被用来取远端 package.json
let fetchCalls = []
let remoteVersion = '9.9.9'
globalThis.fetch = async (url, opts) => {
  const u = String(url)
  fetchCalls.push(u)
  if (u.includes('package.json') && (u.includes('jsdelivr') || u.includes('raw.githubusercontent.com'))) {
    return { ok: true, status: 200, json: async () => ({ version: remoteVersion }) }
  }
  return { ok: false, status: 404 }
}

try {
  const res = await call('POST', '/dsh-whale/upgrades/pull', {})
  const up = res.json?.upstream || {}
  check('返回 200', res.status === 200)
  check('用的是 jsDelivr 源（raw 超时时不靠它）', up.source === 'jsdelivr', String(up.source))
  check('上游对比用版本号模式（mode=version）', up.mode === 'version', JSON.stringify(up).slice(0, 160))
  check('远端 9.9.9 > 本地 → behind=true', up.behind === true, JSON.stringify(up))
  check('没有「not a git repository」这类错误', !/not a git repository|不是 git|没有 git 仓库/i.test(String(up.error || res.json?.lastPull?.error || '')), String(up.error || ''))
  check('拉取用 fetch 去取远端 package.json（不是 git）', fetchCalls.some((u) => u.includes('package.json') && u.includes('dsh-whale')), fetchCalls.join(','))
  // 有新版且点了「升级」：会去下新版本归档；这里假 fetch 只给了 package.json（归档 404）→ 应如实报「下载失败」，不谎称已升级
  check('点了升级但归档下不到 → 如实说下载失败（不谎称成功）', /下载新版本失败/.test(String(res.json?.lastPull?.note || '')) && res.json?.lastPull?.upgraded === false, String(res.json?.lastPull?.note || '').slice(0, 120))
  check('失败原因写清了（HTTP 404）', /HTTP 404/.test(String(res.json?.lastPull?.error || '')), String(res.json?.lastPull?.error || '').slice(0, 120))
} catch (error) { check('版本号模式检查', false, String(error && error.stack || error)) }

console.log('')
console.log('=== 关掉「自动拉上游新版本」：用户手动点「升级到新版本」照样升（只停后台自动） ===')
try {
  await call('POST', '/dsh-whale/settings', { upgrade: { pull: false } })
  remoteVersion = '9.9.9'
  fetchCalls = []
  const res = await call('POST', '/dsh-whale/upgrades/pull', {})
  const up = res.json?.upstream || {}
  check('pull=false 时手动点升级不被跳过（没有 skipped=pull-disabled）', res.json?.pull?.skipped !== 'pull-disabled', JSON.stringify(res.json?.pull || {}).slice(0, 160))
  check('pull=false 时手动点升级真的去查了上游（behind=true）', up.behind === true && up.remote === '9.9.9', JSON.stringify(up).slice(0, 120))
  check('手动升级区里不出现「自动拉取未开」的提示', !String(res.json?.pull?.note || '').includes('自动拉取未开'), String(res.json?.pull?.note || ''))
} catch (error) { check('pull=false 手动升级', false, String(error)) }
try { await call('POST', '/dsh-whale/settings', { upgrade: { pull: true } }) } catch {}
{
  // 后台自动那条路仍要受开关限制：定时器调用 runUpgradePull() 不带 manual；只有 /upgrades/pull 带 manual: true
  const src = fs.readFileSync(path.join(pluginCopy, 'index.js'), 'utf8')
  check('定时自动检查仍是不带 manual 的 runUpgradePull()', src.includes('await runUpgradePull()') && !src.includes('runUpgradePull({ manual: true }) } else'))
  check('只有用户手点的 /upgrades/pull 传 manual: true', /route === '\/upgrades\/pull'\) \{[\s\S]{0,200}runUpgradePull\(\{ manual: true \}\)/.test(src))
  check('manual 时不看 pull 开关：if (!manual && settings().upgrade?.pull !== true)', src.includes('if (!manual && settings().upgrade?.pull !== true)'))
}

console.log('')
console.log('=== 远端已是最新 → behind=false ===')
remoteVersion = pkg.version
fetchCalls = []
try {
  const res = await call('POST', '/dsh-whale/upgrades/pull', {})
  const up = res.json?.upstream || {}
  check('同版本 → behind=false', up.behind === false, JSON.stringify(up))
  check('lastPull 说已经是最新', /已经是最新/.test(String(res.json?.lastPull?.note || '')), String(res.json?.lastPull?.note || ''))
} catch (error) { check('同版本检查', false, String(error)) }

console.log('')
console.log('=== 远端比本地旧（CDN 缓存退回去了）→ 不算有新版；别挂一个点不掉的「发现新版本」 ===')
remoteVersion = '0.0.1'
fetchCalls = []
try {
  const res = await call('POST', '/dsh-whale/upgrades/pull', {})
  const up = res.json?.upstream || {}
  check('远端 0.0.1 < 本地 → behind=false（按版本号比，不是字符串不等）', up.behind === false, JSON.stringify(up).slice(0, 200))
  check('远端旧版时 lastPull 说已经是最新、不报下载失败', /已经是最新/.test(String(res.json?.lastPull?.note || '')) && res.json?.lastPull?.upgraded === false, String(res.json?.lastPull?.note || '').slice(0, 120))
  check('没有先去下载归档（旧版不该触发升级流程）', !fetchCalls.some((u) => u.includes('tar.gz') || u.includes('/git/trees/')))
} catch (error) { check('远端旧版检查', false, String(error)) }

console.log('')
console.log('=== 远端取不到（断网）→ 如实报错，不崩 ===')
globalThis.fetch = async () => { throw new Error('network down') }
try {
  const res = await call('POST', '/dsh-whale/upgrades/pull', {})
  check('断网时仍返回 200', res.status === 200)
  check('断网时 ok:false 并说明原因', res.json?.upstream?.ok === false && /network down|error|失败/i.test(JSON.stringify(res.json?.upstream).slice(0, 200) + String(res.json?.lastPull?.error || '') + String(res.json?.upstream?.error || '')), JSON.stringify(res.json?.upstream || {}).slice(0, 160))
  const st = await call('GET', '/dsh-whale/state')
  check('断网后 /state 仍正常', st.status === 200 && st.json?.ok === true)
} catch (error) { check('断网检查', false, String(error)) }

globalThis.fetch = realFetch
for (const t of timers) { try { clearInterval(t); clearTimeout(t) } catch {} }
for (const d of disposers.reverse()) { try { d() } catch {} }
try { fs.rmSync(tmpHome, { recursive: true, force: true }) } catch {}

console.log(`\n通过 ${pass}，失败 ${fail}`)
process.exit(fail === 0 ? 0 : 1)
