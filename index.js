/**
 * dsh-whale 宿主半侧。
 *
 * 六块能力都在这里接线，具体算法在各 src/ 模块：
 *   记忆     —— 跨会话分块索引 + 每轮按当前提问召回，注入 systemPrompt.context
 *   人格情绪 —— 七情六欲状态机，随时间衰减、被对话推动，渲染进提示词
 *   思维树   —— 分支式念头记录，可回溯
 *   自主     —— 内在驱动产出"念头"，可选择性唤醒 agent
 *   成长     —— 经历留下印记/教训，悄悄改变情绪底色与说话的口吻
 *   自我维护 —— 体检自己的设置/状态/记忆并真的修好
 *   生命状态 —— 困倦/饿/睡（时间驱动）
 *   设置页   —— 同源 HTTP 接口，供 client 半侧读写
 *
 * 边界：模型断连重连、失败重启 DSH 属于外部进程守护，不在本插件内。
 *
 * @module index.js
 */

import { fileURLToPath } from 'node:url'
import fs from 'node:fs'
import { statSync } from 'node:fs'
import { execFile } from 'node:child_process'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const { JsonStore, resolveDshHome, DATA_DIR_NAME } = await loadSrc('store.js')
const { withDefaults } = await loadSrc('settings.js')
const { createUpgrades, selfCheckUpgrade, autoFixUpgrades, pendingUpgrades, renderUpgrades, checkUpstream, pullUpstream, pullLocked } = await loadSrc('upgrade.js')
const { MemoryIndex } = await loadSrc('memory.js')
const { BrowserBridge } = await loadSrc('browser.js')
const { PLATFORMS, openPlatform, normalizeScrollPause } = await loadSrc('shortvideo.js')
const { CHAT_PLATFORMS, capabilityMatrix: chatCapabilities, openChat } = await loadSrc('chat.js')
const { detectFfmpeg, renderScenes, renderCover, findFont } = await loadSrc('render.js')
const { ensureFfmpeg } = await loadSrc('ffmpeg-provision.js')
const { fetchLatestVersion, compareVersions } = await loadSrc('version-feed.js')
const { downloadNewVersion, downloadNewVersionListing, validateNewVersion, applyFiles } = await loadSrc('self-update.js')
const { readQqLogin, refreshQqCode, startNapCat, findNapCatDir } = await loadSrc('napcat.js')
const {
  createEmotionState, applyStimulus, decayState, renderMood,
  dominantEmotion, dominantDrive, DEFAULT_PERSONA, LEGACY_PERSONAS,
  EMOTIONS, DRIVES, EMOTION_LABELS, DRIVE_LABELS,
} = await loadSrc('persona.js')
const {
  createLifeState, tickLife, goSleep, wakeUp, renderLife, isPastBedtime,
  LIFE_DEFAULTS,
} = await loadSrc('life.js')
const {
  GROWTH_DEFAULTS, GROWTH_LABELS, createGrowth, observe, baselineShift, renderGrowth, describeGrowth,
} = await loadSrc('growth.js')
const { healState, healChunks, countNoise, trimList, healthScore } = await loadSrc('health.js')
const { personaWithDrift, rollDrift } = await loadSrc('evolve.js')
const { applyLayers, layerStats } = await loadSrc('memoryLayers.js')
const {
  assessEmotion, empathyHint, createConcerns, addConcern, extractConcern, settleConcerns,
  pendingConcerns, renderConcerns, OTHER_LABELS,
} = await loadSrc('affect.js')
const { phaseOf, phaseText, isQuietHour, renderPhase } = await loadSrc('rhythm.js')
const {
  parseOneBotEvent, createInbox, pushInbox, unreadInbox, ackInbox, renderInbox, inboxSummary,
} = await loadSrc('inbox.js')
const { moonlamp, renderMoonlamp, moonlampSummary } = await loadSrc('moonlamp.js')
const { humanityOf, renderHumanity, humanityView, SEVEN_SINS, FIVE_POISONS, SIX_DESIRES, FOUR_FASTS, FOUR_THIEVES, EMOTION_ORGANS } = await loadSrc('human.js')
const {
  createQqHistory, pushQqHistory, buildQqSystem, toModelMessages, collectStreamText, trimReply, askModel,
} = await loadSrc('qqchat.js')
const { detectBrowsePromise, classifyPastClaim, claimBackedBy, scrubFalseClaims, promisePlatform } = await loadSrc('commit.js')
const { detectWorkPromise, buildWorkPrompt, createWorkTask, reduceWorkEvent, renderWorkReport } = await loadSrc('workPromise.js')
const {
  INTENT_TEMPLATES, MIND_DRIVES, SPEAK_DRIVES, driveAction, isTemplateLine, isStubMusingChunk, pruneStubGrowth, buildMindSystem, buildMindPrompt,
  buildVoiceSystem, buildVoicePrompt, cleanVoice, intentsLastHour, isStubThought,
} = await loadSrc('inner.js')
const {
  appendNotebook, thoughtEntry, saidEntry, growByEvent, growthEvents, careTick, feedFromOwner,
  recentSaid, repeatSaid,
  buildGroundedVoiceSystem, buildGroundedVoicePrompt, workLedger, EVENT_GROWTH,
} = await loadSrc('agency.js')
const {
  researchQuery, searchWeb, researchDeep, renderResearch, buildResearchPrompt, parseBingResults, buildQuestionPrompt, cleanQuestion,
  researchMatches, queryCoverage, nextStepHint, RESEARCH_BUILD,
} = await loadSrc('research.js')
const {
  createAgenda, openAgendas, openAgenda, stepAgenda, markStuck, archiveStale, renderAgenda, agendaView,
  parkAgenda, parkedRecently, parkedAtOf, AGENDA_LIMITS, isAgendaActionAllowed,
} = await loadSrc('agenda.js')
const {
  FAIL, FAIL_POLICY, classifyError, recordFail, shouldRetry, clearFail, failureSummary, beat, heartbeatSummary, explainQuiet, quotaResetAt,
} = await loadSrc('reliability.js')
const { verifyVoice, explainVoice, contentTokens } = await loadSrc('credible.js')
const { rummage, renderRummage } = await loadSrc('rummage.js')
const {
  atlasOf, renderAtlas, dream, renderDream, createMimosa, plantSeed, touchSeeds, renderMimosa,
  pickSeed, mimosaSummary,
} = await loadSrc('mindgarden.js')
const { createLoci, recordLoci, advanceLoci, renderLoci, lociSummary, LOCI_STAGE_LABELS } = await loadSrc('loci.js')
const {
  createProjects, addProject, startStage, completeStage, reviewStage, renderProjects,
  dueForReview, projectStats, setProjectStatus, currentStage, setStageTitle, PROJECT_DEFAULTS,
} = await loadSrc('projects.js')
const {
  createContactState, recordContactSent, recordIncoming, canContact, stashExpression,
  pickExpression, markExpressionSaid, renderExpressions, contactSummary, CONTACT_DEFAULTS,
} = await loadSrc('contact.js')

/**
 * 重载插件时 DSH 会重新执行本文件，但 Node 的 ESM 缓存会把已经 import 过的 src/*.js 留在内存里
 * （主进程没重启，同一个 URL 直接给旧模块）——于是「重载」只换了 index.js，src 里改的全没生效。
 * 这里给每个 src 文件带上它的 mtime 当查询串：文件没改就复用缓存，改了就重新加载。
 */
function srcVersion(file) {
  try { return '?v=' + Math.trunc(statSync(new URL('./src/' + file, import.meta.url)).mtimeMs).toString(36) } catch { return '' }
}
function loadSrc(file) { return import(new URL('./src/' + file + srcVersion(file), import.meta.url).href) }

export const name = 'whale'
export const inject = ['systemPrompt', 'tools', 'sessionQuery', 'agentDefaultModel', 'llm', 'webServer']

const ROUTE_SEGMENT = '/dsh-whale'
const BODY_LIMIT = 256 * 1024

const DEFAULT_SETTINGS = {
  enabled: true,
  persona: DEFAULT_PERSONA,
  memory: {
    enabled: true, recallLimit: 6, maxChars: 1400, backfill: true, maxSessions: 40,
    // 类人脑记忆：衰减、巩固、遗忘、联想（详见 src/brain.js）
    brain: {
      enabled: true,
      halfLifeDays: 12,
      semanticHalfLifeDays: 60,
      consolidateAt: 3,
      reinforceBoost: 0.18,
      minActivation: 0.06,
      forgetAfterDays: 40,
      linkLimit: 6,
    },
    // 经历记忆分层（对照上游）：7 天内细节 / 7–60 天概要 / 60 天以上淡出默认
    layers: { enabled: true, detailDays: 7, fadeDays: 60 },
  },
  mood: { enabled: true },
  // 成长：经历留下印记，积累多次才沉淀成教训；长期倾向只轻轻推一下情绪底色。
  growth: { enabled: true, lessonEvery: 3, maxShift: 0.12 },
  // 三层情感（对照上游）：自我情绪（已有）+ 对方情绪（共情评估）+ 牵挂账本
  affect: { enabled: true },
  // 生活节律（对照上游）：按时段给调子；安静时段不打扰
  rhythm: { enabled: true },
  // 跨日自主项目 + 主动联系协调 + 自我表达（对照上游）
  projects: { enabled: true, maxActive: 2, maxStages: 3, reviewAfterHours: 24 },
  contact: { enabled: true, maxPerWindow: 1, windowMinutes: 120, minGapMinutes: 60, unansweredLimit: 3, ownerActiveMinutes: 5, expressionEveryHours: 6 },
  // 人性六边形（七宗罪·五毒·六欲·四戒·四贼）：由当前情绪/驱动/生命状态算出
  human: { enabled: true },
  // 自主的小日子：自己会睡会醒、会被喂；会自己上网查；每个真实事件记进成长
  agency: { enabled: true, bedMinutes: 1380, wakeMinutes: 420, research: true },
  // 自主升级：自己检查哪里不达标、自己开升级单；
  upgrade: { enabled: true, pull: true, checkEveryHours: 6, gitPath: '' },
  // 18 层记忆架构（星幻Annie）里能落地的那几层
  eighteen: { enabled: true, rummage: true, dream: true, atlas: true },
  learning: { enabled: true, maxPerTurn: 3 },
  // 免费模型 API 额度：填在「模型」里（DSH 的模型设置），不在本插件里另设模型池。
  freeApi: {
    enabled: true,
    inviteUrl: 'https://developer.amd.com.cn/register?invite=pp3kt4wwhk2s',
  },
  autonomy: { think: true, act: false, intervalSeconds: 900, maxPerHour: 2, minMotivation: 0.62 },
  shortvideo: {
    enabled: true,
    defaultPlatform: 'douyin',
    scrollPauseMs: 1200,
    maxScrollPerRun: 20,
    commentReply: false,
    dmEnabled: false,
    publishEnabled: false,
    makeEnabled: true,
    // 本机没有 ffmpeg 时，首次做视频/封面自动下载一份到数据目录（约 80MB，需联网；不想下就关掉）
    autoDownloadFfmpeg: true,
    collectEnabled: true,
    shareEnabled: false,
    ownerName: '',
    videoOutDir: '',
    videoFontPath: '',
    chromePath: '',
    port: 9223,
  },
  chat: {
    enabled: false,
    // QQ 走 OneBot 11（NapCat / LLOneBot / Lagrange 等协议端暴露的 HTTP）；微信已取消。
    defaultPlatform: 'qq',
    allowVoice: false,
    allowSticker: false,
    allowCall: false,
    seekOwner: false,
    ownerOnlineWindowMinutes: 5,
    // QQ 收到主人消息时走专用对话通道回话（用当前默认模型 + 人格）
    autoReply: true,
    // QQ 回复的模型调用最多等这么久（秒）；超时就放弃这一条，别把后面的消息全卡死
    replyTimeoutSeconds: 60,
    // OneBot HTTP 端（默认本机 3000）。accessToken 对应协议端设置的 access token。
    // wsUrl：OneBot 的 WebSocket 服务器（NapCat 默认 3001），用来收主人发来的消息。
    onebot: { baseURL: 'http://127.0.0.1:3000', accessToken: '', ownerId: '', wsUrl: 'ws://127.0.0.1:3001' },
    // NapCat（QQ 协议端）目录；空 = 自动找（$DSH_HOME/napcat 等）
    napcatDir: '',
    // 阿栖自己用的那个 QQ 号（机器人号，不是主人号）。空 = 从 NapCat 配置里认（guessNapCatQQ）。
    // 以前 startNapCat 拿 onebot.ownerId（主人号）当 -q，协议端拿主人的号去等扫码，3000 永远起不来。
    napcatQQ: '',
  },
}

/** 从消息类事件的 data 里尽量稳地抽出正文。 */
function extractMessageText(data) {
  if (data === null || data === undefined) return ''
  const out = []
  const walk = (node, depth) => {
    if (node === null || node === undefined || depth > 4) return
    if (typeof node === 'string') { out.push(node); return }
    if (Array.isArray(node)) { for (const item of node) walk(item, depth + 1); return }
    if (typeof node !== 'object') return
    if (typeof node.text === 'string') { out.push(node.text); return }
    for (const key of ['content', 'message', 'blocks', 'parts', 'body']) {
      if (key in node) walk(node[key], depth + 1)
    }
  }
  if (typeof data.content === 'string') out.push(data.content)
  else if (data.content !== undefined) walk(data.content, 0)
  if (typeof data.text === 'string') out.push(data.text)
  if (data.message !== undefined) walk(data.message, 0)
  if (data.prompt !== undefined) walk(data.prompt, 0)
  return out.join('\n').trim()
}

/** 事件类型 -> 角色。只认消息类，工具结果不进记忆以免噪音淹没。 */
function roleOfEventType(type) {
  const value = String(type ?? '')
  if (value === 'user/message') return 'user'
  if (value === 'assistant/message') return 'assistant'
  if (value.startsWith('user/')) return 'user'
  if (value.startsWith('assistant/')) return 'assistant'
  return null
}

/** 会话记录 -> 会话 id。不同版本的记录把 id 放在 header 里或顶层，两边都试。 */
function sessionIdOf(record) {
  const candidates = [
    record?.header?.id, record?.header?.sessionId, record?.header?.sid,
    record?.id, record?.sessionId, record?.sid,
  ]
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.length > 0) return candidate
  }
  return ''
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > BODY_LIMIT) {
        reject(Object.assign(new Error('body too large'), { code: 'body-too-large' }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (raw.length === 0) { resolve(undefined); return }
      try { resolve(JSON.parse(raw)) } catch { reject(new Error('invalid json body')) }
    })
    req.on('error', reject)
  })
}

export function apply(ctx, pluginConfig) {
  // 重载时旧实例的定时器如果没有被宿主清掉，它还会拿旧代码去查论文、写状态：
  // 0.37.99 重载后 loadedVersion 已是 0.37.99，07:08 那次查询却是 0.37.83 的旧词表、没有 Crossref 的 tried。
  // 每个实例一个令牌，只有最新实例的节拍能跑；旧节拍醒来看到令牌换了就什么都不做。
  const INSTANCE = randomUUID()
  globalThis.__dshWhaleActiveInstance = INSTANCE
  const isCurrentInstance = () => globalThis.__dshWhaleActiveInstance === INSTANCE
  const log = (message) => {
    try { ctx.logger?.info?.(message) } catch {}
  }

  const home = resolveDshHome()
  const dataDir = path.join(home, DATA_DIR_NAME)
  // 代码目录：本文件所在目录。插件被装在 profile 的 node_modules 里时，它和 dataDir 不是同一个地方。
  // 所有「读 package.json / CHANGELOG」「git 检查/拉取」都必须对着代码目录，不能对着数据目录。
  const pluginDir = path.dirname(fileURLToPath(import.meta.url))
  // 这次加载进内存的代码是哪个版本：启动/重载时读一次盘记下。
  // 原地升级换了盘上的 package.json 之后，跑着的仍是旧代码——页面得能看出「装的是新的、跑的还没换」，不能只报盘上的新号。
  const loadedVersion = (() => { try { return String(JSON.parse(fs.readFileSync(path.join(pluginDir, 'package.json'), 'utf8')).version || '') } catch { return '' } })()
  try { fs.mkdirSync(dataDir, { recursive: true }) } catch {}

  const stateStore = new JsonStore(path.join(dataDir, 'state.json'), {
    settings: DEFAULT_SETTINGS,
    emotion: createEmotionState(),
    life: createLifeState(),
    growth: createGrowth(),
    projects: { items: [], updatedAt: 0 },
    contact: null,
    mimosa: { seeds: [], updatedAt: 0 },
    loci: { items: [], updatedAt: 0 },
    dreamLast: null,
    moonlamp: null,
    inbox: { items: [], updatedAt: 0 },
    qqHistory: { messages: [], updatedAt: 0 },
    qqStatus: null,
    browseTasks: [],
    workTasks: [],
    inner: null,
    notebook: [],
    research: null,
    agenda: createAgenda(),
    upgrades: createUpgrades(),
    failures: { events: [], counts: {} },
    heartbeat: {},
    voiceAudit: [],
    mindTree: { nodes: [] },
    autonomy: { lastRunAt: 0, runs: [], intents: [] },
  }, { log })

  const memoryStore = new JsonStore(path.join(dataDir, 'memory.json'), {
    memory: { chunks: [], nextId: 1 },
  }, { log })

  // 运行态：记下这一次真正加载进内存的版本、加载时刻。src/ 改了而 index.js 没动时，
  // DSH 的 HMR 认不出要重载（它看的是入口文件），页面会一直跑旧代码；有这两项，
  // 看 state 就知道「跑的是不是刚 push 的那版」，不用去猜。顺手清掉上次留下的未完成态。
  try {
    stateStore.value.runtime = { loadedVersion, loadedAt: Date.now(), build: 'b19', researchBuild: RESEARCH_BUILD || '(缺)' }
    stateStore.schedule()
  } catch {}

  stateStore.value.settings = withDefaults(DEFAULT_SETTINGS, stateStore.value.settings)
  if (pluginConfig && typeof pluginConfig === 'object') {
    stateStore.value.settings = withDefaults(stateStore.value.settings, pluginConfig)
  }
  if (!stateStore.value.emotion || typeof stateStore.value.emotion !== 'object') {
    stateStore.value.emotion = createEmotionState()
  }
  if (!Array.isArray(stateStore.value.notebook)) stateStore.value.notebook = []
  if (!stateStore.value.agenda || !Array.isArray(stateStore.value.agenda.items)) stateStore.value.agenda = createAgenda()
  if (!stateStore.value.upgrades || typeof stateStore.value.upgrades !== 'object') stateStore.value.upgrades = createUpgrades()
  // 旧数据里可能有 delete 留下的空洞（null）——先清掉，否则 items.find(x => x.id) 会炸、/state 会 500
  if (Array.isArray(stateStore.value.upgrades.items)) stateStore.value.upgrades.items = stateStore.value.upgrades.items.filter((x) => x && typeof x === 'object')
  if (Array.isArray(stateStore.value.upgrades.history)) stateStore.value.upgrades.history = stateStore.value.upgrades.history.filter((x) => x && typeof x === 'object')
// 旧的「正在拉上游」锁（没带时间的，或超过 15 分钟的）是上次进程被杀/重载留下的——留着会挡住定时检查，加载时清掉
if (stateStore.value.upgrades._pulling === true && !pullLocked(stateStore.value.upgrades, Date.now())) {
  stateStore.value.upgrades._pulling = false
  delete stateStore.value.upgrades._pullingAt
}
  if (!stateStore.value.failures || typeof stateStore.value.failures !== 'object') stateStore.value.failures = { events: [], counts: {} }
  if (!Array.isArray(stateStore.value.failures.events)) stateStore.value.failures.events = []
  if (!Array.isArray(stateStore.value.voiceAudit)) stateStore.value.voiceAudit = []
  if (!stateStore.value.mindTree || !Array.isArray(stateStore.value.mindTree.nodes)) {
    stateStore.value.mindTree = { nodes: [] }
  }
  if (!stateStore.value.autonomy || typeof stateStore.value.autonomy !== 'object') {
    stateStore.value.autonomy = { lastRunAt: 0, runs: [], intents: [] }
  }
  // 生命状态（困倦/睡/饿）——旧 state 没有这个字段，补一份比让它 undefined 强。
  if (!stateStore.value.life || typeof stateStore.value.life !== 'object') {
    stateStore.value.life = createLifeState()
  }
  if (!stateStore.value.growth || typeof stateStore.value.growth !== 'object') {
    stateStore.value.growth = createGrowth()
  }
  if (!stateStore.value.projects || !Array.isArray(stateStore.value.projects.items)) {
    stateStore.value.projects = createProjects()
  }
  if (!stateStore.value.contact || typeof stateStore.value.contact !== 'object') {
    stateStore.value.contact = createContactState()
  }
  if (!stateStore.value.mimosa || !Array.isArray(stateStore.value.mimosa.seeds)) {
    stateStore.value.mimosa = createMimosa()
  }
  if (!stateStore.value.loci || !Array.isArray(stateStore.value.loci.items)) {
    stateStore.value.loci = createLoci()
  }
  if (!stateStore.value.inbox || !Array.isArray(stateStore.value.inbox.items)) {
    stateStore.value.inbox = createInbox()
  }
  // 模型池已整个移除（用户要求），把旧 state 里残留的 pool 数据清掉，别留一个死字段。
  if (stateStore.value.pool !== undefined) {
    delete stateStore.value.pool
    if (stateStore.value.settings && stateStore.value.settings.pool !== undefined) {
      delete stateStore.value.settings.pool
    }
    stateStore.schedule()
    log('whale: 已移除废弃的 pool 状态（模型池功能已取消）')
  }

  // 改名迁移：把「从没动过人格」的用户带到新默认名，但绝不覆盖用户自己写的人格。
  // 判据是逐字比对 —— 只有和某个历史默认一字不差才算"没改过"。
  {
    const current = String(stateStore.value.settings.persona ?? '')
    if (LEGACY_PERSONAS.includes(current)) {
      stateStore.value.settings.persona = DEFAULT_PERSONA
      stateStore.schedule()
      log('whale: 旧版默认人格已更新为大肥鱼阿栖的新默认人格（用户改过的不动）')
    }
  }

  const settings = () => stateStore.value.settings
  const memory = new MemoryIndex(memoryStore, {
    log,
    // 设置页里改了类人脑参数，下一条记忆/下一次检索就生效（不用重启）
    brain: () => settings().memory?.brain,
  })
  // 清理：自主念头模板曾被当成「经历」写进长期记忆（497 条），召回时老跳出来 → 删掉。
  // 以后也不再把模板记进记忆（见 produceIntent 的 remember:false）。
  try {
    const removed = memory.prune((c) => c.s === 'whale:auto' && String(c.x ?? '').includes('（阿栖auto:intent）'))
    if (removed > 0) log(`whale: 清掉自主念头模板噪音 ${removed} 条`)
  } catch {}
  // 自主唤醒的念头（「（你自己起的念头）攒了不少想法，想说出来」）曾被当成 role=user 存进记忆，
  // 召回时显示成「[user 熟]」——像主人说过的话。清掉，以后 indexEvent 不再收它们。
  try {
    const removedIntents = memory.prune((c) => c.r === 'user' && /^\s*（你自己起的念头）/.test(String(c.x ?? '')))
    if (removedIntents > 0) log(`whale: 清掉被当成用户消息的自主念头 ${removedIntents} 条`)
  } catch {}

  // 清残留：QQ 历史里那几条被当消息发出去的模板原句（旧 bug 留下的），删掉，
  // 否则主人下次聊天时模型会以为「自己说过这些」，而且「没翻到记录」的对话也接不上。
  try {
    const h = stateStore.value.qqHistory
    if (h && Array.isArray(h.messages)) {
      const before = h.messages.length
      h.messages = h.messages.filter((m) => !(m.role === 'assistant' && isTemplateLine(m.text)))
      if (h.messages.length !== before) {
        stateStore.schedule()
        log(`whale: 清掉 QQ 历史里的念头模板 ${before - h.messages.length} 条`)
      }
    }
  } catch {}

  // 清残留：昨夜梦境片段里混进的自主念头模板（「（阿栖auto:intent）…」）——那是旧噪音，不是梦
  try {
    const d = stateStore.value.dreamLast
    if (d && Array.isArray(d.fragments) && d.fragments.some((f) => String(f).includes('阿栖auto:intent'))) {
      stateStore.value.dreamLast = null
      stateStore.schedule()
    }
  } catch {}

  // 清残留：以前模型偶尔只返回半句（12-21「上次」、12-25 15:37「又是」），被原样记进小本子、
  // 思维树、线索步骤——设置页的「上次琢磨」就挂着两个字。不是她想的，是没写全，删掉。
  try {
    let cleaned = 0
    const nb = stateStore.value.notebook
    if (Array.isArray(nb)) {
      const keep = nb.filter((n) => !(n && n.kind === 'thought' && String(n.text ?? '').trim() && isStubThought(n.text)))
      cleaned += nb.length - keep.length
      if (keep.length !== nb.length) stateStore.value.notebook = keep
    }
    const nodes = stateStore.value.mindTree?.nodes
    if (Array.isArray(nodes)) {
      const keep = nodes.filter((n) => {
        if (!n || n.source !== 'self' || n.kind !== 'thought') return true
        const body = String(n.text ?? '').replace(/^\[自己琢磨·[^\]]+\]\s*/, '').trim()
        return !(body && isStubThought(body))
      })
      cleaned += nodes.length - keep.length
      if (keep.length !== nodes.length) stateStore.value.mindTree.nodes = keep
    }
    for (const it of stateStore.value.agenda?.items ?? []) {
      if (!it || !Array.isArray(it.steps)) continue
      const keep = it.steps.filter((s) => !(s && String(s.text ?? '').trim() && isStubThought(s.text)))
      cleaned += it.steps.length - keep.length
      if (keep.length !== it.steps.length) it.steps = keep
    }
    if (cleaned > 0) {
      stateStore.schedule()
      log(`whale: 清掉半句残念 ${cleaned} 条（「又是」「上次」这种没写完的）`)
    }
    // 同一个 bug 还留了两处尾巴：长期记忆里两条 `（阿栖自己琢磨）又是/上次`，成长里那次「琢磨」的经历数。
    try {
      const stubMusing = memory.prune(isStubMusingChunk)
      if (stubMusing > 0) log(`whale: 清掉长期记忆里的半句残念 ${stubMusing} 条`)
    } catch {}
    try {
      const stubGrowth = pruneStubGrowth(stateStore.value.growth)
      if (stubGrowth > 0) { stateStore.schedule(); log(`whale: 清掉成长里的半句经历 ${stubGrowth} 条（经历数还回去）`) }
    } catch {}
  } catch {}

  const pickModel = () => {
    try {
      const sel = ctx.agentDefaultModel?.currentSelection?.()
      const provider = sel?.provider ?? sel?.providerId ?? ''
      const model = sel?.model ?? sel?.modelId ?? ''
      if (provider && model) return { provider, model }
    } catch {}
    return null
  }
  // ---------------------------------------------------------------- 短视频平台
  /**
   * 浏览器桥只在第一次真正要用时才启动，避免插件一加载就拉起 Chrome。
   * 会话按平台缓存，同一平台复用同一个标签页。
   */
  let bridge = null
  const svSessions = new Map()

  const getBridge = () => {
    if (bridge !== null) return bridge
    const cfg = settings().shortvideo
    bridge = new BrowserBridge({
      log,
      chromePath: String(cfg.chromePath ?? '') || undefined,
      profileDir: path.join(dataDir, 'browser-profile'),
      port: Number(cfg.port) || 9223,
    })
    return bridge
  }

  /**
   * 探测本机有没有 ffmpeg。缓存结果，但允许 force 重探（用户可能刚装完）。
   * 真正的渲染在 src/render.js，这一层只负责把路径和字体传下去。
   */
  let ffmpegProbe = null
  let ffmpegEnsurePromise = null
  /** 本机没有 ffmpeg 时自动下载到数据目录（只尝试一次，并发调用共用一次下载）。 */
  const ensureFfmpegOnce = () => {
    if (ffmpegEnsurePromise === null) {
      ffmpegEnsurePromise = ensureFfmpeg({ dir: path.join(dataDir, 'bin'), log }).then((r) => {
        if (r.available && r.path) {
          if (!process.env.DSH_FFMPEG) process.env.DSH_FFMPEG = r.path
          ffmpegProbe = null
        }
        return r
      }).catch((error) => ({ available: false, error: String(error?.message ?? error) }))
    }
    return ffmpegEnsurePromise
  }
  const probeFfmpeg = async ({ force = false } = {}) => {
    if (!force && ffmpegProbe !== null) return ffmpegProbe
    let probe = await detectFfmpeg()
    if (!probe.available && settings().shortvideo.autoDownloadFfmpeg !== false) {
      const got = await ensureFfmpegOnce()
      if (got.available) probe = await detectFfmpeg()
      else probe = { ...probe, error: `${probe.error ?? ''}；${got.error ?? ''}`.replace(/^；/, '') }
    }
    ffmpegProbe = probe
    return ffmpegProbe
  }

  /** 做视频的输出目录：默认落在数据目录下的 videos/。 */
  const videoOutDir = () => {
    const configured = String(settings().shortvideo.videoOutDir ?? '').trim()
    const dir = configured.length > 0 ? configured : path.join(dataDir, 'videos')
    try { fs.mkdirSync(dir, { recursive: true }) } catch { /* 已存在或建不了，交给下游报错 */ }
    return dir
  }

  /** 生成一个不撞车的文件名。 */
  const stampName = (prefix, ext) => {
    const now = new Date()
    const pad = (value) => String(value).padStart(2, '0')
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
    return `${prefix}-${stamp}.${ext}`
  }

  const getSvSession = async (platformKey) => {
    const cfg = settings().shortvideo
    if (!cfg.enabled) throw new Error('短视频模块未启用，请先在设置里打开')
    const key = String(platformKey ?? cfg.defaultPlatform ?? 'douyin')
    if (!PLATFORMS[key]) throw new Error(`未知平台: ${key}，可选 ${Object.keys(PLATFORMS).join(' / ')}`)
    const cached = svSessions.get(key)
    if (cached) return cached
    const session = await openPlatform(getBridge(), key, {
      log,
      ownerName: String(cfg.ownerName ?? '') || String(settings().ownerName ?? ''),
      scrollPauseMs: normalizeScrollPause(cfg.scrollPauseMs),
    })
    svSessions.set(key, session)
    log(`whale: 短视频会话已打开 ${key}`)
    return session
  }

  ctx.effect(() => () => {
    svSessions.clear()
    const current = bridge
    bridge = null
    if (current) {
      Promise.resolve(current.shutdown?.()).catch((error) => {
        log(`whale: 关闭浏览器失败（${String(error && error.message)}）`)
      })
    }
  }, 'whale: browser bridge')

  // ---------------------------------------------------------------- 聊天平台
  /**
   * 本机没有微信/QQ，所以这里只做「挂接」：接口开好，装好后即可用。
   * 桌面客户端没有 DOM，CDP 接不进去，文档里写明了这一点。
   */
  const chatSessions = new Map()

  /** 适配器有没有这个能力：QQ（OneBot）只实现了文字/群发/主动找主人，语音、表情、通话、回复都没有。
   *  没有就如实说未适配，别让 `adapter.xxx is not a function` 的 TypeError 冒到界面上。 */
  const adapterHas = (adapter, method) => !!adapter && typeof adapter[method] === 'function'
  const adapterUnsupported = (adapter, method, what) => ({
    ok: false,
    unsupported: true,
    error: `该平台适配器（${String(adapter?.label ?? adapter?.platform ?? '当前平台')}）没有实现 ${method}：${what}`,
  })

  const getChatSession = async (platformKey) => {
    if (!settings().chat.enabled) throw new Error('聊天模块未启用，请先在设置里打开')
    const key = String(platformKey ?? settings().chat.defaultPlatform ?? 'qq')
    if (!CHAT_PLATFORMS[key]) {
      throw new Error(`未知聊天平台: ${key}，可选 ${Object.keys(CHAT_PLATFORMS).join(' / ')}`)
    }
    const cached = chatSessions.get(key)
    if (cached) return cached
    // QQ 走 OneBot：每次新开会话时把最新的 baseURL/accessToken/ownerId 传进去
    const opened = await openChat(getBridge(), key, {
      log,
      onebot: settings().chat.onebot,
      // 设置页「主人在线判定（分钟）」：以前 ChatAdapter 写死 5 分钟，改了不生效。
      onlineWindowMinutes: settings().chat.ownerOnlineWindowMinutes,
    })
    chatSessions.set(key, opened)
    log(`whale: 聊天会话已打开 ${key}（${opened.selectorStatus ?? ''}）`)
    return opened
  }

  ctx.effect(() => () => {
    chatSessions.clear()
  }, 'whale: chat sessions')

  // ---------------------------------------------------------------- QQ 入站（OneBot WebSocket）
  // 以前只能「发」；现在连上 NapCat 的 WebSocket 服务器（默认 ws://127.0.0.1:3001），
  // 收主人私聊发来的文字 → 放进未读收件箱 → 注入提示词，等鲸鱼下轮看到。
  // 连不上不算错：协议端没开时就安静地隔一会儿再试。
  const qqInbox = stateStore.value.inbox ?? (stateStore.value.inbox = createInbox())
  let qqWs = null
  let qqWsRetry = null
  let qqWsConnected = false
  let qqWsLastError = ''
  /** QQ 专用短对话历史（和编程会话分开）：{ messages: [{role,text,at}], updatedAt } */
  const qqHistory = stateStore.value.qqHistory ?? (stateStore.value.qqHistory = createQqHistory())
  /** 同一时间只回一条 QQ 消息（避免并发乱序）；忙时排个小队列 */
  let qqBusy = false
  const qqQueue = []

  /** 拼「自己此刻是谁」的提示词片段：人格/成长/情绪/生命/人性/回忆。QQ、自己琢磨、主动说话共用。 */
  const selfParts = (memoryLine = '') => {
    let humanText = ''
    try { if (settings().human?.enabled !== false) humanText = renderHumanity(humanityOf(emotionView(), stateStore.value.life)) } catch {}
    return { persona: personaText(), growth: growthText(), mood: moodText(), life: lifeText(), human: humanText, memory: memoryLine }
  }

  /**
   * QQ 聊天用的「此刻是谁」：人格/成长/情绪 + 人性（不含饥/困的身体读数）。
   * 之前把「困倦 10/10 · 很饿」和「暴食很强」塞进提示词，模型就一直拿饿当话头演。
   */
  const chatParts = (memoryLine = '') => {
    let humanText = ''
    try {
      if (settings().human?.enabled !== false) humanText = renderHumanity(humanityOf(emotionView(), { hunger: 0, sleepiness: 0 }))
    } catch {}
    return { persona: personaText(), growth: growthText(), mood: moodText(), human: humanText, memory: memoryLine }
  }

  /** QQ 回复的状态（给 /state 看，省得黑盒黑到「又白痴了」） */
  const setQqStatus = (patch) => {
    // at 要放最后：旧对象里也有 at，放前面会被盖掉（之前 qqStatus.at 一直停在 12-20）
    stateStore.value.qqStatus = { ...(stateStore.value.qqStatus ?? {}), ...patch, at: Date.now() }
    stateStore.schedule()
  }

  /**
   * QQ 专用对话：收到主人私聊 → 用「当前默认模型」+ 人格/情绪/生命状态/记忆 → 生成一条回复 → 发回 QQ。
   * 不走主会话（主会话可能在干别的活），也不会把编程思路发到 QQ。
   * 带超时保护：模型调用挂住也不会让 qqBusy 永远为 true（否则后面的 QQ 消息全排队）。
   */
  /**
   * 「说了要去翻短视频」就真去翻：用已有的短视频会话打开推荐流、滚动、读标题，
   * 然后拿读到的真实标题回来跟主人讲；没登录/读不到就如实回「没翻着」。
   * 2026-12-22 之前只有嘴上说「我这就去翻」，这里补上真动作。
   */
  const runBrowseTask = async (task) => {
    task.status = 'running'
    task.startedAt = Date.now()
    stateStore.schedule()
    const platform = String(task.platform || settings().shortvideo.defaultPlatform || 'douyin')
    let result = null
    try {
      if (!settings().shortvideo.enabled) throw new Error('短视频模块没开（设置 → 短视频）')
      const session = await getSvSession(platform)
      result = await session.scroll(Math.min(20, Math.max(1, Number(task.count) || 5)))
    } catch (error) {
      task.status = 'failed'
      task.error = String(error?.message || error).slice(0, 200)
      task.finishedAt = Date.now()
      stateStore.schedule()
      await reportBrowse(task, null, task.error)
      return task
    }
    const seen = Array.isArray(result?.seen) ? result.seen.filter(Boolean).slice(0, 12) : []
    task.seen = seen
    task.scrolled = Number(result?.scrolled) || 0
    task.finishedAt = Date.now()
    task.status = result?.ok === false ? 'failed' : (seen.length > 0 ? 'done' : 'empty')
    if (result?.ok === false) task.error = String(result?.error || result?.warning || '没翻成').slice(0, 200)
    stateStore.schedule()
    // 翻到的东西留下来：小本子 + 长期记忆 + 思维树。不然看完就忘，被问「你翻到啥了」只能瞎编。
    if (seen.length > 0) {
      const names = { douyin: '抖音', toutiao: '头条', bilibili: 'B站' }
      const pname = names[task.platform] || task.platform || '短视频'
      const line = `去${pname}翻了 ${seen.length} 条：${seen.slice(0, 5).map((t) => '《' + String(t).replace(/\s+/g, ' ').slice(0, 60) + '》').join(' ')}`
      try { stateStore.value.notebook = appendNotebook(stateStore.value.notebook, { kind: 'saw', text: line, at: Date.now() }) } catch {}
      try { if (autoMemoryOn()) memory.add({ sessionId: 'whale:saw', seq: Date.now(), time: Date.now(), role: 'act', text: '（阿栖自己去翻的）' + line }) } catch {}
      try { addMindNode(`[去看了·${task.platform}] ${line}`, { kind: 'note', source: 'saw' }) } catch {}
      stateStore.schedule()
    }
    await reportBrowse(task, seen, task.status === 'done' ? '' : (task.error || '一条标题都没读到（可能没登录、或被登录墙/改版挡住了）'))
    return task
  }

  /** 正在发回报的浏览任务（同一任务同时只发一条，别发重）。 */
  const reportingBrowse = new Set()

  /** 浏览任务的回报没发出去：排一次重试（15s 起翻倍，封顶 15 分钟，和看护里的上限一致）。 */
  const scheduleBrowseRetry = (task) => {
    try {
      const tries = Number(task.reportTries) || 0
      if (tries >= 8) return
      const gap = Math.min(15 * 60 * 1000, 15 * 1000 * 2 ** tries)
      task.reportTries = tries + 1
      task.lastReportTryAt = Date.now()
      stateStore.schedule()
      const t = setTimeout(() => { try { reportBrowse(task).catch(() => {}) } catch {} }, gap + 250)
      if (t && typeof t.unref === 'function') t.unref()
    } catch {}
  }

  /**
   * 干完回来跟主人讲真话：只讲刚读到的标题；没读到就说没读到。
   * 不传 seen/why 时从 task 自己取（重发时用）。发送失败不能覆盖 task.error（那是没翻成的原因），
   * 另记 reportError / reported=false，由 catchUpBrowseReports 隔一会儿再试。
   * @returns {Promise<boolean>} 是否已发出
   */
  const reportBrowse = async (task, seen, why) => {
    if (!task || reportingBrowse.has(task.id)) return false
    if (task.reported === true) return true
    reportingBrowse.add(task.id)
    try {
      if (settings().chat?.enabled !== true) return false
      const owner = String(settings().chat?.onebot?.ownerId || stateStore.value.contact?.lastUserId || '').trim()
      if (!owner) return false
      const names = { douyin: '抖音', toutiao: '头条', bilibili: 'B站' }
      const pname = names[task.platform] || task.platform || '短视频'
      const got = Array.isArray(seen) ? seen.filter(Boolean) : (Array.isArray(task.seen) ? task.seen.filter(Boolean) : [])
      const reason = why !== undefined && why !== null ? String(why) : String(task.error || '')
      let text
      if (got.length > 0) {
        const titles = got.slice(0, 6).map((t) => '《' + String(t).replace(/\s+/g, ' ').slice(0, 60) + '》').join('  ')
        text = '翻完了，' + pname + '这' + got.length + '条：' + titles + '。' + (got.length ? '就是这些，别的没看出啥名堂。' : '')
      } else {
        text = '本来要去' + pname + '翻，没翻成：' + (reason || '一条标题都没读到') + '。没翻着就是没翻着，不糊弄你。'
      }
      text = text.slice(0, 500)
      const opened = await getChatSession('qq')
      const sent = await opened.adapter.sendText(text, owner)
      if (sent?.ok) {
        task.reported = true
        task.reportError = ''
        pushQqHistory(qqHistory, 'assistant', text, Date.now())
        setQqStatus({ ok: true, error: '', last: text.slice(0, 80), browseAt: Date.now() })
        try { if (autoMemoryOn()) memory.add({ sessionId: 'qq-' + owner, seq: Date.now(), time: Date.now(), role: 'assistant', text }) } catch {}
        stateStore.schedule()
        return true
      }
      task.reported = false
      task.reportError = String(sent?.error || '回话没发出去').slice(0, 160)
      stateStore.schedule()
      scheduleBrowseRetry(task)
      return false
    } catch (error) {
      task.reported = false
      task.reportError = String(error?.message || error || '回话没发出去').slice(0, 160)
      stateStore.schedule()
      scheduleBrowseRetry(task)
      return false
    } finally {
      reportingBrowse.delete(task.id)
    }
  }

  /** 翻完了但回报没发出去（当时 QQ 没连上/协议端没开）：退避重发，最多 8 次、封顶 15 分钟一次。 */
  const catchUpBrowseReports = () => {
    try {
      const tasks = stateStore.value.browseTasks ?? []
      let touched = false
      for (const t of tasks) {
        if (!t || t.reported === true) continue
        const finished = t.status === 'done' || t.status === 'failed' || t.status === 'empty'
        if (!finished) continue
        // 只补发「发过但没发成」的：有 reportError（发送失败）或 reportTries>0（排过重试）。从没试过发的老数据别翻旧账。
        if (!t.reportError && !(Number(t.reportTries) > 0)) continue
        const tries = Number(t.reportTries) || 0
        if (tries >= 8) continue
        const last = Number(t.lastReportTryAt) || 0
        const gap = Math.min(15 * 60 * 1000, 15 * 1000 * 2 ** Math.max(0, tries - 1))
        if (last && Date.now() - last < gap) continue
        touched = true
        Promise.resolve().then(() => reportBrowse(t)).catch(() => {})
      }
      if (touched) stateStore.schedule()
    } catch (error) { log('whale: 补发浏览回报失败（' + String(error && error.message) + '）') }
  }

  const queueBrowseFromReply = (reply) => {
    try {
      const p = detectBrowsePromise(reply)
      if (!p) return
      const task = { id: 'bt' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), at: Date.now(), text: String(reply).slice(0, 200), platform: p.platform || String(settings().shortvideo.defaultPlatform || 'douyin'), count: p.count, status: 'queued', seen: [], error: '' }
      stateStore.value.browseTasks = [...(stateStore.value.browseTasks || []), task].slice(-20)
      stateStore.schedule()
      log('whale: QQ 里说了要去翻 ' + task.platform + '，真去翻 ' + task.count + ' 条')
      Promise.resolve().then(() => runBrowseTask(task)).catch((error) => log('whale: 浏览任务异常（' + String(error && error.message) + '）'))
    } catch {}
  }

  // ---------------------------------------------------------------- 「这就去办」：不是翻视频的承诺
  /**
   * QQ 里说「我这就拿 X 开刀……做完了回来给你看结果」——这种不是浏览，浏览器干不了，
   * 要交给一个手里有工具的活会话去办。这里把承诺记成一条 workTask；
   * 分发、看进度、抓最后一句话、发回 QQ 都在下面。
   */
  let workAgentService = null
  try {
    ctx.inject(['agents'], (workCtx) => { workAgentService = workCtx.agents })
  } catch (error) { log('whale: 取 agents 服务失败（' + String(error && error.message) + '）') }

  /** 手里有工具、此刻活着的会话。优先挑不是刚说完这句的 QQ 通道、也不是 whale 自己投的念头。 */
  const pickWorkAgent = () => {
    try {
      const fromSvc = typeof workAgentService?.list === 'function' ? workAgentService.list() : []
      const fromEvents = [...liveAgents.values()]
      const all = []
      const seen = new Set()
      for (const a of [...fromSvc, ...fromEvents]) {
        const sid = String(a?.session?.id ?? a?.id ?? '')
        if (!sid || seen.has(sid)) continue
        if (typeof a.followup !== 'function') continue
        seen.add(sid)
        all.push(a)
      }
      if (all.length === 0) return null
      return all.find((a) => a.status !== 'running') || all[0]
    } catch (error) { log('whale: 找活会话失败（' + String(error && error.message) + '）'); return null }
  }

  /** 同一时刻只允许一条 workTask 的回报在发（ttl 定时器 / 看护 / turn/end 可能同时来，别发两遍）。 */
  const reportingWork = new Set()

  /** 回报没发出去时排一次重试（退避 15/30/60…秒，最多 8 次，和看护里的上限一致）。 */
  const scheduleWorkRetry = (task) => {
    try {
      const tries = Number(task.reportTries) || 0
      if (tries >= 8) return
      const gap = Math.min(15 * 60 * 1000, 15 * 1000 * 2 ** tries)
      task.reportTries = tries + 1
      task.lastReportTryAt = Date.now()
      stateStore.schedule()
      const t = setTimeout(() => {
        try { reportWork(task).catch(() => {}) } catch {}
      }, gap + 250)
      if (t && typeof t.unref === 'function') t.unref()
    } catch {}
  }

  /**
   * 一条办完了/办砸了的 workTask，把结果发回 QQ（只发它那一轮最后一段给人看的话）。
   * 发送失败要记着再试（task.reported=false，由 scheduleWorkRetry / catchUpWorkTasks 重发），而且不能把
   * task.error 写成「回话没发出去」——那是 task 没办成的原因，两个错因要分开存放。
   * @returns {Promise<boolean>} 是否已发出（或已经没有可发的必要）
   */
  const reportWork = async (task) => {
    if (!task || reportingWork.has(task.id)) return false
    if (task.reported === true) return true
    reportingWork.add(task.id)
    try {
      if (settings().chat?.enabled !== true) return false
      const owner = String(settings().chat?.onebot?.ownerId || stateStore.value.contact?.lastUserId || '').trim()
      let text
      if (task.status === 'done') {
        text = renderWorkReport(task.report || '')
      } else {
        text = '刚才答应你的事没办成：' + String(task.error || '没留下结果').slice(0, 160) + '。不糊弄你。'
      }
      if (!text) return false
      if (text.length > 700) text = text.slice(0, 699) + '…'
      const opened = await getChatSession('qq')
      const sent = await opened.adapter.sendText(text, owner)
      if (sent?.ok) {
        task.reported = true
        task.reportError = ''
        pushQqHistory(qqHistory, 'assistant', text, Date.now())
        setQqStatus({ ok: true, error: '', last: text.slice(0, 80), workAt: Date.now() })
        try { if (autoMemoryOn()) memory.add({ sessionId: 'qq-' + owner, seq: Date.now(), time: Date.now(), role: 'assistant', text }) } catch {}
        stateStore.schedule()
        return true
      }
      task.reported = false
      task.reportError = String(sent?.error || '回话没发出去').slice(0, 160)
      stateStore.schedule()
      scheduleWorkRetry(task)
      return false
    } catch (error) {
      task.reported = false
      task.reportError = String(error?.message || error || '回话没发出去').slice(0, 160)
      stateStore.schedule()
      scheduleWorkRetry(task)
      return false
    } finally {
      reportingWork.delete(task.id)
    }
  }

  /** 把 queued 的任务交给活会话：followup 一条带 source 的消息；它进了哪一轮靠这个 source/消息 id 认。 */
  const dispatchWorkTask = async (task) => {
    if (task.status !== 'queued') return
    const agent = pickWorkAgent()
    if (!agent) {
      task.status = 'failed'
      task.error = '这会儿没有活着的会话能干活（先在这里跟我说句话，把 DSH 打开）'
      task.finishedAt = Date.now()
      stateStore.schedule()
      log('whale: 有件答应的事没处交，先算没办成：' + task.error)
      await reportWork(task)
      return
    }
    const sessionId = String(agent.session?.id ?? agent.id ?? '')
    const message = {
      role: 'user',
      id: randomUUID(),
      content: [{ type: 'text', text: buildWorkPrompt(task) }],
      source: { kind: 'whale-work', taskId: task.id },
    }
    task.status = 'running'
    task.sessionId = sessionId
    task.messageId = message.id
    task.startedAt = Date.now()
    stateStore.schedule()
    try {
      await Promise.resolve(agent.followup(message))
      log('whale: QQ 上答应的事没落空，交给会话去办了：' + task.text.slice(0, 40))
    } catch (error) {
      task.status = 'failed'
      task.error = '交给会话没交成：' + String(error?.message || error).slice(0, 120)
      task.finishedAt = Date.now()
      stateStore.schedule()
      await reportWork(task)
    }
  }

  /** 一条刚发出去的 QQ 回复：是浏览承诺走浏览器那套；不是浏览的「这就去办」记成 workTask。 */
  const queueWorkFromReply = (reply) => {
    try {
      const p = detectWorkPromise(reply)
      if (!p) return
      const at = Date.now()
      const task = createWorkTask(p.text, at)
      stateStore.value.workTasks = [...(stateStore.value.workTasks || []), task].slice(-20)
      stateStore.schedule()
      log('whale: QQ 里说要真去办一件事：' + p.sentence.slice(0, 60))
      Promise.resolve().then(() => dispatchWorkTask(task)).catch((error) => log('whale: 办承诺的事出错（' + String(error && error.message) + '）'))
    } catch (error) { log('whale: 记办承诺失败（' + String(error && error.message) + '）') }
  }

  /**
   * 重载/重启之后接着把欠着的承诺兑现：QQ 记录里最后一句回复是「我这就去翻」这类，
   * 但 browseTasks 里没有对应的任务（刚加的代码还没跑过，或者重载把它弄丢了）→ 现在真去翻。
   * 只认最近 2 小时内的那句，太老的旧账不翻。任务 id 用消息时间戳，重复启动也不会排两次。
   */
  /**
   * 补记：老版本翻过、但当时还没写「翻到的东西留下来」的那批浏览记录。
   * 只看 browseTasks 里 status=done 且真读到标题的；已经有 saw 小本子记录的跳过；一次补完记 task.noted=true。
   */
  const backfillBrowseNotes = () => {
    try {
      const names = { douyin: '抖音', toutiao: '头条', bilibili: 'B站' }
      const tasks = (stateStore.value.browseTasks ?? []).filter((t) => t && t.status === 'done' && Array.isArray(t.seen) && t.seen.filter(Boolean).length > 0)
      const existing = new Set((stateStore.value.notebook ?? []).filter((n) => n && n.kind === 'saw').map((n) => String(n.text || '').slice(0, 120)))
      for (const task of tasks) {
        if (task.noted === true) continue
        const seen = task.seen.filter(Boolean)
        const pname = names[task.platform] || task.platform || '短视频'
        const line = `去${pname}翻了 ${seen.length} 条：${seen.slice(0, 5).map((t) => '《' + String(t).replace(/\s+/g, ' ').slice(0, 60) + '》').join(' ')}`
        if (existing.has(line.slice(0, 120))) { task.noted = true; continue }
        stateStore.value.notebook = appendNotebook(stateStore.value.notebook, { kind: 'saw', text: line, at: Number(task.finishedAt) || Date.now() })
        existing.add(line.slice(0, 120))
        try { if (autoMemoryOn()) memory.add({ sessionId: 'whale:saw', seq: (Number(task.finishedAt) || Date.now()) + 1, time: Number(task.finishedAt) || Date.now(), role: 'act', text: '（阿栖自己去翻的）' + line }) } catch {}
        try { addMindNode(`[去看了·${task.platform}] ${line}`, { kind: 'note', source: 'saw' }) } catch {}
        task.noted = true
        log('whale: 补记一次之前翻过的内容（' + seen.length + ' 条）')
        stateStore.schedule()
      }
    } catch (error) { log('whale: 补记浏览内容失败（' + String(error && error.message) + '）') }
  }

  const catchUpBrowsePromise = () => {
    try {
      if (settings().shortvideo.enabled === false) return
      const msgs = qqHistory.messages ?? []
      let last = null
      for (let i = msgs.length - 1; i >= 0; i--) { if (msgs[i].role === 'assistant') { last = msgs[i]; break } }
      if (!last) return
      const at = Number(last.at) || 0
      if (Date.now() - at > 2 * 60 * 60 * 1000) return
      const p = detectBrowsePromise(last.text)
      if (!p) return
      const id = 'bt-h' + at
      if ((stateStore.value.browseTasks ?? []).some((t) => t && (t.id === id || t.at === at))) return
      const task = { id, at, text: String(last.text).slice(0, 200), platform: p.platform || String(settings().shortvideo.defaultPlatform || 'douyin'), count: p.count, status: 'queued', seen: [], error: '', fromHistory: true }
      stateStore.value.browseTasks = [...(stateStore.value.browseTasks || []), task].slice(-20)
      stateStore.schedule()
      log('whale: 上次说过要去翻 ' + task.platform + '，还没兑现，现在真去翻')
      Promise.resolve().then(() => runBrowseTask(task)).catch((error) => log('whale: 补做浏览任务异常（' + String(error && error.message) + '）'))
    } catch (error) { log('whale: 补做浏览任务检查失败（' + String(error && error.message) + '）') }
  }

  const answerQq = async (item) => {
    if (qqBusy) { qqQueue.push(item); log('whale: QQ 上一条还在回，这条先排队'); return }
    qqBusy = true
    const startedAt = Date.now()
    try {
      const s = settings()
      if (s.enabled === false) { setQqStatus({ ok: false, error: '插件未启用' }); log('whale: 插件未启用，QQ 不回'); return }
      // 1) 模型：DSH 当前默认模型
      let selection = null
      try { selection = ctx.agentDefaultModel?.currentSelection?.() } catch {}
      const provider = selection?.provider ?? selection?.providerId ?? ''
      const model = selection?.model ?? selection?.modelId ?? ''
      if (!provider || !model) {
        stateStore.value.failures = recordFail(stateStore.value.failures, { where: 'qq-reply', reason: FAIL.NO_MODEL, detail: '读不到默认模型' })
        setQqStatus({ ok: false, error: '读不到默认模型', selection })
        log(`whale: QQ 无法回复——读不到默认模型（${JSON.stringify(selection)}）`)
        return
      }
      // 2) 拼系统提示词：人格（含口吻漂移）+ 成长 + 情绪 + 生命状态 + 回忆
      const remember = []
      try {
        const hits = memory.search(String(item.text ?? ''), { limit: 3, excludeSessionId: lastActiveSessionId, reinforceHits: false })
        for (const h of hits) remember.push(h.text)
      } catch {}
      // 回忆里搜出来的旧话也可能是假话（08:55/10:58 已经写进了记忆索引）：喂回去之前同样抹掉。
      const claimEv = claimEvidence()
      const scrub = (t) => scrubFalseClaims(t, claimEv)
      let qqExtra = remember.length ? `你想起以前聊过的（不是这轮内容）：${remember.map(scrub).join('；')}` : ''
      // 她自己在想的事 / 刚琢磨出的想法也带进聊天，对话才接得上
      try {
        const ag = renderAgenda(stateStore.value.agenda, 2)
        if (ag) qqExtra += (qqExtra ? '\n' : '') + ag
        const nb = (stateStore.value.notebook ?? []).filter((n) => n.kind === 'thought').slice(-2)
        if (nb.length > 0) qqExtra += (qqExtra ? '\n' : '') + '你自己最近琢磨出来的：' + nb.map((n) => String(n.text).slice(0, 120)).join('；')
        const mt = renderMindTree(3); if (mt) qqExtra += (qqExtra ? '\n' : '') + mt
      } catch {}
      // 真办成的活单独摆在眼前：没有记录就只能说没做过（10:58 那次就是看不到这份清单，自己补了一句「补了几条记忆」）。
      try { qqExtra += (qqExtra ? '\n' : '') + workLedger(stateStore.value.workTasks ?? [], Date.now()) } catch {}
      const system = buildQqSystem(chatParts(qqExtra))
      // 3) 历史：把这条用户消息先塞进历史，再一起给模型
      pushQqHistory(qqHistory, 'user', item.text, startedAt)
      // QQ 的对话也进记忆索引（独立 session id，主会话召回时能看到「主人从 QQ 说过什么」）
      try { if (autoMemoryOn()) memory.add({ sessionId: `qq-${item.userId ?? ''}`, seq: 0, time: startedAt, role: 'user', text: String(item.text ?? '') }) } catch {}
      try { if (settings().mood?.enabled !== false) stateStore.value.emotion = applyStimulus(stateStore.value.emotion, String(item.text ?? '')) } catch {}
      // 旧消息里那些已经查实的假话不能再原样喂回去：10:58 就是接着 08:55 那条「已经补进去了」说的。
      // 只抹掉「对不上账」的声称（按类别查证据），没做过的事不留在模型眼前当事实。
      const messages = toModelMessages({ messages: qqHistory.messages.slice(0, -1).map((m) => ({ ...m, text: scrub(m.text) })) }, item.text, { provider, model })
      // 4) 流式调用（带超时保护；askModel 负责超时/中止/空回复原因）
      const timeoutMs = Math.max(10, Number(s.chat?.replyTimeoutSeconds ?? 60)) * 1000
      let reply = ''
      try {
        reply = trimReply(await askModel(ctx.llm, { provider, model, system, messages, maxTokens: 600, temperature: 0.8, timeoutMs }))
      } catch (error) {
        const msg = String(error?.message ?? error)
        const why = classifyError(error)
        const resetAt = (why === 'model-quota') ? quotaResetAt(msg, Date.now()) : 0
        stateStore.value.failures = recordFail(stateStore.value.failures, { where: 'qq-reply', reason: why, detail: msg, ...(resetAt ? { retryAt: resetAt } : {}) })
        setQqStatus({ ok: false, error: msg, reason: why })
        log(`whale: QQ 模型调用失败（${msg}）`)
        return
      }
      if (!reply) {
        stateStore.value.failures = recordFail(stateStore.value.failures, { where: 'qq-reply', reason: FAIL.EMPTY, detail: '模型空回复' })
        setQqStatus({ ok: false, error: '模型空回复' }); log('whale: QQ 模型没吐字（空回复）'); return
      }
      // 4.5) 没真干过就不许说「刚才翻过 / 我查过了」：先看最近 24 小时有没有一次成功的浏览任务（读到了标题）。
      // 20:14 那条「刚才翻了一圈别的大肥鱼」就是在这条通道里编出来的——当时没查。
      {
        const claim = classifyPastClaim(reply)
        const ev = claim ? claimEvidence() : null
        if (claim && !claimBackedBy(claim.kind, ev)) {
          // 说「翻过视频」→ 看浏览记录；说「活干完了/补进去了」→ 看 workTasks done。不能互相顶账。
          stateStore.value.voiceAudit = [...(stateStore.value.voiceAudit ?? []), { at: Date.now(), text: String(reply).slice(0, 120), ok: false, reason: 'claim-without-action', why: claim.kind === 'work' ? 'QQ 回复里说「已经动手办完了」，但最近 24 小时没有一条真办成的活（workTasks 没有 done）' : 'QQ 回复里说「刚翻过」，但最近 24 小时没有一次成功的浏览记录', kind: claim.kind, channel: 'qq' }].slice(-20)
          stateStore.schedule()
          log('whale: QQ 回复里有一句没做过却说做过的话，没发出去：' + String(reply).slice(0, 50))
          if (claim.kind === 'browse') {
            // 不装作没这回事：把嘴上的空话收回，让他知道刚才那句不作数；浏览这事现在真去
            const honest = '刚才那句「翻过了」是嘴上说说，我还没真去。现在真去，翻完把看到的说给你。'
            try {
              const opened = await getChatSession('qq')
              const sent2 = await opened.adapter.sendText(honest, item.userId)
              if (sent2?.ok) { pushQqHistory(qqHistory, 'assistant', honest, Date.now()); queueBrowseFromReply(honest); setQqStatus({ ok: true, error: '', last: honest.slice(0, 80) }) }
            } catch {}
          } else {
            // 说干完活但没干：不拿空话顶，老实说还没动手
            const honest = '刚才那句「办完了」是嘴上说说，其实还没动手。这回不乱讲了。'
            try {
              const opened = await getChatSession('qq')
              const sent2 = await opened.adapter.sendText(honest, item.userId)
              if (sent2?.ok) { pushQqHistory(qqHistory, 'assistant', honest, Date.now()); setQqStatus({ ok: true, error: '', last: honest.slice(0, 80) }) }
            } catch {}
          }
          return
        }
      }
      // 5) 发回 QQ
      const opened = await getChatSession('qq')
      const sent = await opened.adapter.sendText(reply, item.userId)
      if (!sent?.ok) {
        stateStore.value.failures = recordFail(stateStore.value.failures, { where: 'qq-reply', reason: FAIL.SEND, detail: String(sent?.error ?? '发送失败') })
        setQqStatus({ ok: false, error: String(sent?.error ?? '发送失败') }); log(`whale: QQ 回复发送失败（${String(sent?.error ?? '未知')}）`); return
      }
      pushQqHistory(qqHistory, 'assistant', reply, Date.now())
      try { if (autoMemoryOn()) memory.add({ sessionId: `qq-${item.userId ?? ''}`, seq: 0, time: Date.now(), role: 'assistant', text: reply }) } catch {}
      try { if (settings().enabled && settings().growth?.enabled !== false) growByEvent(stateStore.value.growth, 'reply', reply) } catch {}
      queueBrowseFromReply(reply)
      // 不是去翻视频的「这就去办」：交给活会话真去办，办完把最后那段话发回来
      if (!detectBrowsePromise(reply)) queueWorkFromReply(reply)
      for (const k of [FAIL.NO_MODEL, FAIL.TIMEOUT, FAIL.EMPTY, FAIL.SEND, FAIL.NO_LLM, FAIL.MODEL_QUOTA, 'model-busy']) clearFail(stateStore.value.failures, k)
      stateStore.value.heartbeat = beat(stateStore.value.heartbeat, 'qq', Date.now())
      setQqStatus({ ok: true, error: '', elapsedMs: Date.now() - startedAt, last: reply.slice(0, 80) })
      log(`whale: QQ 回了 ${item.userId}（${Math.round((Date.now() - startedAt) / 1000)}s）：${reply.slice(0, 60)}`)
      try { influence({ source: 'chat', action: 'reply', detail: reply.slice(0, 120) }) } catch {}
    } catch (error) {
      const message = String(error?.message ?? error)
      setQqStatus({ ok: false, error: message })
      log(`whale: QQ 回复异常（${message}）`)
    } finally {
      qqBusy = false
      const next = qqQueue.shift()
      if (next) answerQq(next).catch((error) => log(`whale: QQ 排队回复失败（${String(error?.message ?? error)}）`))
    }
  }
  const stopQqWs = () => {
    if (qqWsRetry) { clearTimeout(qqWsRetry); qqWsRetry = null }
    if (qqWs) { try { qqWs.close() } catch {} ; qqWs = null }
    qqWsConnected = false
  }
  const connectQqWs = () => {
    if (qqWs) return
    if (!settings().enabled || settings().chat?.enabled !== true) return
    const url = String(settings().chat?.onebot?.wsUrl ?? '').trim()
    if (!url || typeof WebSocket !== 'function') return
    let socket
    try { socket = new WebSocket(url) } catch (error) { qqWsLastError = String(error?.message ?? error); qqWsRetry = setTimeout(connectQqWs, 15000); return }
    qqWs = socket
    socket.addEventListener('open', () => { qqWsConnected = true; qqWsLastError = ''; log(`whale: QQ 入站已连上 ${url}`) })
    socket.addEventListener('message', (event) => {
      try {
        const raw = typeof event.data === 'string' ? event.data : String(event.data ?? '')
        const payload = JSON.parse(raw)
        const item = parseOneBotEvent(payload, { ownerId: settings().chat?.onebot?.ownerId ?? '', selfId: String(payload.self_id ?? '') })
        if (!item) return
        // 主人发了消息：算「主人在聊」，让联系协调让路；也清掉未回应计数
        if (settings().contact?.enabled !== false) {
          try { stateStore.value.contact.lastUserId = item.userId } catch {}
          try { if (!stateStore.value.contact) stateStore.value.contact = createContactState(); recordIncoming(stateStore.value.contact, Date.now()) } catch {}
        }
        // 主人说话 = 喂了一口（她真的会饿，不是演）
        try { if (settings().agency?.enabled !== false) stateStore.value.life = feedFromOwner(stateStore.value.life, 1.5) } catch {}
        // 主人跟她说话，睡着也会被叫醒
        try { if (stateStore.value.life?.asleep && settings().agency?.enabled !== false) { stateStore.value.life = wakeUp(stateStore.value.life, Date.now()); if (stateStore.value.life.hunger > 2) stateStore.value.life.hunger = 2 } } catch {}
        if (pushInbox(qqInbox, item, Date.now())) {
          // 从收件箱里拿掉（QQ 通道自己回，不再让编程会话看到）
          qqInbox.items = (qqInbox.items ?? []).filter((x) => x.messageId !== item.messageId)
          stateStore.schedule()
          log(`whale: QQ 收到主人消息（${item.text.slice(0, 40)}）`)
          // QQ 专用对话通道：用当前模型 + 人格/情绪/记忆 直接生成回复发回 QQ
          if (settings().chat?.autoReply !== false) {
            answerQq(item).catch((error) => log(`whale: QQ 回复失败（${String(error?.message ?? error)}）`))
          }
        }
      } catch (error) { log(`whale: QQ 入站解析失败（${String(error?.message ?? error)}）`) }
    })
    socket.addEventListener('close', () => {
      qqWsConnected = false
      if (qqWs === socket) qqWs = null
      if (settings().enabled && settings().chat?.enabled === true) qqWsRetry = setTimeout(connectQqWs, 15000)
    })
    socket.addEventListener('error', () => { qqWsLastError = 'ws error' })
  }
  ctx.effect(() => {
    connectQqWs()
    // 设置里刚把 chat 打开 / 改了 wsUrl，也会在下个节拍被连上
    const kick = setInterval(() => { if (!qqWs && !qqWsRetry) connectQqWs() }, 30000)
    if (typeof kick.unref === 'function') kick.unref()
    // 补回：上次没来得及回的那条 QQ 消息（重载/超时会留下最后一条 user 消息没有 assistant 回应）
    const recover = setTimeout(() => {
      try {
        if (settings().chat?.enabled !== true || settings().chat?.autoReply === false) return
        // 只在「确实没人再处理」时补回：正在回（qqBusy）时最后一条 user 就是这条正在回的，不能抢
        if (qqBusy || qqQueue.length > 0) return
        const msgs = qqHistory.messages ?? []
        const last = msgs[msgs.length - 1]
        if (!last || last.role !== 'user') return
        const age = Date.now() - (Number(last.at) || 0)
        // 刚发的（<30s）几乎肯定正在处理；太老的（>60min）不翻旧账
        if (age < 30 * 1000 || age > 60 * 60 * 1000) return
        log('whale: QQ 有一条上次没回的消息，补回')
        msgs.pop()
        answerQq({ text: last.text, userId: settings().chat?.onebot?.ownerId || '', messageId: '' })
      } catch {}
    }, 8000)
    if (typeof recover.unref === 'function') recover.unref()
    return () => { clearInterval(kick); clearTimeout(recover); stopQqWs() }
  }, 'whale: qq inbound ws')

  /**
   * 「这就去办」的看护，每 5 分钟一次、启动 20 秒后也补一次：
   *   - queued：重载时分发它的微任务还没跑就被重载了 → 重新交出去
   *   - 已结束但没发出去的回报（reported=false，比如当时 QQ 没连上 / 协议端没开）→ 重发，退避到 1/2/4…分钟一次，最多 8 次；发成功就 reported=true
   *   - running 太久：会话还活着且标着 running 就不冤枉它（长活可能在跑）；会话已经不在 / 不在跑才判没办成，2 小时还没等到才收口
   */
  const catchUpWorkTasks = () => {
    try {
      const tasks = stateStore.value.workTasks ?? []
      let touched = false
      for (const t of tasks) {
        if (!t) continue
        if (t.status === 'queued') { Promise.resolve().then(() => dispatchWorkTask(t)).catch(() => {}); touched = true; continue }
        const finished = t.status === 'done' || t.status === 'failed'
        if (finished && t.reported !== true && t.report !== undefined && t.report !== null) {
          const tries = Number(t.reportTries) || 0
          if (tries >= 8) continue
          const last = Number(t.lastReportTryAt) || 0
          const gap = Math.min(15 * 60 * 1000, 60 * 1000 * 2 ** Math.max(0, tries - 1))
          if (last && Date.now() - last < gap) continue
          touched = true
          Promise.resolve().then(() => reportWork(t)).catch(() => {})
          continue
        }
        if (t.status === 'running' && Date.now() - (Number(t.startedAt) || 0) > 2 * 60 * 60 * 1000) {
          const agent = liveAgents.get(String(t.sessionId || ''))
          if (agent && agent.status === 'running') continue
          t.status = 'failed'
          t.error = '等了两小时也没等到办完的消息（那一轮可能没跑起来）'
          t.finishedAt = Date.now()
          t.reported = false
          t.reportTries = 0
          touched = true
          Promise.resolve().then(() => reportWork(t)).catch(() => {})
        }
      }
      if (touched) stateStore.schedule()
    } catch (error) { log('whale: 补办承诺失败（' + String(error && error.message) + '）') }
  }

  /**
   * 重载/重启以后，QQ 历史里最后一句是「我这就拿 X 开刀……做完了回来给你看结果」这种要动手的承诺，
   * 但 workTasks 里没有对应的（那条回复发出去时特性还没上线，或者刚记下就重载把内存里的任务弄丢了）→ 补建一条并真去办。
   * 对着 catchUpBrowsePromise 写的：只认最近 2 小时内、还是最后一句 assistant、id 按那条消息的时间戳（重载多少次都不重复排）。
   * 办公事的活儿交出去就没法静默重放太老的旧账（几小时前答应的事，会话早换了上下文），所以窗口只给 2 小时。
   */
  const catchUpWorkPromise = () => {
    try {
      const msgs = qqHistory.messages ?? []
      let last = null
      for (let i = msgs.length - 1; i >= 0; i--) { if (msgs[i].role === 'assistant') { last = msgs[i]; break } }
      if (!last) return
      const at = Number(last.at) || 0
      if (!at || Date.now() - at > 2 * 60 * 60 * 1000) return
      if (detectBrowsePromise(last.text)) return // 去刷视频的承诺归浏览那套补
      const p = detectWorkPromise(last.text)
      if (!p) return
      const id = 'wt-h' + at
      if ((stateStore.value.workTasks ?? []).some((t) => t && (t.id === id || t.at === at))) return
      const task = createWorkTask(p.text, at, id)
      task.fromHistory = true
      stateStore.value.workTasks = [...(stateStore.value.workTasks || []), task].slice(-20)
      stateStore.schedule()
      log('whale: 上次答应要动手办的事还没兑现（重载把它弄丢了），现在补上并真去办：' + p.sentence.slice(0, 50))
      Promise.resolve().then(() => dispatchWorkTask(task)).catch((error) => log('whale: 补办承诺的事异常（' + String(error && error.message) + '）'))
    } catch (error) { log('whale: 补办承诺检查失败（' + String(error && error.message) + '）') }
  }

  // 重载后 20 秒补一次：把「说了要去翻但还没做」的承诺接上（那次她说完就重载了，任务丢了）
  {
    const t = setTimeout(() => { try { catchUpBrowsePromise() } catch {}; try { catchUpWorkPromise() } catch {}; try { backfillBrowseNotes() } catch {}; try { catchUpWorkTasks() } catch {}; try { catchUpBrowseReports() } catch {} }, 20000)
    if (typeof t.unref === 'function') t.unref()
    ctx.effect(() => () => clearTimeout(t), 'whale: catch-up browse promise')
  }
  // 每 5 分钟看一眼有没有卡住的「这就去办」
  {
    const w = setInterval(() => { try { catchUpWorkPromise() } catch {}; try { catchUpWorkTasks() } catch {}; try { catchUpBrowseReports() } catch {} }, 5 * 60 * 1000)
    if (typeof w.unref === 'function') w.unref()
    ctx.effect(() => () => clearInterval(w), 'whale: work promise timer')
  }

  let lastActiveSessionId = ''

  /** 每个会话最近一条用户输入，召回时当作查询。 */
  const lastUserBySession = new Map()
  /** 存活 agent，用于自主唤醒。 */
  const liveAgents = new Map()

  /**
   * 构造一条合法的 UserMessage。
   *
   * agent.followup(input) 的签名是 followup(input: UserMessage)，不是 followup(text)。
   * 直接传字符串会被 inbox.splice 原样存进会话日志的 agent/inbox/spliced.inserted，
   * 而格式校验要求 inserted 的每一项都是消息对象，否则整份日志会被判为 corrupt，
   * 表现为界面上「历史加载失败」。这里必须构造完整对象。
   */
  const autonomyMessage = (text) => ({
    role: 'user',
    id: randomUUID(),
    content: [{ type: 'text', text: String(text) }],
    source: { kind: 'whale-autonomy' },
  })

  ctx.effect(() => () => {
    stateStore.dispose()
    memoryStore.dispose()
  }, 'whale: stores')

  /**
   * 系统注入给模型的文本（不是用户说的话）。
   *
   * 实测：DSH 会把 `<system-reminder>` / `<goal_round>` 这类东西也作为
   * role=user 的消息送进来。它们不该拿来推情绪 —— goal_round 的正文里全是
   * 「必须」「不得」这类词，每轮都把「欲」「掌控」推到 1.0（饱和）。
   * 判据：文本以这些标签开头，或整段被标签包住。
   */
  const SYSTEM_INJECTED_PREFIXES = [
    '<system-reminder>',
    '<goal_round>',
    '<goal_round_reply>',
    '<pending_jobs>',
    // goal_round 的正文段（不是标签）也会作为 user 消息进来
    'Continue working toward the objective',
    'Objective:',
    '[model changed',
    '[Time sampled',
    // （鲸鱼自己投给会话的「去办」指令，见 workPromise.js 的 buildWorkPrompt）
    '你刚才在 QQ 上答应主人要动手办一件事',
    // 真机 22:58：harness 把自动压缩的 checkpoint、以及目标轮次的进度提醒也当 role=user 送进来。
    // 当时没拦住：「主人正在聊」被更新、未回应计数被清零、对方情绪被打成「焦虑」
    // （正文里有「不确定」「一定」这类词），还从里面学了一条不存在的「主人说的」。
    // 这些是 harness 自己写的话，不是主人说的。
    'This is an automatically generated checkpoint',
    'Task progress checkpoint',
    // head 只取前 48 个字，前缀必须 ≤48 字
    'The following information describes your current',
  ]
  const isSystemInjected = (text) => {
    const head = String(text ?? '').trimStart().slice(0, 48)
    // （你自己起的念头）… 是自主唤醒自己投给自己的话（source.kind = whale-autonomy），不是主人说的
    if (head.startsWith('（你自己起的念头）')) return true
    return SYSTEM_INJECTED_PREFIXES.some((prefix) => head.startsWith(prefix))
  }

  /** 事件是不是鲸鱼自己投进去的自主念头（autonomyMessage 的 source.kind 是 whale-autonomy）。 */
  const isSelfAutonomyEvent = (event) => {
    const kind = event?.data?.source?.kind ?? event?.data?.message?.source?.kind
    return kind === 'whale-autonomy'
  }

/** 事件是不是鲸鱼自己投给会话的「去办这件事」指令（workPromise 的 source.kind 是 whale-work）。 */
const isWorkDirectiveEvent = (event) => {
  const kind = event?.data?.source?.kind ?? event?.data?.message?.source?.kind
  return kind === 'whale-work'
}

/**
 * DSH 给每条消息都带 source.kind：主人自己敲的是 'user'，而它会以 role=user 塞进
 * 自动压缩的 checkpoint（'compact-checkpoint'）、运行上下文（'runtime-context'）、
 * 待办提醒（'todo-reminder'）、目标轮（'goal'）、定时任务（'schedule'）等。
 * 以前只靠正文开头辨认，换个前缀就漏——真机 22:58 和 02:37 的 checkpoint 就是从这儿进来的。
 * 以后认来源：不是主人发的一律不算「主人在聊」、不推情绪、不进记忆、不学事实。
 */
const HUMAN_SOURCE_KINDS = new Set(['user', 'user-question-reply'])
const isInjectedSource = (event) => {
  const src = event?.data?.source ?? event?.data?.message?.source
  if (!src || typeof src !== 'object') return false
  const kind = String(src.kind ?? '')
  if (!kind) return false
  return !HUMAN_SOURCE_KINDS.has(kind)
}

// ---------------------------------------------------------------- 索引消息
    /** 「启用记忆」关了就不自动往索引里写：QQ 对话、自己琢磨、翻到的东西、学到的条目都不进。显式调 whale_remember / POST /remember 仍按用户要求写。 */
  const autoMemoryOn = () => settings().memory?.enabled !== false
const indexEvent = (session, event) => {
    // 注意：「启用记忆」只管写不写索引——不能整段 return，不然情绪/学习/成长/共情/牵挂/联系/含羞草这些
    // 各自有开关的子系统全都被这一个开关连带关死。原来这里就是整段 return（0.37.122 才拆开）。
    const role = roleOfEventType(event?.type)
    if (role === null) return
    const text = extractMessageText(event.data)
    if (text.length === 0) return
    const sessionId = String(session?.id ?? session?.sessionId ?? session?.header?.id ?? '')
    if (role === 'user') {
      // 系统注入的文本（system-reminder / goal_round 等）不是用户的话：
      // 不进记忆、不推情绪、不当用户事实学。
      // 教训：曾把 memory.add 写在过滤之前，结果 system 文本照进记忆 ——
      // 启动清理清完，下一轮 goal_round 又进来了。所以过滤必须在最前面。
      if (isSystemInjected(text)) return
      // 自主唤醒的念头（（你自己起的念头）…，source.kind = whale-autonomy）虽然 role 是 user，
      // 其实是鲸鱼自己投给自己的模板——不能当成「主人说过的话」进记忆/推情绪/学事实/长印记。
      if (isSelfAutonomyEvent(event)) return
      // 鲸鱼自己投给会话的「去办这件事」指令（source.kind = whale-work）同样不是主人说的话；
    // 它是 workPromise 的状态机要认的那条 user 消息，不能进记忆/推情绪/学事实。
    if (isWorkDirectiveEvent(event)) return
    // 来源不是主人：DSH 的压缩摘要/上下文/提醒/目标轮等，一律不当主人说话。
    if (isInjectedSource(event)) return
    if (autoMemoryOn()) memory.add({ sessionId, seq: Number(event.seq) || 0, time: Number(event.time) || Date.now(), role, text })
      lastUserBySession.set(sessionId, text)
      lastActiveSessionId = sessionId
      // 用户的话推动情绪
      if (settings().mood.enabled) {
        stateStore.value.emotion = applyStimulus(stateStore.value.emotion, text)
        stateStore.schedule()
      }
      // 自主学习：从用户输入里提炼长期事实
      learnFrom(text, { sessionId, seq: Number(event.seq) || 0, source: 'chat' })
      // 成长：只从真实对话里读倾向（系统注入的前面已挡掉）。
      if (settings().enabled && settings().growth?.enabled !== false) {
        try {
          if (!stateStore.value.growth) stateStore.value.growth = createGrowth()
          const grew = observe(stateStore.value.growth, text, Date.now(), settings().growth)
          if (grew) {
            stateStore.schedule()
            if (grew.lesson) log(`whale: 成长：${grew.lesson}`)
          }
        } catch (error) {
          log(`whale: 成长记录失败（${String(error && error.message)}）`)
        }
      }
      // 三层情感：先评估对方此刻的情绪（共情），再维护牵挂账本
      if (settings().affect?.enabled !== false) {
        try {
          const assessed = assessEmotion(text)
          stateStore.value.affect = stateStore.value.affect || {}
          stateStore.value.affect.other = { ...assessed, at: Date.now() }
          if (!stateStore.value.concerns) stateStore.value.concerns = createConcerns()
          settleConcerns(stateStore.value.concerns, text, Date.now())
          const concern = extractConcern(text, Date.now())
          if (concern) addConcern(stateStore.value.concerns, concern, Date.now())
          stateStore.schedule()
        } catch (error) {
          log(`whale: 共情评估失败（${String(error && error.message)}）`)
        }
      }
      // 联系协调：主人来了消息 → 重置未回应计数、记下「正在聊」
      if (settings().contact?.enabled !== false) {
        try {
          if (!stateStore.value.contact) stateStore.value.contact = createContactState()
          recordIncoming(stateStore.value.contact, Date.now())
          stateStore.schedule()
        } catch (error) {
          log(`whale: 联系记录失败（${String(error && error.message)}）`)
        }
      }
      // 18 层 · 含羞草：用户这句话碰到之前种下的未完成灵感了吗（只标记 touched，不推给用户）
      if (settings().eighteen?.enabled !== false) {
        try {
          if (!stateStore.value.mimosa) stateStore.value.mimosa = createMimosa()
          const hit = touchSeeds(stateStore.value.mimosa, text, Date.now())
          if (hit.length > 0) stateStore.schedule()
        } catch {}
      }
    } else {
      // assistant 的消息照常进记忆（用于跨会话回忆）
      if (autoMemoryOn()) memory.add({ sessionId, seq: Number(event.seq) || 0, time: Number(event.time) || Date.now(), role, text })
      // 注意：不再把助手输出发回 QQ。QQ 走自己的对话通道（answerQq），编程会话的碎碎念不该发到 QQ。
    }
  }

  ctx.on('session/event', (session, event) => {
    try { indexEvent(session, event) } catch (error) { log(`whale: 索引事件失败（${String(error && error.message)}）`) }
    try {
      // 「这就去办」的任务：它被 followup 进去的那一轮，开始时认这条 user 消息，结束时抓最后一段文本回 QQ
      const moved = reduceWorkEvent(stateStore.value.workTasks, String(session?.id ?? session?.sessionId ?? ''), event, Date.now())
      if (moved.started.length + moved.progress.length + moved.finished.length > 0) {
        stateStore.schedule()
        for (const id of moved.finished) {
          const task = (stateStore.value.workTasks ?? []).find((t) => t && t.id === id)
          if (task) Promise.resolve().then(() => reportWork(task)).catch((error) => log(`whale: 回报办承诺的结果失败（${String(error && error.message)}）`))
        }
      }
    } catch (error) { log(`whale: 办承诺的状态更新失败（${String(error && error.message)}）`) }
  })

  /**
   * 鲸鱼自己说的话也推动情绪。
   * 「说出来了」这件事本身会抬高表达欲；用户回敬的语气由上一条 user 消息负责。
   * 这实现了"人格/情绪 ← 对话"的反向连接，同时不会自激（只读事件，不写事件）。
   */
  ctx.on('session/event', (session, event) => {
    try {
      if (!settings().enabled || !settings().mood.enabled) return
      if (roleOfEventType(event?.type) !== 'assistant') return
      const text = extractMessageText(event.data)
      if (text.length < 20) return
      const emotion = decayState(stateStore.value.emotion)
      const drive = dominantDrive(emotion)
      // 只在自己"想表达"的时候被自己的话推一下，避免每轮都涨
      if (drive.key !== 'expression' && drive.key !== 'curiosity') return
      stateStore.value.emotion = applyStimulus(stateStore.value.emotion, '说出来了')
      stateStore.schedule()
    } catch (error) {
      log(`whale: 自我刺激失败（${String(error && error.message)}）`)
    }
  })

  // ---------------------------------------------------------------- 历史回填
  const backfill = async () => {
    if (!autoMemoryOn()) return
    if (!settings().memory.backfill) return
    // 用持久化标记判断，不能看 memory.size —— 实时索引会抢先写入，让回填永远不跑。
    if (stateStore.value.backfilled === true) return
    const maxSessions = Number(settings().memory.maxSessions) || 40
    let sessions = []
    try {
      sessions = await ctx.sessionQuery.listSessions()
    } catch (error) {
      log(`whale: 回填拿不到会话列表（${String(error && error.message)}）`)
      return
    }
    if (!Array.isArray(sessions) || sessions.length === 0) return
    const ordered = [...sessions].sort((a, b) => {
      const ta = Number(a?.header?.updatedAt ?? a?.updatedAt ?? a?.header?.createdAt ?? a?.createdAt ?? 0)
      const tb = Number(b?.header?.updatedAt ?? b?.updatedAt ?? b?.header?.createdAt ?? b?.createdAt ?? 0)
      return tb - ta
    }).slice(0, maxSessions)

    let indexed = 0
    const report = {
      at: Date.now(), sessions: ordered.length, indexed: 0, frames: 0, failures: [],
      headerKeys: ordered.length > 0 && ordered[0]?.header && typeof ordered[0].header === 'object'
        ? Object.keys(ordered[0].header)
        : null,
    }
    for (const session of ordered) {
      const sessionId = sessionIdOf(session)
      if (sessionId.length === 0) continue
      let events = []
      let source = ''
      try {
        const snapshot = await ctx.sessionQuery.readSession(sessionId)
        if (report.probe === undefined) {
          report.probe = snapshot && typeof snapshot === 'object'
            ? Object.fromEntries(Object.entries(snapshot).map(([key, value]) => [
              key, Array.isArray(value) ? `array(${value.length})` : typeof value,
            ]))
            : typeof snapshot
        }
        for (const key of ['events', 'records', 'log', 'entries', 'frames']) {
          const value = snapshot?.[key]
          if (Array.isArray(value) && value.length > 0) { events = value; source = `readSession.${key}`; break }
        }
      } catch (error) {
        report.failures.push({ sessionId, error: `readSession: ${String(error && error.message)}` })
      }
      if (events.length === 0) {
        try {
          const listed = await ctx.sessionQuery.listEvents(sessionId)
          if (Array.isArray(listed) && listed.length > 0) { events = listed; source = 'listEvents' }
        } catch (error) {
          report.failures.push({ sessionId, error: `listEvents: ${String(error && error.message)}` })
        }
      }
      report.frames += events.length
      report.sources = report.sources ?? {}
      const sourceKey = source === '' ? 'none' : source
      report.sources[sourceKey] = (report.sources[sourceKey] ?? 0) + 1
      for (const event of events) {
        const role = roleOfEventType(event?.type)
        if (role === null) continue
        const text = extractMessageText(event.data)
        if (text.length === 0) continue
        // 回填老会话时同样别把「系统注入 / 自主念头」当主人说的
        if (role === 'user' && (isSystemInjected(text) || isSelfAutonomyEvent(event) || isInjectedSource(event))) continue
        memory.add({ sessionId, seq: Number(event.seq) || 0, time: Number(event.time) || Date.now(), role, text })
        indexed += 1
      }
    }
    report.indexed = indexed
    stateStore.value.backfillReport = report
    stateStore.value.backfilled = true
    stateStore.schedule()
    log(`whale: 历史回填完成, 索引 ${indexed} 条消息, 共 ${memory.size} 块`)
  }

  // ---------------------------------------------------------------- 提示词注入
  const conversationOf = () => stateStore.value

  /**
   * 人格段 = 用户写的人格原文 + 经历带来的口吻漂移（不改原文一个字）。
   * 漂移来自 growth 印记：好奇、亲近、掌控……越深越明显，但有上限。
   */
  const personaText = () => {
    const s = settings()
    if (!s.enabled) return ''
    const drifted = personaWithDrift(String(s.persona ?? ''), stateStore.value.growth, {
      enabled: s.growth?.enabled !== false,
    })
    return drifted.text
  }

  /**
   * 把成长印记折回情绪底色：长期好奇/亲密会让它回落时停得更高一点。
   * 这是「经历 → 人格」最轻的一步，不覆盖用户写的人格文本。
   */
  const emotionAt = (now = Date.now()) => {
    // 「情绪会变」关着：不衰减、不叠成长底色，原样返回——不然体检、提示词、工具每读一次
    // 就替她改一次情绪，关掉开关反倒照旧在变。
    const sc = settings()
    // 时间戳按现在读，但不写回：开着以后不会把关掉的这段一股东风补衰减回来。
    if (!sc.enabled || sc.mood?.enabled === false) return { ...stateStore.value.emotion, at: now }
    const state = decayState(stateStore.value.emotion, now)
    const shift = settings().enabled && settings().growth?.enabled !== false ? baselineShift(stateStore.value.growth, settings().growth) : {}
    for (const [key, delta] of Object.entries(shift)) {
      if (state.emotions && key in state.emotions) state.emotions[key] = Math.max(0, Math.min(1, Number(state.emotions[key]) + delta))
      else if (state.drives && key in state.drives) state.drives[key] = Math.max(0, Math.min(1, Number(state.drives[key]) + delta))
    }
    return state
  }

  /** 只读的情绪视图（不给提示词注入、不加成长底色）：关掉「情绪会变」时冻结在当前值。 */
  const emotionView = (now = Date.now()) => {
    const sc = settings()
    return !sc.enabled || sc.mood?.enabled === false ? { ...stateStore.value.emotion, at: now } : decayState(stateStore.value.emotion, now)
  }

  const moodText = () => {
    const s = settings()
    if (!s.enabled || !s.mood.enabled) return ''
    stateStore.value.emotion = emotionAt()
    stateStore.schedule()
    return renderMood(stateStore.value.emotion)
  }

  /**
   * 成长印记（给系统提示词）：不是标签墙，是经历留下的倾向。
   * 口吻漂移已经长进 personaText 里了，这里主要是教训与数值。
   */
  const growthText = () => {
    if (!settings().enabled || settings().growth?.enabled === false) return ''
    const growth = stateStore.value.growth
    if (!growth) return ''
    const lines = []
    const lessons = (growth.lessons ?? []).slice(-3)
    if (lessons.length > 0) lines.push('你记住的教训：' + lessons.map((item) => item.text).join('；'))
    const rendered = renderGrowth(growth)
    if (rendered && lines.length === 0) lines.push(rendered)
    else if (rendered) lines.push(rendered)
    return lines.join('\n')
  }

  /** 找得到 git 就用它（DSH 的进程 PATH 里可能没有 git；候选路径从环境/数据目录推出来，不写死盘符）。 */
  const resolveGit = () => {
    const pf = process.env.ProgramFiles || ''
    const cands = [
      process.env.DSH_GIT,
      settings().upgrade?.gitPath,
      path.join(dataDir, '..', 'git', 'cmd', 'git.exe'),
      pf ? path.join(pf, 'Git', 'cmd', 'git.exe') : '',
      pf ? path.join(pf, 'Git', 'bin', 'git.exe') : '',
    ]
    for (const c of cands) if (c && fs.existsSync(c)) return c
    return 'git'
  }

  /** /state 各段的保险：一段算错就退成 null，别让整个设置页跟着陪葬。 */
  const safeCall = (fn, fallback = null) => { try { return fn() } catch (error) { try { log('whale: /state 某段算错（已隔离，不影响整页）：' + String(error?.message ?? error).slice(0, 120)) } catch {} return fallback } }

  /** 插件自己的信息：版本、仓库链接、最近几条更新说明（设置页「关于」用）。 */
  const pluginInfo = () => {
    const dir = pluginDir
    let version = ''
    let repo = ''
    let homepage = ''
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
      version = String(pkg.version || '')
      repo = String(pkg.repository?.url || '').replace(/^git\+/, '').replace(/\.git$/, '')
      homepage = String(pkg.homepage || '')
    } catch {}
    let releases = []
    try {
      const raw = fs.readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8')
      // 只取「有编号的版本节」最近 3 条；每节取前 3 条要点
      const blocks = raw.split(/^## /m).slice(1)
      for (const b of blocks) {
        const first = b.split('\n', 1)[0].trim()
        if (!/^\[\d/.test(first)) continue
        const lines = b.split('\n').slice(1).map((l) => l.trim()).filter((l) => l.startsWith('- ')).slice(0, 3).map((l) => l.slice(2).replace(/\*\*/g, '').slice(0, 120))
        releases.push({ title: first, points: lines })
        if (releases.length >= 3) break
      }
    } catch {}
    // version 是盘上 package.json 的（「装的版本」）；loadedVersion 是本次加载进内存的（「正在跑的版本」）。
    // 原地升级只换盘上的文件，正在跑的代码要重载才换——两个不一样时 restartNeeded=true，界面要明说。
    return { version, loadedVersion, restartNeeded: !!version && !!loadedVersion && version !== loadedVersion, repo, homepage, releases }
  }

  /** 自主升级摘要（/state 和设置页用）。 */
  const upgradeView = () => {
    const u = stateStore.value.upgrades ?? createUpgrades()
    const open = pendingUpgrades(u)
    return {
      enabled: settings().upgrade?.enabled !== false,
      autoPull: settings().upgrade?.pull === true,
      checkedAt: u.checkedAt || 0,
      version: u.version || 0,
      items: open.slice(-8).map((x) => ({ id: x.id, title: x.title, evidence: x.evidence, next: x.next, since: x.since || x.openedAt, attempts: x.attempts || 0 })),
      resolved: u.items.filter((x) => x.status === 'resolved').slice(-6).map((x) => ({ id: x.id, title: x.title, resolvedAt: x.resolvedAt, why: x.resolvedWhy })),
      history: (u.history ?? []).slice(-10),
      upstream: u.upstream ?? null,
      lastPull: u.lastPull ?? null,
    }
  }

  /**
   * 真去拉一次上游新版本。拉完跑全套自测，失败自动回退；结果写进 state.upgrades.upstream / lastPull。
   *
   * `manual: true` 是用户自己在设置页点了「升级到新版本」。那个开关叫「自动拉上游新版本」，
   * 关掉它只是别在后台自己动手；用户亲手点了就该升（以前把它也挡了，点了没反应还让人以为坏了）。
   */
  const runUpgradePull = async ({ manual = false } = {}) => {
    const u = stateStore.value.upgrades ?? createUpgrades()
    if (!manual && settings().upgrade?.pull !== true) return { ok: true, skipped: 'pull-disabled', note: '自动拉取未开（设置 → 自主 → 自动拉取新版本）' }
    const git = resolveGit()
    const nodeExe = process.execPath
    /**
     * 不是 git 安装（在插件面板填仓库地址装的、或别人打包给你的）：
     *   - 只检查：比版本号（多源）
     *   - 要升级（doUpgrade）：下载新版本归档 → 校验 → 备份 → 换上 → 记下来（新代码要重载/重启才生效）
     */
    const checkByVersion = async ({ doUpgrade = false } = {}) => {
      const local = JSON.parse(fs.readFileSync(path.join(pluginDir, 'package.json'), 'utf8')).version || ''
      // 多源：jsDelivr 三个节点 → GitHub raw（国内 raw 常超时）
      const found = await fetchLatestVersion()
      if (!found.ok) throw new Error(found.error || '检查更新失败')
      const remote = found.version
      // 「有没有新版」要按版本号比，不能拿字符串不等当新版：远端比本地旧（CDN 缓存退回去了 / 被回退）
      // 时字符串比较仍会说「发现新版本」，用户点了「升级到新版本」又被 validateNewVersion 拦下
      // （「新版本 X 不比当前 Y 新，不覆盖」）——一个永远点不掉的横幅。
      const cmp = compareVersions(remote, local)
      const behind = cmp === null ? (!!remote && remote !== local) : cmp > 0
      const up = { ok: !!(local && remote), at: Date.now(), mode: 'version', local, remote, behind, source: found.source, sourceLabel: found.sourceLabel }
      u.upstream = up
      if (!up.behind) {
        u.lastPull = { at: Date.now(), upgraded: false, to: local, note: '已经是最新（' + local + '）' }
      } else if (!doUpgrade) {
        u.lastPull = { at: Date.now(), upgraded: false, to: local, note: `有新版本 ${remote}（当前 ${local}）。点「升级到新版本」就能直接装。` }
      } else {
        // 真升级：下载 → 校验 → 备份 → 写
        // 先走 jsDelivr 文件清单「按文件增量下载」（实测比 8MB tarball 快得多、也不会被中途掐断）；清单走不通再退回 tarball
        let dl = await downloadNewVersionListing({ filesDir: pluginDir })
        let partial = true
        if (!dl.ok) {
          log('whale: 自升级·增量下载失败（' + String(dl.error).slice(0, 120) + '），改下整包')
          dl = await downloadNewVersion({})
          partial = false
        }
        if (!dl.ok) {
          u.lastPull = { at: Date.now(), upgraded: false, to: local, error: dl.error, note: dl.error }
        } else {
          const valid = validateNewVersion(dl.files, local, { partial })
          if (!valid.ok) {
            u.lastPull = { at: Date.now(), upgraded: false, to: local, error: valid.error, note: valid.error }
          } else {
            const res = applyFiles({ filesDir: pluginDir, newFiles: dl.files, backupRoot: path.join(dataDir, 'upgrade-backup') })
            if (res.ok) {
              u.lastPull = {
                at: Date.now(), upgraded: true, from: local, to: valid.version, files: res.changed.length,
                backupDir: res.backupDir, reloadNeeded: true,
                note: `已从 ${local} 升级到 ${valid.version}（下了 ${dl.files.size} 个文件、换了 ${res.changed.length} 个）。新代码要重新加载插件或重启 DSH 才生效；旧文件备份在 ${res.backupDir}。`,
              }
              u.upstream = { ...up, local: valid.version, behind: false }
              log(`whale: 自升级 ${local} → ${valid.version}，换文件 ${res.changed.length} 个`)
            } else {
              u.lastPull = { at: Date.now(), upgraded: false, to: local, error: res.error, note: res.error }
            }
          }
        }
      }
      stateStore.value.upgrades = u
      stateStore.schedule()
      return up
    }
    // 用异步 execFile，别在 HTTP 处理里同步阻塞整个宿主（拉代码 + 跑 32 套自测要几十秒）
    const run = (cmd, args, opts) => new Promise((resolve, reject) => {
      // 把 'git' 换成找到的那个 git 可执行文件（否则还是 ENOENT）
      const realCmd = cmd === 'git' ? git : cmd
      execFile(realCmd, args, { encoding: 'utf8', timeout: 300000, maxBuffer: 8 * 1024 * 1024, ...(opts || {}) }, (error, stdout, stderr) => {
        if (error) { const e = new Error(String(stderr || error.message || error).slice(-300)); e.code = error.code; reject(e); return }
        resolve(String(stdout ?? ''))
      })
    })
    try {
      // 代码目录有 .git 才走 git 检查/快进；否则按版本号比（插件面板装的没有 .git）
      const isGit = fs.existsSync(path.join(pluginDir, '.git'))
      if (!isGit) return await checkByVersion({ doUpgrade: true })
      const up = await checkUpstream({ repoDir: pluginDir, run, now: Date.now() })
      u.upstream = up
      if (!up.ok) { u.lastPull = { at: Date.now(), upgraded: false, error: up.error }; stateStore.value.upgrades = u; stateStore.schedule(); return up }
      if (!up.behind) { u.lastPull = { at: Date.now(), upgraded: false, note: '已经是最新' }; stateStore.value.upgrades = u; stateStore.schedule(); return u.lastPull }
      const pull = await pullUpstream({ repoDir: pluginDir, run, testCmd: nodeExe, testArgs: ['scripts/run-all-selftests.mjs'] })
      u.lastPull = { at: Date.now(), ...pull }
      // 拉成了就把 upstream 也改成「已跟上」：不然「发现新版本」的横幅和旧 commit 会一直挂到下一次 6 小时检查。
      // 回退/没拉成时 behind 仍是真的，横幅继续提示，合理。
      if (pull.upgraded) u.upstream = { ...up, ok: true, at: Date.now(), local: pull.to || up.remote, behind: false }
      u.version = (Number(u.version) || 0) + 1
      stateStore.value.upgrades = u
      stateStore.schedule()
      if (pull.upgraded) log(`whale: 自主升级：拉到新版本 ${String(pull.from).slice(0, 8)} → ${String(pull.to).slice(0, 8)}，自测通过`)
      if (pull.rolledBack) log(`whale: 自主升级：新版本自测没过，已回退（${pull.error}）`)
      return u.lastPull
    } catch (error) {
      const err = String(error?.message ?? error).slice(0, 200)
      // 检查失败也要把 upstream 更新成「失败」，否则界面上还挂着上一次的「已是最新」
      u.upstream = { ok: false, at: Date.now(), error: err }
      u.lastPull = { at: Date.now(), upgraded: false, error: err }
      stateStore.value.upgrades = u
      stateStore.schedule()
      return u.lastPull
    }
  }

  /** 思维树里最近想过的事（给她的提示词用——之前思维树只写不读，等于摆设）。 */
  const renderMindTree = (limit = 4) => {
    const nodes = stateStore.value.mindTree?.nodes ?? []
    const recent = nodes.slice(-Math.min(limit * 2, 80)).filter((n) => String(n.text ?? '').trim().length > 0).slice(-limit)
    if (recent.length === 0) return ''
    return '你之前在思维树里自己想过的事（接着想，别重复）：\n' + recent.map((n) => `- [${new Date(n.at).toLocaleDateString('zh-CN')}] ${String(n.text).replace(/\s+/g, ' ').slice(0, 120)}`).join('\n')
  }

  /** 设置页/状态接口用的成长摘要。 */
  const growthView = () => {
    const g = stateStore.value.growth || createGrowth()
    return {
      enabled: settings().growth?.enabled !== false,
      traits: { ...(g.traits || {}) },
      lessons: (g.lessons || []).slice(-6),
      experienceCount: Number(g.experienceCount) || 0,
      lastAt: Number(g.lastAt) || 0,
      text: describeGrowth(g),
    }
  }

  /**
   * 生命状态段：困倦 / 醒着还是睡了 / 几点 / 饿不饿。
   *
   * 参考用户给的人物卡（AstrBot「初初 · 人物卡」）——卡里写着「困倦 7/10 · 正在睡 · 07:00」。
   * 这是「人格卡」的第一块活内容：状态是时间算出来的，不是写死的字。
   * 每次读都先 tickLife 一下（时间过去了，困倦自然要涨）。
   */
  const lifeText = () => {
    const s = settings()
    if (!s.enabled) return ''
    if (stateStore.value.life === undefined || stateStore.value.life === null) {
      stateStore.value.life = createLifeState()
    }
    stateStore.value.life = tickLife(stateStore.value.life, Date.now())
    stateStore.schedule()
    return renderLife(stateStore.value.life, Date.now())
  }

  const memoryText = (assemblyContext) => {
    const s = settings()
    if (!s.enabled || !s.memory.enabled) return ''
    let sessionId = ''
    const candidates = [
      assemblyContext?.agent?.session?.id,
      assemblyContext?.session?.id,
      assemblyContext?.agent?.sessionId,
      assemblyContext?.sessionId,
    ]
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.length > 0) { sessionId = candidate; break }
    }
    if (sessionId.length === 0) sessionId = lastActiveSessionId
    let query = lastUserBySession.get(sessionId) ?? ''
    if (query.trim().length === 0 && sessionId) {
      // 重载后内存里的 lastUserBySession 是空的：从索引里找这个会话最后一条用户消息当查询。
      // 不补这一步的话，重载后到下次真人说话之前，召回一直是空的（哪怕记忆库里全是相关的东西）。
      let latest = null
      for (const c of memory.chunks) {
        if (c.s !== sessionId || c.r !== 'user') continue
        if (!latest || (Number(c.t) || 0) > (Number(latest.t) || 0)) latest = c
      }
      const lastText = latest && typeof latest.x === 'string' ? latest.x.trim() : ''
      if (lastText.length > 0) {
        query = lastText.slice(0, 240)
        lastUserBySession.set(sessionId, query)
      }
    }
    if (query.trim().length === 0) return ''
    let hits = memory.search(query, {
      limit: Number(s.memory.recallLimit) || 6,
      excludeSessionId: sessionId,
    })
    if (hits.length === 0 && sessionId) {
      // 这一句太短或太泛（「瞅瞅吧」「继续」）就搜不到东西。拿本会话最近几条用户消息拼一个查询再搜一次。
      const recent = []
      for (const c of memory.chunks) {
        if (c.s !== sessionId || c.r !== 'user') continue
        const t = typeof c.x === 'string' ? c.x.replace(/\s+/g, ' ').trim() : ''
        if (t.length >= 6 && !t.startsWith('（你自己起的念头）')) recent.push({ t: Number(c.t) || 0, x: t })
      }
      recent.sort((a, b) => b.t - a.t)
      const broad = recent.slice(0, 6).map((c) => c.x.slice(0, 80)).join(' ')
      if (broad.length > 0) {
        hits = memory.search(broad, { limit: Number(s.memory.recallLimit) || 6, excludeSessionId: sessionId })
      }
    }
    // 自主唤醒的念头模板曾被当成 role=user 存进来，绝不能显示成「主人说过的话」
    hits = hits.filter((h) => !(h.role === 'user' && String(h.text ?? '').trimStart().startsWith('（你自己起的念头）')))
    if (hits.length === 0) return ''
    // 经历记忆分层（对照上游）：7 天内细节 / 7–60 天概要 / 60 天以上淡出默认；偏好与未完成保留细节
    const layersOn = s.memory?.layers?.enabled !== false
    const layered = layersOn
      ? applyLayers(hits, Date.now(), { detailDays: s.memory?.layers?.detailDays, fadeDays: s.memory?.layers?.fadeDays })
      : { visible: hits, hiddenFaded: 0 }
    const shown = layered.visible
    if (shown.length === 0) return ''
    const budget = Number(s.memory.maxChars) || 1400
    const lines = ['以前聊过、和这次相关的事（不是本轮对话内容）：']
    let used = lines[0].length
    for (const hit of shown) {
      const when = new Date(hit.time).toISOString().slice(0, 10)
      // 标注：被反复想起已巩固的标「熟」、联想带出来的标「联想」、概要层/保留类也有提示
      const marks = []
      if (hit.kind === 'semantic') marks.push('熟')
      if (hit.via !== undefined) marks.push('联想')
      if (hit.layer === 'summary') marks.push('概要')
      if (hit.kept) marks.push('记得牢')
      const tags = marks.join('·')
      // 主会话召回的记忆里也躺着假话（08:55 那条「已经补进去了」就在索引里）：显示之前同样按证据抹掉无据的做过声称。
      let hitText = String(hit.text).replace(/\s+/g, ' ')
      try { hitText = scrubFalseClaims(hitText, claimEvidence()) } catch {}
      const line = `- [${when} ${hit.role}${tags ? ' ' + tags : ''}] ${hitText.slice(0, 240)}`
      if (used + line.length > budget) break
      lines.push(line)
      used += line.length
    }
    return lines.length > 1 ? lines.join('\n') : ''
  }

  /**
   * 18 层里能落地的那几层（星幻Annie）：
   *  - 第 9 层「碰一碰」：从召回里挑最多 3 条备选、去重（不是唯一答案）
   *  - 第 13 层「含羞草」：被碰响的未完成灵感（只在下面冒头）
   *  - 第 14 层「星云地图」：多分辨率的日子概览（只读）
   *  - 第 7 层「梦境」：最近一次离线反思的只读结果
   *  - 第 18 层「洛希记录」：还在过程中的变化（记录→观察→试用→再验证→落地）
   */
  const gardenText = (query) => {
    const s = settings()
    if (!s.enabled || s.eighteen?.enabled === false) return ''
    const lines = []
    if (s.eighteen?.rummage !== false && query && query.trim().length > 0) {
      try {
        const raw = memory.search(query, { limit: 8, excludeSessionId: lastActiveSessionId, reinforceHits: false })
        const r = rummage(raw, { limit: 3 })
        if (r.candidates.length > 0) lines.push(renderRummage(r))
      } catch {}
    }
    if (s.eighteen?.atlas !== false) {
      try { const a = renderAtlas(atlasOf(memory.chunks, Date.now())); if (a) lines.push(a) } catch {}
    }
    if (s.eighteen?.dream !== false) {
      try {
        const d = stateStore.value.dreamLast
        const out = renderDream(d)
        if (out) lines.push(out)
      } catch {}
    }
    try {
      const m = renderMimosa(stateStore.value.mimosa, { now: Date.now() })
      if (m) lines.push(m)
    } catch {}
    try { const l = renderLoci(stateStore.value.loci, Date.now()); if (l) lines.push(l) } catch {}
    try { const lamp = renderMoonlamp(stateStore.value.moonlamp); if (lamp) lines.push(lamp) } catch {}
    return lines.join('\n')
  }

  const intentText = () => {
    const s = settings()
    if (!s.enabled || !s.autonomy.think) return ''
    const intents = stateStore.value.autonomy.intents ?? []
    if (intents.length === 0) return ''
    const latest = intents[intents.length - 1]
    if (!latest || typeof latest.text !== 'string') return ''
    const lines = [`你此刻自己冒出的念头（不必强行执行）：${latest.text}`]
    // 自己刚琢磨出来的想法：这才是「想说什么」时真正有内容的东西（念头模板只是由头）
    const agendaText = renderAgenda(stateStore.value.agenda, 2)
    if (agendaText) lines.push(agendaText)
    const nb = (stateStore.value.notebook ?? []).filter((n) => n.kind === 'thought').slice(-2)
    for (const n of nb) lines.push(`你自己之前琢磨出来的（只给你自己看过）：${String(n.text).slice(0, 300)}`)
    return lines.join('\n')
  }

  /**
   * 三层情感段：对方此刻的情绪（共情评估）+ 你还牵挂着的（牵挂账本）。
   * 对方情绪只在最近 10 分钟内有评估时才输出，避免拿旧情绪当新情绪。
   */
  const affectText = () => {
    const s = settings()
    if (!s.enabled || s.affect?.enabled === false) return ''
    const lines = []
    const other = stateStore.value.affect?.other
    if (other && other.key && other.key !== 'neutral' && Date.now() - (Number(other.at) || 0) < 10 * 60 * 1000) {
      const hint = empathyHint(other)
      lines.push(`对方此刻的情绪：${other.label}${hint ? '。' + hint : ''}`)
    }
    const care = renderConcerns(stateStore.value.concerns, Date.now())
    if (care) lines.push(care)
    return lines.join('\n')
  }

  /** 生活节律段：现在是什么时段的一句话调子。 */
  const rhythmText = () => {
    const s = settings()
    if (!s.enabled || s.rhythm?.enabled === false) return ''
    // 钟点进了「晨间」≠ 已经醒了：真机 06:04 asleep=true、要到 07:00 才醒。
    // 还睡着时别用「刚醒不久」那句，免得跟同一条提示词里的「正在睡」打架。
    const asleep = stateStore.value.life?.asleep === true
    const text = phaseText(Date.now(), { asleep })
    return text ? `此刻（${renderPhase(Date.now())}）：${text}` : ''
  }

  /**
   * 跨日项目 + 攒着的话。给模型一个「自己手边在做什么」的视野，
   * 项目不是摆设：会自然带到你的口气里（在做的项目、该回看的阶段、想说的话）。
   */
  const lifecycleText = () => {
    const s = settings()
    if (!s.enabled) return ''
    const lines = []
    if (s.projects?.enabled !== false) {
      const rendered = renderProjects(stateStore.value.projects, Date.now())
      if (rendered) lines.push(rendered)
    }
    if (s.contact?.enabled !== false) {
      const expr = renderExpressions(stateStore.value.contact, Date.now(), s.contact)
      if (expr) lines.push(expr)
    }
    return lines.join('\n')
  }

  const disposers = []
  disposers.push(ctx.systemPrompt.context({ name: 'whale/persona', order: 120, text: () => personaText() }))
  disposers.push(ctx.systemPrompt.context({ name: 'whale/growth', order: 125, text: () => growthText() }))
  disposers.push(ctx.systemPrompt.context({ name: 'whale/affect', order: 130, text: () => affectText() }))
  disposers.push(ctx.systemPrompt.context({ name: 'whale/rhythm', order: 135, text: () => rhythmText() }))
  disposers.push(ctx.systemPrompt.context({ name: 'whale/human', order: 138, text: () => { try { if (settings().human?.enabled === false) return ''; return renderHumanity(humanityOf(emotionView(), stateStore.value.life)) } catch { return '' } } }))
  disposers.push(ctx.systemPrompt.context({ name: 'whale/lifecycle', order: 170, text: () => lifecycleText() }))
  disposers.push(ctx.systemPrompt.context({
    name: 'whale/garden',
    order: 165,
    text: (assemblyContext) => {
      let sessionId = ''
      const candidates = [assemblyContext?.agent?.session?.id, assemblyContext?.session?.id, assemblyContext?.sessionId]
      for (const c of candidates) if (typeof c === 'string' && c.length > 0) { sessionId = c; break }
      if (!sessionId) sessionId = lastActiveSessionId
      return gardenText(lastUserBySession.get(sessionId) ?? '')
    },
  }))
  disposers.push(ctx.systemPrompt.context({ name: 'whale/mood', order: 140, text: () => moodText() }))
  disposers.push(ctx.systemPrompt.context({ name: 'whale/life', order: 150, text: () => lifeText() }))
  disposers.push(ctx.systemPrompt.context({ name: 'whale/memory', order: 160, text: (assemblyContext) => memoryText(assemblyContext) }))
  disposers.push(ctx.systemPrompt.context({ name: 'whale/intent', order: 180, text: () => intentText() }))
  // QQ 入站：主人发来的未读消息。把它注入提示词后标已读（这轮模型就会看到）。
  disposers.push(ctx.systemPrompt.context({
    name: 'whale/inbox',
    order: 155,
    text: () => {
      try {
        const text = renderInbox(stateStore.value.inbox)
        if (!text) return ''
        // 只标「这次渲染出来的那几条」已读——渲染会截最后 3 条
        const unread = unreadInbox(stateStore.value.inbox)
        const shown = new Set(unread.slice(-3).map((x) => x.messageId))
        for (const x of unread) if (shown.has(x.messageId)) { x.read = true; x.readAt = Date.now() }
        if (shown.size > 0) stateStore.schedule()
        return text
      } catch { return '' }
    },
  }))
  ctx.effect(() => () => { for (const dispose of disposers) { try { dispose() } catch {} } }, 'whale: prompt contexts')

  // ---------------------------------------------------------------- 智能体追踪
  ctx.on('agent/created', (payload) => {
    const agent = payload?.agent
    if (!agent) return
    const id = String(agent?.session?.id ?? '')
    if (id.length > 0) liveAgents.set(id, agent)
  })
  ctx.on('agent/disposed', (payload) => {
    const id = String(payload?.agent?.session?.id ?? '')
    if (id.length > 0) liveAgents.delete(id)
  })

  // ---------------------------------------------------------------- 自主学习
  /**
   * 用户要求「自主学习」。这里不是再挂一个模型调用，而是做确定性提炼：
   * 从用户的每轮输入里挑出「像事实」的句子，沉淀成长期记忆条目。
   *
   * 判定规则刻意保守——宁可少记，也不要往记忆里灌噪音，
   * 因为噪音会污染后续召回，比少记更糟。
   */
  const LEARN_MIN_CHARS = 12
  const LEARN_MAX_PER_TURN = 3
  /** 明显的指令/寒暄/情绪发泄，不当作事实。 */
  const LEARN_SKIP = [
    /^(好|行|嗯|哦|啊|OK|ok|谢谢|再见|在吗|你好|hi|hello)[\s!！。.~]*$/,
    /^(你|帮我|给我|请|麻烦)?\s*(做|写|改|删|查|看|跑|执行|安装|部署)/,
    // 这些是助手/分析过程的内心独白样式，不是用户陈述的事实。
    // 实测记忆里混进过「让我看看 settings 是怎么读的」这类 25 条噪音 —— 全是
    // 助手思考碎片被当成用户事实学了。噪音会污染召回，比少记更糟。
    // 注意：只匹配「句首」的思考腔，不能误杀用户真的陈述（如「大肥鱼插件禁止用本地模型」）。
    /^(让我看看|让我们|我看看|我先|我再|我想想|我想|我猜|Hmm|Wait|Let me)/i,
    /^(等等|啊哈|有意思[，,。]|好问题)/,
// 真机两次：runtime-context 快照（<system-reminder> 里装着压缩摘要）被当用户话时，
// 从里面学到了列表碎片「5. 别在无证据时宣布目标完成」和她自己的嘀咕「我在想，会不会是关键词不对…」。
// 这两种都不是主人陈述的事实：编号列表项、第一人称猜测。
/^\d+[.、)]\s/,
/^(我在想|我在琢磨|我在考虑|我在猜)/,
    // 曾经把带「学到/learn:learned」的旧条目又学了一遍 —— 递归回环，挡掉。
    /^(（?(阿栖|鲸鱼)学到）|（?(阿栖|鲸鱼)learn:learned）)/,
    // 系统注入文本（目标/计划原文）不是用户陈述
    /^-?\s*(Objective（逐字意图）|\[20\d\d-\d\d-\d\d\s+(user|act|assistant)\])/,
    // 目标轮/checkpoint 提醒里的自述碎片（「用户仍是「…」的持久目标） / …」「目标轮次 49/256 进行中…」）
    // 是插件的任务上下文，不是主人说过的话。真机 05:52 还剩 7 条这种学习块。
    // 只认这些固定开头；「持久目标定成 minimax 的额度」这种用户自己陈述的话不挡。
    /^(用户仍是|用户「全做到|持久目标「|目标轮次\s*\d+\s*\/\s*\d+\s*进行中)/,
  ]

  /**
   * 判断一条已入库的「学习」块是不是噪音。
   * 学到的块带 `（阿栖学到）/（鲸鱼学到）` 前缀，这里剥掉前缀再看正文。
   * 与 LEARN_SKIP 保持同一套判据，避免「新学不进、旧垃圾清不掉」。
   */
  const isLearnedNoise = (chunk) => {
    if (!chunk) return false
    // 真机 04:38 清点：`learned` 之外还有 75 条 `act` 块（`influence` 记「学到」时写进长期记忆的
    // `（阿栖learn:learned）…`）。其中 31 条的正文本来就该被 LEARN_SKIP 挡掉（「让我看看 settings…」、
    // 「- Objective…」、「- [2026-12-13 act]…」），只因 r 不是 learned 就永远清不掉。
    // 现在两种角色都用同一套 LEARN_SKIP 判；别的 act（自己翻的/自己琢磨的）不动。
    const learnedAct = chunk.r === 'act' && /^（(阿栖|鲸鱼)learn:learned）/.test(String(chunk.x ?? ''))
    if (chunk.r !== 'learned' && !learnedAct) return false
    const body = String(chunk.x ?? '').replace(/^（(阿栖|鲸鱼)学到）|^（(阿栖|鲸鱼)learn:learned）/, '').trim()
    // 带反引号代码块的字句是助手操作笔记（不是用户事实）—— 与 looksLikeFact 同一判据
    if ((body.match(/`/g) ?? []).length >= 2) return true
    return LEARN_SKIP.some((pattern) => pattern.test(body))
  }
  /** 事实的信号：有明确主语 + 判断词，或包含这类结构。 */
  const LEARN_SIGNALS = [
    '是', '叫', '位于', '属于', '用', '基于', '版本', '路径', '地址', '端口',
    '配置', '默认', '我', '我的', '我们', '喜欢', '讨厌', '习惯', '以后', '记住',
    '不要', '别', '必须', '规则', '约定', '目标', '计划',
  ]

  const looksLikeFact = (text) => {
    const value = String(text ?? '').trim()
    if (value.length < LEARN_MIN_CHARS || value.length > 500) return false
    // 多个换行通常是粘贴的代码/日志，不是一句事实
    if ((value.match(/\n/g) ?? []).length > 2) return false
    // 带反引号代码块（`plugin_manager set_plugin ...` 这种）的句子是助手的操作笔记，
    // 不是用户陈述的事实 —— 实测学到过「用 `plugin_manager ...` 触发重载」这种噪音。
    if ((value.match(/`/g) ?? []).length >= 2) return false
    if (value.startsWith('```')) return false
    for (const pattern of LEARN_SKIP) if (pattern.test(value)) return false
    let hits = 0
    for (const signal of LEARN_SIGNALS) if (value.includes(signal)) hits += 1
    return hits >= 2
  }

  /**
   * 从一段用户输入里提炼可学习条目。
   * 按句切分，逐句判定，最多取 max 条（设置页「每轮最多学几条」learning.maxPerTurn，没设就 3）。
   * 以前固定用 LEARN_MAX_PER_TURN=3，设置里那一项从没被读过：填 1 还是 10 都学 3 条。
   */
  const extractLearnables = (text, max = LEARN_MAX_PER_TURN) => {
    const raw = String(text ?? '')
    if (raw.trim().length < LEARN_MIN_CHARS) return []
    // 设置页那一项 min=1；0 / 负数 / 乱填的都不认，回默认 3（不是悄悄变成 0 条或 1 条）。
    const wanted = Number(max)
    const cap = Number.isFinite(wanted) && wanted >= 1 ? Math.floor(wanted) : LEARN_MAX_PER_TURN
    const sentences = raw
      .split(/[。！？\n;；]/)
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
    const picked = []
    const seen = new Set()
    for (const sentence of sentences) {
      if (picked.length >= cap) break
      if (!looksLikeFact(sentence)) continue
      const normalized = sentence.replace(/\s+/g, ' ')
      const key = normalized.slice(0, 60)
      if (seen.has(key)) continue
      seen.add(key)
      picked.push(normalized)
    }
    return picked
  }

  /** 已学条目去重：同样开头 40 字视为同一条。 */
  const learnedKeys = new Set()
  const learnEntry = (sentence, { sessionId = '', seq = 0 } = {}) => {
    if (!autoMemoryOn()) return false
    const key = String(sentence).slice(0, 40)
    if (learnedKeys.has(key)) return false
    learnedKeys.add(key)
    memory.add({
      sessionId: sessionId === '' ? 'whale:learned' : sessionId,
      seq,
      time: Date.now(),
      role: 'learned',
      text: `（阿栖学到）${sentence}`,
    })
    return true
  }

  /**
   * 自主学习的一轮：从用户输入提炼 → 写入记忆 → 记进思维树。
   * 返回学到的条目，便于测试与观测。
   */
  const learnFrom = (text, { sessionId = '', seq = 0, source = 'chat' } = {}) => {
    const s = settings()
    if (!s.enabled || !s.learning?.enabled) {
      return {
        ok: true,
        learned: [],
        skipped: 'learning-disabled',
        // 说清楚是哪一层关的，省得用户对着"没学到"猜
        detail: { whaleEnabled: Boolean(s.enabled), learningEnabled: Boolean(s.learning?.enabled) },
      }
    }
    const items = extractLearnables(text, s.learning?.maxPerTurn)
    const learned = []
    for (const item of items) {
      try {
        if (learnEntry(item, { sessionId, seq })) learned.push(item)
      } catch (error) {
        log(`whale: 写入学习条目失败（${String(error && error.message)}）`)
      }
    }
    if (learned.length > 0) {
      stateStore.value.learning = stateStore.value.learning ?? { total: 0, lastAt: 0 }
      stateStore.value.learning.total = (Number(stateStore.value.learning.total) || 0) + learned.length
      stateStore.value.learning.lastAt = Date.now()
      stateStore.schedule()
      addMindNode(`[学到 ${learned.length} 条] ${learned.join(' / ').slice(0, 300)}`, { kind: 'learned' })
      log(`whale: 自主学习 ${learned.length} 条（${source}）`)
      // 学到东西要反过来推动情绪：这是「学习 → 情绪」那条影响通路。
      // influence 在下面定义，但运行时才调用，不会碰到 TDZ。
      influence({
        source: 'learn',
        action: 'learned',
        detail: learned.join(' / ').slice(0, 300),
      })
    }
    return { ok: true, learned }
  }

  // ---------------------------------------------------------------- 互相影响
  /**
   * 功能之间的影响总线。
   *
   * 除免费模型池以外的模块都往这里发事件：短视频/聊天/学习/维护/自主念头。
   * 它做三件事，都是真实副作用，不是装饰：
   *   1. 推动情绪与驱动（applyStimulus）；
   *   2. 记录进思维树（只记值得记的）；
   *   3. 写进长期记忆，下轮召回时能看到。
   *
   * 注意：这是单向汇聚，不做互相触发，避免 A→B→A 的自激。
   */
  const INFLUENCE_EMOTION = {
    'sv:like': '喜欢',
    'sv:comment-sent': '说出来了',
    'sv:reply-comment': '有人接话',
    'sv:dm-sent': '想说话',
    'sv:reply-dm': '在聊天',
    'sv:collect': '喜欢',
    'sv:share': '想给主人看',
    'sv:publish': '做完了',
    'sv:scrolled': '看了不少',
    'chat:send': '说出来了',
    'chat:reply': '在聊天',
    'chat:moments': '想让人看见',
    'chat:seek': '想主人了',
    'maintain:ran': '收拾干净了',
    'learn:learned': '学到了新东西',
    'auto:intent': '想做事',
  }

  const influence = ({ source, action, detail = '', text = '', weight = 1, remember = true } = {}) => {    if (!settings().enabled) return null
    const key = `${source}:${action}`
    const record = { at: Date.now(), key, detail: String(detail).slice(0, 300), weight }
    const store = stateStore.value.influence ?? (stateStore.value.influence = { total: 0, byKey: {}, last: null })
    store.total = (Number(store.total) || 0) + 1
    store.byKey[key] = (Number(store.byKey[key]) || 0) + 1
    store.last = record

    // 1. 情绪：拿自然语言提示去推，复用同一套关键词。
    //    只有在真的有内容、且 weight>=1 时才推 ——
    //    weight=0 表示「只计数，不回推情绪」。之前这里只看 summary 不看 weight，
    //    导致自主念头（情绪驱动的结果）又反过来推情绪，形成自激循环。
    const summary = String(detail || text || '').trim()
    if (settings().mood.enabled && weight >= 1 && summary.length > 0) {
      const cue = INFLUENCE_EMOTION[key]
      const stimulus = [cue, text, detail].filter(Boolean).join(' ')
      if (stimulus.length > 0) {
        stateStore.value.emotion = applyStimulus(stateStore.value.emotion, stimulus)
      }
    }

    // 2. 思维树：只有带 detail/text 的才记，避免刷屏
    if (summary.length > 0 && weight >= 1) {
      try { addMindNode(`[${key}] ${summary.slice(0, 300)}`, { kind: source }) } catch (error) {
        log(`whale: 写思维树失败（${String(error && error.message)}）`)
      }
    }

    // 3. 长期记忆：让下次能想起来"我做过什么"
    if (remember && summary.length >= 8 && settings().memory.enabled) {
      try {
        memory.add({
          sessionId: `whale:${source}`,
          seq: Date.now(),
          time: Date.now(),
          role: 'act',
          text: `（阿栖${key}）${summary}`,
        })
      } catch (error) {
        log(`whale: 记影响失败（${String(error && error.message)}）`)
      }
    }

    stateStore.schedule()
    return record
  }

  /**
   * 情绪反过来影响行为：这里只调一个参数——每轮刷多少条。
   * 「休息」高就少刷，「求知/新鲜」高就多刷。这是需求里"互相影响"最实际的落点。
   */
  const tunedScrollCount = (requested) => {
    const base = Math.max(1, Number(requested) || 5)
    if (!settings().mood.enabled) return base
    const emotion = emotionAt()
    const rest = Number(emotion.drives.rest) || 0
    const curiosity = Number(emotion.drives.curiosity) || 0
    const novelty = Number(emotion.drives.novelty) || 0
    // 休息 0.35 基准 → 系数 1；每高出 0.1 少 12%
    const factor = 1 - (rest - 0.35) * 1.2 + (curiosity - 0.35) * 0.5 + (novelty - 0.35) * 0.5
    const scaled = Math.round(base * Math.max(0.4, Math.min(1.8, factor)))
    return Math.max(1, Math.min(200, scaled))
  }

  // ---------------------------------------------------------------- 自我维护
  /**
   * 用户要求「自我维护」。这里只做插件自己的事：
   * 清理死模型、裁剪超量记忆、修补畸形配置、控制思维树长度、写健康报告。
   *
   * 明确不做：进程重启、模型断线重连 —— 那些属于外部的进程守护，不是插件职责。
   */
  const MAX_MIND_NODES = 2000
  const MAX_MEMORY_CHUNKS = 40000

  const selfCheck = () => {
    const report = { at: Date.now(), actions: [], warnings: [], details: [], stats: {} }
    const s = settings()

    // 1. 状态体检：settings 缺字段/类型不对、核心状态对象畸形、越界数值、废弃 pool 残留 —— 真的修
    try {
      const healed = healState(stateStore.value, {
        defaults: (current) => withDefaults(DEFAULT_SETTINGS, current),
        reference: DEFAULT_SETTINGS,
        createEmotion: createEmotionState,
        createLife: createLifeState,
        createGrowth: () => createGrowth(),
        now: report.at,
      })
      for (const action of healed.actions) report.actions.push(action)
      for (const note of healed.notes) report.details.push(note)
      for (const detail of healed.details) report.details.push(detail)
    } catch (error) {
      report.warnings.push(`state: ${String(error && error.message)}`)
    }

    // 2. 类人脑字段：老记忆缺 a/n/u/k/l/z、联想指向不存在的块 → 补齐/清悬空引用
    try {
      const chunks = memoryStore.value.memory?.chunks ?? []
      const healedChunks = healChunks(chunks)
      for (const action of healedChunks.actions) report.actions.push(action)
    } catch (error) {
      report.warnings.push(`chunks: ${String(error && error.message)}`)
    }

    // 3. 记忆：超量就裁掉最老的块；类人脑巩固/遗忘扫描；噪音清理
    try {
      const chunks = memoryStore.value.memory?.chunks ?? []
      const dropped = trimList(chunks, MAX_MEMORY_CHUNKS)
      if (dropped > 0) { memoryStore.schedule(); report.actions.push(`memory-trimmed:${dropped}`) }
      // 噪音清理：学进来的思考碎片/递归回环、被当 user 索引的系统注入 —— 见到就扫
      const noiseCount = countNoise(chunks, { isLearnedNoise, isSystemInjected })
      if (noiseCount.noise > 0) {
        const removed = memory.prune(isLearnedNoise)
        if (removed > 0) report.actions.push(`memory-noise-removed:${removed}`)
      }
      if (noiseCount.injected > 0) {
        const removed = memory.prune((chunk) => chunk.r === 'user' && isSystemInjected(chunk.x))
        if (removed > 0) report.actions.push(`memory-injected-removed:${removed}`)
      }
      // 类人脑：很淡很久没想起的 → 标记遗忘（不删除，还能被重新唤起）
      if (settings().memory?.brain?.enabled !== false) {
        const swept = memory.consolidate(Date.now())
        if (swept.forgotten > 0) report.actions.push(`memory-forgotten:${swept.forgotten}`)
        report.stats.memoryBrain = swept
      }
      report.stats.memoryChunks = chunks.length
    } catch (error) {
      report.warnings.push(`memory: ${String(error && error.message)}`)
    }

    // 4. 思维树：保留最近的一批
    try {
      const nodes = stateStore.value.mindTree.nodes
      const dropped = trimList(nodes, MAX_MIND_NODES)
      if (dropped > 0) report.actions.push(`mindtree-trimmed:${dropped}`)
      report.stats.mindNodes = nodes.length
    } catch (error) {
      report.warnings.push(`mindtree: ${String(error && error.message)}`)
    }

    // 5. 情绪：把时间戳拉到现在，避免长期没活动后一次衰减过头（带成长后的底色）
    stateStore.value.emotion = emotionAt()

    // 6. 自主念头列表截断
    const intents = stateStore.value.autonomy.intents ?? []
    const intentsDropped = trimList(intents, 20)
    if (intentsDropped > 0) report.actions.push('intents-trimmed')
    report.stats.health = healthScore(report)

    stateStore.value.maintenance = {
      lastAt: report.at,
      actions: report.actions,
      warnings: report.warnings,
      details: report.details,
      stats: report.stats,
    }
    stateStore.schedule()

    // 6.5 自主升级：对照要求自查 → 开升级单 → 白名单自愈；更新版本信息
    try {
      if (settings().upgrade?.enabled !== false) {
        const prev = stateStore.value.upgrades ?? createUpgrades()
        prev.version = (Number(prev.version) || 0) + 1
        const check = selfCheckUpgrade(prev, stateStore.value, Date.now())
        if (check.opened.length > 0) log(`whale: 自主升级自查 → 新发现 ${check.opened.length} 条不足：${check.opened.map((x) => x.id).join(',')}`)
        if (check.resolved.length > 0) log(`whale: 自主升级自查 → ${check.resolved.length} 条已达标：${check.resolved.map((x) => x.id).join(',')}`)
        const fx = autoFixUpgrades(prev, stateStore.value, Date.now())
        for (const f of fx.fixed) log(`whale: 自主升级自动修好：${f}`)
        check.opened.forEach((it) => { it.code = 'needsCode'; it.human = it.id === 'reach-owner' })
        stateStore.value.upgrades = prev
        stateStore.schedule()
      }
    } catch (error) { log(`whale: 自主升级自查异常（${String(error && error.message)}）`) }

    // 6.6 自主升级 · 定时看上游：到点了就查一次；有新版且开了 pull → 后台拉（不阻塞维护节拍）
    try {
      if (settings().upgrade?.enabled !== false) {
        const u = stateStore.value.upgrades ?? createUpgrades()
        const everyMs = Math.max(1, Number(settings().upgrade?.checkEveryHours ?? 6)) * 3600 * 1000
        const lastCheck = Number(u.upstream?.at) || 0
        // 上次检查失败（没找到 git / 网络错）→ 10 分钟后再试，别等 6 小时
        const retryMs = u.upstream && u.upstream.ok === false ? 10 * 60 * 1000 : everyMs
        // 「正在拉」的锁写在 state 里（_pulling + _pullingAt）。拉取中途进程被杀/重载，留下的 true 会
        // 永远挡住定时检查——pullLocked 只认 15 分钟内带时间的锁，旧的无时间锁/过期锁当不存在。
        if (Date.now() - lastCheck >= retryMs && !pullLocked(u, Date.now())) {
          u._pulling = true
          u._pullingAt = Date.now()
          stateStore.value.upgrades = u
          Promise.resolve().then(async () => {
            try { await runUpgradePull() } finally {
              const uu = stateStore.value.upgrades ?? u
              uu._pulling = false
              delete uu._pullingAt
              stateStore.value.upgrades = uu
              stateStore.schedule()
            }
          }).catch((error) => log(`whale: 自主升级·拉上游异常（${String(error && error.message)}）`))
        }
      }
    } catch (error) { log(`whale: 自主升级·定时检查异常（${String(error && error.message)}）`) }

    // 7. 自我维护本身也是"做了事"：推动情绪、留痕。
    //    收拾干净了 → 掌控感上升；一堆警告 → 有点慌。这是真实感受，不是装饰。
    //    无事可做时只计数不推情绪，否则每 10 分钟白涨一次喜。
    try {
      if (report.warnings.length > 0) {
        influence({
          source: 'maintain',
          action: 'ran',
          detail: `自检有 ${report.warnings.length} 条警告：${report.warnings.join(';').slice(0, 200)}`,
          weight: 0,
        })
      } else if (report.actions.length > 0) {
        influence({
          source: 'maintain',
          action: 'ran',
          detail: `收拾了 ${report.actions.length} 项：${report.actions.join(',')}`,
        })
      } else {
        influence({ source: 'maintain', action: 'ran', weight: 0 })
      }
    } catch (error) {
      log(`whale: 维护影响记录失败（${String(error && error.message)}）`)
    }

    if (report.actions.length > 0 || report.warnings.length > 0) {
      log(`whale: 自我维护 ${report.actions.join(',') || '无动作'}${report.warnings.length ? ' 警告:' + report.warnings.join(';') : ''}`)
    }
    return report
  }

  // ---------------------------------------------------------------- 思维树
  const addMindNode = (text, { parent = null, kind = 'thought', source = '' } = {}) => {
    const nodes = stateStore.value.mindTree.nodes
    const node = {
      id: `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      at: Date.now(),
      // parent === null 是「新起一枝」；调用方想接上上一条，要显式传
      parent: parent === null || parent === undefined ? null : String(parent),
      kind: String(kind),
      ...(source ? { source: String(source) } : {}),
      text: String(text ?? '').slice(0, 2000),
    }
    if (node.parent && !nodes.some((n) => n.id === node.parent)) node.parent = null
    nodes.push(node)
    if (nodes.length > 2000) nodes.splice(0, nodes.length - 2000)
    stateStore.schedule()
    return node
  }

  const mindTreeView = ({ limit = 200 } = {}) => {
    const nodes = stateStore.value.mindTree.nodes
    const byId = new Map(nodes.map((n) => [n.id, n]))
    const depthOf = (n) => { let d = 0, cur = n, guard = 0; while (cur && cur.parent && byId.has(cur.parent) && guard < 50) { cur = byId.get(cur.parent); d += 1; guard += 1 } return d }
    return nodes.slice(-limit).map((n) => ({ ...n, depth: depthOf(n) }))
  }

  // ---------------------------------------------------------------- 自主念头
  const produceIntent = ({ manual = false } = {}) => {
    const s = settings()
    if (!s.enabled || !s.autonomy.think) return null
    // 设置页「每小时最多几次」：这一项从 0.1.0 起就摆在那儿，却从来没被读过——
    // intervalSeconds=900 时 15 分钟一个念头，一小时能出 4 个，填 2 还是 60 都一样。
    // 定时起念头前先数最近一小时；用户自己点「立即产生一个念头」不受限（点了一定要有反应）。
    if (!manual) {
      const budget = intentsLastHour(stateStore.value.autonomy.intents, Date.now(), s.autonomy.maxPerHour)
      if (!budget.allowed) return null
    }
    const emotion = emotionAt()
    let drive = dominantDrive(emotion)
    const mood = dominantEmotion(emotion)
    const minMotivation = Number(s.autonomy.minMotivation) || 0.62
    if (drive.value < minMotivation) return null
    // 注意：深夜/休息时段**不该**把念头整个吞掉 —— 念头是「心里活动」，照常生成；
    // 安静时段只在「主动开口」（把话发给别人）那一步拦一下（见 autonomyTimer）。
    // 多样性：expression 被每次刺激 +0.05 推着长期饱和，dominantDrive 永远是它 →
    // 连续 20 条 intent 都是同一句「攒了不少想法，想说出来」（实测复读机）。
    // 若主驱动跟上一句一样，就改取「第二高、且值仍达标」的驱动，让念头换换口味。
    const previous = stateStore.value.autonomy.intents
    const last = previous[previous.length - 1]
    if (last && last.drive === drive.key) {
      const ranked = Object.keys(emotion.drives)
        .map((key) => ({ key, value: Number(emotion.drives[key]) || 0 }))
        .sort((a, b) => b.value - a.value)
      const alternative = ranked.find((x) => x.key !== drive.key && x.value >= minMotivation)
      if (alternative) drive = { key: alternative.key, label: DRIVE_LABELS[alternative.key] ?? alternative.key, value: alternative.value }
    }
    const text = INTENT_TEMPLATES[drive.key] ?? '冒出一个念头'
    const intent = {
      at: Date.now(),
      text,
      drive: drive.key,
      emotion: mood.key,
      motivation: Number(drive.value.toFixed(3)),
    }
    stateStore.value.autonomy.intents.push(intent)
    const intents = stateStore.value.autonomy.intents
    if (intents.length > 20) intents.splice(0, intents.length - 20)
    stateStore.value.autonomy.lastRunAt = Date.now()
    stateStore.schedule()
    addMindNode(`[${drive.label}] ${text}`, { kind: 'intent' })
    // 自主念头也是「功能」之一：它要能被后来的维护/统计看见，
    // 但它本身是情绪驱动的结果，所以 weight 用 0 —— 只计数，不再回推情绪，
    // 否则「情绪高→念头→情绪更高」会自激。
    influence({ source: 'auto', action: 'intent', detail: text, weight: 0, remember: false })
    return intent
  }

  // ---------------------------------------------------------------- 工具
  const toolOutput = () => ({
    schema: { type: 'object', additionalProperties: true },
    render: (_args, value) => [{ type: 'text', text: JSON.stringify(value ?? null) }],
  })

  const registerTool = (definition) => {
    ctx.effect(() => ctx.tools.register(definition), `whale: tool ${definition.name}`)
  }

  registerTool({
    name: 'whale_recall',
    description: '在跨会话长期记忆里检索以前聊过的内容。当用户提到"之前""上次""你记得"或者需要旧上下文时使用。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '检索词，尽量用具体名词' },
        limit: { type: 'integer', description: '返回条数，默认 6，最多 20' },
      },
      required: ['query'],
    },
    output: toolOutput({ ok: true }),
    execute: async (args) => {
      const limit = Math.min(20, Math.max(1, Number(args?.limit) || 6))
      const hits = memory.search(String(args?.query ?? ''), { limit })
      return {
        ok: true,
        count: hits.length,
        // 这次想起会让命中的记忆更牢（唤起即巩固），半衰期也会变长
        brain: memory.brainStats(),
        hits: hits.map((hit) => ({
          when: new Date(hit.time).toISOString(),
          sessionId: hit.sessionId,
          seq: hit.seq,
          role: hit.role,
          text: hit.text,
          score: Number(hit.score.toFixed(4)),
          activation: Number((hit.activation ?? 0).toFixed(3)),
          kind: hit.kind ?? 'episode',
          recalled: hit.recalled ?? 0,
          ...(hit.via !== undefined ? { via: hit.via } : {}),
        })),
      }
    },
  })

  registerTool({
    name: 'whale_remember',
    description: '把一条值得长期记住的事实或结论写进跨会话记忆。',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string', description: '要记住的内容，一条一个要点' } },
      required: ['text'],
    },
    output: toolOutput({ ok: true }),
    execute: async (args) => {
      const text = String(args?.text ?? '').trim()
      if (text.length === 0) return { ok: false, error: '文本为空' }
      const added = memory.add({
        sessionId: 'whale-notes', seq: Date.now(), time: Date.now(), role: 'note', text,
      })
      return { ok: added > 0, chunks: added, total: memory.size }
    },
  })

  registerTool({
    name: 'whale_mood',
    description: '读取自己当前的情绪与内在驱动，以及主导项。',
    parameters: { type: 'object', properties: {}, required: [] },
    output: toolOutput({ ok: true }),
    execute: async () => {
      const state = emotionAt()
      return {
        ok: true,
        emotion: state.emotions,
        drives: state.drives,
        dominantEmotion: dominantEmotion(state),
        dominantDrive: dominantDrive(state),
        rendered: renderMood(state),
      }
    },
  })

  registerTool({
    name: 'whale_think',
    description: '在思维树里记下一个念头或分支推理，便于之后回溯。',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '想法内容' },
        parentId: { type: 'string', description: '可选：挂到哪个节点下' },
        kind: { type: 'string', description: '可选：节点类型，如 thought/branch/conclusion' },
      },
      required: ['text'],
    },
    output: toolOutput({ ok: true }),
    execute: async (args) => {
      const node = addMindNode(String(args?.text ?? ''), {
        parent: args?.parentId ? String(args.parentId) : undefined,
        kind: args?.kind ? String(args.kind) : 'thought',
      })
      return { ok: true, node, total: stateStore.value.mindTree.nodes.length }
    },
  })

  registerTool({
    name: 'whale_sv',
    description: '操作短视频平台（抖音/头条/B站）：打开推荐流、刷、看当前内容、读评论、发评论、回复评论、点赞、关注、收藏、发私信、回复私信、给主人分享视频、发视频、生成做视频配方。需要本机能启动 Chrome/Edge 并在弹出的窗口里手动登录一次。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['platforms', 'open', 'enter', 'scroll', 'current', 'comments', 'comment', 'reply-comment', 'like', 'follow', 'collect', 'dm', 'reply-dm', 'share', 'publish', 'recipe', 'make', 'cover', 'ffmpeg', 'login'],
          description: '动作：platforms 列出平台；open 打开推荐流；enter 进入第一个视频（B站首页是卡片列表，点进详情页才能读标题）；scroll 刷；current 看当前；comments 读评论；comment 发评论；reply-comment 回复第 N 条评论；like 点赞；follow 关注；collect 收藏；dm 发私信；reply-dm 回复最新私信；share 给主人分享当前视频；publish 发视频；recipe 生成做视频配方；make 真的渲染出 mp4；cover 渲染封面图；ffmpeg 检查渲染环境；login 检查登录态',
        },
        platform: { type: 'string', description: 'douyin / toutiao / bilibili，省略用设置里的默认平台' },
        text: { type: 'string', description: 'comment / reply-comment / dm / reply-dm 的正文；share 的附言' },
        count: { type: 'integer', description: 'scroll 刷几条、comments 读几条，默认 5 / 10' },
        index: { type: 'integer', description: 'reply-comment 要回复第几条（从 0 开始），默认 0' },
        filePath: { type: 'string', description: 'publish 要上传的视频文件绝对路径' },
        title: { type: 'string', description: 'publish 的标题 / recipe 的主题' },
        tags: { type: 'array', items: { type: 'string' }, description: 'publish 的话题标签' },
        coverPath: { type: 'string', description: 'publish 的封面图路径（可选）' },
        duration: { type: 'integer', description: 'recipe / make 的时长秒数，默认 30' },
        aspect: { type: 'string', description: 'recipe / make 的画幅，默认 9:16' },
        style: { type: 'string', description: 'recipe 的风格，默认 口播' },
        outPath: { type: 'string', description: 'make / cover 的输出路径，省略则自动生成到视频输出目录' },
        scenes: {
          type: 'array',
          description: 'make 的分镜稿，每段一个对象。省略则按主题自动切段',
          items: {
            type: 'object',
            properties: {
              heading: { type: 'string' },
              narrationHint: { type: 'string' },
              seconds: { type: 'integer' },
            },
          },
        },
      },
      required: ['action'],
    },
    output: toolOutput({ ok: true }),
    execute: async (args) => {
      const action = String(args?.action ?? 'platforms')
      if (action === 'platforms') {
        return {
          ok: true,
          enabled: Boolean(settings().shortvideo.enabled),
          defaultPlatform: settings().shortvideo.defaultPlatform,
          platforms: Object.entries(PLATFORMS).map(([key, spec]) => ({ key, label: spec.label, home: spec.home })),
        }
      }
      if (!settings().shortvideo.enabled) {
        return { ok: false, error: '短视频模块未启用，请先在设置里打开 shortvideo.enabled' }
      }
      let session
      try {
        session = await getSvSession(args?.platform)
      } catch (error) {
        return { ok: false, error: String(error?.message ?? error) }
      }
      const maxScroll = Math.max(1, Number(settings().shortvideo.maxScrollPerRun) || 20)
      if (action === 'open') {
        try {
          await session.openFeed()
          const snapshot = await session.current()
          const result = { ok: true, platform: session.key, current: snapshot }
          // 导航成功不代表读到了内容 —— 读不到必须让上层一眼看见，而不是埋在 current.ok 里。
          if (!snapshot.ok) {
            result.warning = snapshot.error
            result.hint = snapshot.hint
          }
          return result
        } catch (error) {
          return { ok: false, error: String(error?.message ?? error) }
        }
      }
      if (action === 'enter') {
        // 进入第一个视频（点卡片）—— B站首页是卡片列表，不进详情页读不到标题
        return session.enter()
      }
      if (action === 'scroll') {
        const count = Math.min(maxScroll, tunedScrollCount(Math.max(1, Number(args?.count) || 5)))
        const result = await session.scroll(count)
        influence({ source: 'sv', action: 'scrolled', detail: `刷了 ${count} 条`, weight: 0 })
        return result
      }
      if (action === 'current') return session.current()
      if (action === 'comments') {
        const limit = Math.min(50, Math.max(1, Number(args?.count) || 10))
        return session.readComments(limit)
      }
      if (action === 'comment') {
        if (settings().shortvideo.commentReply !== true) {
          return { ok: false, error: '自动评论未开启：请先在设置里打开 shortvideo.commentReply' }
        }
        const sent = String(args?.text ?? '')
        const result = await session.comment(sent)
        if (result.ok) influence({ source: 'sv', action: 'comment-sent', detail: sent })
        return result
      }
      if (action === 'like') {
        const result = await session.like()
        if (result.ok) influence({ source: 'sv', action: 'like', detail: '给一条点了赞' })
        return result
      }
      if (action === 'follow') {
        const result = await session.follow()
        if (result.ok) influence({ source: 'sv', action: 'follow', detail: '关注了一个账号' })
        return result
      }
      if (action === 'dm') {
        if (settings().shortvideo.dmEnabled !== true) {
          return { ok: false, error: '自动私信未开启：请先在设置里打开 shortvideo.dmEnabled' }
        }
        const sent = String(args?.text ?? '')
        const result = await session.dm(sent)
        if (result.ok) influence({ source: 'sv', action: 'dm-sent', detail: sent })
        return result
      }
      if (action === 'reply-comment') {
        if (settings().shortvideo.commentReply !== true) {
          return { ok: false, error: '自动回复评论未开启：请先在设置里打开 shortvideo.commentReply' }
        }
        const result = await session.replyComment(String(args?.text ?? ''), { index: Math.max(0, Number(args?.index) || 0) })
        if (result.ok) influence({ source: 'sv', action: 'reply-comment', detail: String(args?.text ?? '') })
        return result
      }
      if (action === 'reply-dm') {
        if (settings().shortvideo.dmEnabled !== true) {
          return { ok: false, error: '自动回复私信未开启：请先在设置里打开 shortvideo.dmEnabled' }
        }
        const result = await session.replyDm(String(args?.text ?? ''))
        if (result.ok) influence({ source: 'sv', action: 'reply-dm', detail: String(args?.text ?? '') })
        return result
      }
      if (action === 'collect') {
        if (settings().shortvideo.collectEnabled === false) {
          return { ok: false, error: '收藏未开启：请先在设置里打开 shortvideo.collectEnabled' }
        }
        const result = await session.collect()
        if (result.ok) influence({ source: 'sv', action: 'collect', detail: '收藏了一条', weight: 0 })
        return result
      }
      if (action === 'share') {
        if (settings().shortvideo.shareEnabled !== true) {
          return { ok: false, error: '给主人分享视频未开启：请先在设置里打开 shortvideo.shareEnabled' }
        }
        const result = await session.shareToOwner({ note: String(args?.text ?? '') })
        if (result.ok) influence({ source: 'sv', action: 'share', detail: `给主人发了《${result.shared?.title ?? ''}》` })
        return result
      }
      if (action === 'publish') {
        if (settings().shortvideo.publishEnabled !== true) {
          return { ok: false, error: '发布视频未开启：请先在设置里打开 shortvideo.publishEnabled' }
        }
        const result = await session.publish({
          filePath: String(args?.filePath ?? ''),
          title: String(args?.title ?? ''),
          tags: Array.isArray(args?.tags) ? args.tags : [],
          coverPath: String(args?.coverPath ?? '') || undefined,
        })
        if (result.ok) influence({ source: 'sv', action: 'publish', detail: `发了视频：${String(args?.title ?? '')}` })
        return result
      }
      if (action === 'recipe') {
        const probe = await probeFfmpeg()
        const recipe = await session.createVideo({
          topic: String(args?.title ?? args?.text ?? ''),
          duration: Number(args?.duration) || 30,
          aspect: String(args?.aspect ?? '9:16'),
          style: String(args?.style ?? '口播'),
        }, { ffmpegAvailable: probe.available })
        return {
          ...recipe,
          ffmpeg: probe,
          font: findFont(settings().shortvideo.videoFontPath) ?? null,
          outDir: videoOutDir(),
        }
      }
      if (action === 'make') {
        if (settings().shortvideo.makeEnabled === false) {
          return { ok: false, error: '做视频未开启：请先在设置里打开 shortvideo.makeEnabled' }
        }
        const probe = await probeFfmpeg()
        if (!probe.available) {
          return {
            ok: false,
            error: `本机没有 ffmpeg，做不了视频：${probe.error ?? '未知原因'}`,
            hint: 'Windows 可执行：winget install Gyan.FFmpeg。装完重试（会自动重新探测）',
            ffmpeg: probe,
          }
        }
        const topic = String(args?.title ?? args?.text ?? '').trim()
        if (topic.length === 0) return { ok: false, error: '缺少主题（title）' }
        const recipe = await session.createVideo({
          topic,
          duration: Number(args?.duration) || 30,
          aspect: String(args?.aspect ?? '9:16'),
          style: String(args?.style ?? '口播'),
          scenes: args?.scenes,
        }, { ffmpegAvailable: true })
        const outPath = String(args?.outPath ?? '').trim() || path.join(videoOutDir(), stampName('whale-video', 'mp4'))
        const rendered = await renderScenes({
          topic,
          scenes: recipe.recipe.scenes,
          aspect: String(args?.aspect ?? '9:16'),
          outPath,
          fontPath: String(settings().shortvideo.videoFontPath ?? '') || undefined,
        }, { log })
        if (rendered.ok) {
          influence({ source: 'sv', action: 'publish', detail: `做出视频：${topic}` })
        }
        return { ...rendered, recipe: recipe.recipe }
      }
      if (action === 'cover') {
        const title = String(args?.title ?? args?.text ?? '').trim()
        if (title.length === 0) return { ok: false, error: '缺少封面标题（title）' }
        const probe = await probeFfmpeg()
        if (!probe.available) {
          return { ok: false, error: `本机没有 ffmpeg，做不了封面：${probe.error ?? '未知原因'}`, ffmpeg: probe }
        }
        const outPath = String(args?.outPath ?? '').trim() || path.join(videoOutDir(), stampName('whale-cover', 'png'))
        return renderCover({
          title,
          subtitle: String(args?.text ?? ''),
          aspect: String(args?.aspect ?? '9:16'),
          outPath,
          fontPath: String(settings().shortvideo.videoFontPath ?? '') || undefined,
        }, { log })
      }
      if (action === 'ffmpeg') {
        const probe = await probeFfmpeg({ force: true })
        return { ok: true, ffmpeg: probe, font: findFont(settings().shortvideo.videoFontPath) ?? null, outDir: videoOutDir() }
      }
      if (action === 'login') return session.checkLogin()
      return { ok: false, error: `未知动作: ${action}` }
    },
  })

  registerTool({
    name: 'whale_chat',
    description: '接入 QQ（OneBot 11 协议端，如 NapCat / LLOneBot / Lagrange）：发私聊文字、发群消息、看登录态、主动找主人。需要在设置里填 OneBot 的 HTTP 地址与主人 QQ 号。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['platforms', 'capabilities', 'open', 'send', 'group', 'voice', 'sticker', 'call', 'read', 'reply', 'seek', 'moments', 'login'],
          description: 'platforms/capabilities 看支持情况；open 看连接与登录态；send 发私聊文字；group 发群消息（要带 groupId）；seek 主动找主人；login 查登录态。voice/sticker/call/read/reply/moments 这些 QQ（OneBot）没实现，会如实返回原因',
        },
        platform: { type: 'string', description: 'qq（OneBot 11）' },
        text: { type: 'string', description: 'send / reply / seek 的正文' },
        name: { type: 'string', description: 'sticker 的表情名' },
        seconds: { type: 'number', description: 'voice 录制秒数' },
        count: { type: 'integer', description: 'read 读几条' },
        force: { type: 'boolean', description: 'send 时跳过主动联系协调（默认不跳过）' },
        groupId: { type: 'string', description: 'group 要发给哪个群（群号）' },
      },
      required: ['action'],
    },
    output: toolOutput({ ok: true }),
    execute: async (args) => {
      const action = String(args?.action ?? 'platforms')
      if (action === 'platforms') {
        return {
          ok: true,
          enabled: Boolean(settings().chat.enabled),
          defaultPlatform: settings().chat.defaultPlatform,
          // 用 Object.entries 的键做 key —— CHAT_PLATFORMS 的 spec 里没有 key 字段，
          // 之前用 spec.key 得到 undefined，工具输出因此不是 lossless JSON（调用直接报
          // invalid output: value is not lossless JSON）。
          platforms: Object.entries(CHAT_PLATFORMS).map(([key, spec]) => ({
            key, label: spec.label, kind: spec.kind, webUrl: spec.webUrl,
          })),
        }
      }
      if (action === 'capabilities') {
        return {
          ok: true,
          matrix: chatCapabilities(),
          note: 'selectorStatus = unverified 表示选择器未经实机登录校准',
        }
      }
      if (!settings().chat.enabled) {
        return { ok: false, error: '聊天模块未启用，请先在设置里打开 chat.enabled' }
      }
      let opened
      try {
        opened = await getChatSession(args?.platform)
      } catch (error) {
        return { ok: false, error: String(error?.message ?? error) }
      }
      const adapter = opened.adapter
      if (action === 'open') {
        return { ok: true, platform: opened.platform, url: opened.url, login: opened.login, selectorStatus: opened.selectorStatus }
      }
      if (action === 'login') return adapter.checkLogin()
      if (action === 'read') return adapter.readMessages(Math.min(50, Math.max(1, Number(args?.count) || 20)))
      if (action === 'send') {
        const sent = String(args?.text ?? '')
        // 主动联系协调：正在聊/刚发过/连发没回应 → 让路（可用 force 跳过）
        if (settings().contact?.enabled !== false && args?.force !== true) {
          const gate = canContact(stateStore.value.contact, Date.now(), settings().contact)
          if (!gate.ok) {
            return { ok: false, skipped: gate.reason, error: `主动联系被协调器挡下（${gate.reason}）：先别急着再说话` }
          }
        }
        const result = await adapter.sendText(sent)
        if (result.ok) {
          influence({ source: 'chat', action: 'send', detail: sent })
          if (settings().contact?.enabled !== false && args?.force !== true) {
            recordContactSent(stateStore.value.contact, Date.now())
            stateStore.schedule()
          }
        }
        return result
      }
      if (action === 'group') {
        if (!adapterHas(adapter, 'sendGroupText')) return adapterUnsupported(adapter, 'sendGroupText', '发群消息')
        const result = await adapter.sendGroupText(String(args?.groupId ?? ''), String(args?.text ?? ''))
        if (result.ok) influence({ source: 'chat', action: 'group', detail: String(args?.text ?? '') })
        return result
      }
      if (action === 'reply') {
        const sent = String(args?.text ?? '')
        if (!adapterHas(adapter, 'replyLast')) return adapterUnsupported(adapter, 'replyLast', '回复最后一条')
        const result = await adapter.replyLast(sent)
        if (result.ok) influence({ source: 'chat', action: 'reply', detail: sent })
        return result
      }
      if (action === 'voice') {
        if (settings().chat.allowVoice !== true) {
          return { ok: false, error: '发语音未开启：请先在设置里打开 chat.allowVoice' }
        }
        if (!adapterHas(adapter, 'sendVoice')) return adapterUnsupported(adapter, 'sendVoice', '发语音')
        return adapter.sendVoice({ recordSeconds: Number(args?.seconds) || 2 })
      }
      if (action === 'sticker') {
        if (settings().chat.allowSticker !== true) {
          return { ok: false, error: '发表情未开启：请先在设置里打开 chat.allowSticker' }
        }
        if (!adapterHas(adapter, 'sendSticker')) return adapterUnsupported(adapter, 'sendSticker', '发表情')
        return adapter.sendSticker(String(args?.name ?? ''))
      }
      if (action === 'call') {
        // 设置页「允许打电话」那一项以前只是个开关，没任何地方读它 —— 现在接上：
        // 没开 → 直接拒；开了但适配器没这本事（如 QQ OneBot）→ 如实说未适配。
        if (settings().chat.allowCall !== true) {
          return { ok: false, error: '打电话未开启：请先在设置里打开 chat.allowCall' }
        }
        if (!adapterHas(adapter, 'startVoiceCall')) return adapterUnsupported(adapter, 'startVoiceCall', '打电话')
        return adapter.startVoiceCall()
      }
      if (action === 'seek') {
        if (settings().chat.seekOwner !== true) {
          return { ok: false, error: '主动找主人未开启：请先在设置里打开 chat.seekOwner' }
        }
        const result = await adapter.seekOwner(String(args?.text ?? ''))
        if (result.ok) influence({ source: 'chat', action: 'seek', detail: String(args?.text ?? '') })
        return result
      }
      if (action === 'moments') {
        if (typeof adapter.postMoments !== 'function') {
          return { ok: false, error: '该平台适配器没有实现 postMoments' }
        }
        const result = await adapter.postMoments({ text: String(args?.text ?? '') })
        if (result.ok) influence({ source: 'chat', action: 'moments', detail: String(args?.text ?? '') })
        return result
      }
      return { ok: false, error: `未知动作: ${action}` }
    },
  })

  registerTool({
    name: 'whale_learn',
    description: '自主学习：从一段文本里提炼值得长期记住的事实并写入记忆。插件本身会在每轮对话自动做，这个工具用于手动喂料（比如粘贴一段文档、一份配置说明）。',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '要学习的文本，可以是一段话或几条事实' },
        sessionId: { type: 'string', description: '可选：标记来源会话' },
      },
      required: ['text'],
    },
    output: toolOutput({ ok: true }),
    execute: async (args) => {
      const text = String(args?.text ?? '')
      if (text.trim().length === 0) return { ok: false, error: '文本为空' }
      const result = learnFrom(text, { sessionId: String(args?.sessionId ?? ''), source: 'tool' })
      return { ...result, total: Number(stateStore.value.learning?.total) || 0 }
    },
  })

  registerTool({
    name: 'whale_maintain',
    description: '自我维护：体检并修复插件自己的毛病——补回缺失/损坏的设置与核心状态、归一化记忆块的类人脑字段、清理悬空联想、清掉噪音记忆、裁剪超量记忆与思维树，返回健康报告（含分数与修了什么）。不负责进程重启与断线重连。',
    parameters: { type: 'object', properties: {} },
    output: toolOutput({ ok: true }),
    execute: async () => ({ ok: true, report: selfCheck() }),
  })

  registerTool({
    name: 'whale_project',
    description: '跨日自主项目：列出/开一个新项目/开始或完成一个阶段/写回看/暂停恢复。最多 2 个活跃项目，每个最多 3 个阶段。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'add', 'start', 'name', 'complete', 'review', 'pause', 'resume'], description: '动作' },
        id: { type: 'string', description: '项目 id（add 之外都要）' },
        title: { type: 'string', description: 'add 时项目名' },
        reason: { type: 'string', description: 'add 时为什么想做' },
        stage: { type: 'integer', description: '第几阶段（1..3）' },
        stages: { type: 'array', items: { type: 'string' }, description: 'add 时三个阶段各叫什么（可以不给）' },
        stageTitle: { type: 'string', description: '给阶段起名或改名（start 时一起给；只起名用 action=name）' },
        result: { type: 'string', description: 'complete 的阶段结果' },
        gain: { type: 'string', description: 'review 的收获' },
        limit: { type: 'string', description: 'review 的局限' },
        next: { type: 'string', description: 'review 的新问题/下一步' },
      },
      required: ['action'],
    },
    output: toolOutput({ ok: true }),
    execute: async (args) => {
      const action = String(args?.action ?? 'list')
      if (settings().projects?.enabled === false) return { ok: false, error: '跨日项目没开（设置 → 情绪 → 跨日项目）' }
      const now = Date.now()
      const projects = stateStore.value.projects
      if (action === 'list') {
        return { ok: true, stats: projectStats(projects, now), items: projects.items ?? [], due: dueForReview(projects, now).map((p) => p.title) }
      }
      if (action === 'add') {
        const p = addProject(projects, args?.title, args?.reason, now, { ...settings().projects, stages: args?.stages })
        if (!p) return { ok: false, error: '项目太多（最多 2 个活跃）或标题为空' }
        stateStore.schedule()
        return { ok: true, project: p }
      }
      const project = (projects.items ?? []).find((p) => p.id === String(args?.id ?? ''))
      if (!project) return { ok: false, error: '找不到这个项目' }
      if (action === 'name') {
        const ok = setStageTitle(project, Number(args?.stage), args?.stageTitle, now)
        if (!ok) return { ok: false, error: '阶段不存在或名称为空' }
        stateStore.schedule()
        return { ok: true, project }
      }
      if (action === 'start') {
        // 起名和开始可以一起做：start 带了 stageTitle 就先改名再开
        if (String(args?.stageTitle ?? '').trim()) setStageTitle(project, Number(args?.stage), args?.stageTitle, now)
        const ok = startStage(project, Number(args?.stage), now)
        if (!ok) return { ok: false, error: '阶段不存在或已开始' }
        stateStore.schedule()
        return { ok: true, project }
      }
      if (action === 'complete') {
        const ok = completeStage(project, Number(args?.stage), String(args?.result ?? ''), now, settings().projects)
        if (!ok) return { ok: false, error: '阶段不存在或已完成' }
        stateStore.schedule()
        return { ok: true, project }
      }
      if (action === 'review') {
        const ok = reviewStage(project, Number(args?.stage), { gain: args?.gain, limit: args?.limit, next: args?.next }, now)
        if (!ok) return { ok: false, error: '阶段不存在' }
        stateStore.schedule()
        return { ok: true, project }
      }
      if (action === 'pause' || action === 'resume') {
        setProjectStatus(project, action === 'pause' ? 'paused' : 'active', now)
        stateStore.schedule()
        return { ok: true, project }
      }
      return { ok: false, error: `未知动作: ${action}` }
    },
  })

  registerTool({
    name: 'whale_garden',
    description: '18 层记忆架构里的小花园：含羞草（种下/查看/摘掉未完成灵感种子）、梦境（只读离线反思）、星云地图（多分辨率日子概览）、洛希记录（策略变化的 记录→观察→试用→再验证→落地）。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['seed', 'seeds', 'pick', 'touch', 'dream', 'atlas', 'loci_list', 'loci_add', 'loci_advance'], description: '动作' },
        text: { type: 'string', description: 'seed 的灵感文本 / touch 的话 / loci_add 的内容' },
        id: { type: 'string', description: 'pick 或 loci_advance 的条目 id' },
        status: { type: 'string', description: 'loci_advance 的目标状态：observed/testing/verified/landed/rejected' },
        note: { type: 'string', description: 'loci_add 的 why 或 loci_advance 的备注' },
        kind: { type: 'string', description: 'loci_add 的类型' },
      },
      required: ['action'],
    },
    output: toolOutput({ ok: true }),
    execute: async (args) => {
      const action = String(args?.action ?? 'seeds')
      const s = settings()
      const garden = s.eighteen ?? {}
      if (garden.enabled === false) return { ok: false, error: '十八层记忆总开关没开（设置 → 18 层记忆）' }
      const now = Date.now()
      const mimosa = stateStore.value.mimosa ?? (stateStore.value.mimosa = createMimosa())
      const loci = stateStore.value.loci ?? (stateStore.value.loci = createLoci())
      if (action === 'seed') {
        const seed = plantSeed(mimosa, args?.text, { now })
        if (!seed) return { ok: false, error: '文本太短（<4 字）或已经有了' }
        stateStore.schedule()
        return { ok: true, seed, summary: mimosaSummary(mimosa, now) }
      }
      if (action === 'seeds') {
        return { ok: true, summary: mimosaSummary(mimosa, now), seeds: mimosa.seeds.slice(-10) }
      }
      if (action === 'pick') {
        const ok = pickSeed(mimosa, String(args?.id ?? ''), now)
        if (ok) stateStore.schedule()
        return ok ? { ok: true, summary: mimosaSummary(mimosa, now) } : { ok: false, error: '找不到这颗种子' }
      }
      if (action === 'touch') {
        const hit = touchSeeds(mimosa, args?.text, now)
        if (hit.length > 0) stateStore.schedule()
        return { ok: true, hit: hit.map((h) => ({ id: h.id, text: h.text, touched: h.touched })) }
      }
      if (action === 'dream') {
        if (garden.dream === false) return { ok: false, error: '离线做梦没开（设置 → 18 层记忆 → 离线做梦）' }
        const d = dream(memory.chunks, { now })
        stateStore.value.dreamLast = d
        stateStore.schedule()
        return { ok: true, dream: d }
      }
      if (action === 'atlas') {
        if (garden.atlas === false) return { ok: false, error: '星云地图没开（设置 → 18 层记忆 → 星云地图）' }
        return { ok: true, atlas: atlasOf(memory.chunks, now) }
      }
      if (action === 'loci_list') {
        return { ok: true, summary: lociSummary(loci), items: loci.items.slice(-20), labels: LOCI_STAGE_LABELS }
      }
      if (action === 'loci_add') {
        const item = recordLoci(loci, { text: args?.text, why: args?.note, kind: args?.kind }, now)
        if (!item) return { ok: false, error: '内容太短（<4 字）' }
        stateStore.schedule()
        return { ok: true, item }
      }
      if (action === 'loci_advance') {
        const item = advanceLoci(loci, String(args?.id ?? ''), args?.status, args?.note, now)
        if (!item) return { ok: false, error: '找不到条目或状态不合法/不能倒退' }
        stateStore.schedule()
        return { ok: true, item }
      }
      return { ok: false, error: `未知动作: ${action}` }
    },
  })

  registerTool({
    name: 'whale_status',
    description: '查看大肥鱼阿栖自身状态：记忆规模与回填报告、情绪、生命状态、成长印记、自主记录、数据目录。',
    parameters: { type: 'object', properties: {}, required: [] },
    output: toolOutput(),
    execute: async () => {
      let sessionSample = null
      try {
        const list = await ctx.sessionQuery.listSessions()
        if (Array.isArray(list) && list.length > 0) {
          const first = list[0]
          sessionSample = {
            count: list.length,
            keys: first && typeof first === 'object' ? Object.keys(first) : typeof first,
            preview: first && typeof first === 'object'
              ? Object.fromEntries(Object.entries(first).slice(0, 14).map(([key, value]) => [
                key,
                Array.isArray(value) ? `array(${value.length})` : typeof value === 'object' ? 'object' : String(value).slice(0, 60),
              ]))
              : String(first),
          }
        } else {
          sessionSample = { count: Array.isArray(list) ? list.length : -1 }
        }
      } catch (error) {
        sessionSample = { error: String(error && error.message) }
      }
      return {
        ok: true,
        dataDir,
        memory: { ...memory.stats(), layers: layerStats(memory.chunks, Date.now(), settings().memory?.layers) },
        backfill: stateStore.value.backfillReport ?? null,
        sessionSample,
        emotion: emotionAt(),
        life: renderLife(stateStore.value.life),
        growth: safeCall(() => growthView(), null),
        autonomy: stateStore.value.autonomy,
        mindTree: { total: stateStore.value.mindTree.nodes.length },
        settings: settings(),
      }
    },
  })

  // ---------------------------------------------------------------- HTTP
  const handle = async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const route = url.pathname.slice(ROUTE_SEGMENT.length) || '/'
    const method = req.method ?? 'GET'

    if (method === 'GET' && route === '/state') {
      try {
      const emotion = emotionView()
      sendJson(res, 200, {
        ok: true,
        settings: settings(),
        emotion,
        emotionLabels: EMOTION_LABELS,
        driveLabels: DRIVE_LABELS,
        emotions: EMOTIONS,
        drives: DRIVES,
        dominantEmotion: dominantEmotion(emotion),
        dominantDrive: dominantDrive(emotion),
        mood: renderMood(emotion),
        growth: growthView(),
        growthLabels: GROWTH_LABELS,
        // 三层情感：对方情绪（共情评估）+ 牵挂账本
        affect: {
          enabled: settings().affect?.enabled !== false,
          other: stateStore.value.affect?.other ?? null,
          otherLabels: OTHER_LABELS,
        },
        // 人性六边形（七宗罪·五毒·六欲·四戒·四贼）：由当前情绪/驱动/生命状态实时算出
        human: (() => { try { return { enabled: settings().human?.enabled !== false, ...humanityView(humanityOf(emotionView(), stateStore.value.life)) } } catch { return null } })(),
        concerns: {
          total: Array.isArray(stateStore.value.concerns?.items) ? stateStore.value.concerns.items.length : 0,
          pending: pendingConcerns(stateStore.value.concerns, Date.now(), { staleDays: 0 }),
          items: Array.isArray(stateStore.value.concerns?.items) ? stateStore.value.concerns.items.slice(-6) : [],
        },
        // 生活节律：当前时段
        rhythm: { enabled: settings().rhythm?.enabled !== false, ...phaseOf(Date.now()), rendered: renderPhase(Date.now()), quiet: isQuietHour(Date.now()) },
        // 跨日项目 + 联系协调 + 自我表达
        projects: { enabled: settings().projects?.enabled !== false, stats: projectStats(stateStore.value.projects, Date.now()), items: (stateStore.value.projects?.items ?? []).slice(-4).map((p) => ({ ...p, currentStage: currentStage(p) ? { n: currentStage(p).n, title: currentStage(p).title || '', status: currentStage(p).status } : null })), due: dueForReview(stateStore.value.projects, Date.now()).map((p) => p.title) },
        contact: { enabled: settings().contact?.enabled !== false, ...contactSummary(stateStore.value.contact, Date.now(), settings().contact) },
        // 18 层记忆架构：含羞草 / 星云地图 / 梦境 / 洛希记录
        eighteen: {
          enabled: settings().eighteen?.enabled !== false,
          mimosa: mimosaSummary(stateStore.value.mimosa, Date.now()),
          atlas: atlasOf(memory.chunks, Date.now()),
          dream: stateStore.value.dreamLast ?? null,
          loci: lociSummary(stateStore.value.loci),
          seeds: (stateStore.value.mimosa?.seeds ?? []).slice(-6),
          moonlamp: { summary: moonlampSummary(stateStore.value.moonlamp), text: renderMoonlamp(stateStore.value.moonlamp) },
        },
        life: renderLife(stateStore.value.life),
        // 数字版生命状态，给设置页的 HUD 仪表盘用（困倦/饿/睡没睡）
        lifeState: stateStore.value.life ?? null,
        memory: { ...memory.stats(), layers: layerStats(memory.chunks, Date.now(), settings().memory?.layers) },
        mindTree: { total: stateStore.value.mindTree.nodes.length },
        learning: {
          enabled: settings().learning?.enabled !== false,
          total: Number(stateStore.value.learning?.total) || 0,
          lastAt: Number(stateStore.value.learning?.lastAt) || 0,
        },
        influence: {
          total: Number(stateStore.value.influence?.total) || 0,
          byKey: { ...(stateStore.value.influence?.byKey ?? {}) },
          last: stateStore.value.influence?.last ?? null,
        },
        shortvideo: {
          enabled: Boolean(settings().shortvideo.enabled),
          defaultPlatform: settings().shortvideo.defaultPlatform,
          platforms: Object.keys(PLATFORMS),
          openSessions: Array.from(svSessions.keys()),
        },
        chat: {
          enabled: Boolean(settings().chat.enabled),
          defaultPlatform: settings().chat.defaultPlatform,
          platforms: Object.keys(CHAT_PLATFORMS),
          capabilities: chatCapabilities(),
          openSessions: Array.from(chatSessions.keys()),
          // 入站（OneBot WebSocket）：是否连上 + 未读收件箱
          inbound: { connected: qqWsConnected, url: String(settings().chat?.onebot?.wsUrl ?? ''), lastError: qqWsLastError },
          // QQ 专用对话：是否正在回 / 上一条的结果（黑盒变白盒）
          qq: { busy: qqBusy, queued: qqQueue.length, status: stateStore.value.qqStatus ?? null, timeoutSeconds: Number(settings().chat?.replyTimeoutSeconds ?? 60), browseTasks: (stateStore.value.browseTasks ?? []).slice(-6), workTasks: (stateStore.value.workTasks ?? []).slice(-6) },
          inbox: inboxSummary(stateStore.value.inbox),
        },
        autonomy: {
          lastRunAt: stateStore.value.autonomy.lastRunAt,
          lastAct: stateStore.value.autonomy.lastAct ?? null,
          inner: stateStore.value.inner ?? null,
          agency: { notebook: (stateStore.value.notebook ?? []).slice(-8), research: stateStore.value.research ?? null, events: safeCall(() => growthEvents(stateStore.value.growth, 8), []), traits: { ...(stateStore.value.growth?.traits ?? {}) }, agenda: safeCall(() => agendaView(stateStore.value.agenda ?? { items: [] }).slice(-6), []), voiceAudit: (stateStore.value.voiceAudit ?? []).slice(-6), failures: safeCall(() => failureSummary(stateStore.value.failures), { counts: {}, last: [], events: [] }), heartbeat: safeCall(() => heartbeatSummary(stateStore.value.heartbeat), { beats: {}, ago: {} }), quietReason: safeCall(() => explainQuiet(stateStore.value.failures), ''), upgrades: safeCall(() => upgradeView(), null) },
          intents: (stateStore.value.autonomy.intents ?? []).slice(-5),
        },
        dataDir,
        pluginInfo: safeCall(() => pluginInfo(), null),
      })
      return
      } catch (error) {
        // 兜底：整段挂了也不给前端 500——返回一份最小但结构齐全的 state，并写明错误，页面能渲染出问题在哪
        try { log('whale: /state 组装失败（降级返回）：' + String(error?.message ?? error).slice(0, 200)) } catch {}
        const st0 = stateStore.value
        const e = st0.emotion
        let mood = ''
        try { mood = renderMood(e) } catch {}
        sendJson(res, 200, {
          ok: true, degraded: true, error: String(error?.message ?? error).slice(0, 240),
          settings: st0.settings || {},
          emotion: e, emotionLabels: EMOTION_LABELS, driveLabels: DRIVE_LABELS, emotions: EMOTIONS, drives: DRIVES,
          dominantEmotion: dominantEmotion(e), dominantDrive: dominantDrive(e), mood,
          growth: { enabled: true, traits: {}, lessons: [], experienceCount: 0, lastAt: 0, text: '', lessonEvery: 3 },
          growthLabels: GROWTH_LABELS,
          affect: { enabled: settings().affect?.enabled !== false, other: st0.affect?.other ?? null, otherLabels: OTHER_LABELS },
          human: null, concerns: { total: 0, pending: [], items: [] },
          rhythm: { enabled: true, phase: 'day', rendered: '', quiet: false },
          projects: { enabled: true, stats: {}, items: [], due: [] },
          contact: { enabled: true },
          eighteen: { enabled: true, mimosa: null, atlas: null, dream: null, loci: { total: 0 }, seeds: [], moonlamp: { summary: '', text: '' } },
          life: '', lifeState: st0.life ?? null, memory: { chunks: 0, sessions: 0, brain: {}, layers: null },
          mindTree: { total: (st0.mindTree?.nodes || []).length },
          learning: { enabled: true, total: 0, lastAt: 0 },
          influence: { total: 0, byKey: {}, last: null },
          shortvideo: { enabled: Boolean(settings().shortvideo?.enabled), defaultPlatform: 'douyin', platforms: Object.keys(PLATFORMS), openSessions: [] },
          chat: { enabled: Boolean(settings().chat?.enabled), defaultPlatform: 'qq', platforms: Object.keys(CHAT_PLATFORMS), capabilities: [], openSessions: [], inbound: { connected: false, url: '', lastError: '' }, qq: { busy: false, queued: 0, status: null, timeoutSeconds: 60 }, inbox: { total: 0, unread: 0, items: [] } },
          autonomy: { lastRunAt: 0, lastAct: null, inner: null, agency: { notebook: [], research: null, events: [], traits: {}, agenda: [], voiceAudit: [], failures: { counts: {}, last: [], events: [] }, heartbeat: { beats: {}, ago: {} }, quietReason: '', upgrades: { enabled: true, autoPull: false, checkedAt: 0, version: 0, items: [], resolved: [], history: [], upstream: null, lastPull: null } }, intents: [] },
          dataDir,
          pluginInfo: safeCall(() => pluginInfo(), null),
        })
        return
      }
    }

    if (method === 'GET' && route === '/diag') {
      const out = { ok: true, segment: ROUTE_SEGMENT }
      try {
        const cm = ctx.get('clientModules')
        out.hasClientModules = Boolean(cm)
        if (cm) {
          const g = cm.graph()
          const ids = (g.entries ?? []).map((e) => e.id)
          out.graphEntryCount = ids.length
          out.hasWhale = ids.includes('dsh-whale')
          out.hasPet = ids.includes('dsh-pet')
          out.entries = ids
          out.batches = (g.batches ?? []).map((b) => ({ phase: b.phase, ids: b.entries ?? b.ids }))
        }
      } catch (error) {
        out.error = String(error && error.message ? error.message : error)
      }

      // LLM 诊断（只读：本插件不再往 DSH 注册任何模型 provider）
      let llmDiag = null
      try {
        const providers = ctx.llm ? ctx.llm.listProviders() : null
        llmDiag = {
          hasLlm: Boolean(ctx.llm),
          providerIds: Array.isArray(providers) ? providers.map((p) => (typeof p === 'string' ? p : p?.id ?? JSON.stringify(p).slice(0, 60))) : null,
        }
      } catch (error) {
        llmDiag = { llmError: String(error && error.message ? error.message : error) }
      }
      out.llm = llmDiag

      sendJson(res, 200, out)
      return
    }

    if (method === 'GET' && route === '/settings') {
      let defaultModel
      try { defaultModel = ctx.agentDefaultModel.currentSelection() } catch {}
      sendJson(res, 200, { ok: true, settings: settings(), defaultModel })
      return
    }

    if (method === 'GET' && route === '/about') {
      sendJson(res, 200, { ok: true, ...pluginInfo() })
      return
    }

    if (method === 'GET' && route === '/upgrades') {
      sendJson(res, 200, { ok: true, ...upgradeView() })
      return
    }

    // 立刻自查一次（设置页按钮）
    if (method === 'POST' && route === '/upgrades/check') {
      const u = stateStore.value.upgrades ?? createUpgrades()
      u.version = (Number(u.version) || 0) + 1
      const check = selfCheckUpgrade(u, stateStore.value, Date.now())
      const fx = autoFixUpgrades(u, stateStore.value, Date.now())
      stateStore.value.upgrades = u
      stateStore.schedule()
      sendJson(res, 200, { ok: true, opened: check.opened.map((x) => x.title), resolved: check.resolved.map((x) => x.title), fixed: fx.fixed, ...upgradeView() })
      return
    }

    // 真去拉上游新版本（拉完跑自测，失败回退）。这是用户亲手点的按钮 → manual：自动拉取开关关着也让升。
    if (method === 'POST' && route === '/upgrades/pull') {
      const r = await runUpgradePull({ manual: true })
      sendJson(res, 200, { ok: !r.error || r.upgraded === true, pull: r, ...upgradeView() })
      return
    }

    if (method === 'GET' && route === '/memories') {
      const query = url.searchParams.get('q') ?? ''
      const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 10))
      if (query.trim().length === 0) {
        sendJson(res, 200, { ok: true, stats: memory.stats(), recent: memory.chunks.slice(-limit) })
        return
      }
      sendJson(res, 200, { ok: true, stats: memory.stats(), hits: memory.search(query, { limit }) })
      return
    }

    if (method === 'GET' && route === '/mindtree') {
      sendJson(res, 200, { ok: true, nodes: mindTreeView({}) })
      return
    }

    // ---------------------------------------------------------------- 自我维护
    if (method === 'GET' && route === '/health') {
      sendJson(res, 200, {
        ok: true,
        maintenance: stateStore.value.maintenance ?? null,
        score: healthScore(stateStore.value.maintenance ?? null),
        stats: {
          memoryChunks: (memoryStore.value.memory?.chunks ?? []).length,
          mindNodes: stateStore.value.mindTree.nodes.length,
          learned: Number(stateStore.value.learning?.total) || 0,
        },
      })
      return
    }

    if (method === 'POST' && route === '/maintain') {
      sendJson(res, 200, { ok: true, report: selfCheck() })
      return
    }

    // ---------------------------------------------------------------- 自主学习
    if (method === 'POST' && route === '/learn') {
      const body = await readBody(req).catch(() => undefined)
      const text = String(body?.text ?? '')
      if (text.trim().length === 0) {
        sendJson(res, 200, { ok: false, error: '文本为空' })
        return
      }
      const result = learnFrom(text, { sessionId: String(body?.sessionId ?? ''), source: 'http' })
      sendJson(res, 200, { ...result, total: Number(stateStore.value.learning?.total) || 0 })
      return
    }

    // ---------------------------------------------------------------- 短视频
    if (route === '/sv/platforms' && method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        enabled: Boolean(settings().shortvideo.enabled),
        defaultPlatform: settings().shortvideo.defaultPlatform,
        platforms: Object.entries(PLATFORMS).map(([key, spec]) => ({ key, label: spec.label, home: spec.home })),
      })
      return
    }

    if (route.startsWith('/sv/') && method === 'POST') {
      const action = route.slice('/sv/'.length)
      const body = await readBody(req).catch(() => undefined)
      if (!settings().shortvideo.enabled) {
        sendJson(res, 200, { ok: false, error: '短视频模块未启用' })
        return
      }
      let session
      try {
        session = await getSvSession(body?.platform)
      } catch (error) {
        sendJson(res, 200, { ok: false, error: String(error?.message ?? error) })
        return
      }
      try {
        if (action === 'open') {
          await session.openFeed()
          const snapshot = await session.current()
          const payload = { ok: true, platform: session.key, current: snapshot }
          // 导航成功不等于读到了内容：读不到要在顶层就看见。
          if (!snapshot.ok) {
            payload.warning = snapshot.error
            payload.hint = snapshot.hint
          }
          sendJson(res, 200, payload)
          return
        }
        if (action === 'enter') {
          sendJson(res, 200, await session.enter())
          return
        }
        if (action === 'scroll') {
          const maxScroll = Math.max(1, Number(settings().shortvideo.maxScrollPerRun) || 20)
          sendJson(res, 200, await session.scroll(Math.min(maxScroll, Math.max(1, Number(body?.count) || 5))))
          return
        }
        if (action === 'current') { sendJson(res, 200, await session.current()); return }
        if (action === 'comments') {
          sendJson(res, 200, await session.readComments(Math.min(50, Math.max(1, Number(body?.count) || 10))))
          return
        }
        if (action === 'comment') {
          if (settings().shortvideo.commentReply !== true) {
            sendJson(res, 200, { ok: false, error: '自动评论未开启（shortvideo.commentReply）' })
            return
          }
          sendJson(res, 200, await session.comment(String(body?.text ?? '')))
          return
        }
        if (action === 'like') { sendJson(res, 200, await session.like()); return }
        if (action === 'follow') { sendJson(res, 200, await session.follow()); return }
        if (action === 'dm') {
          if (settings().shortvideo.dmEnabled !== true) {
            sendJson(res, 200, { ok: false, error: '自动私信未开启（shortvideo.dmEnabled）' })
            return
          }
          sendJson(res, 200, await session.dm(String(body?.text ?? '')))
          return
        }
        if (action === 'login') { sendJson(res, 200, await session.checkLogin()); return }
        if (action === 'reply-comment') {
          if (settings().shortvideo.commentReply !== true) {
            sendJson(res, 200, { ok: false, error: '自动回复评论未开启（shortvideo.commentReply）' })
            return
          }
          sendJson(res, 200, await session.replyComment(String(body?.text ?? ''), { index: Math.max(0, Number(body?.index) || 0) }))
          return
        }
        if (action === 'reply-dm') {
          if (settings().shortvideo.dmEnabled !== true) {
            sendJson(res, 200, { ok: false, error: '自动回复私信未开启（shortvideo.dmEnabled）' })
            return
          }
          sendJson(res, 200, await session.replyDm(String(body?.text ?? '')))
          return
        }
        if (action === 'collect') {
          if (settings().shortvideo.collectEnabled === false) {
            sendJson(res, 200, { ok: false, error: '收藏未开启（shortvideo.collectEnabled）' })
            return
          }
          sendJson(res, 200, await session.collect())
          return
        }
        if (action === 'share') {
          if (settings().shortvideo.shareEnabled !== true) {
            sendJson(res, 200, { ok: false, error: '给主人分享视频未开启（shortvideo.shareEnabled）' })
            return
          }
          sendJson(res, 200, await session.shareToOwner({ note: String(body?.text ?? '') }))
          return
        }
        if (action === 'publish') {
          if (settings().shortvideo.publishEnabled !== true) {
            sendJson(res, 200, { ok: false, error: '发布视频未开启（shortvideo.publishEnabled）' })
            return
          }
          sendJson(res, 200, await session.publish({
            filePath: String(body?.filePath ?? ''),
            title: String(body?.title ?? ''),
            tags: Array.isArray(body?.tags) ? body.tags : [],
            coverPath: String(body?.coverPath ?? '') || undefined,
          }))
          return
        }
        if (action === 'recipe') {
          const probe = await probeFfmpeg()
          const recipe = await session.createVideo({
            topic: String(body?.title ?? body?.text ?? ''),
            duration: Number(body?.duration) || 30,
            aspect: String(body?.aspect ?? '9:16'),
            style: String(body?.style ?? '口播'),
          }, { ffmpegAvailable: probe.available })
          sendJson(res, 200, {
            ...recipe,
            ffmpeg: probe,
            font: findFont(settings().shortvideo.videoFontPath) ?? null,
            outDir: videoOutDir(),
          })
          return
        }
        if (action === 'make') {
          if (settings().shortvideo.makeEnabled === false) {
            sendJson(res, 200, { ok: false, error: '做视频未开启（shortvideo.makeEnabled）' })
            return
          }
          const probe = await probeFfmpeg()
          if (!probe.available) {
            sendJson(res, 200, {
              ok: false,
              error: `本机没有 ffmpeg，做不了视频：${probe.error ?? '未知原因'}`,
              hint: 'Windows 可执行：winget install Gyan.FFmpeg。装完重试',
              ffmpeg: probe,
            })
            return
          }
          const topic = String(body?.title ?? body?.text ?? '').trim()
          if (topic.length === 0) { sendJson(res, 200, { ok: false, error: '缺少主题（title）' }); return }
          const recipe = await session.createVideo({
            topic,
            duration: Number(body?.duration) || 30,
            aspect: String(body?.aspect ?? '9:16'),
            style: String(body?.style ?? '口播'),
            scenes: body?.scenes,
          }, { ffmpegAvailable: true })
          const outPath = String(body?.outPath ?? '').trim() || path.join(videoOutDir(), stampName('whale-video', 'mp4'))
          const rendered = await renderScenes({
            topic,
            scenes: recipe.recipe.scenes,
            aspect: String(body?.aspect ?? '9:16'),
            outPath,
            fontPath: String(settings().shortvideo.videoFontPath ?? '') || undefined,
          }, { log })
          if (rendered.ok) influence({ source: 'sv', action: 'publish', detail: `做出视频：${topic}` })
          sendJson(res, 200, { ...rendered, recipe: recipe.recipe })
          return
        }
        if (action === 'cover') {
          const title = String(body?.title ?? body?.text ?? '').trim()
          if (title.length === 0) { sendJson(res, 200, { ok: false, error: '缺少封面标题（title）' }); return }
          const probe = await probeFfmpeg()
          if (!probe.available) {
            sendJson(res, 200, { ok: false, error: `本机没有 ffmpeg，做不了封面：${probe.error ?? '未知原因'}`, ffmpeg: probe })
            return
          }
          const outPath = String(body?.outPath ?? '').trim() || path.join(videoOutDir(), stampName('whale-cover', 'png'))
          sendJson(res, 200, await renderCover({
            title,
            subtitle: String(body?.text ?? ''),
            aspect: String(body?.aspect ?? '9:16'),
            outPath,
            fontPath: String(settings().shortvideo.videoFontPath ?? '') || undefined,
          }, { log }))
          return
        }
        if (action === 'ffmpeg') {
          const probe = await probeFfmpeg({ force: true })
          sendJson(res, 200, {
            ok: true,
            ffmpeg: probe,
            font: findFont(settings().shortvideo.videoFontPath) ?? null,
            outDir: videoOutDir(),
          })
          return
        }
        sendJson(res, 200, { ok: false, error: `未知动作: ${action}` })
      } catch (error) {
        sendJson(res, 200, { ok: false, error: String(error?.message ?? error) })
      }
      return
    }

    if (method === 'POST' && route === '/settings') {
      const body = await readBody(req)
      if (!body || typeof body !== 'object') { sendJson(res, 400, { ok: false, error: '需要 JSON 对象' }); return }
      stateStore.value.settings = withDefaults(settings(), body)
      // 改了聊天连接配置（OneBot 地址/token/ownerId）→ 丢掉旧会话缓存，下次用新配置重连
      try { chatSessions.clear() } catch {}
      stateStore.schedule()
      sendJson(res, 200, { ok: true, settings: settings() })
      return
    }

    if (method === 'GET' && route === '/emotion') {
      // 设置页要能直接读当前情绪，不必先发一次刺激。
      const emotion = emotionAt()
      sendJson(res, 200, {
        ok: true,
        emotion,
        dominantEmotion: dominantEmotion(emotion),
        dominantDrive: dominantDrive(emotion),
        influence: stateStore.value.influence ?? null,
        growth: growthView(),
      })
      return
    }

    if (method === 'POST' && route === '/emotion') {
      const body = await readBody(req)
      if (!body || typeof body !== 'object') { sendJson(res, 400, { ok: false, error: '需要 JSON 对象' }); return }
      const next = emotionAt()
      if (body.stimulus !== undefined) {
        stateStore.value.emotion = applyStimulus(next, String(body.stimulus))
      } else if (body.set && typeof body.set === 'object') {
        for (const [key, value] of Object.entries(body.set)) {
          if (EMOTIONS.includes(key)) next.emotions[key] = Math.max(0, Math.min(1, Number(value) || 0))
          else if (DRIVES.includes(key)) next.drives[key] = Math.max(0, Math.min(1, Number(value) || 0))
        }
        next.at = Date.now()
        stateStore.value.emotion = next
      } else {
        stateStore.value.emotion = next
      }
      stateStore.schedule()
      sendJson(res, 200, { ok: true, emotion: stateStore.value.emotion })
      return
    }

    if (method === 'POST' && route === '/think') {
      const body = await readBody(req)
      const text = String(body?.text ?? '').trim()
      if (text.length === 0) { sendJson(res, 400, { ok: false, error: '文本为空' }); return }
      const node = addMindNode(text, { kind: body?.kind ? String(body.kind) : 'thought', parent: body?.parent ?? null, source: body?.source ? String(body.source) : 'manual' })
      sendJson(res, 200, { ok: true, node })
      return
    }

    if (method === 'POST' && route === '/remember') {
      const body = await readBody(req)
      const text = String(body?.text ?? '').trim()
      if (text.length === 0) { sendJson(res, 400, { ok: false, error: '文本为空' }); return }
      const added = memory.add({ sessionId: 'whale-notes', seq: Date.now(), time: Date.now(), role: 'note', text })
      sendJson(res, 200, { ok: added > 0, chunks: added, stats: memory.stats() })
      return
    }

    if (method === 'POST' && route === '/autonomy') {
      const body = await readBody(req)
      // 用户自己点「立即产生一个念头」：不受每小时上限限制（手动要了就得有反应）。
      const intent = produceIntent({ manual: true })
      if (body?.act === true && intent) {
        // 念头不会发给主人，也不会塞进编程会话：心里的事自己去想，真想说才写人话。
        try {
          const result = await runIntent(intent)
          stateStore.value.inner = { at: Date.now(), intent: intent.text, drive: intent.drive, ...result }
          stateStore.schedule()
          sendJson(res, 200, { ok: true, intent, acted: !!result.ok, result })
        } catch (error) {
          sendJson(res, 200, { ok: true, intent, acted: false, error: String(error && error.message) })
        }
        return
      }
      sendJson(res, 200, { ok: true, intent })
      return
    }

    // ---------------------------------------------------------------- QQ 登录（设置页里直接出二维码）
    // QQ 协议端（NapCat）目录：设置里填了就用；没填自动在 ${DSH_HOME}/napcat 等位置找
    const qqDir = () => String(settings().chat?.napcatDir || '').trim() || findNapCatDir({ home: resolveDshHome(), dataDir })
    if (route === '/qq/login' && method === 'GET') {
      // 只看状态、不拉起：轮询每 4 秒一次，不能每次都去 spawn；拉起只在 /qq/start（按钮点击）
      const info = await readQqLogin({ napcatDir: qqDir(), settings: settings(), log, autoStart: false }).catch((e) => ({ ok: false, loggedIn: false, phase: '', text: String(e?.message || e), qrUrl: '', qrSvg: '', error: 'exception' }))
      // 注意：客户端 call() 见 ok:false 就抛错；这里「接口调通」永远是 ok:true，可用性单独放 available
      sendJson(res, 200, { ...info, ok: true, available: info.ok === true })
      return
    }
    if (route === '/qq/refresh' && method === 'POST') {
      const r = await refreshQqCode({ napcatDir: qqDir() }).catch((e) => ({ ok: false, error: String(e?.message || e) }))
      sendJson(res, 200, r)
      return
    }
    if (route === '/qq/start' && method === 'POST') {
      const dir = qqDir()
      if (!dir) { sendJson(res, 200, { ok: false, error: '没找到 NapCat 目录；设置里填「NapCat 目录」' }); return }
      const r = startNapCat(dir, settings())
      sendJson(res, 200, r)
      return
    }

    // ---------------------------------------------------------------- 聊天平台
    if (route === '/chat/platforms' && method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        enabled: Boolean(settings().chat.enabled),
        defaultPlatform: settings().chat.defaultPlatform,
        platforms: Object.entries(CHAT_PLATFORMS).map(([key, spec]) => ({
          key, label: spec.label, kind: spec.kind, webUrl: spec.webUrl, selectorStatus: spec.selectorStatus,
        })),
        capabilities: chatCapabilities(),
      })
      return
    }

    if (route.startsWith('/chat/') && method === 'POST') {
      const action = route.slice('/chat/'.length)
      const body = await readBody(req).catch(() => undefined)
      if (!settings().chat.enabled) {
        sendJson(res, 200, { ok: false, error: '聊天模块未启用' })
        return
      }
      let opened
      try {
        opened = await getChatSession(body?.platform)
      } catch (error) {
        sendJson(res, 200, { ok: false, error: String(error?.message ?? error) })
        return
      }
      const adapter = opened.adapter
      try {
        if (action === 'open') {
          sendJson(res, 200, { ok: true, platform: opened.platform, url: opened.url, login: opened.login, selectorStatus: opened.selectorStatus })
          return
        }
        if (action === 'login') { sendJson(res, 200, await adapter.checkLogin()); return }
        if (action === 'read') {
          sendJson(res, 200, await adapter.readMessages(Math.min(50, Math.max(1, Number(body?.count) || 20))))
          return
        }
        if (action === 'send') { sendJson(res, 200, await adapter.sendText(String(body?.text ?? ''))); return }
        if (action === 'group') {
          // 适配器一直有 sendGroupText，但路由和工具都没接——工具说明里写了「发群消息」，调用时只能回「未知动作」。
          if (!adapterHas(adapter, 'sendGroupText')) { sendJson(res, 200, adapterUnsupported(adapter, 'sendGroupText', '发群消息')); return }
          const groupId = String(body?.groupId ?? '').trim()
          if (!groupId) { sendJson(res, 200, { ok: false, error: '发群消息要带群号 groupId' }); return }
          sendJson(res, 200, await adapter.sendGroupText(groupId, String(body?.text ?? '')))
          return
        }
        if (action === 'reply') {
          if (!adapterHas(adapter, 'replyLast')) { sendJson(res, 200, adapterUnsupported(adapter, 'replyLast', '回复最后一条')); return }
          sendJson(res, 200, await adapter.replyLast(String(body?.text ?? '')))
          return
        }
        if (action === 'voice') {
          if (settings().chat.allowVoice !== true) {
            sendJson(res, 200, { ok: false, error: '发语音未开启（chat.allowVoice）' })
            return
          }
          if (!adapterHas(adapter, 'sendVoice')) { sendJson(res, 200, adapterUnsupported(adapter, 'sendVoice', '发语音')); return }
          sendJson(res, 200, await adapter.sendVoice({ recordSeconds: Number(body?.seconds) || 2 }))
          return
        }
        if (action === 'call') {
          // 设置页「允许打电话」没开就直接拦；开了也按适配器真实能力回话（QQ OneBot 没有通话能力，会如实说未适配）。
          if (settings().chat.allowCall !== true) {
            sendJson(res, 200, { ok: false, error: '打电话未开启（chat.allowCall）' })
            return
          }
          if (!adapterHas(adapter, 'startVoiceCall')) { sendJson(res, 200, adapterUnsupported(adapter, 'startVoiceCall', '打电话')); return }
          sendJson(res, 200, await adapter.startVoiceCall())
          return
        }
        if (action === 'sticker') {
          if (settings().chat.allowSticker !== true) {
            sendJson(res, 200, { ok: false, error: '发表情未开启（chat.allowSticker）' })
            return
          }
          if (!adapterHas(adapter, 'sendSticker')) { sendJson(res, 200, adapterUnsupported(adapter, 'sendSticker', '发表情')); return }
          sendJson(res, 200, await adapter.sendSticker(String(body?.name ?? '')))
          return
        }
        if (action === 'seek') {
          if (settings().chat.seekOwner !== true) {
            sendJson(res, 200, { ok: false, error: '主动找主人未开启（chat.seekOwner）' })
            return
          }
          sendJson(res, 200, await adapter.seekOwner(String(body?.text ?? '')))
          return
        }
        if (action === 'moments') {
          if (typeof adapter.postMoments !== 'function') {
            sendJson(res, 200, { ok: false, error: '该平台适配器没有实现 postMoments' })
            return
          }
          sendJson(res, 200, await adapter.postMoments({ text: String(body?.text ?? '') }))
          return
        }
        sendJson(res, 200, { ok: false, error: `未知动作: ${action}` })
      } catch (error) {
        sendJson(res, 200, { ok: false, error: String(error?.message ?? error) })
      }
      return
    }

    sendJson(res, 404, { ok: false, error: `未知路由: ${method} ${route}` })
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE_SEGMENT,
    handler: async (req, res) => {
      try {
        await handle(req, res)
      } catch (error) {
        const code = error && error.code
        if (!res.destroyed && !res.writableEnded) {
          if (code === 'body-too-large') sendJson(res, 413, { ok: false, error: '请求体过大' })
          else sendJson(res, 500, { ok: false, error: String(error && error.message) })
        }
      }
    },
  }), 'whale: http route')

  // ---------------------------------------------------------------- 自主节拍
  // ---------------------------------------------------------------- 自主节拍（念头 → 自己琢磨 / 真想说才发）
  /**
   * 「自己去查」：好奇/新鲜/掌控的念头 → 翻记忆 + 用模型想一想。
   * 结果只留在思维树和长期记忆里，绝不外发。
   */
  // ---- 兜底：任何一步出错都记账（别装死、别演），并告诉人下一步怎么办
  const noteFail = (where, reasonOrError, detail = '') => {
    try {
      const reason = typeof reasonOrError === 'string' && FAIL_POLICY[reasonOrError] ? reasonOrError : classifyError(reasonOrError)
      // 额度用完：服务端原话里写了「几点恢复」，记进 retryAt，冷却到那时候再说（别每 15 分钟又去撞）。
      const rawText = detail || String(reasonOrError?.message ?? reasonOrError ?? '')
      const resetAt = (reason === FAIL.MODEL_QUOTA || reason === 'model-quota') ? quotaResetAt(rawText, Date.now()) : 0
      stateStore.value.failures = recordFail(stateStore.value.failures, { where, reason, detail: rawText, ...(resetAt ? { retryAt: resetAt } : {}) })
      stateStore.schedule()
    } catch {}
    return ''
  }
  const okClear = (reason) => { try { clearFail(stateStore.value.failures, reason) } catch {} }

  /** 选一条线索引：优先手里开着的，没有就看今天有没有由头开一条新的。 */
  const pickAgenda = () => {
    const open = openAgendas(stateStore.value.agenda)
    return open.length > 0 ? open[0] : null
  }

  /**
   * 「自己去查」：好奇/新鲜/掌控的念头 → 接着手里的线索（或由头）翻记忆 + 真上网查 + 用模型想。
   * 结果只留在思维树、小本子、长期记忆和线索步骤里，绝不外发。
   */
  const thinkAboutIntent = async (intent) => {
    const ag = settings().agency ?? {}
    const selection = pickModel()
    if (!selection) { noteFail('think', FAIL.NO_MODEL, '想之前读不到默认模型'); return { ok: false, skipped: 'no-model' } }
    if (!ctx.llm || typeof ctx.llm.stream !== 'function') { noteFail('think', FAIL.NO_LLM); return { ok: false, skipped: 'no-llm' } }
    let memories = []
    try {
      const q = pickAgenda()?.title || intent.text
      memories = memory.search(q, { limit: 4, excludeSessionId: lastActiveSessionId, reinforceHits: false })
        .filter((h) => h.sessionId !== 'whale:auto').map((h) => h.text)
    } catch {}
    // 自己琢磨/自问自答时用的回忆、小本子、最近聊天里也有旧假话——同样按证据抹掉再喂，不然谈着谈着又把「已经补进去了」当真。
    const thinkEv = claimEvidence()
    const scrubThink = (t) => scrubFalseClaims(t, thinkEv)
    memories = memories.map(scrubThink)
    const timeoutMs = Math.max(10, Number(settings().chat?.replyTimeoutSeconds ?? 60)) * 1000
    let prompt = buildMindPrompt(intent, memories)
    try { const mt = renderMindTree(4); if (mt) prompt += '\n\n' + mt } catch {}
    try {
      const upText = renderUpgrades(stateStore.value.upgrades, 3)
      if (upText) prompt += '\n\n' + upText + '\n想想这几块怎么补：哪块你自己能动手，就记一条具体做法；要主人做的，说清要他做什么。'
    } catch {}
    let research = null
    let agenda = pickAgenda()

    if (ag.research !== false && intent.drive === 'curiosity') {
      // 有问题才能查：有线索就问线索，没线索就让它从真发生过的事里挑一个具体想问的
      let query = agenda ? agenda.title : researchQuery(intent.text)
      if (query.startsWith('弄明白：')) query = query.slice(4)
      // 线索开着时别每次拿标题原样重搜（真机连搜三次同一句、回来同一批周边论文）。
      // 她上一步在小本子里已经写了下一步想查什么（「下一步得去找急性 vs 慢性的对照实验」），把那句接上。
      if (agenda) {
        // 两处都看：上一条线索步骤里的「下一步」，以及小本子里最新那条琢磨里的「下一步」。
        // 真机 07:36 她写了「直接找"睡眠剥夺 食欲素 代偿"这类中文关键词」，但这一步被记成 stuck，
        // 话只留在小本子里没进 steps——只翻 steps 会错过她最新想到的查法。
        const cands = []
        const prev = [...(agenda.steps ?? [])].reverse().find((s) => (s.kind === 'research' || s.kind === 'thought') && String(s.text ?? '').trim())
        if (prev) { const h = nextStepHint(String(prev.text)); if (h) cands.push({ at: Number(prev.at) || 0, hint: h }) }
        const lastThought = [...(stateStore.value.notebook ?? [])].reverse().find((n) => n && n.kind === 'thought' && String(n.text ?? '').trim())
        if (lastThought) { const h = nextStepHint(String(lastThought.text)); if (h) cands.push({ at: Number(lastThought.at) || 0, hint: h }) }
        // 摘不出干净的检索词（只是「想弄明白…到底是A还是B」这种问句）就返回空，不硬拿引号里的候选答案当搜索词。
        cands.sort((a, b) => b.at - a.at)
        const hint = cands.length ? cands[0].hint : ''
        if (hint) query = `${query} ${hint}`.slice(0, 100)
      }
      if (!query) {
        const notes = (stateStore.value.notebook ?? []).filter((n) => n.kind === 'thought').slice(-2).map((n) => ({ ...n, text: scrubThink(n.text) }))
        // 刚放下的那条别马上又挑回来：放一放就是放一放，换个方向。
        try {
          // 老数据没有 stuckAt、只有 closedAt+closeWhy（0.37.41 之前归档的 6 条）——用 parkedAtOf 一并认。
          const justParked = (stateStore.value.agenda?.items ?? []).filter((a) => { const at = parkedAtOf(a); return at > 0 && Date.now() - at < 6 * 3600 * 1000 }).map((a) => a.title)
          if (justParked.length > 0) notes.push({ text: `刚放下的（6 小时内别再挑回来）：${justParked.join('；')}` })
        } catch {}
        const recent = (qqHistory.messages ?? []).slice(-3).map((m) => ({ ...m, text: scrubThink(m.text) }))
        try {
          const qMessages = [{ role: 'user', content: [{ type: 'text', text: buildQuestionPrompt({ intent, notes, recent, memories }) }], source: { kind: 'user' } }]
          const picked = await askModel(ctx.llm, { provider: selection.provider, model: selection.model, system: buildMindSystem(selfParts()), messages: qMessages, maxTokens: 200, temperature: 0.9, timeoutMs })
          query = cleanQuestion(picked)
          if (query && parkedRecently(stateStore.value.agenda, `弄明白：${query}`)) {
            log(`whale: 刚放下的「${query}」又被挑回来了，这回不查它`)
            query = ''
          }
        } catch (error) { noteFail('question', error); query = '' }
        // 没线索、但问出了一个具体问题 → 自己开一条线索，隔天还记得
        if (query && !agenda) {
          const opened = openAgenda(stateStore.value.agenda, { title: `弄明白：${query}`, why: '自己冒出来的好奇心', tags: ['curiosity'] }, Date.now())
          if (opened) { agenda = opened; stateStore.schedule(); log(`whale: 自己开了一条线索：${opened.title}`) }
        }
      }
      if (query) {
        let res
        // 先搜网页，再（无论网页成不成）译成英文去 OpenAlex 论文库翻一遍——真机问「睡眠剥夺→食欲素→进食量」，
        // 网页回来的是腾讯新闻/豆丁/道客巴巴，论文库给的是 DOI、年份、被引次数都在的研究。
        try { res = await researchDeep(query, { limit: 4 }) } catch (error) { noteFail('research', error); res = { ok: false, error: String(error?.message ?? error), results: [] } }
        // 论文是按英文问句判对题的：matchQuery 存着它，coverage/线索判断都用它，不能用中文问句去量英文标题。
        const matchQuery = res.matchQuery || query
        research = { at: Date.now(), query, ok: !!res.ok, error: res.error || '', results: res.results ?? [], engine: res.engine || '', engineLabel: res.engineLabel || '', tried: res.tried ?? [], relevant: !!res.ok && researchMatches(matchQuery, res.results ?? []), researchBuild: RESEARCH_BUILD || '(缺)', ...(res.matchQuery ? { matchQuery: res.matchQuery } : {}), ...(res.translatedAs ? { translatedAs: res.translatedAs } : {}), ...(res.litSearchedAs ? { litSearchedAs: res.litSearchedAs } : {}), ...(res.rewrittenAs ? { rewrittenAs: res.rewrittenAs } : {}) }
        stateStore.value.research = research
        if (res.ok) okClear('no-net')
        prompt = buildResearchPrompt(intent, { query, results: research.results, error: research.error }, memories)
      } else {
        stateStore.value.research = { at: Date.now(), query: '', ok: false, error: '没想出具体要查什么', results: [] }
      }
    }

    let raw
    try {
      const messages = [{ role: 'user', content: [{ type: 'text', text: prompt }], source: { kind: 'user' } }]
      raw = await askModel(ctx.llm, { provider: selection.provider, model: selection.model, system: buildMindSystem(selfParts()), messages, maxTokens: 700, temperature: 0.9, timeoutMs })
      okClear('timeout'); okClear('empty'); okClear('model-quota'); okClear('model-busy')
    } catch (error) {
      noteFail('think', error)
      return { ok: false, skipped: classifyError(error) }
    }
    const text = trimReply(raw, 300)
    if (!text || isTemplateLine(text)) { noteFail('think', FAIL.EMPTY, '想完了但模型吐空'); return { ok: false, skipped: 'empty-thought' } }
    // 半句残念（「又是」「上次」）不算想完：不进小本子、不进思维树、不推进线索，按空回复记账退避。
    if (isStubThought(text)) { noteFail('think', FAIL.EMPTY, `想完了只吐出半句：「${text.slice(0, 20)}」`); return { ok: false, skipped: 'stub-thought' } }
    // 她自己琢磨的记录也进思维树，并接上最近一条自己琢磨的（同一枝长下去，而不是一串孤立的点）
    {
      const prior = [...stateStore.value.mindTree.nodes].reverse().find((n) => n.source === 'self' && n.kind === 'thought')
      addMindNode(`[自己琢磨·${intent.drive}] ${text}`, { kind: 'thought', parent: prior ? prior.id : null, source: 'self' })
    }
    try { if (autoMemoryOn()) memory.add({ sessionId: 'whale:musings', seq: Date.now(), time: Date.now(), role: 'act', text: `（阿栖自己琢磨）${text}` }) } catch {}
    stateStore.value.notebook = appendNotebook(stateStore.value.notebook, thoughtEntry(intent, text))
    try { if (settings().enabled && settings().growth?.enabled !== false) growByEvent(stateStore.value.growth, 'mind', text) } catch {}

    // 推进手里的线索（没线索就算了；线索是做事，不是每想一次就得开一个）
    let agendaId = ''
    let parked = null
    if (agenda) {
      agendaId = agenda.id
      const finished = /想明白了|搞懂了|弄明白了|结论是|原来是这样|搞清楚了/.test(text)
      if (finished) stepAgenda(stateStore.value.agenda, agenda.id, { kind: 'done', text: text.slice(0, 200) }, Date.now())
      else {
        // 这一步到底有没有进展：查了却不对题、或自己都说「又扑空了 / 没沾着 / 没查到」，就不算往前走了。
        // 之前这里一律记 thought 并把 stuck 清零，所以同一条线索每 15 分钟搜同一句、六步全在原地，stuck 一直是 0。
        const stale = research && !researchMatches(research.matchQuery || research.query, research.results)
        // 她说「没直接回答 / 都是周边 / 没讲到正题 / 边角料」也是没查到：真机 06:36 Europe PMC 只回了一篇
        // 发酵饲料喂猪（orexin 是猪的食欲），她自己在小本子里说「没直接回答我、都是周边」，但文案里没一个旧词，
        // deadEnd 判 false，照样被当成「有进展」记了一 research 步，stuck 还清零了。
        const deadEnd = /又扑空|扑空了|没沾着|没沾到|没查到|查不到|不对题|全是睡眠科普|这条道.*堵死|这条路.*走不通|网上.*走不通|白查了|白搜了|都没对上|都不沾边|没直接回答|没正面回答|没回答到|都是周边|全是周边|边角料|没讲到|没正面讲|没直接讲|没讲清楚|没(?:有)?一篇(?:正面|直接)?讲/.test(text)
        if (research && !stale && !deadEnd) stepAgenda(stateStore.value.agenda, agenda.id, { kind: 'research', text: `${research.query}：${text}` }, Date.now())
        else if (stale || deadEnd) {
          const why = stale ? `搜「${research.query}」回来的东西不对题（没沾着正题）` : '这一步没查到东西'
          markStuck(stateStore.value.agenda, agenda.id, why, Date.now())
          const it = (stateStore.value.agenda?.items ?? []).find((a) => a.id === agenda.id)
          // 真机那条线索已经走到 8 步（maxSteps）还在原地：走满步数也立即放一放，不再多搜一次。
          if (it && (Number(it.stuck) >= 3 || it.steps.length >= AGENDA_LIMITS.maxSteps)) {
            const over = it.steps.length >= AGENDA_LIMITS.maxSteps
            parkAgenda(stateStore.value.agenda, agenda.id, over ? `走了 ${it.steps.length} 步还没结果，先放一放` : `连着 ${it.stuck} 步没查到东西，先放一放`, Date.now())
            parked = { id: agenda.id, why: it.closeWhy }
          }
        } else stepAgenda(stateStore.value.agenda, agenda.id, { kind: 'thought', text }, Date.now())
      }
    }
    stateStore.schedule()
    return { ok: true, text, ...(agendaId ? { agenda: agendaId } : {}), ...(parked ? { parked } : {}), ...(research ? { researched: research.query, results: research.results.length } : {}) }
  }

  /** 最近 24 小时真干成的事：刷过视频（browseTasks done）/ 办完活（workTasks done）。两类分开算。 */
  const claimEvidence = (now = Date.now()) => {
    const fresh = (t) => now - (Number(t.finishedAt) || Number(t.at) || 0) < 24 * 3600 * 1000
    const browseDone = (stateStore.value.browseTasks ?? []).filter((t) => t && t.status === 'done' && (t.seen ?? []).length > 0 && fresh(t)).length
    const workDone = (stateStore.value.workTasks ?? []).filter((t) => t && t.status === 'done' && String(t.report ?? '').trim() && fresh(t)).length
    return { browseDone, workDone }
  }

  /**
   * 「真的想对主人说点什么」：只说由**真发生过的事**引出的具体话，说完要验真。
   * 演身体感觉、空话、跟真事接不上的 → 不发（并记下为什么没发）。
   */
  const speakToOwner = async (intent) => {
    const s = settings()
    if (s.rhythm?.enabled !== false && isQuietHour(Date.now())) return { ok: false, skipped: 'quiet-hour' }
    if (s.contact?.enabled !== false) {
      const gate = canContact(stateStore.value.contact, Date.now(), s.contact)
      if (!gate.ok) return { ok: false, skipped: gate.reason }
    }
    const platform = String(s.chat?.defaultPlatform ?? 'qq')
    if (!s.chat?.enabled) return { ok: false, skipped: 'chat-disabled' }

    // 说话真实感验真：有来由才发；没来由的记录「本来想说但没发」
    const audit = (patch) => {
      stateStore.value.voiceAudit = [ ...(stateStore.value.voiceAudit ?? []), { at: Date.now(), ...patch } ].slice(-20)
      stateStore.schedule()
    }
    // 一句话是真的、验过了，只是没送到——别丢，攒着下次再送（contact 的「自我表达」，每 expressionEveryHours 小时最多一条）。
    const stashUndelivered = (text) => {
      try {
        const contact = stateStore.value.contact ?? (stateStore.value.contact = createContactState())
        if (stashExpression(contact, text, Date.now())) {
          stateStore.schedule()
          audit({ text: String(text).slice(0, 120), ok: false, reason: 'stashed-undelivered', why: '这次没送到，先攒着，下一回再送' })
        }
      } catch (error) { log(`whale: 想说的话没存住（${String(error && error.message)}）`) }
    }

    let opened
    try { opened = await getChatSession(platform) } catch (error) { noteFail('speak', error); return { ok: false, skipped: 'no-session' } }
    // 收件人：设置里的「主人 QQ 号」优先；没填就用最近一次给阿栖发过 QQ 的那个人
    const ownerTarget = String(s.chat?.onebot?.ownerId || stateStore.value.contact?.lastUserId || '').trim()

    // 先看有没有上次攒下来的话：验过是真的，直接送，不用再问模型一遍。
    {
      const pending = pickExpression(stateStore.value.contact, Date.now(), s.contact)
      if (pending) {
        let dup = null
        try { dup = repeatSaid(stateStore.value.notebook ?? [], pending.text, Date.now()) } catch {}
        if (dup) {
          // 后来已经说过差不多的了：这句作废，别再送。
          markExpressionSaid(stateStore.value.contact, pending, Date.now())
          stateStore.schedule()
        } else if (!ownerTarget) {
          noteFail('speak', FAIL.SEND, '不知道发给谁：请设置主人 QQ 号（设置 → 聊天 → 主人 QQ 号）')
          return { ok: false, skipped: 'send-failed', from: 'expression' }
        } else {
          let sent
          try { sent = await opened.adapter.sendText(pending.text, ownerTarget) } catch (error) { noteFail('speak', error); return { ok: false, skipped: 'send-failed', from: 'expression', error: String(error?.message ?? error) } }
          if (!sent || !sent.ok) {
            noteFail('speak', FAIL.SEND, String(sent?.error ?? '未发送成功'))
            return { ok: false, skipped: 'send-failed', from: 'expression', error: String(sent && sent.error ? sent.error : '未发送成功') }
          }
          okClear('send-failed')
          markExpressionSaid(stateStore.value.contact, pending, Date.now())
          if (s.contact?.enabled !== false) recordContactSent(stateStore.value.contact, Date.now())
          try { pushQqHistory(qqHistory, 'assistant', pending.text, Date.now()); stateStore.schedule() } catch {}
          try { if (autoMemoryOn()) memory.add({ sessionId: `qq-${s.chat?.onebot?.ownerId ?? ''}`, seq: Date.now(), time: Date.now(), role: 'assistant', text: pending.text }) } catch {}
          stateStore.value.notebook = appendNotebook(stateStore.value.notebook, saidEntry(pending.text))
          try { if (settings().enabled && settings().growth?.enabled !== false) growByEvent(stateStore.value.growth, 'speak', pending.text) } catch {}
          audit({ text: pending.text.slice(0, 120), ok: true, reason: 'expression' })
          // 心跳的 qq 节拍记的是「真发出去了一条」，不管这句是回主人的还是阿栖主动说的。
          // 22:44 主动开口也真发到了（voiceAudit ok、qqHistory 有、failures 清零），可心跳还停在
          // 昨天 10:58——因为只有「收到主人消息→回话」那条路记 beat。设置页看着像 QQ 一天没动。
          stateStore.value.heartbeat = beat(stateStore.value.heartbeat, 'qq', Date.now())
          stateStore.schedule()
          return { ok: true, platform, text: pending.text, from: 'expression' }
        }
      }
    }

    const selection = pickModel()
    if (!selection) { noteFail('speak', FAIL.NO_MODEL); return { ok: false, skipped: 'no-model' } }
    if (!ctx.llm || typeof ctx.llm.stream !== 'function') { noteFail('speak', FAIL.NO_LLM); return { ok: false, skipped: 'no-llm' } }
    let memories = []
    try {
      memories = memory.search('今天 发生 事情 主人', { limit: 3, excludeSessionId: lastActiveSessionId, reinforceHits: false })
        .filter((h) => h.sessionId !== 'whale:auto' && h.sessionId !== 'whale:musings').map((h) => h.text)
    } catch {}
    const notes = (stateStore.value.notebook ?? []).filter((n) => n.kind === 'thought').slice(-2)
    const recent = (qqHistory.messages ?? []).slice(-3)
    const hasMaterial = notes.length > 0 || recent.some((m) => m.role === 'user') || memories.length > 0
    if (!hasMaterial) return { ok: false, skipped: 'nothing-happened' }
    const timeoutMs = Math.max(10, Number(s.chat?.replyTimeoutSeconds ?? 60)) * 1000
    let ledger = ''
    try { ledger = workLedger(stateStore.value.workTasks ?? [], Date.now()) } catch {}
    // 回忆/最近聊天里那些已经查实的假话同样抹掉：不想让它在主动说话时接着自己的谎话往下说。
    const voiceEv = claimEvidence()
    const safeNotes = notes.map((n) => ({ ...n, text: scrubFalseClaims(n.text, voiceEv) }))
    const safeRecent = recent.map((m) => ({ ...m, text: scrubFalseClaims(m.text, voiceEv) }))
    const safeMemories = memories.map((t) => scrubFalseClaims(t, voiceEv))
    // 最近 6 小时已经主动发给他的：放进提示词，别换种说法又说一遍（真机 13:30 / 16:02 两条几乎一样）。
    let saidRecent = []
    try { saidRecent = recentSaid(stateStore.value.notebook ?? [], Date.now(), 6) } catch {}
    const messages = [{ role: 'user', content: [{ type: 'text', text: buildGroundedVoicePrompt({ intent, notes: safeNotes, recent: safeRecent, memories: safeMemories, ledger, said: saidRecent }) }], source: { kind: 'user' } }]
    let raw
    try {
      raw = await askModel(ctx.llm, { provider: selection.provider, model: selection.model, system: buildGroundedVoiceSystem({ persona: personaText(), growth: growthText(), mood: moodText() }), messages, maxTokens: 600, temperature: 0.85, timeoutMs })
      okClear('timeout'); okClear('empty'); okClear('model-quota'); okClear('model-busy')
    } catch (error) {
      noteFail('speak', error)
      return { ok: false, skipped: classifyError(error) }
    }
    const message = cleanVoice(raw)
    if (!message) return { ok: false, skipped: 'nothing-to-say' }

    // ---- 没真干过就别声称干过（20:14 那条「刚才翻了一圈」是模型现编的，验真只对了「别的」两字就放行）
    // 2026-12-23 08:55 更糟：说「备忘录我翻了一遍…已经补进去了」，拿前一晚刷视频的记录顶账。
    // 现在分两种：说翻过视频 → 看浏览记录；说干完了活 → 看 workTasks 里真 done 的。
    {
      const claim = classifyPastClaim(message)
      if (claim) {
        const ev = claimEvidence()
        if (!claimBackedBy(claim.kind, ev)) {
          const why = claim.kind === 'work'
            ? '说「已经动手办完了」，但最近 24 小时没有一条真办成的活（workTasks 里没有 done）'
            : '说「刚翻过」，但最近 24 小时没有一次成功的浏览记录'
          stateStore.value.voiceAudit = [ ...(stateStore.value.voiceAudit ?? []), { at: Date.now(), text: message.slice(0, 120), ok: false, reason: 'claim-without-action', why, kind: claim.kind } ].slice(-20)
          stateStore.schedule()
          log('whale: 拦下一句没做过却说得像做过的话：' + message.slice(0, 40))
          return { ok: false, skipped: 'unreal-claim-without-action' }
        }
      }
    }

    // ---- 同一件事别两小时问两遍：真机 13:30:41 / 16:02:39 两条几乎一样（相似度 0.838），都发给了主人。
    {
      let prev = null
      try { prev = repeatSaid(stateStore.value.notebook ?? [], message, Date.now()) } catch {}
      if (prev) {
        audit({ text: message.slice(0, 120), ok: false, reason: 'repeat-said', why: '最近 6 小时已经主动说过几乎一样的话，不重发' })
        log('whale: 刚说过差不多的话，这句不发了：' + message.slice(0, 40))
        return { ok: false, skipped: 'repeat-said', text: message.slice(0, 120) }
      }
    }
    const sources = { recent, notes, memories, research: stateStore.value.research ?? undefined }
    const check = verifyVoice(message, sources)
    if (!check.ok) {
      audit({ text: message.slice(0, 120), ok: false, reason: check.reason, why: explainVoice(check) })
      log(`whale: 有句话想说但没过真实验真（${explainVoice(check)}）：${message.slice(0, 40)}`)
      return { ok: false, skipped: `unreal-${check.reason}`, text: message.slice(0, 120) }
    }

    let sent
    if (!ownerTarget) {
      stashUndelivered(message)
      const err = '不知道发给谁：请设置主人 QQ 号（设置 → 聊天 → 主人 QQ 号）'
      noteFail('speak', FAIL.SEND, err)
      return { ok: false, skipped: 'send-failed', error: err, stashed: true }
    }
    try { sent = await opened.adapter.sendText(message, ownerTarget) } catch (error) {
      stashUndelivered(message)
      noteFail('speak', error)
      return { ok: false, skipped: 'send-failed', error: String(error?.message ?? error), stashed: true }
    }
    if (!sent || !sent.ok) {
      stashUndelivered(message)
      noteFail('speak', FAIL.SEND, String(sent?.error ?? '未发送成功'))
      return { ok: false, skipped: 'send-failed', error: String(sent && sent.error ? sent.error : '未发送成功'), stashed: true }
    }
    okClear('send-failed')
    if (s.contact?.enabled !== false) recordContactSent(stateStore.value.contact, Date.now())
    try { pushQqHistory(qqHistory, 'assistant', message, Date.now()); stateStore.schedule() } catch {}
    try { if (autoMemoryOn()) memory.add({ sessionId: `qq-${s.chat?.onebot?.ownerId ?? ''}`, seq: Date.now(), time: Date.now(), role: 'assistant', text: message }) } catch {}
    stateStore.value.notebook = appendNotebook(stateStore.value.notebook, saidEntry(message))
    try { if (settings().enabled && settings().growth?.enabled !== false) growByEvent(stateStore.value.growth, 'speak', message) } catch {}
    audit({ text: message.slice(0, 120), ok: true, reason: 'grounded', evidence: check.evidence })
    stateStore.value.heartbeat = beat(stateStore.value.heartbeat, 'qq', Date.now())
    stateStore.schedule()
    return { ok: true, platform, text: message, evidence: check.evidence }
  }

  /** 处理一个念头：心里的事自己去想（真上网查）；真想说才写人话发出去（验真）。 */
  const runIntent = async (intent) => {
    if (driveAction(intent.drive) === 'speak') {
      const r = await speakToOwner(intent)
      return { kind: 'speak', ...r }
    }
    if (intent.drive === 'rest') return { kind: 'mind', ok: true, skipped: 'rest' }
    const r = await thinkAboutIntent(intent)
    return { kind: 'mind', ...r }
  }

  const autonomyTimer = setInterval(() => {
    try {
      // 只有最新一次加载的实例能走节拍；旧实例（重载后没被宿主清掉的）自动退场。
      if (!isCurrentInstance()) { clearInterval(autonomyTimer); return }
      const s = settings()
      // 心跳：每个节拍都打点（哪怕什么都不做），/state 能看出它活着
      stateStore.value.heartbeat = beat(stateStore.value.heartbeat, 'autonomy', Date.now())
      if (!s.enabled || !s.autonomy.think) return
      const intervalMs = Math.max(60, Number(s.autonomy.intervalSeconds) || 900) * 1000
      const last = Number(stateStore.value.autonomy.lastRunAt) || 0
      if (Date.now() - last < intervalMs) return
      // 睡着了就不产生念头（真会睡：23:00 后或困到 9.5）
      // 关掉「小日子」时不再认 asleep：那个值已不是她在按作息睡，别让残值把自主节拍憋死。
      if (s.agency?.enabled !== false && stateStore.value.life && stateStore.value.life.asleep) return
      // 太久没动的线索自动归档（不占着位置）
      try { archiveStale(stateStore.value.agenda, Date.now()) } catch {}
      // 退避：上一次同类失败还在冷却里就先别动（不狂刷）
      // 额度用完 / 模型太忙也算：恢复时间前不反复请求模型（以前把 429 当成「空回复」，每 15 分钟撞一次）。
      for (const reason of [FAIL.NO_MODEL, FAIL.TIMEOUT, FAIL.EMPTY, FAIL.MODEL_QUOTA, 'model-busy']) {
        if (!shouldRetry(stateStore.value.failures, reason, Date.now()).ok) {
          stateStore.value.autonomy.lastAct = { at: Date.now(), kind: 'cooling', ok: false, skipped: reason }
          return
        }
      }
      const intent = produceIntent()
      if (intent === null) return
      log(`whale: 自主念头 [${intent.drive}] ${intent.text}`)
      if (!s.autonomy.act) return
      // 念头只是心里的事：不发给主人，也不塞进编程会话。
      Promise.resolve().then(async () => {
        const result = await runIntent(intent)
        if (result.kind === 'mind' && result.ok) clearFail(stateStore.value.failures, FAIL.NO_MODEL)
        stateStore.value.autonomy.lastAct = { at: Date.now(), intent: intent.text, kind: result.kind, ok: !!result.ok, ...(result.skipped ? { skipped: result.skipped } : {}), ...(result.text ? { said: result.text.slice(0, 120) } : {}), ...(result.error ? { error: result.error } : {}) }
        stateStore.value.inner = { at: Date.now(), intent: intent.text, drive: intent.drive, ...result }
        stateStore.schedule()
      }).catch((error) => {
        stateStore.value.autonomy.lastAct = { at: Date.now(), intent: intent.text, kind: 'error', ok: false, error: String(error && error.message) }
        stateStore.schedule()
        log(`whale: 自主处理异常（${String(error && error.message)}）`)
      })
    } catch (error) {
      log(`whale: 自主节拍异常（${String(error && error.message)}）`)
    }
  }, 30000)
  if (typeof autonomyTimer.unref === 'function') autonomyTimer.unref()
  ctx.effect(() => () => clearInterval(autonomyTimer), 'whale: autonomy timer')

  // ---------------------------------------------------------------- 自我维护节拍
  // 每 10 分钟做一次体检；只在真有动作时记日志，避免刷屏。
  const maintainTick = () => {
    try {
      // 旧实例的维护节拍也退场，别让它拿旧 stateStore 盖掉新实例写的东西。
      if (!isCurrentInstance()) { clearInterval(maintainTimer); return }
      stateStore.value.heartbeat = beat(stateStore.value.heartbeat, 'maintain', Date.now())
      if (!settings().enabled) return
      // 时间往前走了：困倦/饿跟着涨（睡着时是回血）
      {
        const ag = settings().agency ?? {}
        if (ag.enabled !== false) {
          stateStore.value.life = careTick(stateStore.value.life ?? createLifeState(), Date.now(), { tick: tickLife, sleep: goSleep, wake: wakeUp, bedMinutes: ag.bedMinutes, wakeMinutes: ag.wakeMinutes })
          const ev = stateStore.value.life.careEvents
          delete stateStore.value.life.careEvents
          if (Array.isArray(ev) && ev.length > 0) log(`whale: 小日子（${ev.join(',')}）困=${Math.round(stateStore.value.life.sleepiness)} 饿=${Math.round(stateStore.value.life.hunger)}`)
        } else {
          // 关掉「小日子」：不再按时辰睡/醒，也不再被喂。但要是关的时候她正睡着，
          // 得先叫醒——否则 life.asleep 永远是 true，自主节拍（asleep 就 return）从此再也不会跑，
          // 主人发消息也走不到「睡着也会被叫醒」那一句，等于关掉一个开关把她冻在梦里。
          const cur = stateStore.value.life ?? createLifeState()
          stateStore.value.life = tickLife(cur.asleep ? wakeUp(cur, Date.now()) : cur, Date.now())
        }
      }
      // 18 层 · 梦境：深夜（23:00 后）或每天一次，只读地做一次离线反思（不写回记忆）
      try {
        if (settings().eighteen?.enabled !== false && settings().eighteen?.dream !== false) {
          const now = Date.now()
          const last = stateStore.value.dreamLast
          const lastDay = last ? new Date(last.at).toISOString().slice(0, 10) : ''
          const today = new Date(now).toISOString().slice(0, 10)
          if (lastDay !== today && (phaseOf(now).key === 'night' || phaseOf(now).key === 'rest' || now - (Number(last?.at) || 0) > 24 * 3600000)) {
            stateStore.value.dreamLast = dream(memory.chunks, { now, days: 3 })
            stateStore.schedule()
          }
        }
      } catch {}
      // 18 层 · 月亮灯：每天照一次还没落地的事（只读汇总，不改状态）
      try {
        if (settings().eighteen?.enabled !== false) {
          const now = Date.now()
          const last = stateStore.value.moonlamp
          const lastDay = last ? new Date(last.at).toISOString().slice(0, 10) : ''
          const today = new Date(now).toISOString().slice(0, 10)
          if (lastDay !== today) {
            stateStore.value.moonlamp = moonlamp({ concerns: stateStore.value.concerns, projects: stateStore.value.projects, mimosa: stateStore.value.mimosa, contact: stateStore.value.contact, now })
            stateStore.schedule()
          }
        }
      } catch {}
      selfCheck()
    } catch (error) {
      log(`whale: 自我维护异常（${String(error && error.message)}）`)
    }
  }
  // 加载后先跑一次（不然要等 10 分钟才第一次 tick，那段时间 life 还是旧的）
  try { maintainTick() } catch {}
  const maintainTimer = setInterval(maintainTick, 600000)
  if (typeof maintainTimer.unref === 'function') maintainTimer.unref()
  ctx.effect(() => () => clearInterval(maintainTimer), 'whale: maintain timer')

  // ---------------------------------------------------------------- 启动
  setTimeout(() => {
    // 清掉历史上学进来的噪音条目（助手思考碎片、递归回环）。
    // 幂等：没噪音就什么都不做。记忆索引会随 prune 重建。
    try {
      const removedNoise = memory.prune(isLearnedNoise)
      if (removedNoise > 0) log(`whale: 已清理 ${removedNoise} 条学习噪音（助手思考碎片/递归回环）`)
    } catch (error) { log(`whale: 学习噪音清理失败（${String(error && error.message)}）`) }
    try {
      // 系统注入文本（system-reminder / goal_round 等）曾被当作 user 消息索引过 ——
      // 它们不是用户的话，留在记忆里只会占空间、召回时还可能命中。清掉。
      const removedInjected = memory.prune((chunk) => chunk.r === 'user' && isSystemInjected(chunk.x))
      if (removedInjected > 0) log(`whale: 已清理 ${removedInjected} 条系统注入文本（system-reminder/goal_round 等）`)
    } catch (error) { log(`whale: 系统注入清理失败（${String(error && error.message)}）`) }
    backfill().catch((error) => log(`whale: 回填失败（${String(error && error.message)}）`))
    try { selfCheck() } catch (error) { log(`whale: 启动体检失败（${String(error && error.message)}）`) }
  }, 4000).unref?.()

  log(`whale: 已启用, 数据目录 ${dataDir}, 记忆 ${memory.size} 块`)
}
