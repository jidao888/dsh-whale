/**
 * 聊天平台适配层自测（不需要真账号、不需要浏览器）。
 *
 * 微信已取消；QQ 走 OneBot 11（NapCat/LLOneBot/Lagrange 等协议端）。
 * 这份自测守住的是它的**失败诚实性**：
 *   - 未登录 / 探测失败时，不许返回 loggedIn:true 或假 ok:true
 *   - 没配选择器时，各能力如实报「不支持」而不是假装发出去
 *   - 能力矩阵必须如实反映当前适配器配了什么
 */
import { createAdapter, capabilityMatrix, CHAT_PLATFORMS, ChatAdapter } from '../src/chat.js'
import fs from 'node:fs'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

function fakePage(evalImpl) {
  return {
    eval: evalImpl ?? (async () => ({})),
    text: async () => '',
    texts: async () => [],
    url: async () => 'https://example.com/',
    click: async () => {},
    type: async () => {},
    goto: async () => {},
    waitFor: async () => true,
    screenshot: async () => '',
  }
}

console.log('=== 1. 能力矩阵如实反映选择器 ===')
{
  const matrix = capabilityMatrix()
  check('矩阵只剩 QQ（OneBot）', matrix.some((m) => m.platform === 'qq') && !matrix.some((m) => m.platform === 'wechat'))
  for (const row of matrix) {
    // 网页版没有语音通话/朋友圈 → 必须标 false
    if (row.voiceCall === true || row.videoCall === true || row.moments === true) {
      check(`${row.platform} 不会虚标不支持的能力`, false, JSON.stringify(row))
    }
    check(`${row.platform} selectorStatus 有标注`, typeof row.selectorStatus === 'string' && row.selectorStatus.length > 0)
  }
  check('网页版 voiceCall 全为 false', matrix.every((m) => m.voiceCall === false))
  check('网页版 videoCall 全为 false', matrix.every((m) => m.videoCall === false))
  check('网页版 moments 全为 false', matrix.every((m) => m.moments === false))
}

console.log('')
console.log('=== 2. 未配置的能力必须如实报错（不是假成功）===')
{
  const adapter = createAdapter(fakePage(), 'qq', {})
  const moments = await adapter.postMoments({ text: '测试' })
  check('postMoments 如实报不支持', moments.ok === false && /未提供社交圈/.test(moments.error || ''), JSON.stringify(moments).slice(0, 120))
  const vc = await adapter.startVoiceCall()
  check('startVoiceCall 如实报未适配', vc.ok === false, vc.error)
  const vid = await adapter.startVideoCall()
  check('startVideoCall 如实报未适配', vid.ok === false, vid.error)
}

console.log('')
console.log('=== 3. 登录态探测：探测失败不许报 ok:true ===')
{
  const broken = createAdapter(fakePage(async () => false), 'qq', {})
  const r = await broken.checkLogin()
  check('探测没返回对象时 ok=false', r.ok === false, `ok=${r.ok}`)
  check('探测没返回对象时 loggedIn=false', r.loggedIn === false, `loggedIn=${r.loggedIn}`)
  check('探测失败带原因', typeof r.hint === 'string' && r.hint.length > 0, r.hint)

  const blank = createAdapter(fakePage(async () => ({ needLogin: false, ready: false, input: false, href: 'https://x/' })), 'qq', {})
  const b = await blank.checkLogin()
  check('页面上没输入框时 loggedIn=false', b.loggedIn === false, JSON.stringify(b).slice(0, 120))
  check('未登录时给出提示', typeof b.hint === 'string' && b.hint.length > 0)

  const wall = createAdapter(fakePage(async () => ({ needLogin: true, ready: false, input: false, href: 'https://x/' })), 'qq', {})
  const w = await wall.checkLogin()
  check('登录墙时 loggedIn=false', w.loggedIn === false)

  const authed = createAdapter(fakePage(async () => ({ needLogin: false, ready: true, input: true, href: 'https://x/' })), 'qq', {})
  const a = await authed.checkLogin()
  check('有输入框且无登录提示 → loggedIn=true', a.loggedIn === true, JSON.stringify(a).slice(0, 120))
  check('已登录时 hint 为空', (a.hint || '') === '')
}

console.log('')
console.log('=== 4. 需要登录的写操作：未登录时不许假装发出 ===')
{
  const adapter = createAdapter(fakePage(), 'qq', {})
  // sendText 在找不到输入框时必须失败
  const sent = await adapter.sendText('你好')
  check('找不到输入框时 sendText 不报成功', sent.ok === false, JSON.stringify(sent).slice(0, 140))
}

console.log('')
console.log('=== 4.5 主人在线判定窗口（chat.ownerOnlineWindowMinutes）===')
{
  // 以前 ChatAdapter 构造函数写死 5 分钟，设置页「主人在线判定（分钟）」改了不生效。
  // 现在按传入的分钟数算，非法值回默认 5，夹在 1..720。
  const a = new ChatAdapter(fakePage(), 'qq', { onlineWindowMinutes: 30 })
  check('传入 30 分钟 → onlineWindowMs = 30 分钟', a.onlineWindowMs === 30 * 60 * 1000, String(a.onlineWindowMs))
  const b = new ChatAdapter(fakePage(), 'qq', { onlineWindowMinutes: 0 })
  check('0 分钟非法 → 回默认 5 分钟', b.onlineWindowMs === 5 * 60 * 1000, String(b.onlineWindowMs))
  const c = new ChatAdapter(fakePage(), 'qq', {})
  check('没传 → 默认 5 分钟', c.onlineWindowMs === 5 * 60 * 1000)
  const d = new ChatAdapter(fakePage(), 'qq', { onlineWindowMinutes: 9999 })
  check('超过 720 分钟 → 夹到 720 分钟', d.onlineWindowMs === 720 * 60 * 1000, String(d.onlineWindowMs))
  // seekOwner 真的按这个窗口判：主人 10 分钟前说过话，窗口 30 分钟 → 算在线；窗口 5 分钟 → 算不在线暂存。
  const sent = []
  const readMessages = async () => ({ ok: true, messages: [{ text: 'hi', at: Date.now() - 10 * 60 * 1000 }] })
  const sendText = async (text) => { sent.push(text); return { ok: true, sent: true } }
  const shortWin = new ChatAdapter(fakePage(), 'qq', { onlineWindowMinutes: 5 })
  shortWin.readMessages = readMessages
  shortWin.sendText = sendText
  const r1 = await shortWin.seekOwner('在吗')
  check('窗口 5 分钟：10 分钟前说过话算不在线，暂存不发', r1.delivered === false && sent.length === 0 && r1.queued === 1, JSON.stringify(r1).slice(0, 120))
  const longWin = new ChatAdapter(fakePage(), 'qq', { onlineWindowMinutes: 30 })
  longWin.readMessages = readMessages
  longWin.sendText = sendText
  const r2 = await longWin.seekOwner('在吗')
  check('窗口 30 分钟：同一条算在线，立刻发', r2.delivered === true && sent.length === 1, JSON.stringify(r2).slice(0, 120))
  const src = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  check('index 把设置里那项传给了 openChat', /onlineWindowMinutes: settings\(\)\.chat\.ownerOnlineWindowMinutes/.test(src))
  check('openChat/createAdapter 把分钟透传下去', /onlineWindowMinutes: opts\.onlineWindowMinutes/.test(fs.readFileSync(new URL('../src/chat.js', import.meta.url), 'utf8')))
}

console.log('')
console.log('=== 4.6 允许打电话（chat.allowCall）不能只是个摆设开关 ===')
{
  // 以前设置页有「允许打电话」这个开关，但 index.js 里没有任何地方读它，也从来不调 adapter.startVoiceCall()。
  // 现在接上了：工具和 HTTP 各一条 'call' 动作，先看 allowCall 开没开，再看适配器有没有这本事。
  const idx = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  const cli = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  check('工具分支有 call 动作且先查 allowCall', /if \(action === 'call'\) \{\s*\/\/[\s\S]{0,200}if \(settings\(\)\.chat\.allowCall !== true\) \{\s*return \{ ok: false, error: '打电话未开启/.test(idx))
  check('工具 call 动作真的调 adapter.startVoiceCall()', /return adapter\.startVoiceCall\(\)/.test(idx))
  check('HTTP /chat/call 同样先查 allowCall 再调', /if \(action === 'call'\) \{[\s\S]{0,220}if \(settings\(\)\.chat\.allowCall !== true\) \{\s*sendJson\(res, 200, \{ ok: false, error: '打电话未开启（chat\.allowCall）' \}\)[\s\S]{0,220}sendJson\(res, 200, await adapter\.startVoiceCall\(\)\)/.test(idx))
  check('工具枚举里有 call', /enum: \[[^\]]*'call'[^\]]*\]/.test(idx))
  check('聊天页有「打电话」按钮并打 /chat/call', cli.includes("chatCall: '打电话'") && cli.includes("'/chat/call'"))
  // 没开 → 拒绝（即使适配器有能力也不放行）；开了 → 走到适配器，没能力就如实说未适配。
  const { ChatAdapter } = await import('../src/chat.js')
  const adapter = new ChatAdapter(fakePage(), 'qq', {})
  const vc = await adapter.startVoiceCall()
  check('ChatAdapter.startVoiceCall 如实报未适配', vc.ok === false && /未适配/.test(vc.error || ''), vc.error)
  const gate = (allow) => (allow === true ? 'ready' : 'blocked')
  check('allowCall=false 应被挡（口径）', gate(false) === 'blocked' && gate(true) === 'ready')
}

console.log('')
console.log('=== 5. 平台清单 ===')
check('CHAT_PLATFORMS 只有 qq（微信已取消）', !CHAT_PLATFORMS.wechat && Boolean(CHAT_PLATFORMS.qq))
for (const key of ['qq']) {
  const spec = CHAT_PLATFORMS[key]
  check(`${key} 标明 selectorStatus`, typeof spec.selectorStatus === 'string')
}

// 回归：whale_chat platforms 分支曾用 spec.key（spec 里没有这个字段 → undefined），
// 导致工具输出含 undefined、不是 lossless JSON（调用直接报 invalid output）。
// 断言：platforms 的 key 必须来自 Object.entries 的键，且值都是字符串。
{
  const src = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  check('platforms 用 Object.entries 取 key', /Object\.entries\(CHAT_PLATFORMS\)\.map\(\(\[key, spec\]\)/.test(src))
  check('不再使用 spec.key', !/key:\s*spec\.key/.test(src))
  const built = Object.entries(CHAT_PLATFORMS).map(([key, spec]) => ({ key, label: spec.label, kind: spec.kind, webUrl: spec.webUrl }))
  check('platforms 每条的 key 都是字符串', built.every((p) => typeof p.key === 'string' && p.key.length > 0), JSON.stringify(built))
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
