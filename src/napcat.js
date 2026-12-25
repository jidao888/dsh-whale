/**
 * QQ 登录入口：在插件设置页里直接出二维码。
 *
 * QQ 走 OneBot 11，协议端是 NapCat。NapCat 自己有一个管理网页（默认 127.0.0.1:6099）。
 * 以前插件只会在「打开网页版」里返回 OneBot 的 HTTP 地址（那是发消息的接口，不是登录页），
 * 所以用户点了没反应、还得自己找 6099 的入口和登录 token —— 这里把这件事收进插件：
 *   - 读 NapCat 的 webui.json 拿到登录 token（sha256(token + '.napcat') 换 Bearer 凭证）
 *   - 调 NapCat 的 Q 登录接口拿二维码链接，再自己画成 SVG（不依赖外部图片服务）
 *   - 轮询 CheckLoginStatus：等扫码、已扫码待确认、已登录、过期、失败
 *   - 没装/没起 NapCat 时如实说清，并能在本机找到 NapCat 时把它拉起来
 *
 * 只在本机回环（127.0.0.1）上调用，不把任何凭证发给外部。
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const WEBUI_PORT = 6099

const isNapCatRoot = (dir) => {
  try { return Boolean(dir) && fs.existsSync(path.join(dir, 'node', 'index.js')) } catch { return false }
}

/**
 * 在候选目录里找 NapCat 安装位置（有 node/index.js 才算）。
 *
 * 以前只认 DSH 数据目录旁的 `napcat/`。但用户照官方说明跑 Windows 一键包，
 * 解压出来的是 `NapCat.XXXX.Shell/`，通常落在桌面/下载/文档——插件找不到，
 * 又没人会去手填目录。所以再把家目录里常见位置扫一层（只看名字像 NapCat 的子目录，不递归）。
 */
export function findNapCatDir({ configured = '', home = '', dataDir = '', env = process.env, profile = os.homedir() } = {}) {
  const candidates = []
  if (configured) candidates.push(String(configured))
  if (env?.DSH_WHALE_NAPCAT) candidates.push(String(env.DSH_WHALE_NAPCAT))
  if (home) candidates.push(path.join(home, 'napcat'))
  if (dataDir) candidates.push(path.join(path.dirname(dataDir), 'napcat'), path.join(dataDir, 'napcat'))
  for (const dir of candidates) if (isNapCatRoot(dir)) return dir

  const scanRoots = []
  if (home) scanRoots.push(String(home))
  if (profile) {
    for (const sub of ['', 'Desktop', 'Downloads', 'Documents']) scanRoots.push(path.join(String(profile), sub))
  }
  for (const root of scanRoots) {
    try {
      const found = fs.readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && /^napcat(\.|-|_|$)/i.test(entry.name))
        .map((entry) => path.join(root, entry.name))
        .find((dir) => isNapCatRoot(dir))
      if (found) return found
    } catch {}
  }
  return ''
}

/** 读 NapCat WebUI 的 token 和端口；读不到返回 null。 */
export function readWebUiConfig(napcatDir) {
  if (!napcatDir) return null
  const file = path.join(napcatDir, 'node', 'napcat', 'config', 'webui.json')
  try {
    const cfg = JSON.parse(fs.readFileSync(file, 'utf8'))
    return {
      host: '127.0.0.1',
      port: Number(cfg.port) || WEBUI_PORT,
      token: String(cfg.token ?? ''),
      disableWebUI: cfg.disableWebUI === true,
    }
  } catch { return null }
}

const json = async (res) => { try { return await res.json() } catch { return null } }

/** 用 token 换 WebUI 的登录凭证（NapCat 的规则：sha256(token + '.napcat')）。 */
export async function napcatAuth({ port = WEBUI_PORT, token = '', fetchImpl = fetch } = {}) {
  if (!token) return { ok: false, error: 'NapCat WebUI 没设 token，读不到登录凭证' }
  const hash = crypto.createHash('sha256').update(token + '.napcat').digest('hex')
  try {
    const res = await fetchImpl(`http://127.0.0.1:${port}/api/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hash }),
      signal: AbortSignal.timeout(5000),
    })
    const body = await json(res)
    const credential = body?.data?.Credential
    if (!credential) return { ok: false, error: String(body?.message || 'NapCat 拒绝了登录') }
    return { ok: true, credential }
  } catch (error) {
    return { ok: false, error: `连不上 NapCat 管理页（127.0.0.1:${port}）：${String(error?.message || error)}` }
  }
}

/** 调 NapCat 的 QQ 登录接口。action 是 GetQQLoginQrcode / CheckLoginStatus / RefreshQRcode。 */
export async function napcatAction({ port = WEBUI_PORT, credential = '', action, fetchImpl = fetch } = {}) {
  try {
    const res = await fetchImpl(`http://127.0.0.1:${port}/api/QQLogin/${action}`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${credential}` }, body: '{}',
      signal: AbortSignal.timeout(6000),
    })
    const body = await json(res)
    if (!body || body.code !== 0) return { ok: false, error: String(body?.message || `HTTP ${res.status}`) }
    return { ok: true, data: body.data ?? {} }
  } catch (error) {
    return { ok: false, error: String(error?.message || error) }
  }
}

/** 把二维码链接画成 SVG（白底黑块，深色主题下也能扫）。 */
export function qrSvg(text, { size = 200, margin = 3 } = {}) {
  try {
    const require = createRequire(import.meta.url)
    const QR = require('./qrcode/core/qrcode.js')
    const q = QR.create(String(text), { errorCorrectionLevel: 'M' })
    const n = q.modules.size
    const data = q.modules.data
    const total = n + margin * 2
    let d = ''
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (data[r * n + c]) d += `M${c + margin} ${r + margin}h1v1h-1z`
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${d}" fill="#000000"/></svg>`
  } catch { return '' }
}

/** 把 loginPhase 翻译成人话（给设置页用）。 */
export function loginPhaseText(phase) {
  switch (String(phase || '')) {
    case 'waiting_qrcode': return '请用手机 QQ 扫这个二维码'
    case 'qrcode_scanned': return '已扫码，请在手机上点「确认登录」'
    case 'qrcode_expired': return '二维码过期了，点「刷新二维码」再扫'
    case 'ready': return '已登录'
    case 'reconnecting': return 'NapCat 正在重连，稍等'
    default: return phase ? `登录状态：${phase}` : ''
  }
}

/**
 * 读一次 QQ 登录态：{ ok, loggedIn, phase, text, qrUrl, qrSvg, error }
 * 登录成功后 OneBot 的 HTTP/WS 端会由 NapCat 自己拉起来。
 */
export async function readQqLogin({ napcatDir = '', settings = {}, fetchImpl = fetch, autoStart = true, log = () => {} } = {}) {
  const dir = napcatDir || findNapCatDir({ configured: settings?.chat?.napcatDir || '', home: process.env.DSH_HOME || '', dataDir: path.join(process.env.DSH_HOME || '', 'whale') })
  if (!dir) return { ok: false, loggedIn: false, phase: '', text: '本机没找到 NapCat（QQ 协议端）。设置里填「NapCat 目录」或重新安装协议端。', qrUrl: '', qrSvg: '', error: 'no-napcat' }
  // 路径根本不存在 → 当没装（可能填的就是个空路径）；目录在、但里面没有 node/index.js → 填错了/包没解压完
  if (!fs.existsSync(dir)) return { ok: false, loggedIn: false, phase: '', text: `没找到 NapCat 目录（${dir}）。设置里「NapCat（QQ 协议端）目录」留空会自动找。`, qrUrl: '', qrSvg: '', error: 'no-napcat', napcatDir: dir }
  if (!isNapCatRoot(dir)) return { ok: false, loggedIn: false, phase: '', text: `NapCat 目录不对（${dir} 里没有 node/index.js）。设置里「NapCat（QQ 协议端）目录」留空会自动找。`, qrUrl: '', qrSvg: '', error: 'bad-napcat', napcatDir: dir }
  const cfg = readWebUiConfig(dir)
  if (!cfg) return { ok: false, loggedIn: false, phase: '', text: 'NapCat 的 webui.json 读不到（还没跑过？）', qrUrl: '', qrSvg: '', error: 'no-webui-config', napcatDir: dir }
  if (cfg.disableWebUI) return { ok: false, loggedIn: false, phase: '', text: 'NapCat 的管理页被关了（webui.json 里 disableWebUI=true）', qrUrl: '', qrSvg: '', error: 'webui-disabled', napcatDir: dir }

  let auth = await napcatAuth({ port: cfg.port, token: cfg.token, fetchImpl })
  if (!auth.ok) {
    // 没在跑 → 拉起来再等一会儿
    if (autoStart) {
      const started = startNapCat(dir, settings)
      if (started.ok) {
        for (let i = 0; i < 30; i++) {
          await new Promise((r) => setTimeout(r, 1000))
          auth = await napcatAuth({ port: cfg.port, token: cfg.token, fetchImpl })
          if (auth.ok) break
        }
      }
    }
    if (!auth.ok) return { ok: false, loggedIn: false, phase: '', text: `${auth.error}。点「启动 QQ」让它跑起来。`, qrUrl: '', qrSvg: '', error: 'napcat-down', napcatDir: dir }
  }

  const st = await napcatAction({ port: cfg.port, credential: auth.credential, action: 'CheckLoginStatus', fetchImpl })
  if (!st.ok) return { ok: false, loggedIn: false, phase: '', text: `NapCat 状态读不到：${st.error}`, qrUrl: '', qrSvg: '', error: 'status-failed', napcatDir: dir }
  const d = st.data || {}
  let phase = String(d.loginPhase || (d.isLogin ? 'ready' : 'waiting_qrcode'))
  let qrUrl = String(d.qrcodeurl || '')
  if (!d.isLogin && !qrUrl) {
    const q = await napcatAction({ port: cfg.port, credential: auth.credential, action: 'GetQQLoginQrcode', fetchImpl })
    if (q.ok) qrUrl = String(q.data.qrcode || q.data.qrcodeurl || '')
  }
  if (d.isLogin) { phase = 'ready'; qrUrl = '' }
  log(`whale: qq login phase=${phase} loggedIn=${!!d.isLogin}`)
  return {
    ok: true,
    loggedIn: d.isLogin === true,
    phase,
    text: d.loginError ? `登录出错：${d.loginError}` : loginPhaseText(phase),
    qrUrl,
    qrSvg: qrUrl ? qrSvg(qrUrl) : '',
    loginError: String(d.loginError || ''),
    napcatDir: dir,
    port: cfg.port,
  }
}

/** 刷新二维码（NapCat 的 RefreshQRcode）。 */
export async function refreshQqCode({ napcatDir = '', fetchImpl = fetch } = {}) {
  const dir = napcatDir || findNapCatDir({ home: process.env.DSH_HOME || '', dataDir: path.join(process.env.DSH_HOME || '', 'whale') })
  const cfg = readWebUiConfig(dir)
  if (!cfg) return { ok: false, error: '找不到 NapCat 配置' }
  const auth = await napcatAuth({ port: cfg.port, token: cfg.token, fetchImpl })
  if (!auth.ok) return { ok: false, error: auth.error }
  const r = await napcatAction({ port: cfg.port, credential: auth.credential, action: 'RefreshQRcode', fetchImpl })
  if (!r.ok) return { ok: false, error: r.error }
  const qrUrl = String(r.data.qrcodeurl || r.data.qrcode || '')
  return { ok: true, qrUrl, qrSvg: qrUrl ? qrSvg(qrUrl) : '', napcatDir: dir }
}

/**
 * 拉起 NapCat 时要登录的是**机器人自己的 QQ**，不是主人 QQ。
 *
 * 以前这里写的是 `settings.chat.onebot.ownerId`——真机 12-24 夜里 NapCat 被以 `-q 255295226`
 * 拉起来（那是主人的号），协议端一直停在二维码等扫码、3000 端口不监听，
 * 阿栖 20:44 想说的话就「连不上 OneBot」没送到。账号要按这个顺序认：
 *   1. 设置里填的 chat.napcatQQ（机器人号）
 *   2. NapCat 配置目录里已经存在的 `napcat_<QQ>.json`（哪台登录过就是哪台，取最近改的）
 *   3. webui.json 的 autoLoginAccount
 *   4. 都认不出 → 不传 -q，让 NapCat 直接出二维码，由用户扫
 */
export function guessNapCatQQ(napcatDir, settings = {}) {
  const explicit = String(settings?.chat?.napcatQQ ?? '').replace(/\D/g, '')
  if (explicit) return explicit
  const cfgDir = path.join(String(napcatDir || ''), 'node', 'napcat', 'config')
  try {
    const found = fs.readdirSync(cfgDir).map((name) => {
      const m = /^napcat_(\d{5,15})\.json$/.exec(name)
      if (!m) return null
      try { return { qq: m[1], at: fs.statSync(path.join(cfgDir, name)).mtimeMs } } catch { return null }
    }).filter(Boolean)
    if (found.length > 0) return found.sort((a, b) => b.at - a.at)[0].qq
  } catch {}
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(cfgDir, 'webui.json'), 'utf8'))
    const q = String(cfg?.autoLoginAccount ?? '').replace(/\D/g, '')
    if (q) return q
  } catch {}
  return ''
}

/** 拉起 NapCat（已有进程就不动）。登的是机器人 QQ（见 guessNapCatQQ），不是主人 QQ。 */
let _lastStartAt = 0
const AUTO_START_GAP_MS = 20000

/**
 * 找跑 NapCat 用的 Node：先看 NapCat 目录自带的（OneKey 包里有 node.exe），
 * 再看 PATH 里的。以前找不到就直接用 process.execPath —— 在宿主里它是 DSH 自己的
 * Electron 可执行文件，拿它去跑 node/index.js 等于再开一个 DSH，起出来的不是 QQ。
 * 找不到就老实说，不拿别的程序凑数。
 */
export function findNodeRuntime(nodeDir, env = process.env) {
  for (const name of ['node.exe', 'node']) {
    const p = nodeDir ? path.join(nodeDir, name) : ''
    try { if (p && fs.existsSync(p)) return p } catch {}
  }
  const raw = String(env?.PATH ?? env?.Path ?? '')
  for (const part of raw.split(path.delimiter)) {
    const dir = part.trim().replace(/^"|"$/g, '')
    if (!dir) continue
    const names = process.platform === 'win32' ? ['node.exe'] : ['node']
    for (const name of names) {
      const p = path.join(dir, name)
      try { if (fs.existsSync(p)) return p } catch {}
    }
  }
  return ''
}

export function startNapCat(napcatDir, settings = {}, { force = false, env = process.env } = {}) {
  if (!napcatDir) return { ok: false, error: '没找到 NapCat 目录' }
  // 目录填错（常见：填了上一级或 onekey 引导包）时别去 spawn 一个不存在的 node.exe：
  // spawn 的 ENOENT 是异步 error 事件，没监听会把 DSH 宿主带崩。先验证再起。
  const nodeDir = path.join(napcatDir, 'node')
  if (!fs.existsSync(path.join(nodeDir, 'index.js'))) {
    return { ok: false, error: `NapCat 目录不对（${napcatDir} 里没有 node/index.js）。把「NapCat（QQ 协议端）目录」填成装好的 NapCat.XXXX.Shell 文件夹，或留空让插件自己找。` }
  }
  const exe = findNodeRuntime(nodeDir, env)
  if (!exe) {
    return { ok: false, error: '这台电脑上找不到能跑 NapCat 的 Node.js（NapCat 目录里没有 node.exe，PATH 里也没有）。OneKey 包自带 node.exe，换它、或先装 Node.js 再来点。' }
  }
  // 轮询/重复点击时别一秒拉起一个：同一台机器 20 秒内只拉一次
  if (!force && Date.now() - _lastStartAt < AUTO_START_GAP_MS) return { ok: false, error: '刚启动过，稍等几秒' }
  _lastStartAt = Date.now()
  const qq = guessNapCatQQ(napcatDir, settings)
  try {
    const args = [path.join(nodeDir, 'index.js')]
    if (qq) args.push('-q', qq)
    const child = spawn(exe, args, { cwd: nodeDir, detached: true, stdio: 'ignore', windowsHide: true })
    // 起不来（exe 被杀软拦了、缺 dll…）是异步 error 事件；接住，别让它变成未捕获异常。
    child.on('error', () => { _lastStartAt = 0 })
    child.unref()
    return { ok: true, pid: child.pid, qq }
  } catch (error) {
    return { ok: false, error: `拉起 NapCat 失败：${String(error?.message || error)}` }
  }
}

export { WEBUI_PORT, os }
