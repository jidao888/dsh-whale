/**
 * 浏览器驱动层：直接通过 Chrome DevTools Protocol 控制真实 Chrome。
 *
 * 为什么不用 Playwright/Puppeteer：
 * - 这台机器没装，也不该为插件拉一个 200MB 依赖
 * - CDP 是 Chrome 原生协议，WebSocket + JSON，零依赖
 * - 用真实用户配置目录登录过的 Chrome，天然带着登录态
 *
 * 这个文件只做「通道」的事：起浏览器、连上、发命令、收事件。
 * 平台语义（抖音怎么刷、B站怎么评）在 shortvideo.js 里。
 */

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

/** 调用一次就抛错的错误类型，带上 CDP 的原始错误体便于排查。 */
export class CdpError extends Error {
  constructor(message, detail) {
    super(message)
    this.name = 'CdpError'
    this.detail = detail
  }
}

/** 极简 WebSocket 客户端：只需要 text frame，够 CDP 用。 */
class MiniSocket {
  constructor(url) {
    this.url = url
    this.socket = null
    this.nextId = 1
    this.pending = new Map()
    this.listeners = new Map()
    this.closed = false
  }

  connect(timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      let settled = false
      const done = (error) => {
        if (settled) return
        settled = true
        if (error) reject(error)
        else resolve(this)
      }
      let WebSocketImpl = globalThis.WebSocket
      if (typeof WebSocketImpl !== 'function') {
        done(new Error('当前 Node 运行时没有全局 WebSocket，无法连接 CDP'))
        return
      }
      let socket
      try {
        socket = new WebSocketImpl(this.url)
      } catch (error) {
        done(error)
        return
      }
      this.socket = socket
      const timer = setTimeout(() => done(new CdpError('连接 CDP 超时')), timeoutMs)
      socket.addEventListener('open', () => {
        clearTimeout(timer)
        done(null)
      })
      socket.addEventListener('error', (event) => {
        clearTimeout(timer)
        done(new CdpError('CDP WebSocket 出错', event?.message ?? String(event)))
      })
      socket.addEventListener('close', () => {
        this.closed = true
        for (const [, item] of this.pending) item.reject(new CdpError('CDP 连接已关闭'))
        this.pending.clear()
      })
      socket.addEventListener('message', (event) => {
        this.#onMessage(event.data)
      })
    })
  }

  #onMessage(data) {
    let payload
    try {
      payload = JSON.parse(typeof data === 'string' ? data : String(data))
    } catch {
      return
    }
    if (payload.id !== undefined) {
      const item = this.pending.get(payload.id)
      if (!item) return
      this.pending.delete(payload.id)
      if (payload.error) item.reject(new CdpError(`CDP ${item.method} 失败: ${payload.error.message}`, payload.error))
      else item.resolve(payload.result ?? {})
      return
    }
    const handlers = this.listeners.get(payload.method)
    if (!handlers) return
    for (const handler of handlers) {
      try { handler(payload.params ?? {}) } catch {}
    }
  }

  on(method, handler) {
    let set = this.listeners.get(method)
    if (!set) { set = new Set(); this.listeners.set(method, set) }
    set.add(handler)
    return () => set.delete(handler)
  }

  send(method, params = {}, timeoutMs = 30000) {
    if (this.closed || !this.socket || this.socket.readyState !== 1) {
      return Promise.reject(new CdpError('CDP 连接未就绪'))
    }
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new CdpError(`CDP ${method} 超时 ${timeoutMs}ms`))
      }, timeoutMs)
      this.pending.set(id, {
        method,
        resolve: (value) => { clearTimeout(timer); resolve(value) },
        reject: (error) => { clearTimeout(timer); reject(error) },
      })
      try {
        this.socket.send(JSON.stringify({ id, method, params }))
      } catch (error) {
        clearTimeout(timer)
        this.pending.delete(id)
        reject(error)
      }
    })
  }

  close() {
    this.closed = true
    try { this.socket?.close() } catch {}
  }
}

/** 在两个值里找一个能连上的 CDP HTTP 端点。 */
async function probeEndpoint(port, timeoutMs = 1500) {
  const url = `http://127.0.0.1:${port}/json/version`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) return null
    const body = await response.json()
    if (!body || typeof body.webSocketDebuggerUrl !== 'string') return null
    return body
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** 找空闲端口：从起点往上试，避免和用户自己的 9222 撞车。 */
async function pickPort(preferred) {
  for (let offset = 0; offset < 20; offset++) {
    const port = preferred + offset
    const busy = await probeEndpoint(port, 400)
    if (busy) return { port, existing: busy }
    if (!(await isPortFree(port))) continue
    return { port, existing: null }
  }
  throw new CdpError('找不到可用的调试端口')
}

/** 端口探测：能连上就说明被占用。 */
function isPortFree(port) {
  return fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(300) })
    .then(() => false)
    .catch(() => true)
}

/**
 * 一个受管的浏览器实例。
 *
 * 生命周期策略：只起一次，插件跑多久它就在多久。用户手动关掉 Chrome 后
 * 下一次调用会自己重新拉起。不采用「用完就关」——那样每次都丢登录态。
 */
export class BrowserBridge {
  constructor({ log, chromePath, profileDir, port = 9223 } = {}) {
    this.log = log ?? (() => {})
    this.chromePath = chromePath ?? this.#findChrome()
    this.profileDir = profileDir
    this.preferredPort = port
    this.port = null
    this.process = null
    this.browserSocket = null
    this.pages = new Map()
    this.starting = null
    this.launchCount = 0
  }

  /**
   * 找本机浏览器。
   *
   * 电脑和服务器都要能跑，所以不能只认 Windows 路径：
   *   - Windows：Chrome / Edge 的安装目录 + LOCALAPPDATA
   *   - Linux：常见发行版路径 + PATH 里的可执行名（无头服务器上常是 chromium）
   *   - macOS：.app 里的可执行文件
   * 都找不到就返回 null，由调用方如实报错，不猜。
   */
  #findChrome() {
    const fromEnv = String(process.env.DSH_WHALE_CHROME ?? '').trim()
    if (fromEnv && fs.existsSync(fromEnv)) return fromEnv

    const candidates = []
    if (process.platform === 'win32') {
      candidates.push(
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
        path.join(process.env.LOCALAPPDATA ?? '', 'Google/Chrome/Application/chrome.exe'),
        'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
      )
    } else if (process.platform === 'darwin') {
      candidates.push(
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        '/Applications/Chromium.app/Contents/MacOS/Chromium',
      )
    } else {
      candidates.push(
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/snap/bin/chromium',
        '/usr/bin/microsoft-edge',
      )
    }
    for (const candidate of candidates) {
      try { if (candidate && fs.existsSync(candidate)) return candidate } catch {}
    }

    // 最后在 PATH 里找一遍：服务器上未必装在标准位置
    const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome', 'microsoft-edge']
    for (const dir of String(process.env.PATH ?? '').split(path.delimiter)) {
      if (!dir) continue
      for (const name of names) {
        const full = path.join(dir, process.platform === 'win32' ? `${name}.exe` : name)
        try { if (fs.existsSync(full)) return full } catch {}
      }
    }
    return null
  }

  /** 浏览器是否还能用。只探端口，不去动进程。 */
  async alive() {
    if (!this.port) return false
    const found = await probeEndpoint(this.port, 800)
    return Boolean(found)
  }

  /** 确保有一个可连的浏览器。多次并发调用共享同一次启动。 */
  async ensure() {
    if (await this.alive()) return this.port
    if (this.starting) return this.starting
    this.starting = this.#launch().finally(() => { this.starting = null })
    return this.starting
  }

  async #launch() {
    if (!this.chromePath) throw new CdpError('找不到 Chrome 或 Edge，无法启动浏览器')
    if (!this.profileDir) throw new CdpError('浏览器配置目录未设置')
    fs.mkdirSync(this.profileDir, { recursive: true })
    const picked = await pickPort(this.preferredPort)
    this.port = picked.port
    // 端口上已经有浏览器（用户自己开的调试实例）：直接接管，不重启。
    if (picked.existing) {
      this.log(`复用已在 ${picked.port} 上的浏览器`)
      return this.port
    }
    const args = [
      `--remote-debugging-port=${picked.port}`,
      `--user-data-dir=${this.profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      // 去掉 navigator.webdriver，减少被站点识别成自动化的概率。
      '--disable-blink-features=AutomationControlled',
      '--window-size=1280,900',
      'about:blank',
    ]
    this.log(`启动浏览器: ${this.chromePath} (端口 ${picked.port})`)
    this.process = spawn(this.chromePath, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    })
    this.process.unref?.()
    this.launchCount += 1
    // 等端口起来，最多 20 秒。冷启动有时挺慢。
    const deadline = Date.now() + 20000
    while (Date.now() < deadline) {
      await sleep(400)
      const found = await probeEndpoint(picked.port, 800)
      if (found) {
        this.log(`浏览器就绪: ${found.Browser ?? 'unknown'}`)
        return this.port
      }
    }
    throw new CdpError(`浏览器启动后 20 秒内没有开放调试端口 ${picked.port}`)
  }

  /** 连到浏览器级 socket（用于 Target 管理）。 */
  async #browser() {
    const port = await this.ensure()
    if (this.browserSocket && !this.browserSocket.closed) return this.browserSocket
    const found = await probeEndpoint(port, 3000)
    if (!found) throw new CdpError(`端口 ${port} 上没有可用的 CDP 端点`)
    const socket = new MiniSocket(found.webSocketDebuggerUrl)
    await socket.connect()
    this.browserSocket = socket
    return socket
  }

  /** 列出所有页面标签。 */
  async listTargets() {
    const port = await this.ensure()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 5000)
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: controller.signal })
      if (!response.ok) return []
      const rows = await response.json()
      return Array.isArray(rows) ? rows.filter((row) => row.type === 'page') : []
    } catch {
      return []
    } finally {
      clearTimeout(timer)
    }
  }

  /**
   * 打开（或复用）一个标签页，返回连到该页的 Page 对象。
   * @param {string} url 目标地址
   * @param {string} [reuseKey] 复用标记：同 key 的页面会被复用而不是新开
   */
  async open(url, reuseKey) {
    const key = reuseKey ?? url
    const cached = this.pages.get(key)
    if (cached && !cached.socket.closed) {
      try {
        await cached.goto(url)
        return cached
      } catch {
        this.pages.delete(key)
      }
    }
    const targets = await this.listTargets()
    const match = targets.find((row) => row.url && row.url.startsWith(originOf(url)))
    let page
    if (match) {
      page = new Page(this, match.webSocketDebuggerUrl, match.id)
    } else {
      page = await this.#createPage(url)
    }
    await page.attach()
    if (!match) await page.goto(url)
    this.pages.set(key, page)
    return page
  }

  async #createPage(url) {
    const browser = await this.#browser()
    let created
    try {
      created = await browser.send('Target.createTarget', { url: 'about:blank' })
    } catch (error) {
      throw new CdpError('创建标签页失败', error?.message)
    }
    const targetId = created.targetId
    const deadline = Date.now() + 8000
    while (Date.now() < deadline) {
      const targets = await this.listTargets()
      const found = targets.find((row) => row.id === targetId)
      if (found?.webSocketDebuggerUrl) {
        return new Page(this, found.webSocketDebuggerUrl, targetId)
      }
      await sleep(200)
    }
    throw new CdpError('新标签页没有在 8 秒内暴露调试地址')
  }

  /** 关掉整个浏览器（插件卸载时用；平时不要调）。 */
  async shutdown() {
    for (const [, page] of this.pages) page.close()
    this.pages.clear()
    this.browserSocket?.close()
    this.browserSocket = null
    if (this.process) {
      try { process.kill(-this.process.pid) } catch {
        try { this.process.kill() } catch {}
      }
      this.process = null
    }
    this.port = null
  }

  status() {
    return {
      chromePath: this.chromePath,
      profileDir: this.profileDir,
      port: this.port,
      alive: Boolean(this.port),
      launches: this.launchCount,
      openPages: this.pages.size,
    }
  }
}

/** 取 URL 的 origin，用来判断「这个标签是不是同一个站点」。 */
function originOf(url) {
  try { return new URL(url).origin } catch { return url }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 一个页面。把常用的 CDP 动作包成直白的方法：
 * goto / eval / click / type / text / waitFor。
 *
 * 所有方法都对「页面还在不在」保持警惕——用户随时可能手动关掉标签。
 */
export class Page {
  constructor(bridge, wsUrl, targetId) {
    this.bridge = bridge
    this.wsUrl = wsUrl
    this.targetId = targetId
    this.socket = new MiniSocket(wsUrl)
    this.attached = false
    this.loadWaiters = []
  }

  async attach() {
    if (this.attached) return this
    await this.socket.connect()
    this.socket.on('Page.loadEventFired', () => {
      const waiters = this.loadWaiters
      this.loadWaiters = []
      for (const resolve of waiters) resolve(true)
    })
    try {
      await this.socket.send('Page.enable')
      await this.socket.send('Runtime.enable')
    } catch (error) {
      throw new CdpError('启用 Page/Runtime 域失败', error?.message)
    }
    this.attached = true
    return this
  }

  /** 导航并等 load 事件；超时也返回，不抛——很多站点永远等不到完整 load。 */
  async goto(url, timeoutMs = 30000) {
    await this.attach()
    const loaded = new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), timeoutMs)
      this.loadWaiters.push(() => { clearTimeout(timer); resolve(true) })
    })
    try {
      await this.socket.send('Page.navigate', { url })
    } catch (error) {
      throw new CdpError(`导航失败: ${url}`, error?.message)
    }
    await loaded
    return this
  }

  /** 在页面里跑一段表达式，返回它的值。 */
  async eval(expression, { awaitPromise = true, timeoutMs = 20000 } = {}) {
    await this.attach()
    const result = await this.socket.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise,
      userGesture: true,
    }, timeoutMs)
    if (result.exceptionDetails) {
      const text = result.exceptionDetails.text
        ?? result.exceptionDetails.exception?.description
        ?? '页面脚本抛出异常'
      throw new CdpError(`页面脚本出错: ${text}`)
    }
    return result.result?.value
  }

  /**
   * 发一条原始 CDP 命令。
   *
   * 为什么需要：判断登录态最可靠的证据是登录 Cookie（sessionid/sid_tt…），
   * 但它们通常是 httpOnly —— `document.cookie` 读不到，只能走 Network.getCookies。
   * 之前只靠 DOM 选择器，抖音头像其实是 `<span class="semi-avatar">`，
   * 而选择器写的是 `img[class*="avatar"]` → 明明登录着却判成未登录。
   */
  async cdp(method, params = {}, timeoutMs = 15000) {
    await this.attach()
    return this.socket.send(method, params, timeoutMs)
  }

  /** 轮询一段表达式直到它为真，返回那个值。 */
  async waitFor(expression, { timeoutMs = 15000, intervalMs = 300 } = {}) {
    const deadline = Date.now() + timeoutMs
    let last
    while (Date.now() < deadline) {
      try { last = await this.eval(expression) } catch { last = undefined }
      if (last) return last
      await sleep(intervalMs)
    }
    return undefined
  }

  /** 点击一个选择器指向的元素。找不到就抛，不静默失败。 */
  async click(selector, { timeoutMs = 10000 } = {}) {
    const clicked = await this.waitFor(
      `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.scrollIntoView({block:'center'}); el.click(); return true })()`,
      { timeoutMs, intervalMs: 250 },
    )
    if (!clicked) throw new CdpError(`找不到可点击的元素: ${selector}`)
  }

  /** 往输入框里打字：先聚焦、清空，再逐字输入（部分站点要求真实按键序列）。 */
  async type(selector, text, { timeoutMs = 10000 } = {}) {
    const ready = await this.waitFor(
      `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.focus(); return true })()`,
      { timeoutMs, intervalMs: 250 },
    )
    if (!ready) throw new CdpError(`找不到输入框: ${selector}`)
    for (const char of String(text)) {
      await this.socket.send('Input.dispatchKeyEvent', { type: 'char', text: char })
      await sleep(30)
    }
  }

  /** 取元素的文本，找不到返回空串（不抛，便于「有就读」的场景）。 */
  async text(selector) {
    return this.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? (el.innerText || el.textContent || '') : '' })()`)
  }

  /** 批量取一组元素的文本。 */
  async texts(selector, limit = 40) {
    const value = await this.eval(
      `(() => Array.from(document.querySelectorAll(${JSON.stringify(selector)})).slice(0, ${Number(limit)}).map(el => (el.innerText || el.textContent || '').trim()).filter(Boolean))()`,
    )
    return Array.isArray(value) ? value : []
  }

  /** 当前地址。 */
  async url() {
    return this.eval('location.href').catch(() => null)
  }

  /** 截图（PNG base64）。用于人工核对，不做图像识别。 */
  async screenshot() {
    await this.attach()
    const result = await this.socket.send('Page.captureScreenshot', { format: 'png' })
    return result.data
  }

  /** 滚轮滚动：deltaY 为正是往下。 */
  async scroll(deltaY, { smooth = true, settleMs = 900 } = {}) {
    // 实测 2026-12-18：抖音推荐流整页不可滚（scrollHeight == innerHeight），
    // 内容在一个 overflow-y:auto 的 DIV 里。只做 window.scrollBy 的话，
    // 「刷」永远停在同一视频（seen 里 3 次同一个标题）。所以：页面不可滚时
    // 退而找视口内面积最大的可滚动容器，滚它。
    await this.eval(
      `(() => {
         const delta = ${Number(deltaY)};
         const behavior = ${smooth ? "'smooth'" : "'auto'"};
         const pageScrollable = document.documentElement.scrollHeight > window.innerHeight + 20;
         if (pageScrollable) { window.scrollBy({ top: delta, behavior }); return 'window'; }
         const candidates = [...document.querySelectorAll('div, main, section, ul')].filter((el) => {
           const style = getComputedStyle(el);
           return /auto|scroll/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 50;
         });
         let best = null;
         let bestArea = 0;
         for (const el of candidates) {
           const rect = el.getBoundingClientRect();
           const area = Math.max(0, rect.width) * Math.max(0, rect.height);
           if (area > bestArea) { bestArea = area; best = el; }
         }
         if (best) { best.scrollBy({ top: delta, behavior }); return 'container'; }
         return 'none';
       })()`,
    )
    await sleep(settleMs)
  }

  close() {
    try { this.socket.close() } catch {}
  }

  /**
   * 往 <input type="file"> 里塞本地文件。
   *
   * 这是 CDP 才能做的事：浏览器的安全模型禁止 JS 通过 DataTransfer 给文件输入框
   * 赋真实路径，必须走 DOM.setFileInputFiles。
   *
   * 流程：DOM.getDocument 拿根节点 → DOM.querySelector 找目标元素 → setFileInputFiles。
   * @param {string} selector CSS 选择器
   * @param {string|string[]} files 绝对路径或路径数组
   */
  async setFileInputFiles(selector, files) {
    await this.attach()
    const list = Array.isArray(files) ? files : [files]
    if (list.length === 0) throw new CdpError('setFileInputFiles: 文件列表为空')
    for (const file of list) {
      if (typeof file !== 'string' || file.trim() === '') {
        throw new CdpError('setFileInputFiles: 文件路径必须是非空字符串')
      }
    }
    try {
      await this.socket.send('DOM.enable')
    } catch {
      // 已经启用过会报错，忽略
    }
    const document = await this.socket.send('DOM.getDocument', { depth: -1, pierce: true })
    const rootId = document?.root?.nodeId
    if (!rootId) throw new CdpError('setFileInputFiles: 拿不到文档根节点')
    const found = await this.socket.send('DOM.querySelector', {
      nodeId: rootId,
      selector: String(selector),
    })
    const nodeId = found?.nodeId
    if (!nodeId) {
      throw new CdpError(`setFileInputFiles: 找不到文件输入框 ${selector}（平台可能改版或需要先点开上传入口）`)
    }
    await this.socket.send('DOM.setFileInputFiles', { nodeId, files: list })
    return { ok: true, selector, files: list }
  }
}

/** 平台无关的休眠，顺手抽出来给 shortvideo 用。 */
export function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
