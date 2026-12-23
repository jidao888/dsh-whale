/**
 * 短视频动作自检：用假 page 跑一遍新增动作的失败路径。
 *
 * 目的不是证明功能可用（那必须实机登录），而是证明：
 * 1. 失败时返回真实 error，而不是抛异常；
 * 2. 绝不返回假的 ok:true。
 */
import { PlatformSession, PLATFORMS, normalizeScrollPause } from '../src/shortvideo.js'

/** 一个几乎什么都不支持的 page：所有查询返回空。 */
function barrenPage() {
  return {
    async eval() { return false },
    async text() { return '' },
    async texts() { return [] },
    async url() { return 'https://example.com/' },
    async click() {},
    async type() {},
    async goto() {},
    async scroll() {},
    async waitFor() { return false },
    async screenshot() { return '' },
  }
}

/** 一个很"配合"的 page：假装页面上什么都有。 */
function richPage() {
  const state = { files: [] }
  return {
    state,
    async eval(expression) {
      const text = String(expression)
      if (text.includes('setFileInputFiles') || text.includes('document.querySelectorAll')) {
        return [{ innerText: '第一条评论' }, { innerText: '第二条评论' }]
      }
      if (text.includes('aria-pressed')) return 'clicked'
      return true
    },
    async text() { return '测试标题' },
    async texts() { return ['第一条评论 很好', '第二条评论 不错', '第三条'] },
    async url() { return 'https://www.douyin.com/video/123' },
    async click() {},
    async type() {},
    async goto() {},
    async scroll() {},
    async waitFor() { return true },
    async screenshot() { return '' },
    async setFileInputFiles(selector, files) {
      state.files.push({ selector, files })
      return { ok: true }
    },
  }
}

const out = []
const record = (label, value) => {
  out.push(`${label}: ${JSON.stringify(value)}`)
}

// --- 1. 一切缺失的平台：所有新动作都必须如实报错 ---
{
  const session = new PlatformSession(barrenPage(), 'douyin', {})
  record('A1 replyComment(空缺)', await session.replyComment('亚马逊'))
  record('A2 replyDm(空缺)', await session.replyDm('在吗'))
  record('A3 collect(空缺)', await session.collect())
  record('A4 shareToOwner(无主人)', await session.shareToOwner())
  record('A5 publish(无文件)', await session.publish({}))
  record('A6 createVideo(无主题)', await session.createVideo({}))
}

// --- 2. 没配主人时，即使传递了 ownerName 也要走通搜索分支 ---
{
  const session = new PlatformSession(barrenPage(), 'douyin', { ownerName: '主人' })
  record('B1 shareToOwner(找不到分享按钮)', await session.shareToOwner({ note: '看看这个' }))
}

// --- 3. 有 setFileInputFiles 的 page：publish 应该能走到上传 ---
{
  const page = richPage()
  const session = new PlatformSession(page, 'douyin', {})
  const result = await session.publish({ filePath: 'E:/tmp/a.mp4', title: '标题', tags: ['测试'] })
  record('C1 publish(rich)', result)
  record('C1 files', page.state.files)
}

// --- 4. 没有 setFileInputFiles 的 page：publish 必须明确拒绝 ---
{
  const session = new PlatformSession(barrenPage(), 'douyin', {})
  record('D1 publish(无上传能力)', await session.publish({ filePath: 'E:/tmp/a.mp4' }))
}

// --- 5. createVideo 永远是配方，不 spawn ---
{
  const session = new PlatformSession(barrenPage(), 'douyin', {})
  record('E1 createVideo(有ffmpeg)', await session.createVideo({ topic: 'AI 插件', duration: 30 }, { ffmpegAvailable: true }))
  record('E2 createVideo(无ffmpeg)', await session.createVideo({ topic: 'AI 插件', duration: 20 }, { ffmpegAvailable: false }))
}

// --- 6. 三个平台都必须配齐新字段 ---
for (const key of Object.keys(PLATFORMS)) {
  const spec = PLATFORMS[key]
  const required = ['commentReplyButton', 'collectButton', 'shareButton', 'publishEntry', 'publishFileInput', 'ownerSearch']
  const missing = required.filter((field) => !(field in spec))
  record(`F ${key}`, missing.length === 0 ? 'fields ok' : `MISSING ${missing.join(',')}`)
}

// --- 7. current()/scroll()：页面读不到内容时不许报 ok:true ---
// 曾经的 bug：ok 判据写成 Boolean(title || url)，而 url 永远非空，
// 于是页面上一个字都没读到时照样 ok:true —— 典型的假成功。
{
  const session = new PlatformSession(barrenPage(), 'douyin', {})
  const snap = await session.current()
  record('G1 current(空页面)', snap)
  if (snap.ok !== false) {
    console.error('\n!!! current() 在空页面上返回了 ok:true:', JSON.stringify(snap))
    process.exit(1)
  }
  if (typeof snap.error !== 'string' || snap.error.length === 0) {
    console.error('\n!!! current() 失败但没给 error:', JSON.stringify(snap))
    process.exit(1)
  }

  const scrolled = await session.scroll(2)
  record('G2 scroll(空页面)', scrolled)
  if (!scrolled.warning) {
    console.error('\n!!! scroll() 一条没读到却没有 warning:', JSON.stringify(scrolled))
    process.exit(1)
  }
}

// --- 8. 正例：真读到标题时 current() 必须 ok:true ---
{
  const session = new PlatformSession(richPage(), 'douyin', {})
  const snap = await session.current()
  record('H1 current(有内容)', snap)
  if (snap.ok !== true || snap.title !== '测试标题') {
    console.error('\n!!! current() 在有内容时没读到标题:', JSON.stringify(snap))
    process.exit(1)
  }
}

// --- 9. 登录态检查：未登录时不许给空 hint；探测失败不许报 ok:true ---
{
  // 正常页面但没登录（探测返回对象、无头像、无登录提示）
  const blankPage = {
    ...barrenPage(),
    async eval() { return { hasAvatar: false, needLogin: false, url: 'https://www.douyin.com/' } },
  }
  const bare = await new PlatformSession(blankPage, 'douyin', {}).checkLogin()
  record('I1 checkLogin(未登录)', bare)
  if (bare.loggedIn !== false) {
    console.error('\n!!! 未登录却报了 loggedIn:true:', JSON.stringify(bare))
    process.exit(1)
  }
  if (!/未检测到登录态/.test(bare.hint || '')) {
    console.error('\n!!! 未登录时的 hint 没说明原因:', JSON.stringify(bare))
    process.exit(1)
  }

  // 探测脚本没返回对象（页面崩了 / eval 被拒）→ ok 必须是 false，不能假装探到了
  const brokenPage = { ...barrenPage(), async eval() { return false } }
  const broken = await new PlatformSession(brokenPage, 'douyin', {}).checkLogin()
  record('I2 checkLogin(探测失败)', broken)
  if (broken.ok !== false || broken.loggedIn !== false) {
    console.error('\n!!! 探测失败却报了 ok:true:', JSON.stringify(broken))
    process.exit(1)
  }
  if (typeof broken.hint !== 'string' || broken.hint.length === 0) {
    console.error('\n!!! 探测失败时 hint 为空:', JSON.stringify(broken))
    process.exit(1)
  }

  // 页面明说需要登录 → hint 要指向「去浏览器窗口手动登录」
  const loginWall = {
    ...barrenPage(),
    async eval() { return { hasAvatar: false, needLogin: true, url: 'https://www.douyin.com/' } },
  }
  const wall = await new PlatformSession(loginWall, 'douyin', {}).checkLogin()
  record('I3 checkLogin(登录墙)', wall)
  if (wall.loggedIn !== false || !/手动登录/.test(wall.hint || '')) {
    console.error('\n!!! 登录墙提示不对:', JSON.stringify(wall))
    process.exit(1)
  }

  // 有头像且无登录提示 → 必须 loggedIn:true
  const authed = {
    ...barrenPage(),
    async eval() { return { hasAvatar: true, needLogin: false, url: 'https://www.douyin.com/' } },
  }
  const yes = await new PlatformSession(authed, 'douyin', {}).checkLogin()
  record('I4 checkLogin(已登录)', yes)
  if (yes.loggedIn !== true || (yes.hint || '') !== '') {
    console.error('\n!!! 已登录时 checkLogin 不对:', JSON.stringify(yes))
    process.exit(1)
  }
}

// --- I5：登录 Cookie 判据（DOM 找不到头像也必须判成已登录）---
// 实测背景：抖音头像元素是 <span class="semi-avatar">，旧选择器 img[class*="avatar"]
// 命中 0 个 → 明明登录着却报未登录。cookie 才是硬证据。
{
  const cookiePage = {
    ...barrenPage(),               // DOM 什么都没有（hasAvatar:false）
    async cdp(method, params) {
      if (method === 'Network.getCookies') {
        return { cookies: [
          { name: 'sessionid', value: 'x' },
          { name: 'sid_tt', value: 'y' },
          { name: 'ttwid', value: 'z' },
        ] }
      }
      return {}
    },
  }
  const viaCookie = await new PlatformSession(cookiePage, 'douyin', {}).checkLogin()
  record('I5 checkLogin(仅靠 cookie)', viaCookie)
  if (viaCookie.loggedIn !== true || viaCookie.evidence !== 'cookie') {
    console.error('\n!!! 有登录 Cookie 时必须判成已登录且 evidence=cookie:', JSON.stringify(viaCookie))
    process.exit(1)
  }
  if (!Array.isArray(viaCookie.cookieHits) || viaCookie.cookieHits.length === 0) {
    console.error('\n!!! 应回报命中的 cookie 名:', JSON.stringify(viaCookie))
    process.exit(1)
  }

  // 反例：CDP 抛错时不能当成已登录
  const brokenCdpPage = {
    ...barrenPage(),
    async cdp() { throw new Error('CDP 不可用') },
  }
  const broke = await new PlatformSession(brokenCdpPage, 'douyin', {}).checkLogin()
  record('I6 checkLogin(cookie 读失败)', broke)
  if (broke.loggedIn === true) {
    console.error('\n!!! cookie 读失败时不该判成已登录:', JSON.stringify(broke))
    process.exit(1)
  }
}

// --- 10. enter()：进入第一个视频 ---
{
  // B站：有卡片 → eval 返回 true（点了）→ 之后 current 读详情页
  // 模拟：第一次 eval(true) 之后 text 返回标题
  let clicked = false
  const biliPage = {
    ...richPage(),
    async eval() { clicked = true; return true },
    async text() { return '做了把会飞的锤子...' },
    async url() { return 'https://www.bilibili.com/video/BV1oKmmz8EVi/' },
  }
  const bili = await new PlatformSession(biliPage, 'bilibili', {}).enter()
  record('J1 enter(bilibili 有卡片)', bili)
  if (bili.entered !== true) {
    console.error('\n!!! enter 没报告 entered:true:', JSON.stringify(bili))
    process.exit(1)
  }
  if (bili.ok !== true || !bili.title) {
    console.error('\n!!! enter 后没读到标题:', JSON.stringify(bili))
    process.exit(1)
  }

  // 抖音：feed 就是单条播放流，没有卡片 → enter 应当如实说没有卡片（不是假成功）
  const dy = await new PlatformSession(barrenPage(), 'douyin', {}).enter()
  record('J2 enter(douyin 无卡片)', dy)
  if (dy.entered === false && dy.ok === true) {
    console.error('\n!!! douyin 没卡片却报 ok:true:', JSON.stringify(dy))
    process.exit(1)
  }
}

// --- 11. like/follow：缺元素时必须给可读的 error 说明（不是裸 state:missing）---
{
  const session = new PlatformSession(barrenPage(), 'bilibili', {})
  const like = await session.like()
  record('K1 like(缺按钮)', like)
  if (like.ok !== false) {
    console.error('\n!!! like 在缺按钮时不该 ok:', JSON.stringify(like))
    process.exit(1)
  }
  if (!like.error || String(like.error).length === 0) {
    console.error('\n!!! like 缺按钮时没有 error 说明:', JSON.stringify(like))
    process.exit(1)
  }

  const follow = await session.follow()
  record('K2 follow(缺按钮)', follow)
  if (follow.ok !== false || !follow.error) {
    console.error('\n!!! follow 缺按钮时应该 ok:false 且带 error:', JSON.stringify(follow))
    process.exit(1)
  }

  // collect：barren 页面拿不到按钮；即使点击执行了也读不到状态变化 → 不能 ok:true
  const collect = await session.collect()
  record('K3 collect(缺按钮)', collect)
  if (collect.ok === true && collect.verified !== true) {
    console.error('\n!!! collect 未验证却 ok:true:', JSON.stringify(collect))
    process.exit(1)
  }

  // K4：publish 传一个不存在的文件 → 直接报错，不去 goto 发布页
  const pubMissing = await session.publish({ filePath: 'E:\\definitely-not-exists\\no-such-video.mp4', title: '测试' })
  record('K4 publish(文件不存在)', pubMissing)
  if (pubMissing.ok !== false || !String(pubMissing.error ?? '').includes('不存在')) {
    console.error('\n!!! publish 文件不存在时应该直接报「不存在」:', JSON.stringify(pubMissing))
    process.exit(1)
  }
}

console.log(out.join('\n'))

// --- L. 每次滑动停顿（shortvideo.scrollPauseMs）：设置页里的一项以前从没被读过 ---
{
  // 设了 300，刷 3 条每次该停 300ms 左右；设了 3000 就该停 3000ms 左右；
  // 以前写死 1200，不管设多少都停 1200。这里用假 page 量真实等待（不等真时间，只量传进去的数）。
  const waits = []
  const measuredPage = () => ({
    async eval() { return true },
    async text() { return '' },
    async texts() { return [] },
    async url() { return 'https://www.douyin.com/' },
    async click() {},
    async type() {},
    async goto() {},
    async current() { return { title: '' } },
    async scroll(deltaY, opts) { waits.push({ deltaY, settleMs: opts?.settleMs ?? 0 }) },
    async waitFor() { return false },
    async screenshot() { return '' },
  })
  const fast = new PlatformSession(measuredPage(), 'douyin', { scrollPauseMs: 300 })
  const slow = new PlatformSession(measuredPage(), 'douyin', { scrollPauseMs: 3000 })
  const session = new PlatformSession(barrenPage(), 'douyin', {})
  if (fast.scrollPauseMs !== 300) { console.error('L1 设置 300 没生效:', fast.scrollPauseMs); process.exit(1) }
  if (slow.scrollPauseMs !== 3000) { console.error('L2 设置 3000 没生效:', slow.scrollPauseMs); process.exit(1) }
  if (session.scrollPauseMs !== 1200) { console.error('L3 没设置时应回默认 1200:', session.scrollPauseMs); process.exit(1) }
  // 只按 nextButton 走的那条路会在真时间里等；这里不 await 整段，只核对传入 page.scroll 的 settleMs。
  const p = measuredPage()
  const s300 = new PlatformSession(p, 'bilibili', { scrollPauseMs: 300 })
  // bilibili 没有 nextButton，会直接走 page.scroll；等滚动完成再检查
  await s300.scroll(3)
  // page.scroll 的 settleMs 带 ±25% 抖动（jitter(base, 0.5)）：300 → 225..375，3000 → 2250..3750。
  // 以前写死 1200 → 900..1500，所以「设了 3000 却落在 900..1500」正好会被这条抓出来。
  const settle = waits.map((w) => w.settleMs)
  if (settle.length !== 3 || !settle.every((m) => m >= 225 && m <= 375)) {
    console.error('L4 设 300 后每次滑动停留不在 300±25% 内:', JSON.stringify(settle)); process.exit(1)
  }
  waits.length = 0
  const s3000 = new PlatformSession(measuredPage(), 'bilibili', { scrollPauseMs: 3000 })
  await s3000.scroll(2)
  const settle2 = waits.map((w) => w.settleMs)
  if (settle2.length !== 2 || !settle2.every((m) => m >= 2250 && m <= 3750)) {
    console.error('L5 设 3000 后每次滑动停留不在 3000±25% 内:', JSON.stringify(settle2)); process.exit(1)
  }
  const norm = (v) => normalizeScrollPause(v)
  if (norm(undefined) !== 1200 || norm(0) !== 1200 || norm('abc') !== 1200) { console.error('L6 非法值应回默认 1200'); process.exit(1) }
  if (norm(50) !== 200 || norm(999999) !== 30000) { console.error('L7 越界应被夹在 200..30000:', norm(50), norm(999999)); process.exit(1) }
  const indexSrc = await (await import('node:fs/promises')).readFile(new URL('../index.js', import.meta.url), 'utf8')
  if (!/scrollPauseMs: normalizeScrollPause\(cfg\.scrollPauseMs\)/.test(indexSrc)) { console.error('L8 index 没把设置传进 openPlatform'); process.exit(1) }
  console.log('L 滑动停顿：设置值真实传入每次滚动（300/3000/默认 1200），非法值兜底')
}

// 断言：任何一项都不应该出现 ok:true 的假成功
const fakeSuccess = out.filter((line) =>
  /"ok":true/.test(line) && /A[1-6]|B1|D1/.test(line))
if (fakeSuccess.length > 0) {
  console.error('\n!!! 假成功:', fakeSuccess.join('\n'))
  process.exit(1)
}
console.log('\n断言通过：所有缺失场景都没有返回假 ok:true')
