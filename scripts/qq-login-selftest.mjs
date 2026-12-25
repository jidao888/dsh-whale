/**
 * QQ 登录入口自测（设置页直接出二维码）。
 *
 * 背景：以前设置页「打开网页版」调的是 /chat/open → OneBot HTTP 地址（发消息的接口），
 * 不是登录页；用户点了没反应，只能手找 NapCat 6099 与 token。现在改成：
 *   src/napcat.js：读 NapCat 配置 → 换凭证 → 取二维码链接 → 自己画 SVG → 查登录态/刷新/拉起。
 * 这里用假 NapCat 服务器把整条链路走一遍（不连真 QQ、不扫码），并验证真配置能被读到。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findNapCatDir, readWebUiConfig, qrSvg, loginPhaseText, readQqLogin, refreshQqCode, guessNapCatQQ, startNapCat, findNodeRuntime } from '../src/napcat.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
let pass = 0, fail = 0
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; console.log(`  FAIL  ${label}  ${String(detail).slice(0, 280)}`) } }

console.log('=== 1. QR 编码器随插件走（不依赖宿主其它包） ===')
{
  const svg = qrSvg('https://txz.qq.com/p?k=test-unit&f=1600001604')
  check('qrSvg 能生成 SVG', svg.startsWith('<svg') && svg.includes('</svg>'), svg.slice(0, 80))
  check('SVG 有白底黑块（深色主题可扫）', svg.includes('#ffffff') && svg.includes('#000000'))
  check('二维码有实际模块路径', /<path d="M/.test(svg) && svg.length > 1500, 'len=' + svg.length)
  check('src/qrcode 随包发布（在 src 下）', fs.existsSync(path.join(ROOT, 'src/qrcode/core/qrcode.js')))
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  check('package.json files 带 src（qrcode 会被带上）', Array.isArray(pkg.files) && pkg.files.includes('src'))
}

console.log('')
console.log('=== 2. 中文状态文案 ===')
{
  check('waiting_qrcode → 请用手机 QQ 扫这个二维码', loginPhaseText('waiting_qrcode').includes('扫这个二维码'))
  check('qrcode_scanned → 已扫码，去手机确认', loginPhaseText('qrcode_scanned').includes('确认登录'))
  check('qrcode_expired → 过期要刷新', loginPhaseText('qrcode_expired').includes('刷新'))
  check('ready → 已登录', loginPhaseText('ready').includes('已登录'))
}

console.log('')
console.log('=== 3. 假 NapCat：auth → 二维码 → 轮询 → 已登录 → 刷新 ===')
{
  // 假 WebUI：/api/auth/login 收 {hash=sha256(token+'.napcat')}，返回 Credential；其余要 Bearer
  const token = 'unit-token-abc'
  const expected = (await import('node:crypto')).createHash('sha256').update(token + '.napcat').digest('hex')
  let phase = 'waiting_qrcode'
  let qrSeq = 0
  let authCalls = 0
  const calls = []
  const fakeFetch = async (url, opts) => {
    const u = new URL(String(url))
    calls.push({ path: u.pathname, method: opts?.method || 'GET', auth: String(opts?.headers?.authorization || '') })
    const reply = (obj, status = 200) => ({ ok: status < 400, status, json: async () => obj })
    if (u.pathname === '/api/auth/login') {
      authCalls++
      const body = JSON.parse(String(opts?.body || '{}'))
      return body.hash === expected ? reply({ code: 0, data: { Credential: 'cred-xyz' } }) : reply({ code: -1, message: 'token mismatch' })
    }
    if (!String(opts?.headers?.authorization || '').includes('cred-xyz')) return reply({ code: -1, message: 'Unauthorized' })
    if (u.pathname === '/api/QQLogin/CheckLoginStatus') {
      return reply({ code: 0, data: { isLogin: phase === 'ready', loginPhase: phase, qrcodeurl: phase === 'ready' ? '' : `https://txz.qq.com/p?k=${qrSeq ? 'refreshed' : 'first'}&f=1600001604`, loginError: '' } })
    }
    if (u.pathname === '/api/QQLogin/RefreshQRcode') { qrSeq++; return reply({ code: 0, data: { qrcodeurl: 'https://txz.qq.com/p?k=refreshed&f=1600001604' } }) }
    if (u.pathname === '/api/QQLogin/GetQQLoginQrcode') { return reply({ code: 0, data: { qrcode: 'https://txz.qq.com/p?k=first&f=1600001604' } }) }
    return reply({ code: -1, message: 'not found' }, 404)
  }

  // 用临时 NapCat 目录：写 webui.json → 让 readWebUiConfig/findNapCatDir 真读到
  const tmpRoot = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'whale-qq-'))
  const nap = path.join(tmpRoot, 'napcat')
  const cfgDir = path.join(nap, 'node', 'napcat', 'config')
  fs.mkdirSync(cfgDir, { recursive: true })
  fs.writeFileSync(path.join(cfgDir, 'webui.json'), JSON.stringify({ port: 6099, token }))
  fs.writeFileSync(path.join(nap, 'node', 'index.js'), '// fake\n')

  check('findNapCatDir 能在给定的 home 下找到 napcat 目录', findNapCatDir({ home: tmpRoot, dataDir: path.join(tmpRoot, 'whale') }) === nap)
  // 官方 Windows 一键包的产物叫 NapCat.XXXX.Shell，通常解在桌面/下载/文档，不在 DSH 数据目录旁
  {
    const prof = path.join(tmpRoot, 'profile')
    const desktopNap = path.join(prof, 'Desktop', 'NapCat.4.18.42.Shell')
    fs.mkdirSync(path.join(desktopNap, 'node'), { recursive: true })
    fs.writeFileSync(path.join(desktopNap, 'node', 'index.js'), '// fake\n')
    const got = findNapCatDir({ home: path.join(tmpRoot, 'empty-home'), dataDir: path.join(tmpRoot, 'empty-home', 'whale'), profile: prof, env: {} })
    check('findNapCatDir 会扫家目录/桌面/下载/文档里的 NapCat.*.Shell（官方一键包产物）', got === desktopNap, got)
    // 名字像、但没 node/index.js 的目录不认（没解压完）
    const half = path.join(prof, 'Downloads', 'NapCat.999.Shell')
    fs.mkdirSync(half, { recursive: true })
    check('没 node/index.js 的半成品目录不认', findNapCatDir({ home: '', dataDir: '', profile: prof, env: {} }) === desktopNap)
    // 不递归：桌面下的子文件夹（深层）不认
    const deep = path.join(prof, 'Desktop', 'x', 'NapCat.1.Shell')
    fs.rmSync(desktopNap, { recursive: true, force: true })
    fs.mkdirSync(path.join(deep, 'node'), { recursive: true })
    fs.writeFileSync(path.join(deep, 'node', 'index.js'), '// fake\n')
    check('扫描不递归到下一层（桌面/x/NapCat… 不认）', findNapCatDir({ home: '', dataDir: '', profile: prof, env: {} }) === '')
    fs.rmSync(prof, { recursive: true, force: true })
  }
  const cfg = readWebUiConfig(nap)
  check('readWebUiConfig 读到端口和 token', cfg && cfg.port === 6099 && cfg.token === token)

  const r = await readQqLogin({ napcatDir: nap, autoStart: false, fetchImpl: fakeFetch })
  check('未登录时返回 ok 且带二维码', r.ok === true && r.loggedIn === false && r.phase === 'waiting_qrcode')
  check('二维码链接来自 NapCat（不是假造）', r.qrUrl.includes('txz.qq.com/p?k=first'))
  check('同时返回可显示的 SVG', r.qrSvg.startsWith('<svg') && r.qrSvg.length > 1500)
  check('文案是可读中文（不是 loginPhase 英文原样）', !r.text.includes('waiting_qrcode') && r.text.includes('扫'))
  check('auth 用的是 sha256(token+.napcat)（NapCat 规则）', authCalls === 1 && calls[0].path === '/api/auth/login')
  check('CheckLoginStatus 带 Bearer 凭证', calls.some((c) => c.path.endsWith('/CheckLoginStatus') && c.auth === 'Bearer cred-xyz'))

  phase = 'qrcode_scanned'
  const r2 = await readQqLogin({ napcatDir: nap, autoStart: false, fetchImpl: fakeFetch })
  check('已扫码 → phase=qrcode_scanned，文案提示去手机确认', r2.phase === 'qrcode_scanned' && r2.text.includes('确认登录'), r2.text)

  phase = 'ready'
  const r3 = await readQqLogin({ napcatDir: nap, autoStart: false, fetchImpl: fakeFetch })
  check('已登录 → loggedIn=true，不再给二维码', r3.loggedIn === true && r3.phase === 'ready' && !r3.qrSvg)

  const rf = await refreshQqCode({ napcatDir: nap, fetchImpl: fakeFetch })
  check('刷新二维码：拿到新链接并出 SVG', rf.ok === true && rf.qrUrl.includes('refreshed') && rf.qrSvg.startsWith('<svg'))

  // token 错 → auth 失败，报人话（不崩）
  fs.writeFileSync(path.join(cfgDir, 'webui.json'), JSON.stringify({ port: 6099, token: 'wrong' }))
  const bad = await readQqLogin({ napcatDir: nap, autoStart: false, fetchImpl: fakeFetch })
  check('token 不对 → 如实报错（不崩）', bad.ok === false && /token|拒绝|连不上/i.test(String(bad.text) + String(bad.error)), bad.text)

  // 连不上 → napcat-down（界面据此显示「启动 QQ」按钮）
  const down = await readQqLogin({ napcatDir: nap, autoStart: false, fetchImpl: async () => { throw new Error('ECONNREFUSED') } })
  check('NapCat 没跑 → error=napcat-down（界面给出启动按钮）', down.ok === false && down.error === 'napcat-down', JSON.stringify(down).slice(0, 140))

  // 没装 NapCat → 说清楚
  const none = await readQqLogin({ napcatDir: path.join(tmpRoot, 'nope'), autoStart: false, fetchImpl: fakeFetch })
  check('找不到 NapCat → 提示安装协议端（error=no-napcat）', none.ok === false && none.error === 'no-napcat')

  // 目录填错（填了上一级、填了 one-key 引导包、或填了还没解压完的目录）
  const badDir = path.join(tmpRoot, 'wrong-dir')
  fs.mkdirSync(badDir, { recursive: true })
  const badDirRes = await readQqLogin({ napcatDir: badDir, autoStart: false, fetchImpl: fakeFetch })
  check('目录不对（缺 node/index.js）→ error=bad-napcat，不是 no-napcat', badDirRes.ok === false && badDirRes.error === 'bad-napcat', JSON.stringify(badDirRes).slice(0, 160))
  check('目录不对 → 文案指出缺 node/index.js', String(badDirRes.text).includes('node/index.js'), badDirRes.text)
  check('目录不对 → 带上 napcatDir（界面/排查能知道是哪个目录）', badDirRes.napcatDir === badDir)
  fs.rmSync(tmpRoot, { recursive: true, force: true })
}

console.log('')
console.log('=== 4. 本机真有 NapCat 时能读到（没有就跳过） ===')
{
  // 只是看看本机有没有装 NapCat；home / dataDir 从脚本位置推，别的机器没有 E:/DSH 也不会报错
  const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
  const dir = findNapCatDir({ home: path.dirname(repoRoot), dataDir: repoRoot })
  if (dir) console.log('  SKIP  本机装了 NapCat（' + dir + '），真机联调请另跑一次脚本；这里只做离线断言')
}

console.log('')
console.log('=== 5. 接线：/qq/login、/qq/refresh、/qq/start 与设置页卡片 ===')
{
  const idx = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8')
  check('index.js 挂了 GET /qq/login', idx.includes("route === '/qq/login' && method === 'GET'"))
  check('index.js 挂了 POST /qq/refresh 与 /qq/start', idx.includes("route === '/qq/refresh'") && idx.includes("route === '/qq/start'"))
  check('默认设置里有 chat.napcatDir', idx.includes('napcatDir:'))
  const client = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
  check('设置页聊天卡片：有 QQ 登录标题', client.includes("qqLoginTitle: 'QQ 登录'"))
  check('设置页会轮询 /qq/login', client.includes("call('/qq/login')") && client.includes("call('/qq/refresh'"))
  check('卡片把 SVG 直接渲染在页面里（不用外部图片/外部网页）', client.includes('__html: L.qrSvg'))
  check('聊天页不再用「打开网页版」误导人（改成检查连接）', client.includes("chatOpen: '检查连接'") && !client.includes("chatOpen: '打开网页版'"))
  check('有登录态时显示「已登录」', client.includes("qqLoginOk: '已登录'"))
  check('二维码过期/未登录可点刷新', client.includes("qqLoginRefresh: '刷新二维码'"))
  check('NapCat 没跑时给「启动 QQ」按钮', client.includes("qqLoginStart: '启动 QQ'") && client.includes("call('/qq/start'"))
  check('避免 call() 抛错：/qq/login 永远 ok:true，可用性放 available', idx.includes('available: info.ok === true') && idx.includes("{ ...info, ok: true, available"))
  check('客户端按 available 判断是否自动拉起 NapCat（不是按 ok:false）', client.includes("r.available === false") && !client.includes("r.ok === false && (r.error === 'napcat-down'"))
  check('客户端轮询拿到什么就显示什么（不吞掉失败文案）', client.includes("const r = await call('/qq/login'); if (alive) setQqLogin(r)"))
}

console.log('')
console.log('=== 6. 拉起 NapCat 用机器人 QQ，不是主人 QQ（2026-12-24 夜里真机踩的坑）===')
{
  // 真机 20:28 NapCat 被以 `-q 255295226` 拉起来——那是主人 QQ，协议端停在二维码等扫码，
  // 3000 不监听，阿栖 20:44 想说的话「连不上 OneBot」没送到。登的必须是机器人自己的号。
  const src = fs.readFileSync(path.join(ROOT, 'src', 'napcat.js'), 'utf8')
  check('startNapCat 不再拿 onebot.ownerId 当登录号', !/const qq = String\(settings\?\.chat\?\.onebot\?\.ownerId/.test(src))
  check('startNapCat 改走 guessNapCatQQ', /const qq = guessNapCatQQ\(napcatDir, settings\)/.test(src) && /export function guessNapCatQQ/.test(src))
  // 没认出机器人号时不该硬塞一个假号去登录（以前是 qq || '10000'）
  check('认不出号时不传假号（walk 到二维码）', !/qq \|\| '10000'/.test(src) && /if \(qq\) args\.push\('-q', qq\)/.test(src))

  const os = await import('node:os')
  const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-qq2-'))
  const nd = path.join(tmp2, 'napcat')
  const cd = path.join(nd, 'node', 'napcat', 'config')
  fs.mkdirSync(cd, { recursive: true })
  fs.writeFileSync(path.join(nd, 'node', 'index.js'), '// fake\n')
  // 显式填了机器人号 → 用它（即使和主人号不同）
  check('设置里填了 napcatQQ → 用它', guessNapCatQQ(nd, { chat: { napcatQQ: '1414188005', onebot: { ownerId: '255295226' } } }) === '1414188005')
  // 没填 → 看配置文件目录里已有的 napcat_<QQ>.json；主人号是 255295226，不能被选中
  fs.writeFileSync(path.join(cd, 'napcat_255295226.json'), '{}')
  fs.writeFileSync(path.join(cd, 'napcat_1414188005.json'), '{}')
  const picked = guessNapCatQQ(nd, { chat: { onebot: { ownerId: '255295226' } } })
  check('没填时从 napcat_<QQ>.json 认出机器人号（绝不拿主人号）', picked === '1414188005' && picked !== '255295226', picked)
  // 两个都有 → 取最近改的
  const old = new Date(Date.now() - 86400000)
  fs.utimesSync(path.join(cd, 'napcat_1414188005.json'), old, old)
  check('多个账号配置时取最近修改的', guessNapCatQQ(nd, { chat: {} }) === '255295226')
  // 都没有 → 用 webui.json 的 autoLoginAccount
  fs.rmSync(path.join(cd, 'napcat_255295226.json')); fs.rmSync(path.join(cd, 'napcat_1414188005.json'))
  fs.writeFileSync(path.join(cd, 'webui.json'), JSON.stringify({ port: 6099, token: 't', autoLoginAccount: '1414188005' }))
  check('没有账号配置时退回 webui.autoLoginAccount', guessNapCatQQ(nd, { chat: {} }) === '1414188005')
  // 什么都没有 → 空串（不瞎猜）
  fs.rmSync(cd, { recursive: true, force: true }); fs.mkdirSync(cd, { recursive: true })
  check('全都没有 → 空串，不乱填', guessNapCatQQ(nd, { chat: { onebot: { ownerId: '255295226' } } }) === '')
  fs.rmSync(tmp2, { recursive: true, force: true })
}

console.log('')
console.log('=== 7. 目录填错时拉 NapCat：先验证再 spawn，别让 ENOENT 带崩宿主 ===')
{
  const os = await import('node:os')
  const tmp3 = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-qq3-'))
  const wrong = path.join(tmp3, 'wrong')
  fs.mkdirSync(wrong, { recursive: true })
  const r = startNapCat(wrong, {}, { force: true })
  check('目录里没有 node/index.js → startNapCat 返回 ok:false（不 spawn）', r && r.ok === false, JSON.stringify(r).slice(0, 160))
  check('报错说清缺 node/index.js 并指向正确填法', String(r.error).includes('node/index.js') && String(r.error).includes('NapCat'), r.error)
  const r2 = startNapCat('', {}, { force: true })
  check('空目录 → 报没找到 NapCat 目录', r2 && r2.ok === false && String(r2.error).includes('没找到'), JSON.stringify(r2))
  const src = fs.readFileSync(path.join(ROOT, 'src', 'napcat.js'), 'utf8')
  check('spawn 的异步 error 事件有监听（不变成未捕获异常）', /child\.on\('error'/.test(src))
  fs.rmSync(tmp3, { recursive: true, force: true })
}

console.log('')
console.log('=== 8. 跑 NapCat 的 Node：别拿 DSH 自己的 Electron 凑数 ===')
{
  // 真机宿主里 process.execPath 是 DSH 的 Electron（DeepSeek Harness.exe），不是 node。
  // 以前 NapCat 目录里没有 node.exe 时拿它去跑 node/index.js，等于又开一个 DSH，起不来 QQ。
  const src = fs.readFileSync(path.join(ROOT, 'src', 'napcat.js'), 'utf8')
  check('napcat.js 不再拿 process.execPath 当 Node 用（只允许注释里提它）', !/\|\|\s*process\.execPath/.test(src) && !/execFile\(process\.execPath|spawn\(process\.execPath/.test(src))
  const os = await import('node:os')
  const tmp4 = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-qq4-'))
  const nd = path.join(tmp4, 'NapCat.4.18.42.Shell')
  const nodeDir = path.join(nd, 'node')
  fs.mkdirSync(nodeDir, { recursive: true })
  fs.writeFileSync(path.join(nodeDir, 'index.js'), '// fake\n')
  // 1) 目录里自带 node.exe → 优先用它
  fs.writeFileSync(path.join(nodeDir, 'node.exe'), 'fake')
  check('NapCat 目录自带 node.exe → 用它', findNodeRuntime(nodeDir, {}) === path.join(nodeDir, 'node.exe'), findNodeRuntime(nodeDir, {}))
  // 2) 目录里没有，PATH 里有 → 用 PATH 里的
  fs.rmSync(path.join(nodeDir, 'node.exe'))
  const binDir = path.join(tmp4, 'bin'); fs.mkdirSync(binDir)
  const exeName = process.platform === 'win32' ? 'node.exe' : 'node'
  fs.writeFileSync(path.join(binDir, exeName), 'fake')
  check('目录里没有、PATH 里有 node → 用 PATH 里的', findNodeRuntime(nodeDir, { PATH: binDir }) === path.join(binDir, exeName), findNodeRuntime(nodeDir, { PATH: binDir }))
  // 3) 两处都没有 → 空串（不凑数）
  check('两处都没有 → 空串', findNodeRuntime(nodeDir, { PATH: path.join(tmp4, 'empty') }) === '')
  // 4) 真没 Node 时按钮报清楚，不假装启动了
  const prevEnv = process.env.PATH
  process.env.PATH = path.join(tmp4, 'empty')
  const r = startNapCat(nd, {}, { force: true })
  process.env.PATH = prevEnv
  check('只有 NapCat 没有 Node → startNapCat 返回 ok:false 并说清缺 Node.js/node.exe', r && r.ok === false && /Node\.js/.test(String(r.error)) && /node\.exe/.test(String(r.error)), JSON.stringify(r))
  fs.rmSync(tmp4, { recursive: true, force: true })
  // 「启动 QQ」按钮不再把 /qq/start 的报错吞掉（没 Node / 20 秒间隔里，得让人看见原因）
  const client = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
  check('启动 QQ 按钮不再 try/catch 吞掉 /qq/start 的报错', /onClick: \(\) => run\(async \(\) => \{ await call\('\/qq\/start', \{ method: 'POST', body: '\{\}' \}\)/.test(client) && !/onClick: \(\) => run\(async \(\) => \{ try \{ await call\('\/qq\/start'/.test(client))
}

console.log('')
console.log(`通过 ${pass}，失败 ${fail}`)
process.exit(fail === 0 ? 0 : 1)
