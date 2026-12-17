/**
 * 聊天平台适配层自测（不需要真账号、不需要浏览器）。
 *
 * 本机没有微信/QQ 客户端，所以聊天模块的成功路径无法实测。
 * 这份自测守住的是它的**失败诚实性**：
 *   - 未登录 / 探测失败时，不许返回 loggedIn:true 或假 ok:true
 *   - 没配选择器时，各能力如实报「不支持」而不是假装发出去
 *   - 能力矩阵必须如实反映当前适配器配了什么
 */
import { createAdapter, capabilityMatrix, CHAT_PLATFORMS } from '../src/chat.js'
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
  check('矩阵含 wechat 与 qq', matrix.some((m) => m.platform === 'wechat') && matrix.some((m) => m.platform === 'qq'))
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
  const adapter = createAdapter(fakePage(), 'wechat', {})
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
  const broken = createAdapter(fakePage(async () => false), 'wechat', {})
  const r = await broken.checkLogin()
  check('探测没返回对象时 ok=false', r.ok === false, `ok=${r.ok}`)
  check('探测没返回对象时 loggedIn=false', r.loggedIn === false, `loggedIn=${r.loggedIn}`)
  check('探测失败带原因', typeof r.hint === 'string' && r.hint.length > 0, r.hint)

  const blank = createAdapter(fakePage(async () => ({ needLogin: false, ready: false, input: false, href: 'https://x/' })), 'wechat', {})
  const b = await blank.checkLogin()
  check('页面上没输入框时 loggedIn=false', b.loggedIn === false, JSON.stringify(b).slice(0, 120))
  check('未登录时给出提示', typeof b.hint === 'string' && b.hint.length > 0)

  const wall = createAdapter(fakePage(async () => ({ needLogin: true, ready: false, input: false, href: 'https://x/' })), 'wechat', {})
  const w = await wall.checkLogin()
  check('登录墙时 loggedIn=false', w.loggedIn === false)

  const authed = createAdapter(fakePage(async () => ({ needLogin: false, ready: true, input: true, href: 'https://x/' })), 'wechat', {})
  const a = await authed.checkLogin()
  check('有输入框且无登录提示 → loggedIn=true', a.loggedIn === true, JSON.stringify(a).slice(0, 120))
  check('已登录时 hint 为空', (a.hint || '') === '')
}

console.log('')
console.log('=== 4. 需要登录的写操作：未登录时不许假装发出 ===')
{
  const adapter = createAdapter(fakePage(), 'wechat', {})
  // sendText 在找不到输入框时必须失败
  const sent = await adapter.sendText('你好')
  check('找不到输入框时 sendText 不报成功', sent.ok === false, JSON.stringify(sent).slice(0, 140))
}

console.log('')
console.log('=== 5. 平台清单 ===')
check('CHAT_PLATFORMS 有 wechat 和 qq', Boolean(CHAT_PLATFORMS.wechat) && Boolean(CHAT_PLATFORMS.qq))
for (const key of ['wechat', 'qq']) {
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
