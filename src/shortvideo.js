/**
 * 短视频平台层：抖音 / 头条 / B站。
 *
 * 设计原则：
 * 1. 平台差异只放在 PLATFORMS 表里，动作逻辑（刷、读评论、回评、点赞、
 *    关注、私聊）是共用的，新增平台只要加一条配置。
 * 2. 所有动作都是「尽力而为」：找不到元素就如实说找不到，不假装成功。
 * 3. 节奏带随机抖动。这不是为了骗平台，是因为连续匀速操作本来就是机器
 *    特征，而真实用户不会那样点。仍然会被识别——风险由使用者承担。
 */

import { statSync } from 'node:fs'
// 静态 import 会被 ESM 按 URL 缓存：只改 browser.js 后重载插件，用的还是旧模块。
// 带上它的 mtime 再加载，改了才会重新读（与 index.js 的 loadSrc 一个道理）。
const srcQuery = (file) => { try { return '?v=' + Math.trunc(statSync(new URL(file, import.meta.url)).mtimeMs).toString(36) } catch { return '' } }
const { delay } = await import(new URL('./browser.js' + srcQuery('./browser.js'), import.meta.url).href)
import fs from 'node:fs'

/**
 * 每个平台的选择器与地址。改版后只需要动这里。
 *
 * 注意：这里是原生 CSS 选择器，不是 Playwright 语法。`:has-text()` 之类的
 * 派生选择器在 querySelector 里不成立，带文字的按钮用 `buttonText` 字段
 * 通过文本匹配来点，见 clickByText。
 */
export const PLATFORMS = {
  douyin: {
    label: '抖音',
    home: 'https://www.douyin.com/',
    // 实测 2026-12-18（已登录）：少了 from_nav=1 会被重定向到 /jingxuan（精选页，
    // 视频 src 为空、没有 video-desc 节点）。带 from_nav=1 才进真正的推荐流，
    // 那里 video readyState=4、[data-e2e="video-desc"] 能读到标题。
    feed: 'https://www.douyin.com/?recommend=1&from_nav=1',
    // 登录 Cookie（httpOnly，只能走 CDP Network.getCookies 读）。
    // 实测 2026-12-18：用户已登录时页面有 sessionid/sessionid_ss/sid_tt/uid_tt/passport_auth_status，
    // 头像元素是 <span class="semi-avatar">，不是 img —— 只靠 DOM 选择器会误判成未登录。
    loginCookies: ['sessionid', 'sessionid_ss', 'sid_tt'],
    // 视频卡片容器
    card: '[data-e2e="recommend-list-item-container"], li[data-e2e="scroll-list-item"]',
    // 实测 2026-12-18：推荐流不是整页滚动，内容在一个 overflow:scroll 的容器里，
    // 但那个容器只有 1 条视频高（scrollHeight 1630 / clientHeight 689，滚到底 941
    // 还是同一条）。真正切到下一条视频的是「下一个」箭头按钮。
    nextScroll: 900,
    nextButton: '[data-e2e="video-switch-next-arrow"]',
    title: '[data-e2e="video-desc"], h1',
    // 实测 2026-12-18（登录态推荐流）：作者节点的 data-e2e 是 feed-video-nickname，
    // 之前写的 video-author-name / .author-name 命中 0 个 → 标题读到了、作者永远为空。
    author: '[data-e2e="feed-video-nickname"], [data-e2e="video-author-name"], .author-name',
    likeButton: '[data-e2e="video-player-digg"], [data-e2e="like-icon"]',
    // 抖音用 data-e2e-state 表示激活态（实测：已赞 = video-player-is-digged，
    // 未收藏 = video-player-no-collect）。没有 aria-pressed，也没有 .active 类。
    likeActiveStates: ['video-player-is-digged'],
    collectActiveStates: ['video-player-is-collected'],
    // 实测 2026-12-18（登录态）：抖音的评论在一个侧栏里，必须先点「评论」图标才会渲染。
    // 不点的话页面上没有任何 comment-item —— 之前 readComments 只滚动、永远读到 0 条。
    commentEntry: '[data-e2e="feed-comment-icon"], [data-e2e="comment-icon"]',
    commentList: '[data-e2e="comment-list"] [data-e2e="comment-item"], .comment-item',
    commentText: '[data-e2e="comment-content"], .comment-content',
    commentInput: '[data-e2e="comment-input"] textarea, .public-DraftEditor-content, textarea[placeholder*="善"]',
    commentSubmit: '[data-e2e="comment-publish"]',
    commentSubmitText: '发送',
    // 实测推荐流上关注按钮是 feed-follow-icon（video-player-follow 未命中）
    followButton: '[data-e2e="feed-follow-icon"], [data-e2e="video-player-follow"]',
    followButtonText: '关注',
    dmEntry: '[data-e2e="video-player-message"]',
    dmEntryText: '私信',
    dmInput: 'textarea[placeholder*="消息"], .message-input textarea',
    dmSend: '',
    dmSendText: '发送',
    // ---- 以下为回复/收藏/分享/发布，选择器均未实机校准，改版时须先核对这些 ----
    // 每条评论上的「回复」按钮（结构随页面版本变化，多半只能靠文字兜底）
    commentReplyButton: '',
    commentReplyButtonText: '回复',
    commentAuthor: '[data-e2e="comment-item"] [data-e2e="comment-author"], .comment-item .user-name',
    collectButton: '[data-e2e="video-player-collect"], [data-e2e="collect-icon"]',
    collectButtonText: '收藏',
    collectActiveClass: 'active',
    shareButton: '[data-e2e="video-player-share"], [data-e2e="share-icon"]',
    shareButtonText: '分享',
    shareDmEntry: '',
    shareDmEntryText: '私信',
    ownerSearch: 'input[placeholder*="搜索"], input[type="search"]',
    // 创作中心：上传/发布
    publishEntry: 'https://creator.douyin.com/creator-micro/content/upload',
    publishFileInput: 'input[type="file"]',
    publishTitleInput: 'input[placeholder*="标题"], textarea[placeholder*="标题"], .title-input input',
    publishSubmit: '',
    publishSubmitText: '发布',
    dmList: '',
    dmItem: '',
    dmUnreadBadge: '',
  },
  toutiao: {
    label: '头条',
    home: 'https://www.toutiao.com/',
    feed: 'https://www.toutiao.com/?wid=0',
    // 头条与抖音同属字节，登录 Cookie 同名（未实测，按同族推断）
    loginCookies: ['sessionid', 'sessionid_ss', 'sid_tt'],
    card: '.feed-card-wrapper, .video-card',
    nextScroll: 800,
    title: 'h1.article-title, .video-title',
    author: '.author-name, .user-name',
    likeButton: '.digg-icon, [class*="like"]',
    commentList: '.comment-item, [class*="comment-item"]',
    commentText: '.comment-content, [class*="comment-content"]',
    commentInput: 'textarea[placeholder*="评论"], .comment-input textarea',
    commentSubmit: 'button[class*="submit"]',
    commentSubmitText: '发布',
    followButton: '',
    followButtonText: '关注',
    dmEntry: '',
    dmEntryText: '私信',
    dmInput: 'textarea[placeholder*="消息"]',
    dmSend: '',
    dmSendText: '发送',
    commentReplyButton: '',
    commentReplyButtonText: '回复',
    commentAuthor: '.comment-item .user-name',
    collectButton: '',
    collectButtonText: '收藏',
    collectActiveClass: 'active',
    shareButton: '',
    shareButtonText: '分享',
    shareDmEntry: '',
    shareDmEntryText: '私信',
    ownerSearch: 'input[placeholder*="搜索"], input[type="search"]',
    // 头条的发布入口在 mp.toutiao.com，需单独登录
    publishEntry: 'https://mp.toutiao.com/profile_v4/xigua/upload-video',
    publishFileInput: 'input[type="file"]',
    publishTitleInput: '',
    publishSubmit: '',
    publishSubmitText: '发布',
    dmList: '',
    dmItem: '',
    dmUnreadBadge: '',
  },
  bilibili: {
    label: 'B站',
    home: 'https://www.bilibili.com/',
    // B站登录态 Cookie（SESSDATA 是主会话，DedeUserID 是用户 id）
    loginCookies: ['SESSDATA', 'DedeUserID'],
    // 实测 2026-12-18：video/online.html 会重定向回首页；首页本身就有
    // 21 个 .bili-video-card 卡片和 20 个视频链接，未登录也能看。
    // feed 直接用首页（点进去的视频详情页能读到 h1 标题）。
    feed: 'https://www.bilibili.com/',
    card: '.bili-video-card',
    nextScroll: 700,
    title: 'h1.video-title, .video-title',
    // 列表页的卡片标题（首页有 54 个可读）—— scroll 在列表页也能采样到标题。
    // 实测 2026-12-18：B站首页 .bili-video-card__info--tit 有 54 个，能读出标题。
    listTitle: '.bili-video-card__info--tit',
    author: '.up-name, .username',
    likeButton: '.video-like, .like',
    commentList: '.reply-item, .sub-reply-item',
    commentText: '.reply-content, .sub-reply-content',
    commentInput: '.reply-box textarea, textarea[placeholder*="评论"]',
    commentSubmit: '.reply-btn',
    commentSubmitText: '发布',
    followButton: '.follow-btn',
    followButtonText: '关注',
    dmEntry: '.send-msg',
    dmEntryText: '私信',
    dmInput: 'textarea[placeholder*="消息"]',
    dmSend: '',
    dmSendText: '发送',
    commentReplyButton: '',
    commentReplyButtonText: '回复',
    commentAuthor: '.reply-item .user-name, .sub-user-name',
    collectButton: '.collect-btn, [class*="collect"]',
    collectButtonText: '收藏',
    collectActiveClass: 'active',
    shareButton: '.share-btn, [class*="share"]',
    shareButtonText: '分享',
    shareDmEntry: '',
    shareDmEntryText: '私信',
    ownerSearch: 'input[placeholder*="搜索"], input[type="search"]',
    // B站创作中心
    publishEntry: 'https://member.bilibili.com/platform/upload/video/frame',
    publishFileInput: 'input[type="file"]',
    publishTitleInput: 'input[placeholder*="标题"], .video-title input',
    publishSubmit: '',
    publishSubmitText: '发布',
    dmList: '',
    dmItem: '',
    dmUnreadBadge: '',
  },
}

/** 随机停顿：把匀速变成有抖动的节奏。 */
function jitter(baseMs, spreadMs = 0.5) {
  const low = baseMs * (1 - spreadMs / 2)
  const high = baseMs * (1 + spreadMs / 2)
  return Math.round(low + Math.random() * (high - low))
}

/** 「每次滑动停顿（毫秒）」：设置页 min=200，上限 30000；0 / 乱填回默认 1200。 */
export function normalizeScrollPause(value) {
  const ms = Number(value)
  if (!Number.isFinite(ms) || ms <= 0) return 1200
  return Math.min(30000, Math.max(200, Math.round(ms)))
}

/**
 * 生成「这个按钮现在是不是已激活」的页面内表达式。
 *
 * 各平台标记方式不同：有的用 aria-pressed，有的加 .active 类，
 * 抖音用的是 data-e2e-state 的值（实测：已赞 = 'video-player-is-digged'，
 * 未收藏 = 'video-player-no-collect'）。只认 aria-pressed/.active 会导致
 * 明明点成功了却回读不到、报「未生效」—— 点赞踩过这个坑。
 */
function pressedExpr(varName, activeStates) {
  const parts = [
    `${varName}.getAttribute('aria-pressed') === 'true'`,
    `${varName}.classList.contains('active')`,
    `${varName}.classList.contains('liked')`,
  ]
  if (Array.isArray(activeStates) && activeStates.length > 0) {
    parts.push(`${JSON.stringify(activeStates)}.includes(${varName}.getAttribute('data-e2e-state'))`)
  }
  return `(${parts.join(' || ')})`
}

/**
 * 按可见文字点按钮。
 *
 * 原生 CSS 没有 :has-text()。这里在页面上下文里遍历候选元素，匹配
 * innerText 完全相等或以它开头的那个，再点。找不到返回 false。
 */
async function clickByText(page, selector, text) {
  if (!text) return false
  const expression = `(() => {
    const wanted = ${JSON.stringify(String(text))};
    const nodes = document.querySelectorAll(${JSON.stringify(selector || 'button, [role="button"], a, span, div')});
    for (const el of nodes) {
      const label = (el.innerText || '').trim();
      if (!label) continue;
      if (label === wanted || label.startsWith(wanted)) {
        // 只点最内层的那个，避免点到外层容器连带触发别的行为
        if (el.querySelector('button, [role="button"]')) continue;
        el.scrollIntoView({ block: 'center' });
        el.click();
        return true;
      }
    }
    return false;
  })()`
  return Boolean(await page.eval(expression).catch(() => false))
}

/** 从文本里粗略抽互动量，用于判断这条内容值不值得停。 */
function parseCount(text) {
  const value = String(text ?? '').trim()
  if (!value) return 0
  const match = value.match(/([\d.]+)\s*(万|w|W|k|K)?/)
  if (!match) return 0
  const number = Number(match[1])
  if (!Number.isFinite(number)) return 0
  const unit = match[2]
  if (unit === '万' || unit === 'w' || unit === 'W') return Math.round(number * 10000)
  if (unit === 'k' || unit === 'K') return Math.round(number * 1000)
  return Math.round(number)
}

/**
 * 单个平台的会话。持有一个 Page，暴露平台语义的动作。
 *
 * 每个动作都返回结构化结果，包含 ok 和实际读到的内容——上层要能据此判断
 * 到底发生了什么，而不是只拿到一句"已完成"。
 */
export class PlatformSession {
  constructor(page, platformKey, { log, ownerName, scrollPauseMs } = {}) {
    this.page = page
    this.key = platformKey
    this.spec = PLATFORMS[platformKey]
    this.log = log ?? (() => {})
    this.ownerName = String(ownerName ?? '').trim()
    if (!this.spec) throw new Error(`未知平台: ${platformKey}`)
    // 设置页「每次滑动停顿（毫秒）」（shortvideo.scrollPauseMs）。以前该设置没被读过：
    // 刷视频时写死 1200ms，用户在设置里改成 300 或 3000 都不变。给个合法区间兜底。
    this.scrollPauseMs = normalizeScrollPause(scrollPauseMs)
  }

  /** 打开推荐流。 */
  async openFeed() {
    await this.page.goto(this.spec.feed)
    await delay(jitter(2500, 0.4))
    return { ok: true, url: await this.page.url(), platform: this.key }
  }

  /**
   * 进入第一个视频内容（点第一个卡片）。
   *
   * 为什么需要：B站 首页是卡片列表（`.bili-video-card`），标题在**详情页**的 h1 上。
   * 只 open 推荐流的话，`current()` 在首页读不到标题 —— 之前没有任何动作能把
   * 页面送进详情页，这条链路是断的。enter 补上这一步：点第一个有链接的卡片 →
   * 等详情页加载 → 返回 current() 的读取结果。
   *
   * 实测 2026-12-18：B站首页 21 个 .bili-video-card 里只有 8 个是真卡片
   * （含 a[href*="/video/"]），其余 13 个是 skeleton 骨架（没链接、点了不动）。
   * 所以必须先筛出有链接的卡片 —— 不能直接点第一个。
   *
   * 抖音的 feed 就是单条播放流（没有卡片），所以对它来说 enter 等同于读当前。
   */
  async enter() {
    const cardSelector = this.spec.card
    let clicked = false
    let via = null
    if (cardSelector) {
      // 筛出「有链接的真卡片」再点；没有链接卡片的试第一个并 click
      clicked = await this.page.eval(
        `(() => {
           const cards = [...document.querySelectorAll(${JSON.stringify(cardSelector)})];
           if (cards.length === 0) return false;
           const real = cards.find((c) => c.querySelector('a[href*="/video/"]')) || cards[0];
           real.scrollIntoView({ block: 'center' });
           const link = real.querySelector('a[href*="/video/"]') || real.querySelector('a[href]');
           if (link && link.href) { location.assign(link.href); return true; }
           real.click();
           return true;
         })()`,
      ).catch(() => false)
      via = 'card'
    }
    if (!clicked) {
      // 没有卡片选择器（如抖音）或卡片没点到 → 直接读当前
      return { ...(await this.current()), entered: false, via: null, note: '没有可点的视频卡片：这个平台的 feed 本身就是单条播放流' }
    }
    // 等详情页加载
    await delay(jitter(2800, 0.4))
    const snapshot = await this.current()
    const entered = snapshot.ok === true
    const result = { ...snapshot, entered, via, cardSelector }
    if (!entered) {
      // 点了卡片但没读到标题 —— 如实说明（可能是 skeleton、没跳转、或加载慢）
      result.note = '点了卡片但没读到标题：可能点到的是 skeleton 骨架、页面没跳转、或详情页还没加载完'
    }
    return result
  }

  /**
   * 看当前这条内容：标题、作者、页面地址。
   *
   * 注意 ok 的判据只能是「真读到标题」。以前写成 `Boolean(title || url)`，
   * 而 url 几乎永远非空 —— 结果页面上什么都没读到时也报 ok:true，
   * 正是本项目明令禁止的假成功。读不到就如实说读不到。
   */
  async current() {
    const [title, author, url] = await Promise.all([
      this.page.text(this.spec.title),
      this.page.text(this.spec.author),
      this.page.url(),
    ])
    const cleanTitle = (title || '').replace(/\s+/g, ' ').trim()
    const cleanAuthor = (author || '').replace(/\s+/g, ' ').trim()
    const result = {
      ok: cleanTitle.length > 0,
      platform: this.key,
      title: cleanTitle.slice(0, 200),
      author: cleanAuthor.slice(0, 80),
      url: url ?? null,
    }
    if (!result.ok) {
      result.error = '读不到当前内容的标题：页面可能还没进到视频详情、需要登录，或平台改版让选择器失效'
      result.selector = this.spec.title
      result.hint = this.key === 'douyin'
        // 抖音：未登录时推荐页有 <video> 但 src 为空、没有视频描述节点 —— 平台不给内容
        ? '先 open 打开推荐流，在浏览器窗口里手动登录后再试。'
          + '实测未登录时抖音页面有 <video> 但 src 为空、也没有视频描述节点 —— 平台不给内容，不是选择器写错；'
          + '登录后仍为空才说明选择器需要按平台当前 DOM 校准'
        : this.key === 'bilibili'
          // B站：首页是卡片列表（.bili-video-card），标题在详情页的 h1 上 ——
          // 所以从首页读不到标题是正常的；点进任意一个视频详情页就能读到
          ? 'B站首页是视频卡片列表，标题在视频详情页的 h1 上 —— 需要先打开一个视频详情页。'
            + '实测：点进任意 /video/BV... 详情页，h1 能读到标题（未登录也能读）'
          : '先 open 打开推荐流，在浏览器窗口里手动登录后再试；仍为空说明选择器需要按平台当前 DOM 校准'
    }
    return result
  }

  /**
   * 刷：滚过 count 条，每条之间停一会儿。
   *
   * 返回途中看到的标题样本，让上层知道刷到了什么。滚动本身成功就算 ok，
   * 但如果一条标题都没读到，要额外标出来 —— 否则用户以为刷到了内容、其实一个字没读。
   */
  async scroll(count = 5) {
    const seen = []
    const pauseMs = this.scrollPauseMs ?? 1200
    for (let index = 0; index < count; index++) {
      // 有「下一个」按钮的平台（抖音推荐流）就点按钮切视频 —— 那个页面整页不可滚，
      // 内容容器的滚动条也只够放一条视频，滚不动下一条。
      let switched = false
      if (this.spec.nextButton) {
        switched = await this.page
          .eval(`(() => { const b = document.querySelector(${JSON.stringify(this.spec.nextButton)}); if (!b) return false; b.click(); return true })()`)
          .catch(() => false)
      }
      if (!switched) {
        await this.page.scroll(this.spec.nextScroll, { settleMs: jitter(pauseMs, 0.5) })
      } else {
        await delay(jitter(pauseMs, 0.4))
      }
      // 先试详情页标题（current），读不到再试列表页的卡片标题（listTitle）。
      // 实测 2026-12-18：B站首页是卡片列表，h1 根本不存在 —— 不试 listTitle
      // 的话 scroll 在首页永远 seen:[]（之前就是这样）。
      const sample = await this.current()
      if (sample.title) {
        // 同一条视频重复出现时不要记多次 —— 之前「刷 3 次」返回 3 个一模一样的标题，
        // 看着像刷到了 3 条，其实一直停在同一条。只记变化。
        if (seen[seen.length - 1] !== sample.title) seen.push(sample.title)
      } else if (this.spec.listTitle) {
        // 取还没见过的新标题（每次滚动新卡片会露出来）—— 取第一个没见过的
        const list = await this.page.texts(this.spec.listTitle, 50).catch(() => [])
        const titles = list.map((t) => String(t ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean)
        const fresh = titles.find((t) => !seen.includes(t))
        if (fresh !== undefined) seen.push(fresh)
        else if (titles.length > 0) seen.push(titles[0])
      }
      await delay(jitter(800, 0.6))
    }
    const result = { ok: true, scrolled: count, seen }
    if (seen.length === 0) {
      result.warning = '滚动已执行，但一条标题都没读到：可能没登录、还在登录墙，或平台改版让选择器失效'
      result.selector = this.spec.listTitle ? `${this.spec.title} / ${this.spec.listTitle}` : this.spec.title
    }
    return result
  }

  /** 读当前页面的评论。 */
  async readComments(limit = 10) {
    // 先把评论区滚进视野，否则懒加载不触发。
    // 实测 2026-12-18：评论未加载时 .reply-item 根本不存在 —— 这时
    // querySelector(commentList) 拿不到元素，scrollIntoView 无从下手。
    // 所以：找不到评论元素就滚页面本身（window.scrollTo 到底部）触发加载。
    const sel = JSON.stringify(this.spec.commentList)
    // 有的平台评论在侧栏里，要先点「评论」图标才渲染（抖音）。
    // 已经能拿到 comment-item 就不用再点，避免把面板点关。
    const entry = this.spec.commentEntry
    if (entry) {
      const already = await this.page
        .eval(`(() => document.querySelectorAll(${sel}).length > 0)()`)
        .catch(() => false)
      if (already !== true) {
        await this.page
          .eval(`(() => { const el = document.querySelector(${JSON.stringify(entry)}); if (!el) return false; el.click(); return true })()`)
          .catch(() => {})
        await delay(jitter(2000, 0.4))
      }
    }
    await this.page.eval(
      `(() => {
         const el = document.querySelector(${sel});
         if (el) { el.scrollIntoView({ block: 'center' }); return true; }
         window.scrollTo(0, document.body.scrollHeight || document.documentElement.scrollHeight);
         return false;
       })()`,
    ).catch(() => {})
    await delay(jitter(1500, 0.4))
    let raw = await this.page.texts(this.spec.commentList, limit)
    // 滚了一次还没出来 → 再滚一次并等久一点（懒加载慢）
    if (raw.length === 0) {
      await this.page.eval(
        `(() => { window.scrollTo(0, document.body.scrollHeight || document.documentElement.scrollHeight); return true })()`,
      ).catch(() => {})
      await delay(jitter(1500, 0.4))
      raw = await this.page.texts(this.spec.commentList, limit)
    }
    const comments = raw.map((text) => text.replace(/\s+/g, ' ').trim()).filter((text) => text && text.length > 1)
    const result = { ok: comments.length > 0, count: comments.length, comments }
    if (comments.length === 0) {
      result.selector = this.spec.commentList
      // 实测 2026-12-18：B站未登录时详情页正文里完全没有「评论」二字，
      // 类名里也找不到 comment/reply 相关节点，没有 shadow root，
      // 两个 iframe 也不是评论（leader-election / cols）。→ 未登录不渲染评论区。
      result.hint = '评论区没有加载出内容：可能还没滚到评论区、平台要求登录、或选择器失效（平台改版）。'
        + '实测 B站未登录时详情页根本不渲染评论区（正文无「评论」二字、无 reply/comment 类名节点）'
    }
    return result
  }

  /** 发一条评论。 */
  async comment(text) {
    const body = String(text ?? '').trim()
    if (!body) return { ok: false, error: '评论内容为空' }
    try {
      await this.page.click(this.spec.commentInput)
      await delay(jitter(400, 0.4))
      await this.page.type(this.spec.commentInput, body)
      await delay(jitter(700, 0.4))
      let submitted = false
      if (this.spec.commentSubmit) {
        submitted = await this.page.eval(
          `(() => { const el = document.querySelector(${JSON.stringify(this.spec.commentSubmit)}); if (!el) return false; el.click(); return true })()`,
        ).catch(() => false)
      }
      if (!submitted) {
        submitted = await clickByText(this.page, 'button, [role="button"], span, div', this.spec.commentSubmitText)
      }
      if (!submitted) return { ok: false, error: '找不到评论发送按钮，平台可能改版了', drafted: body }
      await delay(jitter(1400, 0.4))
      // 验证：发完之后输入框应该被清空
      const left = await this.page.eval(
        `(() => { const el = document.querySelector(${JSON.stringify(this.spec.commentInput)}); return el ? (el.value ?? el.innerText ?? '') : '' })()`,
      ).catch(() => null)
      return { ok: true, sent: body, verified: !left, remaining: left }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) }
    }
  }

  /** 点赞当前内容。 */
  async like() {
    try {
      const state = await this.page.eval(
        `(() => {
           const el = document.querySelector(${JSON.stringify(this.spec.likeButton)});
           if (!el) return 'missing';
           const pressed = ${pressedExpr('el', this.spec.likeActiveStates)};
           if (pressed) return 'already';
           el.click();
           return 'clicked';
         })()`,
      )
      await delay(jitter(900, 0.5))
      if (state === 'missing') {
        return { ok: false, state, error: '找不到点赞按钮，可能未登录、当前页面不是视频详情、或平台改版' }
      }
      if (state === 'already') {
        return { ok: true, state, verified: true }
      }
      // 回读：点完之后按钮真的进入「已赞」态才算成功（按平台激活标记判断）
      const verified = await this.page.eval(
        `(() => {
           const el = document.querySelector(${JSON.stringify(this.spec.likeButton)});
           if (!el) return false;
           return ${pressedExpr('el', this.spec.likeActiveStates)};
         })()`,
      ).catch(() => false)
      if (!verified) {
        return { ok: false, state, error: '点了点赞按钮但状态没变（未生效）—— 可能未登录，或时间太短还没刷新' }
      }
      return { ok: true, state, verified: true }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) }
    }
  }

  /** 关注当前作者。 */
  async follow() {
    try {
      let state = await this.page.eval(
        `(() => {
           const el = document.querySelector(${JSON.stringify(this.spec.followButton || '__none__')});
           if (!el) return 'missing';
           const label = (el.innerText || '').trim();
           if (label.includes('已关注')) return 'already';
           el.click();
           return 'clicked';
         })()`,
      ).catch(() => 'missing')
      if (state === 'missing') {
        // 兜底：按文字找。多个"关注"按钮时可能点到推荐位上的，只做一次尝试。
        const clicked = await clickByText(this.page, 'button, [role="button"]', this.spec.followButtonText)
        state = clicked ? 'clicked' : 'missing'
      }
      await delay(jitter(1100, 0.4))
      if (state === 'missing') return { ok: false, error: '找不到关注按钮，可能已关注或页面结构变了', state }
      // 回读：点完后按钮是否变成「已关注」/ 带上了 active 类 —— 才算真关注上
      const verified = await this.page.eval(
        `(() => {
           const el = document.querySelector(${JSON.stringify(this.spec.followButton || '__none__')});
           if (!el) return false;
           const label = (el.innerText || '').trim();
           return label.includes('已关注') || el.classList.contains('active') || el.getAttribute('aria-pressed') === 'true';
         })()`,
      ).catch(() => false)
      if (state === 'already' || verified) return { ok: true, state, verified: true }
      if (!verified) return { ok: false, state, verified: false, error: '点了关注按钮但状态没变（未生效）—— 可能未登录，或时间太短还没刷新' }
      return { ok: false, state, verified: false, error: '关注未验证生效' }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) }
    }
  }

  /** 给当前作者发私信。 */
  async dm(text) {
    const body = String(text ?? '').trim()
    if (!body) return { ok: false, error: '私信内容为空' }
    try {
      let opened = false
      if (this.spec.dmEntry) {
        opened = await this.page.eval(
          `(() => { const el = document.querySelector(${JSON.stringify(this.spec.dmEntry)}); if (!el) return false; el.click(); return true })()`,
        ).catch(() => false)
      }
      if (!opened) {
        opened = await clickByText(this.page, 'button, [role="button"], span', this.spec.dmEntryText)
      }
      if (!opened) return { ok: false, error: '找不到私信入口' }
      await delay(jitter(1200, 0.4))
      await this.page.type(this.spec.dmInput, body)
      await delay(jitter(600, 0.4))
      let sent = false
      if (this.spec.dmSend) {
        sent = await this.page.eval(
          `(() => { const el = document.querySelector(${JSON.stringify(this.spec.dmSend)}); if (!el) return false; el.click(); return true })()`,
        ).catch(() => false)
      }
      if (!sent) sent = await clickByText(this.page, 'button, [role="button"]', this.spec.dmSendText)
      await delay(jitter(1200, 0.4))
      if (!sent) return { ok: false, error: '找不到发送按钮', drafted: body }
      return { ok: true, sent: body }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) }
    }
  }

  /**
   * 回复第 index 条评论。
   *
   * 优先点那条评论自带的「回复」按钮；找不到就退化成在评论区 @ 对方发一条，
   * 但必须如实标明 strategy，不能让上层以为真的挂到了那条评论下面。
   */
  async replyComment(text, { index = 0 } = {}) {
    const body = String(text ?? '').trim()
    if (!body) return { ok: false, error: '回复内容为空' }
    try {
      const listing = await this.readComments(Math.max(10, index + 10))
      if (!listing.ok || listing.comments.length <= index) {
        return { ok: false, error: `评论不足，找不到第 ${index + 1} 条`, available: listing.comments }
      }
      const target = listing.comments[index]

      // 1) 尝试点那条评论的「回复」按钮
      const clicked = await this.page.eval(
        `(() => {
           const items = Array.from(document.querySelectorAll(${JSON.stringify(this.spec.commentList)}));
           const el = items[${Number(index)}];
           if (!el) return 'no-item';
           const scope = el.parentElement || el;
           let btn = ${this.spec.commentReplyButton ? `scope.querySelector(${JSON.stringify(this.spec.commentReplyButton)})` : 'null'};
           if (!btn) {
             const wanted = ${JSON.stringify(this.spec.commentReplyButtonText || '回复')};
             const nodes = Array.from(scope.querySelectorAll('button, [role="button"], span, div'));
             btn = nodes.find((node) => (node.innerText || '').trim() === wanted) || null;
           }
           if (!btn) return 'no-button';
           btn.click();
           return 'clicked';
         })()`,
      ).catch(() => 'error')

      if (clicked === 'clicked') {
        await delay(jitter(700, 0.4))
        await this.page.click(this.spec.commentInput)
        await this.page.type(this.spec.commentInput, body)
        await delay(jitter(500, 0.4))
        let submitted = false
        if (this.spec.commentSubmit) {
          submitted = await this.page
            .eval(`(() => { const el = document.querySelector(${JSON.stringify(this.spec.commentSubmit)}); if (!el) return false; el.click(); return true })()`)
            .catch(() => false)
        }
        if (!submitted) {
          submitted = await clickByText(this.page, 'button, [role="button"], span, div', this.spec.commentSubmitText)
        }
        await delay(jitter(1200, 0.4))
        if (!submitted) return { ok: false, error: '找不到评论发送按钮', drafted: body, strategy: 'inline-reply' }
        return { ok: true, strategy: 'inline-reply', repliedTo: target.slice(0, 80), text: body }
      }

      // 2) 兜底：@ 对方发一条
      const fallback = await this.comment(`@${target.slice(0, 12)} ${body}`)
      if (!fallback.ok) {
        return { ok: false, error: `找不到「回复」按钮（${clicked}），兜底 @ 也失败：${fallback.error}`, available: listing.comments }
      }
      return {
        ok: true,
        strategy: 'fallback-mention',
        repliedTo: target.slice(0, 80),
        text: body,
        note: '没有挂到那条评论下面，而是在评论区 @ 了对方',
      }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) }
    }
  }

  /** 回复最新一条私信。 */
  async replyDm(text) {
    const body = String(text ?? '').trim()
    if (!body) return { ok: false, error: '私信内容为空' }
    if (!this.spec.dmList && !this.spec.dmItem) {
      return { ok: false, error: '该平台未配置私信列表选择器（dmList/dmItem），无法定位最新会话' }
    }
    try {
      const opened = await this.page.eval(
        `(() => {
           const entry = document.querySelector(${JSON.stringify(this.spec.dmList || this.spec.dmItem)});
           if (!entry) return 'no-list';
           entry.click();
           return 'ok';
         })()`,
      ).catch(() => 'error')
      if (opened !== 'ok') return { ok: false, error: `打不开私信列表（${opened}）` }
      await delay(jitter(1000, 0.4))
      const last = await this.page.text(this.spec.dmItem).catch(() => '')
      if (!last) return { ok: false, error: '私信列表是空的，没有可回复的会话' }
      await this.page.click(this.spec.dmItem)
      await delay(jitter(900, 0.4))
      await this.page.click(this.spec.dmInput)
      await this.page.type(this.spec.dmInput, body)
      await delay(jitter(500, 0.4))
      let sent = false
      if (this.spec.dmSend) {
        sent = await this.page
          .eval(`(() => { const el = document.querySelector(${JSON.stringify(this.spec.dmSend)}); if (!el) return false; el.click(); return true })()`)
          .catch(() => false)
      }
      if (!sent) sent = await clickByText(this.page, 'button, [role="button"]', this.spec.dmSendText)
      await delay(jitter(1100, 0.4))
      if (!sent) return { ok: false, error: '找不到私信发送按钮', drafted: body }
      return { ok: true, repliedTo: last.replace(/\s+/g, ' ').slice(0, 80), text: body }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) }
    }
  }

  /** 收藏当前内容，并回读按钮状态确认。 */
  async collect() {
    try {
      const selector = this.spec.collectButton
      const result = await this.page.eval(
        `(() => {
           let el = ${selector ? `document.querySelector(${JSON.stringify(selector)})` : 'null'};
           if (!el) {
             const wanted = ${JSON.stringify(this.spec.collectButtonText || '收藏')};
             const nodes = Array.from(document.querySelectorAll('button, [role="button"], span, div'));
             el = nodes.find((node) => {
               const label = (node.innerText || '').trim();
               return label === wanted && !node.querySelector('button');
             }) || null;
           }
           if (!el) return { state: 'missing' };
           const cls = ${JSON.stringify(this.spec.collectActiveClass || 'active')};
           const activeStates = ${JSON.stringify(this.spec.collectActiveStates ?? [])};
           const before = el.className.includes(cls) || (el.getAttribute('aria-pressed') === 'true')
             || activeStates.includes(el.getAttribute('data-e2e-state'));
           if (before) return { state: 'already' };
           el.click();
           return { state: 'clicked' };
         })()`,
      )
      if (!result || result.state === 'missing') {
        return { ok: false, error: '找不到收藏按钮，平台可能改版', collected: false }
      }
      if (result.state === 'already') return { ok: true, collected: true, verified: true, state: 'already' }

      await delay(jitter(900, 0.5))
      // 回读：类名/aria 变了才算真收藏上
      const after = await this.page.eval(
        `(() => {
           const cls = ${JSON.stringify(this.spec.collectActiveClass || 'active')};
           let el = ${selector ? `document.querySelector(${JSON.stringify(selector)})` : 'null'};
           if (!el) {
             const wanted = ${JSON.stringify(this.spec.collectButtonText || '收藏')};
             const nodes = Array.from(document.querySelectorAll('button, [role="button"], span, div'));
             el = nodes.find((node) => (node.innerText || '').trim() === wanted) || null;
           }
           if (!el) return false;
           return el.className.includes(cls) || el.getAttribute('aria-pressed') === 'true'
             || (el.innerText || '').includes('已收藏')
             || ${JSON.stringify(this.spec.collectActiveStates ?? [])}.includes(el.getAttribute('data-e2e-state'));
         })()`,
      ).catch(() => false)
      return {
        // ok 只能跟验证结果走：点完读不到状态变化 → 不能报 ok:true（那是假成功）。
        // 之前写死 ok:true，于是 ok:true 但 verified:false / collected:false 三个字段打架。
        ok: Boolean(after),
        collected: Boolean(after),
        verified: Boolean(after),
        state: after ? 'collected' : 'clicked-unverified',
        note: after ? '' : '点了收藏按钮，但读不到状态变化，不确定是否真的收藏成功',
      }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) }
    }
  }

  /**
   * 给主人分享当前内容。
   *
   * 主人是谁必须外部配置——插件猜不出来。没配就如实报错。
   */
  async shareToOwner({ note } = {}) {
    if (!this.ownerName) {
      return { ok: false, error: '未配置主人账号名（shortvideo.ownerName），无法确定要分享给谁' }
    }
    try {
      const current = await this.current()
      if (!current.ok) return { ok: false, error: '读不到当前内容，可能还没打开视频页' }
      const extra = String(note ?? '').trim()
      const payload = [
        extra,
        `《${current.title || '无标题'}》${current.author ? ' - ' + current.author : ''}`,
        current.url ?? '',
      ].filter(Boolean).join('\n')

      // 1) 点分享
      let opened = false
      if (this.spec.shareButton) {
        opened = await this.page
          .eval(`(() => { const el = document.querySelector(${JSON.stringify(this.spec.shareButton)}); if (!el) return false; el.click(); return true })()`)
          .catch(() => false)
      }
      if (!opened) opened = await clickByText(this.page, 'button, [role="button"], span, div', this.spec.shareButtonText)
      if (!opened) return { ok: false, error: '找不到分享按钮，平台可能改版', payload }

      await delay(jitter(900, 0.4))

      // 2) 走「分享 → 私信」
      let toDm = false
      if (this.spec.shareDmEntry) {
        toDm = await this.page
          .eval(`(() => { const el = document.querySelector(${JSON.stringify(this.spec.shareDmEntry)}); if (!el) return false; el.click(); return true })()`)
          .catch(() => false)
      }
      if (!toDm) toDm = await clickByText(this.page, 'button, [role="button"], span, div', this.spec.shareDmEntryText)
      // 实测 2026-12-18（抖音，已登录）：抖音的分享面板一打开就是「分享给朋友」好友列表
      // （有搜索框 input[placeholder*="搜索"] + 好友条目），**没有「私信」按钮**。
      // 所以抖音跳过这步直接去搜主人；不是失败。
      if (!toDm && this.key === 'douyin') toDm = true
      if (!toDm) {
        return {
          ok: false,
          // 实测 2026-12-18：B站分享面板只有 动态/微信/QQ/QQ空间/微博，没有「私信」选项
          // —— 用「分享→私信」这条路在 B站 结构上不存在。照实说，别让用户以为只是没找到。
          error: this.key === 'bilibili'
            ? 'B站分享面板只有「动态/微信/QQ/QQ空间/微博」，没有「私信」选项 —— 分享→私信这条路在 B站 走不通。'
              + 'payload 已把标题/链接准备好，可走别的渠道发给主人'
            : '分享面板打开了，但找不到「私信」入口；当前实现只会用私信分享，不点「复制链接」之类的副作用按钮',
          payload,
        }
      }

      await delay(jitter(1000, 0.4))

      // 3) 搜主人
      try {
        await this.page.click(this.spec.ownerSearch)
        await this.page.type(this.spec.ownerSearch, this.ownerName)
        await delay(jitter(1200, 0.4))
        const picked = await clickByText(this.page, 'div, li, span', this.ownerName)
        if (!picked) return { ok: false, error: `搜到了但点不开「${this.ownerName}」，可能没这个好友`, payload }
      } catch (error) {
        return { ok: false, error: `搜索主人失败：${String(error?.message ?? error)}`, payload }
      }

      await delay(jitter(900, 0.4))
      await this.page.click(this.spec.dmInput)
      await this.page.type(this.spec.dmInput, payload)
      await delay(jitter(500, 0.4))
      let sent = false
      if (this.spec.dmSend) {
        sent = await this.page
          .eval(`(() => { const el = document.querySelector(${JSON.stringify(this.spec.dmSend)}); if (!el) return false; el.click(); return true })()`)
          .catch(() => false)
      }
      if (!sent) sent = await clickByText(this.page, 'button, [role="button"]', this.spec.dmSendText)
      await delay(jitter(1100, 0.4))
      if (!sent) return { ok: false, error: '找不到发送按钮', payload }
      return {
        ok: true,
        shared: { title: current.title, author: current.author, url: current.url },
        to: this.ownerName,
      }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) }
    }
  }

  /**
   * 发视频。
   *
   * 上传本地文件必须走 CDP 的 DOM.setFileInputFiles；Page 没这个能力就直接说不行，
   * 不做任何"看起来发了"的假动作。
   */
  async publish({ filePath, title, tags, coverPath } = {}) {
    if (!filePath) return { ok: false, error: '缺少文件路径（filePath）' }
    // 文件不存在就别去 goto 发布页了 —— 白跑一趟浏览器导航，还可能在登录后
    // 把不存在的路径塞给 setFileInputFiles 得到奇怪错误。
    try {
      if (!fs.existsSync(filePath)) return { ok: false, error: `视频文件不存在：${filePath}` }
    } catch (error) {
      return { ok: false, error: `检查视频文件失败：${String(error?.message ?? error)}` }
    }
    const canSetFiles = typeof this.page.setFileInputFiles === 'function'
    if (!canSetFiles) {
      return {
        ok: false,
        error: '当前 Page 不支持本地文件上传（缺少 setFileInputFiles），发视频需要该能力',
      }
    }
    if (!this.spec.publishEntry) return { ok: false, error: '该平台未配置发布入口（publishEntry）' }
    try {
      await this.page.goto(this.spec.publishEntry)
      await delay(jitter(2500, 0.4))

      const login = await this.checkLogin()
      if (!login.loggedIn) {
        return { ok: false, stage: 'login', error: '创作中心未登录，请先手动登录', hint: login.hint }
      }

      await this.page.setFileInputFiles(this.spec.publishFileInput, filePath)
      await delay(jitter(3000, 0.4))

      const text = [String(title ?? '').trim(), (tags ?? []).map((tag) => `#${String(tag).replace(/^#/, '')}`).join(' ')]
        .filter(Boolean).join(' ')
      if (text && this.spec.publishTitleInput) {
        await this.page.click(this.spec.publishTitleInput).catch(() => {})
        await this.page.type(this.spec.publishTitleInput, text).catch(() => {})
        await delay(jitter(700, 0.4))
      }
      if (coverPath && typeof this.page.setFileInputFiles === 'function') {
        // 封面上传框通常是第二个 file input；找不到就跳过，不阻塞发布
        await this.page.setFileInputFiles('input[type="file"][accept*="image"]', coverPath).catch(() => {})
      }

      let submitted = false
      if (this.spec.publishSubmit) {
        submitted = await this.page
          .eval(`(() => { const el = document.querySelector(${JSON.stringify(this.spec.publishSubmit)}); if (!el) return false; el.click(); return true })()`)
          .catch(() => false)
      }
      if (!submitted) submitted = await clickByText(this.page, 'button, [role="button"], span, div', this.spec.publishSubmitText)
      if (!submitted) {
        return {
          ok: false,
          stage: 'filled',
          error: '视频已上传、标题已填，但找不到发布按钮——请人工确认后手动点发布',
          filePath,
          title: text,
        }
      }
      await delay(jitter(3000, 0.4))
      return { ok: true, stage: 'submitted', url: await this.page.url().catch(() => null), filePath, title: text }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error), stage: 'error' }
    }
  }

  /**
   * 「做视频」：这一层只产出制作配方，不碰 ffmpeg。
   *
   * 真正渲染由上层执行（需要子进程），把 ffmpeg 是否可用作为入参传进来，
   * 避免平台层偷偷 spawn 进程。
   */
  async createVideo(plan = {}, { ffmpegAvailable = false } = {}) {
    const topic = String(plan.topic ?? '').trim()
    if (!topic) return { ok: false, error: '缺少主题（topic）' }
    const duration = Math.max(5, Math.min(600, Number(plan.duration) || 30))
    const aspect = String(plan.aspect ?? '9:16')
    const style = String(plan.style ?? '口播')

    // 调用方可以直接给分镜稿（真正有内容的旁白），没给才退回按段数自动切。
    // 这样 AI 写好的稿子能原样进视频，而不是永远渲染那句「讲一个具体点」。
    const supplied = Array.isArray(plan.scenes) ? plan.scenes.filter((s) => s && typeof s === 'object') : []
    let scenes
    if (supplied.length > 0) {
      const secondsEach = Math.max(1, Math.round(duration / supplied.length))
      scenes = supplied.slice(0, 40).map((scene, index) => ({
        index: index + 1,
        seconds: Math.max(1, Math.min(300, Number(scene.seconds) || secondsEach)),
        heading: String(scene.heading ?? scene.title ?? `${topic} · 第 ${index + 1} 段`).slice(0, 120),
        narrationHint: String(scene.narrationHint ?? scene.text ?? scene.narration ?? '').slice(0, 400),
      }))
    } else {
      const count = Math.max(1, Math.ceil(duration / 8))
      const perScene = Math.round(duration / count)
      scenes = Array.from({ length: count }, (_, index) => ({
        index: index + 1,
        seconds: perScene,
        heading: `${topic} · 第 ${index + 1} 段`,
        narrationHint: index === 0 ? '抛问题、给钩子' : index === count - 1 ? '收尾、引导评论' : '讲一个具体点',
      }))
    }

    const recipe = {
      topic,
      duration,
      aspect,
      style,
      scenes,
      suggestedTools: ['ffmpeg', 'edge-tts（可选，配音）', 'Pillow / canvas（可选，字幕底图）'],
      ffmpegTemplate:
        'ffmpeg -y -f concat -safe 0 -i {input} -vf "scale=-2:1920,crop=1080:1920" -c:v libx264 -preset veryfast -crf 23 -c:a aac {output}',
    }

    return {
      ok: true,
      recipe,
      envCheck: {
        ffmpeg: Boolean(ffmpegAvailable),
        hint: ffmpegAvailable
          ? '可以直接渲染'
          : '本机没有 ffmpeg。装好 ffmpeg 并加入 PATH 后，用 recipe.ffmpegTemplate 渲染；在那之前只能产出脚本和分镜',
      },
    }
  }

  /**
   * 当前页面是不是登录态——没登录什么都做不了，要早点说清楚。
   *
   * 判据：只有「看到用户头像/用户信息」并且页面没有登录提示，才算已登录。
   * 两者都不成立时不要给空 hint —— 用户会以为只是"未知状态"。
   * 分两种未登录说清楚：
   *   - 页面明说需要登录 → 去浏览器窗口手动登录一次
   *   - 没看到头像也没看到登录提示 → 页面可能还没加载完 / 停在登录墙 / 平台改版
   *     → 如实说「未检测到登录态」，并告诉用户怎么确认
   *
   * 2026-12-18 实测（CDP 直查抖音未登录页面）：
   *   页面有 <video> 元素但 src 为空、readyState=0、paused=true；
   *   [data-e2e="video-desc"] 与 h1 都是 0 个；正文只有导航/版权约 10k 字。
   *   说明未登录时抖音根本不提供视频内容 —— 读不到标题不是选择器错，
   *   而是平台行为。所以这些动作在未登录时会如实报错，不假装刷到了内容。
   */
  async checkLogin() {
    // 判据一（最强）：登录 Cookie。sessionid / sid_tt / SESSDATA 这类是 httpOnly，
    // document.cookie 读不到，只能走 CDP Network.getCookies。
    // 实测 2026-12-18：用户已登录抖音时这里能读到 sessionid/sessionid_ss/sid_tt/uid_tt，
    // 而页面头像其实是 <span class="semi-avatar">，旧选择器 img[class*="avatar"] 命中 0 个
    // → 明明登录着却报未登录。所以先看 cookie，不能只信 DOM。
    const wanted = Array.isArray(this.spec.loginCookies) ? this.spec.loginCookies : []
    let cookieNames = null
    let cookieError = null
    if (wanted.length > 0 && typeof this.page.cdp === 'function') {
      try {
        const res = await this.page.cdp('Network.getCookies', { urls: [this.spec.home] })
        const cookies = res?.cookies
        if (Array.isArray(cookies)) cookieNames = cookies.map((c) => String(c?.name ?? ''))
        else cookieError = 'CDP 没返回 cookies 数组'
      } catch (error) {
        cookieError = String(error?.message ?? error)
      }
    }
    const hitCookies = cookieNames === null ? [] : wanted.filter((name) => cookieNames.includes(name))
    const cookieLoggedIn = hitCookies.length > 0

    // 判据二（兜底）：DOM。选择器放宽到任何含 avatar 的元素（span 也算），
    // 并且页面上没有登录提示。
    const raw = await this.page.eval(
      `(() => {
         const html = document.documentElement.innerHTML.slice(0, 200000);
         const hasAvatar = Boolean(document.querySelector(
           '[class*="avatar"], [data-e2e*="avatar"], [class*="user-info"], [class*="userName"], [class*="user-name"]'
         ));
         const needLogin = /登录后|请登录|扫码登录/.test(html);
         const url = String(location.href);
         return { hasAvatar, needLogin, url };
       })()`,
    ).catch(() => ({ hasAvatar: false, needLogin: true, url: null }))

    // 探测脚本必须返回对象。拿不到对象（页面崩了 / eval 被拒）时不能当「已登录」——
    // 之前写成 ok: !probe.needLogin，probe 是 undefined 时 !undefined = true，
    // 于是什么都没探到却报 ok:true，又是一次假成功。
    const probe = (raw && typeof raw === 'object')
      ? raw
      : { hasAvatar: false, needLogin: true, url: null, probeFailed: true }

    const domLoggedIn = probe.hasAvatar === true && probe.needLogin !== true
    const loggedIn = cookieLoggedIn || domLoggedIn
    let hint = ''
    if (loggedIn) {
      hint = ''
    } else if (probe.probeFailed) {
      hint = '读不到页面状态（探测脚本没返回结果）。可能是浏览器页面没加载好或被关闭，稍后重试'
    } else if (probe.needLogin === true) {
      hint = '页面提示需要登录，请在弹出的浏览器窗口里手动登录一次'
    } else {
      hint = '未检测到登录态（既没有登录 Cookie，页面上也没找到用户头像/用户信息）。'
        + `需要查的 Cookie：${wanted.join(' / ') || '(该平台未配置)'}`
        + (cookieError ? `；读 Cookie 出错：${cookieError}` : '')
        + '。请在插件的浏览器窗口里登录一次再试'
    }
    return {
      // ok 只表示「探测本身成功」；登录与否看 loggedIn，别再让 ok:true 被误读成已登录
      ok: probe.probeFailed !== true,
      loggedIn,
      // 把证据透出来：cookie 判定比 DOM 猜测可靠
      evidence: cookieLoggedIn ? 'cookie' : domLoggedIn ? 'dom' : 'none',
      ...(hitCookies.length > 0 ? { cookieHits: hitCookies } : {}),
      hint,
      pageUrl: probe.url ?? null,
      ...(loggedIn ? {} : { note: '未登录状态下写操作（点赞/评论/私信/发布/分享）会失败并如实报错' }),
    }
  }
}

/** 从平台 key 建会话。bridge 由调用方持有，跨动作复用。 */
export async function openPlatform(bridge, platformKey, { log, ownerName, scrollPauseMs } = {}) {
  const spec = PLATFORMS[platformKey]
  if (!spec) throw new Error(`未知平台: ${platformKey}，可选 ${Object.keys(PLATFORMS).join(' / ')}`)
  const page = await bridge.open(spec.home, `shortvideo:${platformKey}`)
  const session = new PlatformSession(page, platformKey, { log, ownerName, scrollPauseMs })
  await session.openFeed()
  return session
}

/** 按互动量给内容排序，帮上层挑"值得回"的。 */
export function rankByEngagement(items) {
  return items
    .map((item) => ({ ...item, score: parseCount(item.likeText) + parseCount(item.commentText) * 2 }))
    .sort((a, b) => b.score - a.score)
}

export { parseCount }
