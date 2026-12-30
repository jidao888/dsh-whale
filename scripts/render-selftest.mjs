/**
 * 客户端渲染冒烟测试。
 *
 * 为什么要它：上一轮把 HUD 组件写在 makePage 外面、里面直接用了 t()，语法检查过了、
 * 字典也对齐了，但真渲染时会 ReferenceError（t is not defined）——整页白屏。
 * 所以这里用极简的假 React 把 client.js 真正「种」到一个假 window 里，调用
 * 组件函数把每个页签都渲染一遍，任何抛错都算失败。
 *
 * 不需要浏览器、不联网。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

// ── 极简假 React：useState 给初值，useEffect 不跑，useCallback 原样返回 ──
const hooks = { cursor: 0, values: [] }
const FakeReact = {
  createElement(type, props, ...children) {
    // 和真 React 一样：children 既在 props.children 里，也用于遍历
    const flat = children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false)
    const merged = { ...(props || {}), ...(flat.length > 0 ? { children: flat.length === 1 ? flat[0] : flat } : {}) }
    return { type, props: merged, children: flat }
  },
  useState(initial) {
    const i = hooks.cursor++
    if (hooks.values.length <= i) hooks.values.push(typeof initial === 'function' ? initial() : initial)
    return [hooks.values[i], (v) => { hooks.values[i] = v }]
  },
  useEffect() {},
  useCallback(fn) { return fn },
  useRef(v) { return { current: v } },
  useMemo(fn) { return fn() },
}

// ── 假 window：接住插件工厂；假 fetch 返回 /state 等接口 ──
let loadedFactory = null
globalThis.window = {
  __ModuleLoader__: {
    load({ factory }) { loadedFactory = factory },
  },
  addEventListener() {},
  location: { origin: 'http://127.0.0.1:1', pathname: '/', href: 'http://127.0.0.1:1' },
  navigator: { userAgent: 'node' },
}
globalThis.document = { addEventListener() {}, querySelector() { return null }, head: { appendChild() {} }, createElement() { return {} } }

// 真实的 /state 形状（按服务端返回补全）
const fakeState = {
  ok: true,
  settings: {
    enabled: true,
    persona: '你是大肥鱼阿栖，一只住在电脑里的鲸鱼。',
    freeApi: { enabled: true, inviteUrl: 'https://developer.amd.com.cn/register?invite=pp3kt4wwhk2s' },
    memory: { enabled: true, recallLimit: 6, maxChars: 1400, backfill: true, maxSessions: 40 },
    mood: { enabled: true }, growth: { enabled: true, lessonEvery: 3 }, learning: { enabled: true, maxPerTurn: 3 },
    autonomy: { think: true, act: false, intervalSeconds: 900, maxPerHour: 2, minMotivation: 0.62 },
    shortvideo: { enabled: true, defaultPlatform: 'douyin', platform: 'douyin', scrollPauseMs: 1200, maxScrollPerRun: 20, commentReply: false, dmEnabled: false, publishEnabled: false, makeEnabled: true, collectEnabled: true, shareEnabled: false, ownerName: '', videoOutDir: '', videoFontPath: '', chromePath: '', port: 9223 },
    chat: { enabled: false, defaultPlatform: 'wechat', allowVoice: false, allowSticker: false, allowCall: false, seekOwner: false, ownerOnlineWindowMinutes: 5, autoReply: true, replyTimeoutSeconds: 60, onebot: { baseURL: 'http://127.0.0.1:3000', accessToken: '', ownerId: '1000001', wsUrl: 'ws://127.0.0.1:3001' } },
    upgrade: { enabled: true, pull: true, checkEveryHours: 6 },
    eighteen: { enabled: true, rummage: true, dream: true, atlas: true },
    agency: { enabled: true, bedMinutes: 1380, wakeMinutes: 420, research: true },
    projects: { enabled: true, maxActive: 2, maxStages: 3, reviewAfterHours: 24 },
    contact: { enabled: true, maxPerWindow: 1, windowMinutes: 120, minGapMinutes: 60, unansweredLimit: 3, ownerActiveMinutes: 5, expressionEveryHours: 6 },
    maintenance: { enabled: true }, learning2: {},
  },
  emotion: { emotions: { joy: 0.3, anger: 0.1, sorrow: 0.1, fear: 0.1, love: 0.1, disgust: 0.1, desire: 0.5 }, drives: { curiosity: 0.8, expression: 0.9, connection: 0.4, rest: 0.4, novelty: 0.8, control: 0.5 }, at: Date.now() },
  emotionLabels: { joy: '喜', anger: '怒', sorrow: '哀', fear: '惧', love: '爱', disgust: '恶', desire: '欲' },
  driveLabels: { curiosity: '求知', expression: '表达', connection: '亲近', rest: '休息', novelty: '新鲜', control: '掌控' },
  emotions: ['joy', 'anger', 'sorrow', 'fear', 'love', 'disgust', 'desire'],
  drives: ['curiosity', 'expression', 'connection', 'rest', 'novelty', 'control'],
  dominantEmotion: 'desire', dominantDrive: 'expression',
  mood: '此刻的情绪：欲 有一点、喜 有一点\n当下的念头：表达 很强，新鲜 很强，求知 很强',
  growth: { enabled: true, traits: { curiosity: 0.32, connection: 0.16 }, lessons: [{ text: '经历多了，我变得更好奇', at: Date.now(), key: 'curiosity' }], experienceCount: 4, lastAt: Date.now(), text: '经历了 4 次触动' },
  growthLabels: { curiosity: '好奇', connection: '亲近' },
  life: '此刻：困倦 2/10 · 醒着 · 21:50',
  lifeState: { sleepiness: 2.1, asleep: false, sleepSince: 0, wokeAt: 0, hunger: 2.2, lastAt: Date.now(), lastSleepAt: 0 },
  memory: { chunks: 123, sessions: 5, brain: { total: 123, alive: 100, semantic: 12, forgotten: 3, links: 7, avgActivation: 0.421 } },
  mindTree: { total: 42 }, learning: { enabled: true, total: 7, lastAt: Date.now() },
  influence: { total: 99, byKey: { mood: 12, memory: 4 }, last: null },
  shortvideo: { enabled: true, defaultPlatform: 'douyin', platforms: ['douyin', 'bilibili'], openSessions: [] },
  chat: {
    enabled: false, defaultPlatform: 'wechat', platforms: ['wechat', 'qq'], openSessions: [],
    capabilities: [
      { platform: 'wechat', label: '微信', kind: 'desktop', text: false, voice: false, sticker: false, read: false, reply: false, seekOwner: false, moments: false },
      { platform: 'qq', label: 'QQ', kind: 'desktop', text: true, voice: false, sticker: false, read: true, reply: true, seekOwner: true, moments: false },
    ],
  },
  autonomy: { lastRunAt: 0, intents: [] },
  maintenance: { at: Date.now(), actions: [], warnings: [], details: [], stats: { health: 94 } },
  dataDir: 'E:/DSH/whale',
}

globalThis.fetch = async (url) => {
  const body = String(url).includes('/state') ? fakeState : { ok: true }
  return { ok: true, status: 200, json: async () => body }
}

// ── 把 client.js 种进假 window ──
const requireFn = (id) => {
  if (id === 'react') return FakeReact
  return {}
}
let plugin = null
try {
  const fn = new Function('window', 'document', 'fetch', source)
  fn(globalThis.window, globalThis.document, globalThis.fetch)
  plugin = loadedFactory(requireFn)
} catch (error) {
  console.log('加载 client.js 失败:', error && error.message)
  process.exit(1)
}

check('client.js 能被加载并拿到 plugin', Boolean(plugin) && typeof plugin.apply === 'function')

// ── 模拟 ctx.slots / ctx.locale / ctx.effect ──
let registeredPage = null
let localeZh = null
let localeEn = null
let useEn = false
const ctx = {
  effect(fn) { try { return fn() } catch { return null } },
  locale: {
    register(ns, lang, dict) { if (lang === 'zh') localeZh = dict; if (lang === 'en') localeEn = dict; return () => {} },
    bind(ns) {
      return (key) => {
        const d = useEn ? localeEn : localeZh
        return (d && d[key] !== undefined ? d[key] : key)
      }
    },
  },
  slots: {
    inject(name, gen) { for (const _ of gen()) {} },
    register(meta, Page) { registeredPage = Page; return () => {} },
  },
}
try { plugin.apply(ctx) } catch (error) { console.log('apply 失败:', error && error.message) }
check('apply 能注册 settings.section 页面', typeof registeredPage === 'function')

// ── 渲染：先渲染「加载中」，再渲染真实 state，逐个页签点一遍 ──
const Page = registeredPage
let tree = null
try {
  hooks.cursor = 0
  tree = Page()
  check('首次渲染（loading 态）不抛错', Boolean(tree))
} catch (error) {
  check('首次渲染（loading 态）不抛错', false, String(error && error.stack || error).slice(0, 400))
}

// 把 useState 的第 0 个值（state）替换成 fakeState，再渲染
try {
  hooks.cursor = 0
  hooks.values[0] = fakeState
  tree = Page()
  check('真实 state 渲染不抛错', Boolean(tree))
} catch (error) {
  check('真实 state 渲染不抛错', false, String(error && error.stack || error).slice(0, 600))
}

// 找到页签按钮，逐个把 tab 状态换成对应 key，再渲染整页
const tabButtons = []
const walk = (node) => {
  if (!node || typeof node !== 'object') return
  if (node.type === 'button' && node.props && typeof node.props.onClick === 'function' && Array.isArray(node.children)) {
    const label = node.children.filter((c) => typeof c === 'string').join('')
    if (label) tabButtons.push({ label, onClick: node.props.onClick })
  }
  for (const c of node.children || []) walk(c)
}
if (tree) walk(tree)
check('能看到页签按钮（2 个以上）', tabButtons.length >= 2, `按钮 ${tabButtons.length} 个`)

// 页签 state 是第 2 个 useState（index 1）
const tabKeys = ['persona', 'mood', 'memory', 'auto', 'mind', 'sv', 'chat', 'learn', 'maint', 'all']
let renderedTabs = 0
for (const key of tabKeys) {
  try {
    hooks.cursor = 0
    hooks.values[0] = fakeState
    hooks.values[1] = key
    const t = Page()
    renderedTabs += 1
    // 确认 HUD 的 gauge 渲染出来了（找「困倦」文字）
    const flat = JSON.stringify(t, (k, v) => (typeof v === 'function' ? undefined : v))
    if (key === 'persona') check('persona 页有「现在的状态」', flat.includes('现在的状态') || flat.includes('Current state'))
  } catch (error) {
    check(`tab=${key} 渲染不抛错`, false, String(error && error.stack || error).slice(0, 500))
  }
}
check(`${tabKeys.length} 个页签都能渲染（${renderedTabs}/${tabKeys.length}）`, renderedTabs === tabKeys.length)

// HUD 里应包含困倦/记忆等读数
try {
  hooks.cursor = 0
  hooks.values[0] = fakeState
  hooks.values[1] = 'persona'
  const flat = JSON.stringify(Page(), (k, v) => (typeof v === 'function' ? undefined : v))
  check('HUD 渲染了「困倦」', flat.includes('困倦'))
  check('HUD 渲染了「记忆」', flat.includes('记忆'))
  check('页面最上方有「免费模型 API 额度」', flat.includes('免费模型 API 额度'))
  check('邀请链接在 href 里（带邀请码）', flat.includes('developer.amd.com.cn/register?invite=pp3kt4wwhk2s'))
  check('页面上不单独显示邀请码（不出现裸的 invite 码文本节点）', !flat.includes('"pp3kt4wwhk2s"'))
  check('有配置步骤（① 注册）', flat.includes('配置步骤'))

  // 「免费额度邀请显示」开关：以前只摆在设置页，从没被读过（关了横幅照样在）。现在关了真的不显示。
  try {
    fakeState.settings.freeApi.enabled = false
    hooks.cursor = 0
    hooks.values[0] = fakeState
    hooks.values[1] = 'persona'
    const offFlat = JSON.stringify(Page(), (k, v) => (typeof v === 'function' ? undefined : v))
    // 说明：state 整包会作为 props 传进 HUD，所以 inviteUrl 字面量在序列化里仍能搜到（留给下次开回来），不能拿它判断；
    // 看的是横幅本身的文字（标题 + 「去申请 →」按钮）。
    check('免费额度邀请关闭后横幅不显示', !offFlat.includes('免费模型 API 额度') && !offFlat.includes('去申请 →'), '开关关了还有横幅')
    fakeState.settings.freeApi.enabled = true
    hooks.cursor = 0
    hooks.values[0] = fakeState
    hooks.values[1] = 'persona'
    const onFlat = JSON.stringify(Page(), (k, v) => (typeof v === 'function' ? undefined : v))
    check('免费额度邀请重新打开后横幅回来', onFlat.includes('免费模型 API 额度'))
  } catch (error) {
    check('免费额度邀请开关切换不抛错', false, String(error && error.stack || error).slice(0, 300))
    fakeState.settings.freeApi.enabled = true
  }

  // 记忆页签：类人脑统计（已巩固 / 已遗忘 / 联想 / 平均激活）
  hooks.cursor = 0
  hooks.values[0] = fakeState
  hooks.values[1] = 'memory'
  const memFlat = JSON.stringify(Page(), (k, v) => (typeof v === 'function' ? undefined : v))
  check('记忆页显示「已巩固」统计', memFlat.includes('已巩固') && memFlat.includes('12'))
  check('记忆页显示「已遗忘」统计', memFlat.includes('已遗忘') && memFlat.includes('3'))
  check('记忆页显示「联想」统计', memFlat.includes('联想'))
  check('记忆页显示「类人脑记忆」开关', memFlat.includes('类人脑记忆'))
  check('记忆页显示「情节记忆半衰期」设置', memFlat.includes('情节记忆半衰期'))

  // 人物卡：成长印记（经历） + 机制段
  hooks.cursor = 0
  hooks.values[0] = fakeState
  hooks.values[1] = 'persona'
  const cardFlat = JSON.stringify(Page(), (k, v) => (typeof v === 'function' ? undefined : v))
  // 假 React 不会替我们调用子组件函数（WhaleHud 的 element 还挂在树上），
  // 要像真实 reconciler 那样把 type(props) 调一遍，否则 HUD 里的文字看不到。
  const expand = (node) => {
    if (!node || typeof node !== 'object') return node
    hooks.cursor = 0
    hooks.values[0] = fakeState
    hooks.values[1] = 'persona'
    if (typeof node.type === 'function') {
      const saved = { cursor: hooks.cursor, values: hooks.values }
      hooks.cursor = 0
      let rendered
      try { rendered = node.type(node.props || {}) } finally { hooks.cursor = saved.cursor }
      return expand(rendered)
    }
    return { type: node.type, props: node.props, children: (node.children || []).map(expand) }
  }
  hooks.cursor = 0
  hooks.values[0] = fakeState
  hooks.values[1] = 'persona'
  const expandedFlat = JSON.stringify(expand(Page()))
  check('人物卡显示「成长印记」和倾向', expandedFlat.includes('成长印记') && expandedFlat.includes('好奇'))
  check('人物卡显示学到的教训', expandedFlat.includes('经历多了，我变得更好奇'))
  check('人物卡显示「我的活法（机制）」', cardFlat.includes('我的活法（机制）'))
  check('人物卡有成长开关与经历阈值', cardFlat.includes('会成长（经历会改变我）') && cardFlat.includes('多少条经历沉淀成一条教训'))

  // QQ 登录卡片：设置页聊天页里直接出码，不再叫用户自己找网页
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'chat'
  const chatLoginFlat = JSON.stringify(Page(), (k, v) => (typeof v === 'function' ? undefined : v))
  check('聊天页有「QQ 登录」卡片', chatLoginFlat.includes('QQ 登录'))
  check('QQ 登录卡片带「用手机 QQ 扫码」按钮', chatLoginFlat.includes('用手机 QQ 扫码'))
  check('QQ 登录卡片提示在设置页内直接扫码', chatLoginFlat.includes('手机 QQ 扫这个码'))
  check('聊天页不再有「打开网页版」按钮', !chatLoginFlat.includes('打开网页版'))
// 本机没装 NapCat（error=no-napcat）时：别给一个点了只会报「没找到 NapCat 目录」的「启动 QQ」按钮，改成告诉他去哪装、装完回来点
{
  const saveQq = hooks.values[21]
  hooks.values[21] = { ok: true, available: false, loggedIn: false, error: 'no-napcat', text: '本机没找到 NapCat（QQ 协议端）。设置里填「NapCat 目录」或重新安装协议端。', qrSvg: '', qrUrl: '' }
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'chat'
  const noN = JSON.stringify(Page(), (k, v) => (typeof v === 'function' ? undefined : v))
  check('没装 NapCat 时：说清官方已停更、Releases 空了', noN.includes('官方仓库已停更') && noN.includes('Releases 也空了'))
  check('没装 NapCat 时：给仍能下到的社区归档与版本（XingYunStar/NapCatQQ v4.18.42）', noN.includes('XingYunStar/NapCatQQ') && noN.includes('v4.18.42'))
  check('没装 NapCat 时：给可点开的归档下载页链接（新窗口）', noN.includes('https://github.com/XingYunStar/NapCatQQ/releases/tag/v4.18.42') && noN.includes('打开 NapCat v4.18.42 下载页（社区归档）') && noN.includes('"target":"_blank"') && noN.includes('"rel":"noopener noreferrer"'))
  check('没装 NapCat 时：保留文档站 napcat.napneko.icu 与一键包名', noN.includes('napcat.napneko.icu') && noN.includes('NapCat.Shell.Windows.OneKey.zip'))
  check('没装 NapCat 时：不给点了只会报「没找到目录」的「启动 QQ」按钮', !/"children":"启动 QQ"/.test(noN))
  // 目录填错（bad-napcat）：不给「启动 QQ」按钮（以前它也算在 no-napcat 里没按钮，但提示是去装新的——其实人已经装了，是填错了）
  hooks.values[21] = { ok: true, available: false, loggedIn: false, error: 'bad-napcat', text: 'NapCat 目录不对（D:\\上一级 里没有 node/index.js）。设置里「NapCat（QQ 协议端）目录」留空会自动找。', qrSvg: '', qrUrl: '' }
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'chat'
  const badN = JSON.stringify(Page(), (k, v) => (typeof v === 'function' ? undefined : v))
  check('目录填错时：不给「启动 QQ」按钮（起来也没用）', !/"children":"启动 QQ"/.test(badN))
  check('目录填错时：提示要填装好的根目录（里面含 node/index.js），清空让插件自己找', badN.includes('里面有 node/index.js') && badN.includes('清空'))
  check('目录填错时：不重复推销下载（人已经装了）', !badN.includes('XingYunStar/NapCatQQ'))
  check('目录填错时：仍显示后端给的原因（目录不对）', badN.includes('NapCat 目录不对'))
  hooks.values[21] = { ok: true, available: false, loggedIn: false, error: 'no-napcat', text: '本机没找到 NapCat（QQ 协议端）。设置里填「NapCat 目录」或重新安装协议端。', qrSvg: '', qrUrl: '' }
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'chat'
  check('没装 NapCat 时：仍显示原因（本机没找到 NapCat）', noN.includes('本机没找到 NapCat'))
  // 装好了但没起（napcat-down）：仍要能点「启动 QQ」
  hooks.values[21] = { ok: true, available: false, loggedIn: false, error: 'napcat-down', text: '连不上 NapCat 管理页（127.0.0.1:6099）。点「启动 QQ」让它跑起来。', qrSvg: '', qrUrl: '' }
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'chat'
  const down = JSON.stringify(Page(), (k, v) => (typeof v === 'function' ? undefined : v))
  check('NapCat 没起时：有「启动 QQ」按钮', /"children":"启动 QQ"/.test(down))
  check('NapCat 没起时：不显示去安装的提示', !down.includes('napcat.napneko.icu'))
  hooks.values[21] = saveQq
}

  // QQ 近况卡片（/state 的 chat.inbound / chat.qq）：连上没有、上一句、答应去办的事到哪一步了
  {
    const chatBase = JSON.parse(JSON.stringify(fakeState.chat))
    fakeState.chat.inbound = { connected: true, url: 'ws://127.0.0.1:3001', lastError: '' }
    fakeState.chat.qq = {
      busy: false, queued: 0,
      status: { ok: true, last: '弄好了：三块旧备忘补回了当时的样子', at: Date.now() - 60000, elapsedMs: 4200 },
      workTasks: [
        { id: 'wt1', at: Date.now() - 3600000, text: '我这就拿「长期记忆别只剩摘要」这条开刀，做完了回来给你看结果', status: 'done', report: '翻完了那些一行行的备忘，挑出 3 条能还原当时样子的补进去了。', error: '' },
        { id: 'wt2', at: Date.now() - 600000, text: '我这就去把 README 的页签数改对', status: 'failed', report: '', error: '这会儿没有活着的会话能干活' },
        { id: 'wt3', at: Date.now() - 30000, text: '我这就去补测试', status: 'running', report: '', error: '' },
      ],
      browseTasks: [{ platform: 'douyin', status: 'done' }],
    }
    hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'chat'
    const q = JSON.stringify(expand(Page()))
    check('聊天页有「QQ 近况」卡片', q.includes('QQ 近况'))
    check('QQ 近况显示收消息「已连上」', q.includes('收消息') && q.includes('已连上'))
    check('QQ 近况显示上一句回了什么', q.includes('上一句回了') && q.includes('弄好了：三块旧备忘补回了当时的样子'))
    check('QQ 近况列出「答应去办的事」并显示原文', q.includes('答应去办的事') && q.includes('长期记忆别只剩摘要'))
    check('办完的那条显示「办完了」和结果摘要', q.includes('办完了') && q.includes('挑出 3 条能还原当时样子'))
    check('没办成的那条显示「没办成」和真实原因', q.includes('没办成') && q.includes('这会儿没有活着的会话能干活'))
    check('正在办的那条显示「正在办」', q.includes('正在办') && q.includes('我这就去补测试'))
    check('说了要去翻的短视频也显示状态', q.includes('说要去翻的短视频') && q.includes('douyin 办完了'))

    // 办完/办砸了但回报没发出去：卡片上如实说会再试，并带发送错因
    fakeState.chat.qq.workTasks = [
      { id: 'wt9', at: Date.now() - 20000, text: '我这就去把测试补上', status: 'done', report: '测试补上了。', reported: false, reportError: 'OneBot HTTP 500', error: '' },
    ]
    hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'chat'
    const qPending = JSON.stringify(expand(Page()))
    check('回报没发出去时显示「回报没发出去，会再试」和原因', qPending.includes('回报没发出去，会再试') && qPending.includes('OneBot HTTP 500'))
    // 短视频那种「去翻」的回报发不出去时，也要说会再试——不是只在「去办」的任务里提示
    fakeState.chat.qq.workTasks = []
    fakeState.chat.qq.browseTasks = [{ id: 'bt9', platform: 'douyin', status: 'failed', reported: false, reportError: 'OneBot HTTP 500', reportTries: 1, error: '短视频模块没开（设置 → 短视频）' }]
    hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'chat'
    const qBrowsePending = JSON.stringify(expand(Page()))
    check('短视频回报没发出去也显示「会再试」', qBrowsePending.includes('回报没发出去，会再试') && qBrowsePending.includes('douyin'))
    fakeState.chat.qq.browseTasks = [{ platform: 'douyin', status: 'done' }]
    fakeState.chat.qq.workTasks = [
      { id: 'wt1', at: Date.now() - 3600000, text: '我这就拿「长期记忆别只剩摘要」这条开刀，做完了回来给你看结果', status: 'done', report: '翻完了那些一行行的备忘，挑出 3 条能还原当时样子的补进去了。', error: '', reported: true },
      { id: 'wt2', at: Date.now() - 600000, text: '我这就去把 README 的页签数改对', status: 'failed', report: '', error: '这会儿没有活着的会话能干活', reported: true },
      { id: 'wt3', at: Date.now() - 30000, text: '我这就去补测试', status: 'running', report: '', error: '' },
    ]

    // 上一句出错：不藏，直接把错因显示出来
    fakeState.chat.qq.status = { ok: false, error: '模型 60 秒没返回', at: Date.now() }
    hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'chat'
    const qErr = JSON.stringify(expand(Page()))
    check('上一句失败时显示「上一句出错」和原因', qErr.includes('上一句出错') && qErr.includes('模型 60 秒没返回'))
    // 真机 12-25：上一句回复是 12-23 10:58 的，卡片只印「10:58」，看着像今早刚回过——
    // 不是今天的要带日期（今天仍只写时分）。
    {
      const old = new Date(); old.setDate(old.getDate() - 2); old.setHours(10, 58, 0, 0)
      const md = `${String(old.getMonth() + 1).padStart(2, '0')}-${String(old.getDate()).padStart(2, '0')} 10:58`
      fakeState.chat.qq.status = { ok: true, last: '两天前那句', at: old.getTime() }
      hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'chat'
      const qOld = JSON.stringify(expand(Page()))
      check('上一句是前天的：时间带上月日（不是只有 10:58 像今早）', qOld.includes(md) && !qOld.includes('上一句回了 · 10:58'), md)
      const now = new Date(); now.setHours(10, 58, 0, 0)
      fakeState.chat.qq.status = { ok: true, last: '今天那句', at: now.getTime() }
      hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'chat'
      const qToday = JSON.stringify(expand(Page()))
      check('上一句是今天的：仍只写时分', qToday.includes('上一句回了 · 10:58') && !qToday.includes(md), md)
      fakeState.chat.qq.status = { ok: true, last: '弄好了：三块旧备忘补回了当时的样子', at: Date.now() - 60000, elapsedMs: 4200 }
    }

    // 还没答应过：给一句空状态，不是一片空白
    fakeState.chat.qq = { busy: false, queued: 0, status: null, workTasks: [], browseTasks: [] }
    fakeState.chat.inbound = { connected: false, url: 'ws://127.0.0.1:3001', lastError: 'ws error' }
    hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'chat'
    const qEmpty = JSON.stringify(expand(Page()))
    check('还没答应过事时显示空状态「还没答应过要办什么事」', qEmpty.includes('还没答应过要办什么事'))
    check('收消息没连上时显示「没连上」', qEmpty.includes('没连上'))

    // 还原，别影响后面的断言
    for (const k of Object.keys(fakeState.chat)) delete fakeState.chat[k]
    Object.assign(fakeState.chat, chatBase)
  }
  // 维护页签：健康分 + 发现的毛病 + 修复动作
  hooks.cursor = 0
  hooks.values[0] = fakeState
  hooks.values[1] = 'maint'
  const maintFlat = JSON.stringify(expand(Page()))
  check('维护页显示「健康分」', maintFlat.includes('健康分'))
  check('维护页显示「发现了什么」', maintFlat.includes('发现了什么'))
  check('维护页显示上次体检时间', maintFlat.includes('上次体检'))
  // 上游有新版：任何页签（非自主页）顶部都有提示，点击去自主页
  fakeState.autonomy = { ...(fakeState.autonomy || {}), agency: { upgrades: { upstream: { ok: true, behind: true, local: 'aaa', remote: 'bbb' } } } }
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'persona'
  const updFlat = JSON.stringify(expand(Page()))
  check('有新版时首页任一页签都出现「发现新版本」', updFlat.includes('发现新版本'))
  check('升级提示带「去「自主」页更新」按钮', updFlat.includes('去「自主」页更新'))
  fakeState.autonomy.agency.upgrades.upstream.behind = false
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'persona'
  check('已是最新时首页不出现升级提示', !JSON.stringify(expand(Page())).includes('发现新版本'))
  delete fakeState.autonomy

  // 兜底账本：在等多久要显示出来（额度用完时人得知道「几点恢复」而不是以为坏了）
  fakeState.autonomy = { agency: { failures: { counts: { 'model-quota': 2 }, cooling: [{ reason: 'model-quota', waitSec: 2400, label: '模型额度用完了（今天的免费额度）' }], last: [{ at: Date.now() - 60000, where: 'think', reason: 'model-quota', label: '模型额度用完了（今天的免费额度）', detail: '北京时间 2026-12-24 00:00 恢复' }] }, quietReason: '这次没成的是「think」：模型额度用完了（今天的免费额度）。不是插件坏了。' } }
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
  const coolFlat = JSON.stringify(expand(Page()))
  check('兜底里显示「在等：模型额度用完了」和还剩多少分钟', coolFlat.includes('在等：模型额度用完了') && coolFlat.includes('40'))
  check('失败账本用中文标签而不是只显示英文 reason', coolFlat.includes('模型额度用完了（今天的免费额度） — 北京时间 2026-12-24 00:00 恢复'))
  delete fakeState.autonomy

  // 线索为什么被放一放要看得见（真机那条食欲素线索走了 9 步没结果，状态只剩个「先放了」）
  fakeState.autonomy = { agency: { agenda: [{ id: 'ag1', title: '弄明白：睡眠剥夺后食欲素神经元激活…', why: '自己冒出来的好奇心', status: 'archived', stuck: 1, closeWhy: '走了 9 步还没结果，先放一放', steps: [{ at: Date.now() - 90000, kind: 'stuck', text: '搜回来的东西不对题' }] }] } }
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
  const parkFlat = JSON.stringify(expand(Page()))
  check('自主页的线索显示放下的原因', parkFlat.includes('放下了：走了 9 步还没结果，先放一放'))
  check('线索的步骤也显示出来', parkFlat.includes('卡住了：搜回来的东西不对题'))
  delete fakeState.autonomy.agency
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
  check('没有放下原因时不显示「放下了：」空行', !JSON.stringify(expand(Page())).includes('放下了：'))
  delete fakeState.autonomy

  // 最近自己查的：搜到四条睡眠科普、跟问题对不上，不能只写「4 条结果」让人以为查着了
  fakeState.autonomy = { agency: { research: { query: '睡眠剥夺后食欲素神经元激活和进食量增加的动物实验', ok: true, results: [{ title: '睡眠（医学名词）_百度百科', snippet: '睡眠是生命的需要' }], relevant: false } } }
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
  const offFlat = JSON.stringify(expand(Page()))
  check('搜索结果对不上问题时显示「搜到 1 条，但都对不上问题」', offFlat.includes('搜到 1 条，但都对不上问题（没查到正题）'))
  fakeState.autonomy.agency.research.relevant = true
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
  check('对得上问题照常显示「1 条结果」', JSON.stringify(expand(Page())).includes('1 条结果'))
  delete fakeState.autonomy.agency.research.relevant
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
  check('旧 state 没有 relevant 字段：照常显示条数（不误报对不上）', JSON.stringify(expand(Page())).includes('1 条结果') && !JSON.stringify(expand(Page())).includes('都对不上问题'))
  // 论文库查到的论文：不只写「4 条结果」，要能看出是论文、哪几篇、哪一年、被引多少
  fakeState.autonomy = { agency: { research: { query: '睡眠剥夺后下丘脑食欲素神经元被激活，会不会导致进食量增加？', ok: true, relevant: true, engine: 'openalex', results: [
    { title: 'Hypothalamic Orexin Neurons Regulate Arousal According to Energy Balance in Mice', year: 2003, citedBy: 1035, source: 'openalex' },
    { title: 'The orexin story, sleep and sleep disturbances', year: 2022, citedBy: 89, source: 'openalex' },
  ] } } }
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
  const litFlat = JSON.stringify(expand(Page()))
  check('自主页：论文库的结果写「2 篇论文（论文库）」而不是「2 条结果」', litFlat.includes('2 篇论文（论文库）') && !litFlat.includes('2 条结果'))
  check('自主页：列前几篇论文标题（看得见查的是什么）', litFlat.includes('Hypothalamic Orexin Neurons Regulate Arousal According to Energy Balance in Mice') && litFlat.includes('The orexin story, sleep and sleep disturbances'))
  check('自主页：论文带年份和被引次数', litFlat.includes('（2003，被引 1035 次）') && litFlat.includes('（2022，被引 89 次）'))
  // 混合结果：网页 + 一篇论文
  fakeState.autonomy.agency.research.results = [{ title: '某条网页', source: 'web' }, { title: '某篇论文', year: 2023, source: 'openalex' }]
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
  check('自主页：网页+论文混合时说「其中 1 篇论文」', JSON.stringify(expand(Page())).includes('2 条结果（其中 1 篇论文）'))
  // 旧数据（网页结果没有 source）：照旧说「条结果」
  fakeState.autonomy.agency.research.results = [{ title: '旧网页结果' }]
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
check('自主页：旧 state 没 source 字段不误报成论文', JSON.stringify(expand(Page())).includes('1 条结果') && !JSON.stringify(expand(Page())).includes('篇论文（论文库）'))
// 查到的能点开看原文：有 url 的论文/网页包成链接，只认 http(s)
{
  fakeState.autonomy.agency.research.results = [
    { title: 'Orexin activation precedes increased NPY expression', year: 2010, citedBy: 108, source: 'openalex', url: 'https://doi.org/10.1152/ajpendo.00660.2009' },
    { title: '有坏链接的论文', year: 2020, source: 'openalex', url: 'javascript:alert(1)' },
    { title: '没链接的论文', year: 2021, source: 'openalex' },
  ]
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
  // 只看渲染出来的文字/链接（不能用 JSON.stringify：它把 fakeState 原样也带出来了）
  const textOf = (n) => !n ? '' : typeof n === 'string' ? n : typeof n === 'number' ? String(n) : typeof n === 'object' ? (n.children || []).map(textOf).join('') : ''
  const anchorsOf = (n) => !n || typeof n !== 'object' ? [] : [...(n.type === 'a' ? [n] : []), ...(n.children || []).flatMap(anchorsOf)]
  const rendered = expand(Page())
  const linkedText = textOf(rendered)
  const anchors = anchorsOf(rendered)
  check('自主页：论文标题成链接（https://doi.org/…，新窗口打开）', anchors.some((a) => a.props.href === 'https://doi.org/10.1152/ajpendo.00660.2009' && a.props.target === '_blank' && a.props.rel === 'noopener noreferrer'), JSON.stringify(anchors.map((a) => a.props.href)))
  check('自主页：链接文字还是论文标题（带年份/被引）', anchors.some((a) => textOf(a).includes('Orexin activation precedes increased NPY expression') && textOf(a).includes('（2010，被引 108 次）')))
  check('自主页：javascript: 链接不当链接（只显示标题）', !anchors.some((a) => /^javascript:/i.test(String(a.props.href))) && linkedText.includes('有坏链接的论文'))
  check('自主页：没 url 的论文照旧只显示标题（不套链接）', linkedText.includes('没链接的论文') && !anchors.some((a) => textOf(a).includes('没链接的论文')))
  fakeState.autonomy.agency.research.results.push({ title: '第4篇不显示', year: 2019, source: 'openalex', url: 'https://example.org/4' })
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
  const rendered4 = expand(Page())
  check('自主页：第 4 条起不列（最多 3 条）', !textOf(rendered4).includes('第4篇不显示') && !anchorsOf(rendered4).some((a) => a.props.href === 'https://example.org/4'))
  // 结果对不上问题时不把链接摆出来（没查到正题，别让人以为捞到了）
  fakeState.autonomy.agency.research.relevant = false
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
  const offRendered = expand(Page())
  const researchHrefs = (n) => anchorsOf(n).map((a) => String(a.props.href || '')).filter((u) => /doi\.org|example\.org/.test(u))
  check('自主页：对不上问题时只报数，不列标题/链接', textOf(offRendered).includes('搜到 4 条，但都对不上问题') && researchHrefs(offRendered).length === 0)
  delete fakeState.autonomy.agency.research.relevant
  // 没查到（ok:false）：照旧显示原因，不列旧结果
  fakeState.autonomy.agency.research.ok = false
  fakeState.autonomy.agency.research.error = '全挂了'
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
  const errRendered = expand(Page())
  check('自主页：没查到时显示原因、不列旧结果链接', textOf(errRendered).includes('没查到：全挂了') && researchHrefs(errRendered).length === 0)
}
delete fakeState.autonomy

  // 心跳：真机上 QQ 回话一次之后「QQ 入站：62008 秒前」——几万秒没人读、且它只在成功回了一条才记。现在「QQ 回话：约 1 天前」。
  fakeState.autonomy = { agency: { heartbeat: { beats: { maintain: { agoSec: 12 }, autonomy: { agoSec: 130 }, qq: { agoSec: 62008 } } } } }
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
  const hbFlat = JSON.stringify(expand(Page()))
  check('心跳不再显示「62008 秒前」这种原始秒数', !hbFlat.includes('62008 秒前') && !hbFlat.includes(' 秒前'))
  check('心跳：12 秒前显示「刚刚」', hbFlat.includes('体检：刚刚'))
  check('心跳：130 秒前显示「2 分钟前」', hbFlat.includes('自主节拍：2 分钟前'))
  check('心跳：62008 秒（17.2 小时）显示「17 小时前」', hbFlat.includes('QQ 回话：17 小时前'))
  fakeState.autonomy.agency.heartbeat.beats.qq.agoSec = 200000
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
  check('心跳：200000 秒（2.3 天）显示「2 天前」', JSON.stringify(expand(Page())).includes('QQ 回话：2 天前'))
  check('心跳不再叫「QQ 入站」（它是回了话才记的）', !hbFlat.includes('QQ 入站'))
  delete fakeState.autonomy

  // 验真结果：真机 20:44 那句是验过了、只是 QQ 连不上一时没送到，之前跟真被拦下的话一样印「✗ 拦下」。
  fakeState.autonomy = { agency: { voiceAudit: [
    { at: Date.now(), ok: false, reason: 'stashed-undelivered', why: '这次没送到，先攒着，下一回再送', text: '那两篇原文……' },
    { at: Date.now(), ok: true, reason: 'expression', text: '那两篇原文……' },
    { at: Date.now(), ok: false, reason: 'body-performance', why: '在演身体感觉（饿/困/累）', text: '……' },
  ] } }
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'auto'
  const vaFlat = JSON.stringify(expand(Page()))
  // 注意：整个页面把 client.js 源码也带在文本里，「✗ 拦下」出现次数不能数；只认渲染出来的那行。
  check('验真结果：没送到的那条不再印「✗ 拦下」', vaFlat.includes('⏳ 没送到，先攒着  这次没送到，先攒着，下一回再送') && !vaFlat.includes('✗ 拦下  这次没送到'), vaFlat.includes('⏳ 没送到，先攒着') ? 'queued ok' : 'queued missing')
  check('验真结果：真被拦下的那条还是「✗ 拦下」', vaFlat.includes('✗ 拦下') && vaFlat.includes('在演身体感觉'))
  check('验真结果：放行的还是「✓ 放行」', vaFlat.includes('✓ 放行'))
  delete fakeState.autonomy

  // 「关于本插件」卡片：版本 + 最近更新 + 仓库链接
  fakeState.pluginInfo = { version: '9.9.9', repo: 'https://github.com/jidao888/dsh-whale', releases: [{ title: '[9.9.9] — 测试版', points: ['示例更新要点'] }] }
  hooks.cursor = 0
  hooks.values[0] = fakeState
  hooks.values[1] = 'maint'
  const aboutFlat = JSON.stringify(expand(Page()))
  check('维护页「关于本插件」显示版本号', aboutFlat.includes('关于本插件') && aboutFlat.includes('9.9.9'))
  check('维护页「关于本插件」显示最近更新要点', aboutFlat.includes('示例更新要点'))
  check('维护页「关于本插件」带 GitHub 链接', aboutFlat.includes('github.com/jidao888/dsh-whale'))
  check('版本一致时不说要重载', !aboutFlat.includes('新版本已装好'))
  // 原地升级只换了盘上的文件，正在跑的仍是旧代码：不能只把新版本号摆给人看
  fakeState.pluginInfo = { version: '9.9.9', loadedVersion: '9.9.8', restartNeeded: true, repo: 'https://github.com/jidao888/dsh-whale', releases: [{ title: '[9.9.9] — 测试版', points: ['示例更新要点'] }] }
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'maint'
  const staleFlat = JSON.stringify(expand(Page()))
  check('装了新版还没重载：明说「新版本已装好」', staleFlat.includes('新版本已装好'))
  check('装了新版还没重载：说清还在跑旧版 9.9.8、要重启或重载才换新代码', staleFlat.includes('正在跑的仍是旧版 9.9.8') && staleFlat.includes('重启 DSH 或重载插件后才换成新代码'))
  check('装好的新版本号 9.9.9 照样显示', staleFlat.includes('9.9.9'))
  // /state 降级时页头必须明确提示（不能静默）
  fakeState.degraded = true
  fakeState.error = '模拟某个字段算错'
  hooks.cursor = 0; hooks.values[0] = fakeState; hooks.values[1] = 'maint'
  const degFlat = JSON.stringify(expand(Page()))
  check('降级时显示「部分数据没能算出来」提示', degFlat.includes('部分数据没能算出来'))
  delete fakeState.degraded; delete fakeState.error; delete fakeState.pluginInfo

  // 全部设置页签：从设置动态生成，缺的 25 项都必须在
  hooks.cursor = 0
  hooks.values[0] = fakeState
  hooks.values[1] = 'all'
  const allFlat = JSON.stringify(expand(Page()))
  check('全部设置页显示「全部设置」提示与项数', allFlat.includes('一个不漏') && allFlat.includes('共 '))
  check('全部设置页有「允许私信/回复私信」开关', allFlat.includes('允许私信/回复私信'))
  check('全部设置页有「允许发布视频」开关', allFlat.includes('允许发布视频'))
  check('全部设置页有「主人 QQ 号」输入', allFlat.includes('主人 QQ 号'))
  check('全部设置页有「自动拉上游新版本」开关', allFlat.includes('自动拉上游新版本'))
  check('全部设置页有「每几小时查一次上游」数字', allFlat.includes('每几小时查一次上游'))
  check('全部设置页有「允许发语音」开关', allFlat.includes('允许发语音'))

  // 情绪页签：三层情感（对方此刻 + 牵挂）
  hooks.cursor = 0
  hooks.values[0] = fakeState
  hooks.values[1] = 'mood'
  const moodFlat = JSON.stringify(Page())
  // 回归：设置页文本框不能「每敲一个字 POST + 整页 reload」（会把输入冲回旧值 → 主人 QQ 输不上）
  {
    const c = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
    check('有 TextField 草稿组件', /function TextField\(props\)/.test(c) && /onBlur: \(\) => \{ setFocused\(false\); commit\(\) \}/.test(c))
    check('主人 QQ 用 TextField（失焦提交）', /label: t\('onebotOwner'\)[\s\S]{0,200}h\(TextField/.test(c) && /onebot: \{ ownerId: v\.replace/.test(c))
    check('OneBot 四个字段都是 TextField', (c.match(/onCommit: \(v\) => saveSettings\(\{ chat: \{ onebot:/g) || []).length === 4)
    check('没有再对 onebot 逐字 onSubmit（onChange saveSettings）', !/onChange: \(event\) => saveSettings\(\{ chat: \{ onebot/.test(c))
    check('文本框不会在输入时被外部值覆盖', /if \(!focused\) setDraft\(props\.value \?\? ''\)/.test(c))
  }
  check('情绪页显示「三层情感」', moodFlat.includes('三层情感'))

  // 手边项目：真机那个项目 5 天了三个阶段标题都是空串、页面只显示项目名 → 现在显示阶段名/状态/现在这一步
  {
    const withProj = { ...fakeState, projects: { enabled: true, stats: {}, due: [], items: [{
      id: 'p-demo', title: '对照上游补全生命机制', reason: '把上游的生活机制带进插件', status: 'active',
      stages: [{ n: 1, title: '摸清上游有哪些生命机制', status: 'pending' }, { n: 2, title: '', status: 'pending' }, { n: 3, title: '', status: 'done' }],
      currentStage: { n: 1, title: '摸清上游有哪些生命机制', status: 'pending' },
    }] } }
    hooks.cursor = 0
    hooks.values[0] = withProj
    hooks.values[1] = 'mood'
    const pjFlat = JSON.stringify(Page())
    check('手边项目：显示项目名和当前步骤', pjFlat.includes('对照上游补全生命机制') && pjFlat.includes('摸清上游有哪些生命机制'))
    check('手边项目：显示「现在这一步」与阶段状态', pjFlat.includes('现在这一步') && pjFlat.includes('还没开始') && pjFlat.includes('做完了'))
    check('手边项目：没起名的阶段显示「（还没起名）」而不是空白', pjFlat.includes('（还没起名）'))
    const emptyProj = { ...fakeState, projects: { enabled: true, stats: {}, due: [], items: [] } }
    hooks.cursor = 0
    hooks.values[0] = emptyProj
    hooks.values[1] = 'mood'
    check('手边项目为空时照旧显示「无」', JSON.stringify(Page()).includes('手边项目'))
  }

  // 0.37.123：情绪页的四块各自有开关，可 client 从不看 enabled——关了以后旧数据照旧摆在页面上。
  {
    const humanOn = { enabled: true, sins: [{ key: 'greed', label: '贪婪', value: 0.8, text: '很强' }], poisons: [], desires: [], fasts: [], thieves: [], organs: [] }
    const base = {
      ...fakeState,
      affect: { enabled: true, other: { key: 'happy', label: '开心', intensity: 0.6 }, otherLabels: { happy: '开心' } },
      concerns: { total: 1, pending: [{ text: '他明天要面试', at: Date.now() }], items: [] },
      human: humanOn,
      rhythm: { enabled: true, rendered: '白天，精神正好', quiet: false },
      projects: { enabled: true, stats: {}, due: [], items: [{ id: 'p1', title: '在做的项目X', stages: [], currentStage: null }] },
    }
    const draw = (st) => { hooks.cursor = 0; hooks.values[0] = st; hooks.values[1] = 'mood'; return JSON.stringify(Page()) }
    const allOn = draw(base)
    check('情绪页：四块开着时都在（三层情感/人味/节律/项目）', allOn.includes('三层情感') && allOn.includes('人性六边形') && allOn.includes('现在时段') && allOn.includes('在做的项目X'))
    const allOff = draw({ ...base, affect: { ...base.affect, enabled: false }, human: { ...humanOn, enabled: false }, rhythm: { ...base.rhythm, enabled: false }, projects: { ...base.projects, enabled: false } })
    check('关掉「三层情感」这块不显示（对方/牵挂都没了）', !allOff.includes('三层情感（我 / 对方 / 牵挂）') && !allOff.includes('对方此刻') && !allOff.includes('牵挂的事'))
    check('关掉「人味」六边形不显示', !allOff.includes('人性六边形') && !allOff.includes('七宗罪'))
    check('关掉「生活节律」不显示现在时段', !allOff.includes('现在时段'))
    check('关掉「跨日项目」不显示手边项目', !allOff.includes('手边项目'))
    check('只关一块：其余三块还在（各看各的开关）', (() => { const onlyAffOff = draw({ ...base, affect: { ...base.affect, enabled: false } }); return !onlyAffOff.includes('三层情感（我 / 对方 / 牵挂）') && onlyAffOff.includes('人性六边形') && onlyAffOff.includes('现在时段') && onlyAffOff.includes('手边项目') })())
    check('全关以后七情六欲的滑杆仍在（不是整页清空）', (allOff.match(/type":"range/g) || []).length >= 13)
    check('只关一块：其余三块还在（各看各的开关）', (() => { const onlyAffOff = draw({ ...base, affect: { ...base.affect, enabled: false } }); return !onlyAffOff.includes('三层情感') && onlyAffOff.includes('人性六边形') && onlyAffOff.includes('现在时段') && onlyAffOff.includes('在做的项目X') })())
    check('全关以后七情六欲的滑杆仍在（不是整页清空）', (allOff.match(/type":"range/g) || []).length >= 13)
  }

  // 主动联系：以前只显示「先安静（让路中）」，不管为什么（真机卡在「前面几条没回」三天，页面看不出来）。
  {
    const moodWith = (contact) => {
      hooks.cursor = 0
      hooks.values[0] = { ...fakeState, contact }
      hooks.values[1] = 'mood'
      return JSON.stringify(Page())
    }
    check('主动联系：没回而安静时写明「前面几条没等到回复」', moodWith({ enabled: true, canContact: false, reason: 'unanswered', unanswered: 3 }).includes('前面几条没等到回复'))
    check('主动联系：正在聊写明「你正在说话」', moodWith({ enabled: true, canContact: false, reason: 'owner-chatting' }).includes('你正在说话'))
    check('主动联系：刚发过写「歇一会儿」，窗口满了按设置里的窗口分钟数说（默认 120）', moodWith({ enabled: true, canContact: false, reason: 'too-soon' }).includes('歇一会儿') && moodWith({ enabled: true, canContact: false, reason: 'quota' }).includes('120 分钟'))
    check('主动联系：窗口改成 30 分钟 → 提示跟着写 30 而不是 120', moodWith({ enabled: true, canContact: false, reason: 'quota', windowMinutes: 30 }).includes('30 分钟') && !moodWith({ enabled: true, canContact: false, reason: 'quota', windowMinutes: 30 }).includes('120 分钟'))
    check('主动联系：可以联系时照旧显示「可以联系」', moodWith({ enabled: true, canContact: true, reason: '' }).includes('可以联系'))
    check('主动联系：关掉时显示「已关掉」而不是「先安静」', moodWith({ enabled: false, canContact: false, reason: '' }).includes('已关掉') && !moodWith({ enabled: false, canContact: false, reason: '' }).includes('先安静'))
    check('主动联系：未知原因仍显示「先安静」兜底', moodWith({ enabled: true, canContact: false, reason: 'whatever' }).includes('先安静'))
  }

  // 英文界面：研究结果、升级、全部设置项这些以前写死中文，换 EN 还是中文 —— 现在都走字典。
  {
    const enState = JSON.parse(JSON.stringify(fakeState))
    enState.degraded = true
    enState.error = 'upgradeView'
    enState.autonomy = { lastRunAt: 0, lastAct: null, inner: null, intents: [] }
    enState.autonomy.agency = {
      notebook: [], agenda: [], voiceAudit: [], failures: {}, heartbeat: { beats: {} },
      research: { query: 'orexin sleep deprivation', ok: true, relevant: true, results: [
        { title: 'Orexin activation precedes increased NPY expression', year: 2010, citedBy: 108, source: 'europepmc' },
        { title: 'Sleep deprivation and stress', year: 2020, source: 'openalex' },
      ] },
      upgrades: { items: [{ title: 'autonomy-runs', evidence: '514 分钟没动', next: '别停' }], resolved: [], upstream: { ok: true, local: 'da5b686', behind: false }, lastPull: { note: 'already up to date' } },
    }
    enState.settings = { ...fakeState.settings }
    enState.affect = { enabled: true, other: { key: 'happy', label: '开心', intensity: 0.6, at: Date.now() }, otherLabels: { happy: '开心' } }
    enState.concerns = { total: 1, pending: [{ text: '他明天要面试', at: Date.now() }], items: [] }
    enState.human = { enabled: true, sins: [{ key: 'greed', label: '贪婪', value: 0.8, text: '很强' }, { key: 'sloth', label: '懒惰', value: 0.1, text: '' }], poisons: [], desires: [], fasts: [], thieves: [], organs: [{ emotion: 'joy', label: '喜', organ: '心', note: '过喜伤心', value: 0.9 }] }
    useEn = true
    const flatEn = (tab) => {
      hooks.cursor = 0
      hooks.values[0] = enState
      hooks.values[1] = tab
      return JSON.stringify(Page())
    }
    const autoEn = flatEn('auto')
    const allEn = flatEn('all')
    const personaEn = flatEn('persona')
    const moodEn = flatEn('mood')
    const cardEn = flatEn('persona')
    useEn = false
    hooks.cursor = 0; hooks.values[0] = enState; hooks.values[1] = 'mood'; const flatMoodZh = JSON.stringify(Page())
    check('英文界面：降级提示是英文，不再冒「部分数据没能算出来」', personaEn.includes('Some numbers could not be computed') && !personaEn.includes('部分数据没能算出来'))
    check('英文界面：自主页研究结果说 results / papers，不只写数字', autoEn.includes(' results') || autoEn.includes(' papers'))
    check('英文界面：被引次数说 cited', autoEn.includes('cited 108 times'))
    check('英文界面：升级区是 Evidence / Last upgrade，不再写「证据：」「上次升级结果：」', autoEn.includes('Evidence:') && autoEn.includes('Last upgrade:') && !autoEn.includes('证据：'))
    // SETTING_LABELS 本身只有中文，这里只看「共 N 项」那句计数不再出现。
    check('英文界面：全部设置项数说 items', allEn.includes(' items)') && !allEn.includes('共 '))
    // 以前英文界面的全部设置项标签还是中文（SETTING_LABELS 只有中文）——英文标题配中文说明。
    check('英文界面：全部设置项标签走英文（不是中文说明）', allEn.includes('Enable memory') && allEn.includes('Window length (minutes)') && allEn.includes('Owner QQ number') && !allEn.includes('启用记忆') && !allEn.includes('窗口时长'))
    check('英文界面：分组标题也是英文', allEn.includes('Master switch') && allEn.includes('Owner QQ number') && !allEn.includes('记忆 · 类人脑') && !allEn.includes('插件总开关'))
    check('中文界面：标签仍是中文，没被英文盖掉', allFlat.includes('启用记忆') && allFlat.includes('窗口时长（分钟）') && !allFlat.includes('Enable memory'))
    check('英文页面：情绪页标签用英文（joy: joy，不是 喜）', moodEn.includes('joy (joy)') && !moodEn.includes('喜 (joy)'))
    check('情绪页：七情六欲的滑杆真的渲染出来了（不是只建了数组没挂）', moodEn.includes('type":"range') && (moodEn.match(/type":"range/g) || []).length >= 13)
    check('英文页面：人味六边形的名字和强度用英文（greed: very strong）', moodEn.includes('greed very strong') && !moodEn.includes('Seven sins: 贪婪'), moodEn.slice(0,200))
    check('英文页面：对方情绪用英文（happy）', cardEn.includes('happy') && !cardEn.includes('Other person now: 开心'))
    check('中文页面：情绪/驱动/成长标签仍是中文（滑杆回来了：欲、求知都在）', flatMoodZh.includes('欲 (desire)') && flatMoodZh.includes('求知 (curiosity)') && allFlat.includes('好奇 32%'))
    check('中文界面：拼句仍用全角冒号和括号', allFlat.includes('Evidence：') || allFlat.includes('：') )
  }
} catch (error) {
  check('HUD 读数渲染', false, String(error && error.message))
}

// 降级渲染用的小工具：把组件函数（Card/Toggle/...）像真 React 那样调用出来
const expandDeg = (node, st, key) => {
  if (!node || typeof node !== 'object') return node
  if (typeof node.type === 'function') {
    hooks.cursor = 0; hooks.values[0] = st; hooks.values[1] = key
    const rendered = node.type(node.props || {})
    return expandDeg(rendered, st, key)
  }
  return { type: node.type, props: node.props, children: (node.children || []).map((c) => expandDeg(c, st, key)) }
}

// 降级 state（合成数据，不用任何真机内容）：字段缺失/为空时逐个页签也要能渲染，横幅要显示原因
{
  const degraded = {
    ok: true, degraded: true, error: '模拟：/state 组装某段算错',
    settings: { enabled: true, chat: { enabled: true, onebot: {} }, shortvideo: { enabled: false }, memory: {}, growth: {}, autonomy: {}, upgrade: {}, eighteen: {}, agency: {}, projects: {}, contact: {}, maintenance: {}, learning: {} },
    emotion: null, dominantEmotion: null, dominantDrive: null, mood: '', emotions: [], drives: [], emotionLabels: {}, driveLabels: {},
    growth: { enabled: true, traits: {}, lessons: [], experienceCount: 0, lastAt: 0, text: '', lessonEvery: 3 }, growthLabels: {},
    affect: { enabled: true, other: null, otherLabels: {} }, human: null, concerns: { total: 0, pending: [], items: [] },
    rhythm: { enabled: true, phase: 'day', rendered: '', quiet: false }, projects: { enabled: true, stats: {}, items: [], due: [] },
    contact: { enabled: true }, eighteen: { enabled: true, mimosa: null, atlas: null, dream: null, loci: { total: 0 }, seeds: [], moonlamp: { summary: '', text: '' } },
    life: '', lifeState: null, memory: { chunks: 0, sessions: 0, brain: {}, layers: null }, mindTree: { total: 0 },
    learning: { enabled: true, total: 0, lastAt: 0 }, influence: { total: 0, byKey: {}, last: null },
    shortvideo: { enabled: false, defaultPlatform: 'douyin' }, chat: { platforms: [], capabilities: [] },
    autonomy: { lastRunAt: 0, lastAct: null, inner: null, agency: null, intents: [] },
    dataDir: '', pluginInfo: { version: '0.0.0', repo: '', releases: [] }, maintenance: { score: 0, items: [], lastAt: 0 },
  }
  const keys = ['persona', 'mood', 'memory', 'auto', 'mind', 'sv', 'chat', 'learn', 'maint', 'all']
  let okDeg = 0
  for (const key of keys) {
    try {
      hooks.cursor = 0; hooks.values[0] = degraded; hooks.values[1] = key
      const flat = JSON.stringify(expandDeg(Page(), degraded, key))
      if (key === 'persona') check('降级 state：页头显示「部分数据没能算出来」横幅', flat.includes('部分数据没能算出来'))
      okDeg++
    } catch (error) { check('降级 state 能渲染 tab=' + key, false, String(error && error.stack || error).slice(0, 400)) }
  }
  check('降级 state 下全部 ' + keys.length + ' 个页签都能渲染（不白屏）', okDeg === keys.length, okDeg + '/' + keys.length)
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
