/**
 * dsh-whale 的设置页（Client 半侧）。
 *
 * 只做一件事：把宿主 /dsh-whale/* 接口呈现成可点的界面。
 * 样式只用 --dsw-alias-* 主题变量，文字走 ctx.locale 字典。
 */
window.__ModuleLoader__.load({
  id: 'dsh-whale',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'dsh-whale'
    const SEGMENT = '/dsh-whale'

    /**
     * 把「一行一段」的分镜稿解析成 createVideo 吃的数据。
     * 格式：`标题｜旁白`，竖线可全角可半角；只写一行就当作旁白。
     * 空行忽略。解析不出东西时返回 undefined，让宿主走自动切段。
     */
    function parseScenes(text) {
      const raw = String(text ?? '').trim()
      if (raw.length === 0) return undefined
      const scenes = []
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim()
        if (trimmed.length === 0) continue
        const match = trimmed.match(/^(.*?)[｜|](.*)$/)
        if (match) {
          const heading = match[1].trim()
          const narrationHint = match[2].trim()
          scenes.push({ heading: heading || undefined, narrationHint })
        } else {
          scenes.push({ narrationHint: trimmed })
        }
      }
      return scenes.length > 0 ? scenes : undefined
    }

    const ZH = {
      nav: '大肥鱼阿栖',
      title: '大肥鱼阿栖',
      subtitle: '记忆 · 思维树 · 七情六欲 · 人格 · 自主念头',
      enabled: '启用插件',
      tabPersona: '人格',
      tabMood: '情绪',
      tabMemory: '记忆',
      cardTitle: '人物卡',
      cardNow: '现在的状态',
      growthTitle: '成长印记',
      growthExperience: '经历过的触动',
      growthLesson: '记住的教训',
      growthEnabled: '会成长（经历会改变我）',
      growthEvery: '多少条经历沉淀成一条教训',
      growthHint: '阿栖会把经历慢慢变成自己：倾向累积到一定程度会记住一条教训，并轻轻改变情绪回落时的底色。',
      cardMechanism: '我的活法（机制）',
      mechEmotion: '情绪会随时间消退，回落到底色',
      mechRest: '困倦 7/10 以上要休息',
      mechGrowth: '经历多了会留下印记，甚至记住教训',
      hudTitle: '大肥鱼阿栖 · 状态',
      hudNow: '现在',
      hudAwake: '醒着',
      hudAsleep: '正在睡',
      hudEmotion: '情绪',
      hudDrive: '驱动',
      hudSleepy: '困倦',
      hudMemory: '记忆',
      hudMind: '思维树',
      hudInfluence: '影响',
      hudLearned: '学到',
      amdInviteShort: '免费模型 API 额度',
      amdInviteBody: '配置步骤：① 点上面的链接注册，申请到 API Key；② 打开 DSH 的「模型」设置页；③ 点「添加提供商」，填该 API 的地址（Base URL），粘贴 API Key，保存；④ 在聊天框的模型选择里选它。',
      amdInviteLink: '去申请 →',
      tabAuto: '自主',
      tabMind: '思维树',
      tabSv: '短视频',
      personaHint: '这段文字每轮注入系统提示词，决定阿栖是谁、怎么说话。',
      svHint: '短视频平台操作：需要本机能启动 Chrome/Edge，首次会弹出浏览器窗口，请手动登录一次。节奏带随机抖动，但平台仍可能识别自动化——风险自担。',
      svOpen: '打开推荐流',
      svEnter: '进入第一个视频',
      svScroll: '刷一轮',
      svCurrent: '看当前这条',
      svComments: '读评论',
      svLike: '点赞',
      svFollow: '关注',
      svComment: '发评论',
      svDm: '发私信',
      svLogin: '检查登录',
      svPlatform: '默认平台',
      svPause: '翻页停顿（毫秒）',
      svMaxScroll: '单次最多刷几条',
      svAllowComment: '允许自动评论',
      svAllowDm: '允许自动私信',
      svCollect: '收藏',
      svReplyComment: '回复评论',
      svReplyDm: '回复私信',
      svShare: '分享给主人',
      svIndex: '第几条',
      svAllowCollect: '允许收藏',
      svAllowShare: '允许分享给主人',
      svAllowPublish: '允许发视频',
      svOwner: '主人账号名',
      svOwnerPlaceholder: '填写你在该平台的账号昵称，用于分享视频',
      svPublishTitle: '发视频 / 做视频',
      svFilePath: '视频文件绝对路径，如 E:\\videos\\a.mp4',
      svPublish: '发视频',
      svRecipe: '生成制作配方',
      svMake: '做视频（真渲染）',
      svCover: '做封面',
      svDuration: '时长（秒）',
      svEnv: '检查渲染环境',
      svScenesHint: '分镜稿（可选）——一行一段，格式「标题｜旁白」。留空则按主题自动切段。',
      svScenesPlaceholder: '开头钩子｜你有没有发现，鱼缸里的鱼从来不睡觉？\n中间｜因为它们没有眼睑，只能半脑休息。\n收尾｜评论区说说你养过什么。',
      svFontPath: '字体文件',
      svOutDir: '视频输出目录',
      svOutDirPlaceholder: '留空则用数据目录下的 videos/',
      svLog: '操作结果',
      tabChat: '聊天',
      chatHint: '聊天平台接入：QQ 走 OneBot 11（NapCat / LLOneBot / Lagrange 等协议端）。在设置里填 HTTP 地址、access token 和主人 QQ 号即可。',
      onebotUrl: 'OneBot HTTP 地址',
      onebotToken: 'Access Token（可空）',
      onebotOwner: '主人 QQ 号',
      onebotTokenHint: '协议端设置里填的 access token，没有就留空',
      onebotOwnerHint: '你的 QQ 号，用来发私聊',
      onebotWs: 'OneBot WebSocket（收消息）',
      onebotNapcat: 'NapCat（QQ 协议端）目录',
      onebotNapcatHint: '留空会自动找：DSH 数据目录旁的 napcat、以及桌面/下载/文档里的 NapCat.*.Shell；不用填也能登录',
      onebotNapcatQQ: '阿栖用的 QQ 号（机器人号）',
      onebotNapcatQQHint: '留空会从 NapCat 配置里认；别填成主人的号',
      chatOpen: '检查连接',
      chatLogin: '检查登录',
      qqLoginTitle: 'QQ 登录',
      qqLoginHint: '手机 QQ 扫这个码登录阿栖用的 QQ 号；登录成功后返回 DSH 就能收发消息。',
      qqLoginScan: '用手机 QQ 扫码',
      qqLoginOk: '已登录',
      qqLoginRefresh: '刷新二维码',
      qqLoginStart: '启动 QQ',
      qqLoginNeedScan: '请用手机 QQ 扫这个二维码',
      qqNeedNapcat: 'QQ 得靠本机的一个协议端（NapCat，免费开源）才能登。NapCat 官方仓库已停更，Releases 也空了；社区归档 XingYunStar/NapCatQQ 留了 v4.18.42 的包（Windows 一键引导包 NapCat.Shell.Windows.OneKey.zip，约 1 MB，装时还要下载 QQ 本体）。装好再回来点「启动 QQ」，或把它的目录填到下面「NapCat（QQ 协议端）目录」；用法看 napcat.napneko.icu。',
      qqNapcatDocs: '打开 NapCat v4.18.42 下载页（社区归档）',
      qqBadNapcatHint: '要填的是装好的 NapCat 根目录（里面有 node/index.js）；不确定就清空，让插件自己找。',
      chatRead: '读消息',
      chatSend: '发文字',
      chatReply: '回复最后一条',
      chatVoice: '发语音',
      chatCall: '打电话',
      chatCallHint: '先在设置里打开「允许打电话」；QQ（OneBot）目前没有通话能力',
      chatSticker: '发表情',
      chatSeek: '主动找主人',
      chatMoments: '发社交圈',
      chatGroup: '发到群',
      chatGroupId: '群号',
      chatAllowVoice: '允许发语音',
      chatAllowSticker: '允许发表情',
      chatAllowCall: '允许打电话',
      chatSeekOwner: '允许主动找主人',
      chatCaps: '平台能力',
      chatNeedText: '先填内容',
      tabLearn: '学习',
      tabMaint: '维护',
      learnHint: '自主学习：阿栖会在每轮对话里自动从你说的话里提炼值得记住的事实，写进长期记忆与思维树。规则保守——宁可少记，不往里灌噪音。',
      learnEnabled: '启用自主学习',
      learnMax: '每轮最多记几条',
      learnTotal: '已学条目',
      learnLast: '最近学习',
      learnManual: '手动喂一段材料',
      learnManualPlaceholder: '粘贴一段文档、配置说明或几条事实',
      learnRun: '提炼并记住',
      maintHint: '自我维护：发现自己身上的毛病并真的修好——补回缺失或损坏的设置与核心状态、归一记忆的类人脑字段、清理悬空联想、清掉噪音记忆、裁剪超量数据。它不会重启 DSH，也不会重连模型。',
      maintRun: '立即体检',
      maintLast: '上次体检',
      maintScore: '健康分',
      maintActions: '修复动作',
      maintDetails: '发现了什么',
      maintWarnings: '警告',
      maintStats: '当前规模',
      influenceTitle: '功能互相影响',
      influenceHint: '各模块的动作都会推动情绪、写思维树、进长期记忆。这里是累计计数。',
      influenceTotal: '累计影响次数',
      influenceLast: '最近一次',
      save: '保存',
      saved: '已保存',
      saving: '保存中…',
      reload: '刷新',
      moodHint: '情绪随时间自然回落，也会被对话内容推动。下面是当前状态。',
      affectTitle: '三层情感（我 / 对方 / 牵挂）',
      affectOther: '对方此刻',
      affectConcerns: '牵挂的事',
      humanTitle: '人性六边形（七宗罪·五毒·六欲·四戒·四贼）',
      human_sins: '七宗罪',
      human_poisons: '五毒',
      human_desires: '六欲',
      human_fasts: '四戒',
      human_thieves: '四贼',
      human_organs: '七情伤身',
      agencyTitle: '自主的小日子（她在做什么 · 说话验真 · 兜底）',
      agendaTitle: '她手边在想的线索',
      agendaEmpty: '现在没有开着的线索',
      agendaWhyClosed: '放下了：',
      notebookTitle: '自己想过的事',
      researchTitle: '最近自己查的',
      voiceTitle: '最近想说的话（验真结果）',
      failureTitle: '失败账本 / 兜底',
      coolingPrefix: '在等：',
      coolingLeft: '还剩 ',
      coolingMinutes: ' 分钟',
      heartbeatTitle: '心跳',
      degradedPrefix: '部分数据没能算出来（页面其余部分仍可用）：',
      rhythmQuiet: '（安静时段，不打扰）',
      researchNResults: ' 条结果',
      researchNPapers: ' 篇论文（论文库）',
      researchMixed: ' 条结果（其中 {n} 篇论文）',
      researchNotFound: '没查到：',
      researchOffTopic: '搜到 {n} 条，但都对不上问题（没查到正题）',
      researchCited: '，被引 {n} 次',
      upgradeEvidence: '证据：',
      upgradeLastPull: '上次升级结果：',
      upgradeCheckDone: '自查完成',
      upgradePullDone: '已处理升级；如装了新版本，请重载插件或重启 DSH',
      refreshFailed: '刷新失败',
      allCount: '  （共 {n} 项）',
    upgradeTitle: '自主升级（自己检查哪里没达标 · 自己修 · 自己能拉新版本）',
    tabAll: '全部设置',
    allHint: '这里是插件全部设置项（从默认设置自动生成，一个不漏）：开关点了立刻生效，数字失焦或回车才保存，文字停手 700ms 自动保存。',
    actionDone: '✓ 已执行',
    actionWorking: '执行中…',
    mindParentBtn: '接在这条后面想',
    mindRoot: '新起一枝（不接上面）',
    mindParentNow: '接在：',
    mindDepth: '层级',
    mindUsed: '思维树里最近想过的事（给你的提示词会带上）',
    upgradeNone: '暂时没发现不达标的地方',
    upgradeResolved: '已达标',
    upgradeNext: '怎么补',
    upgradeCheck: '立刻自查',
    upgradePull: '升级到新版本',
    upgradeUpstream: '上游版本',
    upgradeSame: '已是最新',
    upgradeBehind: '上游有新版',
    upgradeNoGit: '没找到 git 或上游',
    aboutTitle: '关于本插件',
    aboutVersion: '当前版本',
    aboutRepo: '项目主页',
    aboutUpdates: '最近更新',
    aboutHint: '升级由上面的自查/拉新按钮完成；拉取到新版本后需重启 DSH 才会加载新代码。',
    aboutInstalled: '新版本已装好',
    aboutRunningOld: '正在跑的仍是旧版 {v} —— 重启 DSH 或重载插件后才换成新代码。',
    updateAvail: '发现新版本',
    updateAvailGo: '去「自主」页更新',
      voicePass: '放行',
      voiceBlock: '拦下',
      voiceQueued: '没送到，先攒着',
      statusOpen: '开着',
      statusDone: '做成了',
      statusDropped: '不做了',
      statusArchived: '先放了',
      // 「自主」页里之前直接显示的英文枚举值
      driveCuriosity: '求知',
      driveExpression: '表达',
      driveConnection: '亲近',
      driveRest: '休息',
      driveNovelty: '新鲜',
      driveControl: '掌控',
      stepThought: '想了想',
      stepResearch: '查了一下',
      stepStuck: '卡住了',
      stepDone: '做成了',
      stepQuestion: '问了一句',
      stepNote: '记了一笔',
      beatMaintain: '体检',
      beatAutonomy: '自主节拍',
      beatQq: 'QQ 回话',
      whereQqReply: 'QQ 回话',
      whereThink: '自己琢磨',
      whereSpeak: '主动开口',
      whereResearch: '上网查',
      whereQuestion: '想问题',
      voiceReasonGrounded: '有来由，放行',
      voiceReasonBodyPerformance: '演身体感觉，拦下',
      voiceReasonEmpty: '空话，拦下',
      voiceReasonEmptyTalk: '空话，拦下',
      voiceReasonNoContent: '没内容，拦下',
      voiceReasonNoSource: '没来由，拦下',
      voiceReasonTooLong: '太长，拦下',
      voiceReasonUngrounded: '接不上真事，拦下',
      voiceReasonClaimWithoutAction: '没做过却说做过，拦下',
      voiceReasonRepeatSaid: '刚说过差不多的，拦下',
      voiceReasonStashedUndelivered: '没送到，先攒着',
      voiceReasonExpression: '之前攒下的那句，放行',
      // 思维树节点类型（index.js addMindNode 会写出来的所有 kind）
      mindKindIntent: '冒出的念头',
      mindKindLearned: '学到的',
      mindKindLearn: '从对话里学到的',
      mindKindThought: '自己琢磨的',
      mindKindConclusion: '想通的结论',
      mindKindNote: '记下的',
      mindKindMaintain: '体检',
      mindKindSv: '短视频',
      mindKindAuto: '自主节拍',
      mindKindChat: '聊天',
      // 记忆检索结果里那条消息是谁说的
      roleUser: '主人说的',
      roleAssistant: '阿栖说的',
      roleAct: '阿栖做的',
      roleNote: '记下的',
      // 聊天能力矩阵：平台类别 + 各列能力名
      chatKindOnebot: 'OneBot 协议端',
      chatKindWeb: '网页版',
      capText: '发文字',
      capVoice: '发语音',
      capSticker: '发表情',
      capRead: '读消息',
      capReply: '回最后一条',
      capSeekOwner: '找主人',
      capVoiceCall: '语音通话',
      capVideoCall: '视频通话',
      capMoments: '发说说',
      // 影响总线：来源（冒号前）+ 动作（冒号后）
      infSourceMaintain: '体检',
      infSourceLearn: '学到',
      infSourceAuto: '自主',
      infSourceSv: '短视频',
      infSourceChat: '聊天',
      infActionRan: '跑了一遍',
      infActionLearned: '记住一条',
      infActionIntent: '冒出一个念头',
      infActionSpoke: '开口说了一句',
      infActionScrolled: '刷了视频',
      infActionCollect: '收藏',
      infActionLike: '点赞',
      infActionCommentSent: '发了评论',
      infActionFollow: '关注',
      infActionPublish: '发了视频',
      infActionReplyComment: '回了评论',
      infActionDmSent: '发了私信',
      infActionReplyDm: '回了私信',
      infActionShare: '给主人分享',
      infActionReply: '回了一句',
      infActionSend: '发了一句',
      infActionSeek: '主动找主人',
      infActionMoments: '发了说说',
      infActionGroup: '发了群消息',
      rhythmNow: '现在时段',
      projectsNow: '手边项目',
      projectNow: '现在这一步',
      projectStage: '阶段',
      projectStageDoing: '在做',
      projectStageDone: '做完了',
      projectStagePending: '还没开始',
      projectNoTitle: '（还没起名）',
      contactNow: '主动联系',
      contactOk: '可以联系',
      contactBlocked: '先安静（让路中）',
      contactOff: '已关掉',
      contactWhyOwnerChatting: '你正在说话，先听着',
      contactWhyUnanswered: '前面几条没等到回复，先等你开口',
      contactWhyTooSoon: '刚说过没多久，歇一会儿',
      contactWhyQuota: '最近 {n} 分钟里找你的次数到上限了',
      stimulusPlaceholder: '例如：太好了，终于搞定了',
      apply: '施加',
      brainSemantic: '已巩固',
      brainForgotten: '已遗忘',
      brainLinks: '联想',
      brainAvgAct: '平均激活',
      layerDetail: '细节层',
      layerSummary: '概要层',
      layerFaded: '淡出层',
      layerKept: '保留（偏好/未完成）',
      layersEnabled: '经历记忆分层（7 天概要 / 60 天淡出）',
      brainEnabled: '类人脑记忆（衰减/巩固/遗忘/联想）',
      brainHalfLife: '情节记忆半衰期（天）',
      brainSemanticHalfLife: '巩固后半衰期（天）',
      brainConsolidateAt: '想起几次后巩固',
      memoryHint: '跨会话记忆：历史消息被切成块并建倒排索引，每轮只召回少量相关片段。回想会加固记忆，冷落会淡去。',
      on: '开',
      off: '关',
      memoryEnabled: '启用记忆',
      recallLimit: '每轮召回几条',
      maxChars: '召回最大字符数',
      backfill: '回填历史会话',
      maxSessions: '回填会话上限',
      maxPerHour: '每小时最多几次',
      svAllowMake: '允许做视频',
      svChromePath: 'Chrome/Edge 路径',
      svPort: 'CDP 端口',
      ownerOnlineWindow: '主人在线窗口（分钟）',
      memoryStats: '块数',
      memoryTokens: '词元',
      memoryChars: '字符',
      search: '检索记忆',
      searchPlaceholder: '输入关键词',
      searchEmpty: '没有命中',
      remember: '记住一条',
      rememberPlaceholder: '要长期记住的事实',
      autoHint: '自主念头：由内在驱动产生，写入思维树；「主动开口」会在空闲时唤醒 agent。',
      autoThink: '产生念头',
      autoAct: '主动开口',
      interval: '产生间隔（秒）',
      minMotivation: '驱动阈值',
      makeIntent: '立即产生一个念头',
      recentIntents: '最近的念头',
      none: '暂无',
      mindHint: '思维树：念头与分支推理的流水记录。',
      mindPlaceholder: '记一个念头',
      addNode: '记下',
      empty: '暂无数据',
      loading: '加载中…',
      error: '出错了',
      qqOverview: 'QQ 近况',
      qqInbound: '收消息',
      qqInboundOn: '已连上',
      qqInboundOff: '没连上',
      qqBusy: '正在回上一条',
      qqIdle: '这会儿空着',
      qqLastReply: '上一句回了',
      qqLastError: '上一句出错',
      qqPromises: '答应去办的事',
      qqPromisesEmpty: '还没答应过要办什么事',
      qqTaskQueued: '排队中',
      qqTaskRunning: '正在办',
      qqTaskDone: '办完了',
      qqTaskFailed: '没办成',
      qqReportPending: '回报没发出去，会再试',
      qqBrowse: '说要去翻的短视频',
      // 「全部设置」分组标题（以前直接用 raw 键名：memory.brain / chat.onebot / shortvideo…）
      secRoot: '总开关',
      secMemory: '记忆',
      secMemoryBrain: '记忆 · 类人脑（衰减、巩固、遗忘、联想）',
      secMemoryLayers: '记忆分层（细节 → 褪色 → 沉淀）',
      secMood: '情绪',
      secGrowth: '成长印记',
      secAffect: '三层情感',
      secRhythm: '生活节律',
      secProjects: '跨日项目',
      secContact: '联系协调（主动找主人）',
      secHuman: '人味（七宗罪 · 五毒 · 六欲 · 四戒 · 四贼）',
      secAgency: '自主的小日子（睡、醒、饿）',
      secUpgrade: '自主升级',
      secEighteen: '18 层记忆',
      secLearning: '学习',
      secFreeApi: '免费模型额度',
      secAutonomy: '自主（念头、发声、频率）',
      secShortvideo: '短视频',
      secChat: '聊天（QQ）',
      secChatOnebot: 'QQ · OneBot 协议端',
    }

    const EN = {
      nav: 'Aqi',
      title: 'Big Fat Fish Aqi',
      subtitle: 'Memory · Mind tree · Emotions · Persona · Self-driven intents',
      enabled: 'Enable plugin',
      tabPersona: 'Persona',
      tabMood: 'Emotions',
      tabMemory: 'Memory',
      cardTitle: 'Persona card',
      cardNow: 'Current state',
      growthTitle: 'Growth marks',
      growthExperience: 'Experiences',
      growthLesson: 'Lessons learned',
      growthEnabled: 'Can grow (experience changes me)',
      growthEvery: 'Experiences per lesson',
      growthHint: 'A-Qi slowly turns experience into herself: repeated traits become a lesson, and gently raise the emotional baseline.',
      cardMechanism: 'How I live (mechanism)',
      mechEmotion: 'Emotions fade back to baseline',
      mechRest: 'At sleepiness 7/10+ I rest',
      mechGrowth: 'Experience leaves marks and lessons',
      hudTitle: 'Whale · Status',
      hudNow: 'Now',
      hudAwake: 'Awake',
      hudAsleep: 'Asleep',
      hudEmotion: 'Emotion',
      hudDrive: 'Drive',
      hudSleepy: 'Sleepiness',
      hudMemory: 'Memory',
      hudMind: 'Mind tree',
      hudInfluence: 'Influence',
      hudLearned: 'Learned',
      amdInviteShort: 'Free model API quota',
      amdInviteBody: 'Steps: 1) open the link above, sign up, and get your API Key. 2) Open DSH \"Models\" settings. 3) Click \"Add provider\", fill in the Base URL, paste the API Key, and save. 4) Pick it in the chat model selector.',
      amdInviteLink: 'Apply →',
      tabAuto: 'Autonomy',
      tabMind: 'Mind tree',
      tabSv: 'Short video',
      personaHint: 'This text is injected into the system prompt every turn.',
      svHint: 'Short-video operations need a local Chrome/Edge. A browser window opens on first use — log in manually once. Pacing is jittered but platforms may still detect automation; use at your own risk.',
      svOpen: 'Open feed',
      svEnter: 'Enter first video',
      svScroll: 'Scroll',
      svCurrent: 'Current item',
      svComments: 'Read comments',
      svLike: 'Like',
      svFollow: 'Follow',
      svComment: 'Comment',
      svDm: 'Direct message',
      svLogin: 'Check login',
      svPlatform: 'Default platform',
      svPause: 'Pause (ms)',
      svMaxScroll: 'Max scroll per run',
      svAllowComment: 'Allow auto comment',
      svAllowDm: 'Allow auto DM',
      svCollect: 'Collect',
      svReplyComment: 'Reply to comment',
      svReplyDm: 'Reply to DM',
      svShare: 'Share to owner',
      svIndex: 'Index',
      svAllowCollect: 'Allow collecting',
      svAllowShare: 'Allow sharing to owner',
      svAllowPublish: 'Allow publishing video',
      svOwner: 'Owner account name',
      svOwnerPlaceholder: 'Your nickname on this platform, used when sharing videos',
      svPublishTitle: 'Publish / create video',
      svFilePath: 'Absolute path to video file, e.g. E:\\videos\\a.mp4',
      svPublish: 'Publish video',
      svRecipe: 'Generate recipe',
      svMake: 'Make video (real render)',
      svCover: 'Make cover',
      svDuration: 'Duration (s)',
      svEnv: 'Check render env',
      svScenesHint: 'Storyboard (optional) — one scene per line, "heading | narration". Leave blank to auto-split from the topic.',
      svScenesPlaceholder: 'Hook | Did you know fish in a tank never sleep?\nMiddle | They have no eyelids, so they rest one hemisphere at a time.\nOutro | Tell me what you have kept in the comments.',
      svFontPath: 'Font file',
      svOutDir: 'Video output dir',
      svOutDirPlaceholder: 'Leave empty to use videos/ under the data dir',
      svLog: 'Result',
      tabChat: 'Chat',
      chatHint: 'Chat via QQ over OneBot 11 (NapCat, LLOneBot, Lagrange…). Enter the OneBot HTTP address, access token and your QQ number in settings.',
      onebotUrl: 'OneBot HTTP URL',
      onebotToken: 'Access token (optional)',
      onebotOwner: 'Owner QQ number',
      onebotTokenHint: 'access token configured in the protocol side, empty if none',
      onebotOwnerHint: 'your QQ number for private chat',
      onebotWs: 'OneBot WebSocket (inbound)',
      onebotNapcat: 'NapCat (QQ protocol side) folder',
      onebotNapcatHint: 'Leave empty to auto-detect: napcat next to the DSH data dir, plus NapCat.*.Shell in Desktop/Downloads/Documents on this PC',
      onebotNapcatQQ: 'Whale bot QQ number',
      onebotNapcatQQHint: 'Leave empty to detect from NapCat config; not the owner QQ',
      chatOpen: 'Check connection',
      chatLogin: 'Check login',
      qqLoginTitle: 'QQ login',
      qqLoginHint: 'Scan this code with mobile QQ to sign in the account the whale uses. Once signed in, come back to DSH to chat.',
      qqLoginScan: 'Scan with mobile QQ',
      qqLoginOk: 'Signed in',
      qqLoginRefresh: 'Refresh code',
      qqLoginStart: 'Start QQ',
      qqLoginNeedScan: 'Scan this code with mobile QQ',
      qqNeedNapcat: 'QQ needs a local protocol endpoint (NapCat, free and open source) to sign in. The official NapCat repo has been discontinued and its Releases are gone; a community archive (XingYunStar/NapCatQQ) keeps v4.18.42 — Windows: NapCat.Shell.Windows.OneKey.zip, ~1 MB (it downloads QQ itself). Then come back and press Start QQ — or put its folder in the NapCat folder field below. Docs: napcat.napneko.icu.',
      qqNapcatDocs: 'Open the NapCat v4.18.42 download page (community archive)',
      qqBadNapcatHint: 'Point this to the installed NapCat root — the folder that contains node/index.js. Not sure? Clear it and let the plugin find it.',
      chatRead: 'Read messages',
      chatSend: 'Send text',
      chatReply: 'Reply last',
      chatVoice: 'Send voice',
      chatCall: 'Call',
      chatCallHint: 'Turn on "Allow calls" in settings first; QQ (OneBot) has no call capability yet',
      chatSticker: 'Send sticker',
      chatSeek: 'Seek owner',
      chatMoments: 'Post to moments',
      chatGroup: 'Send to group',
      chatGroupId: 'Group number',
      chatAllowVoice: 'Allow voice',
      chatAllowSticker: 'Allow stickers',
      chatAllowCall: 'Allow calls',
      chatSeekOwner: 'Allow seeking owner',
      chatCaps: 'Capabilities',
      chatNeedText: 'Text required',
      tabLearn: 'Learning',
      tabMaint: 'Maintenance',
      learnHint: 'Self-learning: each turn Aqi extracts durable facts from what you say and stores them into long-term memory and the mind tree. The filter is deliberately conservative — better to miss than to pollute recall.',
      learnEnabled: 'Enable self-learning',
      learnMax: 'Max facts per turn',
      learnTotal: 'Learned entries',
      learnLast: 'Last learned',
      learnManual: 'Feed material manually',
      learnManualPlaceholder: 'Paste a document, config notes, or a few facts',
      learnRun: 'Extract and remember',
      maintHint: 'Self-maintenance only covers the plugin\'s own data: pruning dead models, trimming oversized memory, repairing malformed settings, bounding the mind tree. It never restarts DSH or reconnects models.',
      maintRun: 'Run health check',
      maintLast: 'Last check',
      maintScore: 'Health score',
      maintActions: 'Repairs',
      maintDetails: 'Findings',
      maintWarnings: 'Warnings',
      maintStats: 'Current size',
      influenceTitle: 'Cross-feature influence',
      influenceHint: 'Every module action pushes emotion, writes the mind tree, and enters long-term memory. Counts are cumulative.',
      influenceTotal: 'Total influences',
      influenceLast: 'Most recent',
      save: 'Save',
      saved: 'Saved',
      saving: 'Saving…',
      reload: 'Refresh',
      moodHint: 'Emotions decay over time and are pushed by what you say.',
      affectTitle: 'Three-layer affect (me / other / concerns)',
      affectOther: 'Other person now',
      affectConcerns: 'Concerns',
      humanTitle: 'Human hexagon (seven sins · five poisons · six desires · four fasts · four thieves)',
      human_sins: 'Seven sins',
      human_poisons: 'Five poisons',
      human_desires: 'Six desires',
      human_fasts: 'Four fasts',
      human_thieves: 'Four thieves',
      human_organs: 'Emotions and organs',
      agencyTitle: 'Her own days (what she is doing · truth check · safety net)',
      agendaTitle: 'Threads she is thinking about',
      agendaEmpty: 'No open thread right now',
      agendaWhyClosed: 'Put down: ',
      notebookTitle: 'Things she thought about herself',
      researchTitle: 'Last looked up herself',
      voiceTitle: 'Last things she wanted to say (truth-checked)',
      failureTitle: 'Failure ledger / safety net',
      coolingPrefix: 'Waiting: ',
      coolingLeft: 'about ',
      coolingMinutes: ' min left',
      heartbeatTitle: 'Heartbeat',
      degradedPrefix: 'Some numbers could not be computed (the rest of the page still works): ',
      rhythmQuiet: ' (quiet hours - not disturbing)',
      researchNResults: ' results',
      researchNPapers: ' papers (journal databases)',
      researchMixed: ' results ({n} of them papers)',
      researchNotFound: 'nothing found: ',
      researchOffTopic: 'got {n} results, none on topic',
      researchCited: ', cited {n} times',
      upgradeEvidence: 'Evidence: ',
      upgradeLastPull: 'Last upgrade: ',
      upgradeCheckDone: 'checked',
      upgradePullDone: 'Upgrade handled; if a new version was installed, reload the plugin or restart DSH',
      refreshFailed: 'refresh failed',
      allCount: '  ({n} items)',
    upgradeTitle: 'Self-upgrade (self-check gaps · self-fix · pull new version)',
    tabAll: 'All settings',
    allHint: 'Every configurable field of the plugin (generated from the defaults, so nothing is left out). Toggles apply on click; numbers on blur/Enter; text autosaves 700ms after you stop typing.',
    actionDone: '✓ done',
    actionWorking: 'working…',
    mindParentBtn: 'Branch from this',
    mindRoot: 'New branch (no parent)',
    mindParentNow: 'after:',
    mindDepth: 'depth',
    mindUsed: 'Recent mind-tree notes (also fed to her prompt)',
    upgradeNone: 'Nothing below par found',
    upgradeResolved: 'Resolved',
    upgradeNext: 'What to do',
    upgradeCheck: 'Check now',
    upgradePull: 'Upgrade to new version',
    upgradeUpstream: 'Upstream',
    upgradeSame: 'up to date',
    upgradeBehind: 'new version upstream',
    upgradeNoGit: 'git or upstream unavailable',
    aboutTitle: 'About this plugin',
    aboutVersion: 'Version',
    aboutRepo: 'Project',
    aboutUpdates: 'Recent changes',
    aboutHint: 'Use the self-check / pull buttons above to update; restart DSH after a pull so the new code loads.',
    aboutInstalled: 'New version installed',
    aboutRunningOld: 'Still running {v} — restart DSH or reload the plugin to load the new code.',
    updateAvail: 'Update available',
    updateAvailGo: 'Open the Self-upgrade tab',
      voicePass: 'sent',
      voiceBlock: 'blocked',
      voiceQueued: 'not delivered, kept for later',
      statusOpen: 'open',
      statusDone: 'done',
      statusDropped: 'dropped',
      statusArchived: 'parked',
      driveCuriosity: 'curiosity',
      driveExpression: 'expression',
      driveConnection: 'connection',
      driveRest: 'rest',
      driveNovelty: 'novelty',
      driveControl: 'control',
      stepThought: 'thought',
      stepResearch: 'researched',
      stepStuck: 'stuck',
      stepDone: 'done',
      stepQuestion: 'question',
      stepNote: 'note',
      beatMaintain: 'maintenance',
      beatAutonomy: 'autonomy tick',
      beatQq: 'QQ reply',
      whereQqReply: 'QQ reply',
      whereThink: 'thinking',
      whereSpeak: 'reaching out',
      whereResearch: 'web search',
      whereQuestion: 'picking a question',
      voiceReasonGrounded: 'grounded',
      voiceReasonBodyPerformance: 'performing body feelings',
      voiceReasonEmpty: 'empty',
      voiceReasonEmptyTalk: 'empty talk',
      voiceReasonNoContent: 'no content',
      voiceReasonNoSource: 'no source',
      voiceReasonTooLong: 'too long',
      voiceReasonUngrounded: 'ungrounded',
      voiceReasonClaimWithoutAction: 'claimed without doing',
      voiceReasonRepeatSaid: 'said already',
      voiceReasonStashedUndelivered: 'kept for later',
      voiceReasonExpression: 'kept message sent',
      mindKindIntent: 'intent',
      mindKindLearned: 'learned',
      mindKindLearn: 'learned from chat',
      mindKindThought: 'own thought',
      mindKindConclusion: 'conclusion',
      mindKindNote: 'note',
      mindKindMaintain: 'checkup',
      mindKindSv: 'short video',
      mindKindAuto: 'autonomy tick',
      mindKindChat: 'chat',
      roleUser: 'from the owner',
      roleAssistant: 'from Aqi',
      roleAct: 'done by Aqi',
      roleNote: 'note',
      chatKindOnebot: 'OneBot endpoint',
      chatKindWeb: 'web page',
      capText: 'text',
      capVoice: 'voice',
      capSticker: 'sticker',
      capRead: 'read',
      capReply: 'reply',
      capSeekOwner: 'seek owner',
      capVoiceCall: 'voice call',
      capVideoCall: 'video call',
      capMoments: 'moments',
      infSourceMaintain: 'checkup',
      infSourceLearn: 'learning',
      infSourceAuto: 'autonomy',
      infSourceSv: 'short video',
      infSourceChat: 'chat',
      infActionRan: 'ran',
      infActionLearned: 'learned one',
      infActionIntent: 'had an intent',
      infActionSpoke: 'spoke',
      infActionScrolled: 'scrolled',
      infActionCollect: 'collected',
      infActionLike: 'liked',
      infActionCommentSent: 'commented',
      infActionFollow: 'followed',
      infActionPublish: 'published',
      infActionReplyComment: 'replied to a comment',
      infActionDmSent: 'sent a DM',
      infActionReplyDm: 'replied to a DM',
      infActionShare: 'shared with the owner',
      infActionReply: 'replied',
      infActionSend: 'sent',
      infActionSeek: 'reached out',
      infActionMoments: 'posted moments',
      infActionGroup: 'sent to group',
      rhythmNow: 'Current phase',
      projectsNow: 'Projects',
      projectNow: 'Now on',
      projectStage: 'stage',
      projectStageDoing: 'in progress',
      projectStageDone: 'done',
      projectStagePending: 'not started',
      projectNoTitle: '(untitled)',
      contactNow: 'Proactive contact',
      contactOk: 'can contact',
      contactBlocked: 'quiet for now',
      contactOff: 'off',
      contactWhyOwnerChatting: 'you are talking — listening first',
      contactWhyUnanswered: 'no reply to the last few — waiting for you to speak',
      contactWhyTooSoon: 'said something recently — taking a break',
      contactWhyQuota: 'reached the limit for reaching out in the last {n} minutes',
      stimulusPlaceholder: 'e.g. that worked, thank you',
      apply: 'Apply',
      brainSemantic: 'Consolidated',
      brainForgotten: 'Forgotten',
      brainLinks: 'Associations',
      brainAvgAct: 'Avg activation',
      layerDetail: 'Detail',
      layerSummary: 'Summary',
      layerFaded: 'Faded',
      layerKept: 'Kept (preferences / unfinished)',
      layersEnabled: 'Layered memory (7-day summary / 60-day fade)',
      brainEnabled: 'Brain-like memory (decay / consolidation / forgetting / association)',
      brainHalfLife: 'Episodic half-life (days)',
      brainSemanticHalfLife: 'Consolidated half-life (days)',
      brainConsolidateAt: 'Recalls to consolidate',
      memoryHint: 'Cross-session memory: messages are chunked and indexed; only a few relevant pieces are recalled. Recalling strengthens; neglect fades.',
      on: 'On',
      off: 'Off',
      memoryEnabled: 'Enable memory',
      recallLimit: 'Recalled per turn',
      maxChars: 'Max recalled characters',
      backfill: 'Backfill past sessions',
      maxSessions: 'Backfill session cap',
      maxPerHour: 'Max intents per hour',
      svAllowMake: 'Allow video rendering',
      svChromePath: 'Chrome/Edge path',
      svPort: 'CDP port',
      ownerOnlineWindow: 'Owner online window (min)',
      memoryStats: 'Chunks',
      memoryTokens: 'Tokens',
      memoryChars: 'Characters',
      search: 'Search memory',
      searchPlaceholder: 'Keywords',
      searchEmpty: 'No match',
      remember: 'Remember a note',
      rememberPlaceholder: 'A fact worth keeping',
      autoHint: 'Self-driven intents come from inner drives and land in the mind tree.',
      autoThink: 'Generate intents',
      autoAct: 'Speak up',
      interval: 'Interval (seconds)',
      minMotivation: 'Drive threshold',
      makeIntent: 'Generate an intent now',
      recentIntents: 'Recent intents',
      none: 'None',
      mindHint: 'Mind tree: a running record of thoughts and branches.',
      mindPlaceholder: 'Record a thought',
      addNode: 'Record',
      empty: 'No data',
      loading: 'Loading…',
      error: 'Something went wrong',
      qqOverview: 'QQ at a glance',
      qqInbound: 'Inbound',
      qqInboundOn: 'connected',
      qqInboundOff: 'not connected',
      qqBusy: 'replying to the last message',
      qqIdle: 'idle',
      qqLastReply: 'Last reply',
      qqLastError: 'Last reply failed',
      qqPromises: 'Promises to get things done',
      qqPromisesEmpty: 'No promises made yet',
      qqTaskQueued: 'queued',
      qqTaskRunning: 'in progress',
      qqTaskDone: 'done',
      qqTaskFailed: 'failed',
      qqReportPending: 'report not sent, will retry',
      qqBrowse: 'Short-video promises',
      secRoot: 'Master switch',
      secMemory: 'Memory',
      secMemoryBrain: 'Memory · human-like (decay, consolidate, forget, associate)',
      secMemoryLayers: 'Memory layers (detail → fade → sediment)',
      secMood: 'Emotions',
      secGrowth: 'Growth marks',
      secAffect: 'Three-layer affect',
      secRhythm: 'Daily rhythm',
      secProjects: 'Multi-day projects',
      secContact: 'Contact pacing (reaching out)',
      secHuman: 'Humanity (sins · poisons · desires · fasts · thieves)',
      secAgency: 'Little daily life (sleep, wake, hunger)',
      secUpgrade: 'Self-upgrade',
      secEighteen: 'Memory, 18 layers',
      secLearning: 'Learning',
      secFreeApi: 'Free model quota',
      secAutonomy: 'Autonomy (intents, speaking, rate)',
      secShortvideo: 'Short video',
      secChat: 'Chat (QQ)',
      secChatOnebot: 'QQ · OneBot endpoint',
    }

    /** 页面可能挂在子路径下，接口跟着挂载点走。 */
    function apiBase() {
      try {
        const url = new URL(document.baseURI)
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return SEGMENT
        return url.pathname.replace(/\/+$/, '') + SEGMENT
      } catch {
        return SEGMENT
      }
    }

    async function call(pathname, options) {
      const response = await fetch(apiBase() + pathname, {
        ...options,
        headers: { 'content-type': 'application/json', ...(options && options.headers) },
        credentials: 'same-origin',
      })
      const body = await response.json().catch(() => undefined)
      if (!response.ok || (body && body.ok === false)) {
        throw new Error((body && body.error) || `HTTP ${response.status}`)
      }
      return body
    }

    // ── 视觉主题：深空·科幻 HUD（参考用户发的大肥鱼拟人化 UI：流浪地球面板） ──
    // 只写「总是好看」的颜色与等宽数字，不依赖外部资源、不加载字体/图片。
    const THEME = {
      accent: '#5ad1ff',
      accentSoft: 'rgba(90, 209, 255, 0.16)',
      accentLine: 'rgba(90, 209, 255, 0.45)',
      bg: 'linear-gradient(160deg, #0b1220 0%, #0e1a2b 55%, #0a1420 100%)',
      panel: 'rgba(16, 30, 48, 0.86)',
      panelAlt: 'rgba(20, 38, 60, 0.7)',
      ink: '#e8f4ff',
      inkDim: 'rgba(200, 226, 250, 0.66)',
      line: 'rgba(90, 209, 255, 0.18)',
      warn: '#ffb454',
      danger: '#ff6b6b',
    }

    const C = {
      shell: {
        background: THEME.bg, color: THEME.ink, borderRadius: 16, padding: '18px 18px 22px',
        border: `1px solid ${THEME.line}`, position: 'relative', overflow: 'hidden',
        boxShadow: 'inset 0 0 60px rgba(90,209,255,0.05), 0 10px 30px rgba(0,0,0,0.35)',
      },
      card: { background: THEME.panel, border: `1px solid ${THEME.line}`, borderRadius: 12, padding: '14px 16px', marginBottom: 12 },
      title: { fontSize: 18, fontWeight: 700, letterSpacing: '0.04em', color: THEME.ink, margin: 0 },
      sub: { fontSize: 12, color: THEME.inkDim, margin: '4px 0 0', letterSpacing: '0.02em' },
      hint: { fontSize: 12, color: THEME.inkDim, margin: '0 0 10px', lineHeight: 1.6 },
      label: { fontSize: 12, color: THEME.inkDim, marginBottom: 4, display: 'block' },
      row: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
      input: {
        flex: '1 1 200px', minWidth: 0, padding: '7px 10px', fontSize: 13, borderRadius: 8,
        border: `1px solid ${THEME.line}`, background: 'rgba(8,16,28,0.85)',
        color: THEME.ink, outline: 'none',
      },
      textarea: {
        width: '100%', boxSizing: 'border-box', minHeight: 110, padding: '9px 11px', fontSize: 13,
        lineHeight: 1.6, borderRadius: 8, border: `1px solid ${THEME.line}`,
        background: 'rgba(8,16,28,0.85)', color: THEME.ink,
        resize: 'vertical', outline: 'none', fontFamily: 'inherit',
      },
      button: {
        padding: '6px 12px', fontSize: 13, borderRadius: 8, cursor: 'pointer',
        border: `1px solid ${THEME.accentLine}`, background: THEME.accentSoft,
        color: THEME.ink,
      },
      buttonPrimary: {
        padding: '6px 12px', fontSize: 13, borderRadius: 8, cursor: 'pointer', border: 'none',
        background: 'linear-gradient(135deg, #1d8fd6, #5ad1ff)', color: '#06131f', fontWeight: 600,
      },
      tabs: { display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' },
      tab: {
        padding: '6px 12px', fontSize: 13, borderRadius: 999, cursor: 'pointer',
        border: `1px solid ${THEME.line}`, background: 'transparent', color: THEME.inkDim,
      },
      tabActive: {
        padding: '6px 12px', fontSize: 13, borderRadius: 999, cursor: 'pointer',
        border: `1px solid ${THEME.accent}`, background: THEME.accentSoft,
        color: THEME.ink, fontWeight: 600, boxShadow: `0 0 14px ${THEME.accentSoft}`,
      },
      list: { display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 },
      item: {
        padding: '8px 10px', fontSize: 12, lineHeight: 1.5, borderRadius: 8,
        border: `1px solid ${THEME.line}`, background: 'rgba(8,16,28,0.6)',
        color: THEME.ink, wordBreak: 'break-word',
      },
      stat: { display: 'inline-block', marginRight: 16, fontSize: 12, color: THEME.inkDim },
      statValue: { color: THEME.ink, fontWeight: 600, fontVariantNumeric: 'tabular-nums' },
      error: { fontSize: 12, color: THEME.danger, marginTop: 6 },
      ok: { fontSize: 12, color: THEME.accent, marginTop: 6 },
    }

    function Card(props) {
      return h('div', { style: C.card }, props.children)
    }

    // 全部设置页签用：每条设置项的中文标签（路径 → 说明）。ui-contract-selftest 会核对这里覆盖了 DEFAULT_SETTINGS 的每个字段。
    const SETTING_LABELS = {
  "enabled": "插件总开关（关掉后什么都不做）",
  "memory.enabled": "启用记忆",
  "memory.recallLimit": "每次召回条数上限",
  "memory.maxChars": "注入提示词的最大字数",
  "memory.backfill": "启动时回填旧记忆",
  "memory.maxSessions": "最多记几个会话",
  "memory.brain.enabled": "类人脑记忆（衰减·巩固·遗忘·联想）",
  "memory.brain.halfLifeDays": "短期记忆半衰期（天）",
  "memory.brain.semanticHalfLifeDays": "语义记忆半衰期（天）",
  "memory.brain.consolidateAt": "巩固阈值（被想起几次就巩固）",
  "memory.brain.reinforceBoost": "每次被想起的强化加成",
  "memory.brain.minActivation": "最低激活值（低于这个就沉底）",
  "memory.brain.forgetAfterDays": "多少天没想起就忘",
  "memory.brain.linkLimit": "每条联想上限",
  "memory.layers.enabled": "记忆分层（细节→褪色→沉淀）",
  "memory.layers.detailDays": "细节层保留（天）",
  "memory.layers.fadeDays": "褪色层保留（天）",
  "mood.enabled": "情绪会变",
  "growth.enabled": "成长印记",
  "growth.lessonEvery": "每几次经历沉淀一条教训",
  "growth.maxShift": "单次最大变化幅度",
  "affect.enabled": "三层情感（核心影响）",
  "rhythm.enabled": "生活节律（按时段的调子 · 安静时段不打扰）",
  "projects.enabled": "跨日项目",
  "projects.maxActive": "同时进行的项目上限",
  "projects.maxStages": "每个项目最多几个阶段",
  "projects.reviewAfterHours": "做完多久自动写回看（小时）",
  "contact.enabled": "联系协调（主动找主人）",
  "contact.maxPerWindow": "一个窗口内最多主动几次",
  "contact.windowMinutes": "窗口时长（分钟）",
  "contact.minGapMinutes": "两次主动最短间隔（分钟）",
  "contact.unansweredLimit": "连续几次没回就收手",
  "contact.ownerActiveMinutes": "主人刚说过话算活跃（分钟）",
  "contact.expressionEveryHours": "隔多久想跟主人分享（小时）",
  "human.enabled": "人味（七宗罪·五毒·六欲·四戒·四贼）",
  "agency.enabled": "小日子（到点睡 · 到点醒 · 被主人说话喂一口）",
  "agency.bedMinutes": "每天几点躺下（自 0 点起的分钟）",
  "agency.wakeMinutes": "每天几点醒来（自 0 点起的分钟）",
  "agency.research": "自己去查想不通的事",
  "upgrade.enabled": "自主升级（自查·自修）",
  "upgrade.pull": "自动拉上游新版本（跑自测，失败回退）",
  "upgrade.checkEveryHours": "每几小时查一次上游",
  "upgrade.gitPath": "git 可执行文件路径（留空自动找）",
  "eighteen.enabled": "十八层记忆总开关",
  "eighteen.rummage": "自己翻旧记忆",
  "eighteen.dream": "离线做梦（夜里自己琢磨）",
  "eighteen.atlas": "星云地图",
  "learning.enabled": "自主学习（从对话里提炼）",
  "learning.maxPerTurn": "每轮最多学几条",
  "freeApi.enabled": "免费额度邀请显示",
  "freeApi.inviteUrl": "邀请链接",
  "autonomy.think": "自己冒念头",
  "autonomy.act": "主动去做/去说",
  "autonomy.intervalSeconds": "念头间隔（秒）",
  "autonomy.maxPerHour": "每小时最多几次",
  "autonomy.minMotivation": "最低动机值",
  "shortvideo.enabled": "短视频模块总开关",
  "shortvideo.defaultPlatform": "默认平台",
  "shortvideo.scrollPauseMs": "每次滑动停顿（毫秒）",
  "shortvideo.maxScrollPerRun": "一次最多刷几条",
  "shortvideo.commentReply": "允许评论/回复评论",
  "shortvideo.dmEnabled": "允许私信/回复私信",
  "shortvideo.publishEnabled": "允许发布视频",
  "shortvideo.makeEnabled": "允许做视频",
  "shortvideo.autoDownloadFfmpeg": "没有 ffmpeg 时自动下载（约 80MB）",
  "shortvideo.collectEnabled": "允许收藏",
  "shortvideo.shareEnabled": "允许给主人分享视频",
  "shortvideo.ownerName": "主人称呼",
  "shortvideo.videoOutDir": "视频输出目录",
  "shortvideo.videoFontPath": "字幕字体文件路径",
  "shortvideo.chromePath": "Chrome/Edge 可执行文件路径",
  "shortvideo.port": "浏览器调试端口",
  "chat.enabled": "聊天模块总开关",
  "chat.defaultPlatform": "默认平台",
  "chat.allowVoice": "允许发语音",
  "chat.allowSticker": "允许发表情",
  "chat.allowCall": "允许语音通话",
  "chat.seekOwner": "允许主动找主人",
  "chat.ownerOnlineWindowMinutes": "主人在线判定（分钟）",
  "chat.autoReply": "收到消息自动回（QQ 专用通道）",
  "chat.replyTimeoutSeconds": "回复超时（秒）",
  "chat.onebot.baseURL": "OneBot HTTP 地址",
  "chat.onebot.accessToken": "OneBot access token",
  "chat.onebot.ownerId": "主人 QQ 号",
  "chat.onebot.wsUrl": "OneBot WebSocket 地址",
  "chat.napcatDir": "NapCat（QQ）目录（留空自动找）",
  "chat.napcatQQ": "阿栖用的 QQ 号（机器人号，留空自动认）"
}

    // 全部设置页签用：每条设置项的英文标签（路径 → 说明）。英文界面不能把中文说明直接摆出来。
    const SETTING_LABELS_EN = {
      "enabled": "Plugin master switch (off = do nothing)",
      "memory.enabled": "Enable memory",
      "memory.recallLimit": "Max items recalled per turn",
      "memory.maxChars": "Max characters injected into the prompt",
      "memory.backfill": "Backfill old memories on startup",
      "memory.maxSessions": "Max sessions kept",
      "memory.brain.enabled": "Brain-like memory (decay, consolidate, forget, associate)",
      "memory.brain.halfLifeDays": "Short-term memory half-life (days)",
      "memory.brain.semanticHalfLifeDays": "Semantic memory half-life (days)",
      "memory.brain.consolidateAt": "Consolidation threshold (recalls before it sticks)",
      "memory.brain.reinforceBoost": "Strength boost each time it's recalled",
      "memory.brain.minActivation": "Minimum activation (below this it sinks)",
      "memory.brain.forgetAfterDays": "Days without recall before forgetting",
      "memory.brain.linkLimit": "Association limit per memory",
      "memory.layers.enabled": "Memory layers (detail → fade → sediment)",
      "memory.layers.detailDays": "Detail layer kept (days)",
      "memory.layers.fadeDays": "Fade layer kept (days)",
      "mood.enabled": "Mood changes",
      "growth.enabled": "Growth marks",
      "growth.lessonEvery": "Experiences per lesson",
      "growth.maxShift": "Max change from a single event",
      "affect.enabled": "Three-layer affect (core influence)",
      "rhythm.enabled": "Daily rhythm (tone by hour · quiet hours left alone)",
      "projects.enabled": "Multi-day projects",
      "projects.maxActive": "Max projects at once",
      "projects.maxStages": "Max stages per project",
      "projects.reviewAfterHours": "Auto review after finishing (hours)",
      "contact.enabled": "Contact pacing (reaching out)",
      "contact.maxPerWindow": "Max reaches per window",
      "contact.windowMinutes": "Window length (minutes)",
      "contact.minGapMinutes": "Min gap between reaches (minutes)",
      "contact.unansweredLimit": "Stop after this many unanswered",
      "contact.ownerActiveMinutes": "Owner counts as active this long after speaking (minutes)",
      "contact.expressionEveryHours": "How often to share something (hours)",
      "human.enabled": "Humanity (sins · poisons · desires · fasts · thieves)",
      "agency.enabled": "Little daily life (sleep · wake · a bite when spoken to)",
      "agency.bedMinutes": "Bedtime (minutes since midnight)",
      "agency.wakeMinutes": "Wake time (minutes since midnight)",
      "agency.research": "Look things up on her own",
      "upgrade.enabled": "Self-upgrade (check · fix)",
      "upgrade.pull": "Auto-pull upstream (runs tests, rolls back on failure)",
      "upgrade.checkEveryHours": "Check upstream every N hours",
      "upgrade.gitPath": "Path to git (blank = find it automatically)",
      "eighteen.enabled": "18-layer memory master switch",
      "eighteen.rummage": "Rummage in old memories",
      "eighteen.dream": "Offline dreaming (mull things over at night)",
      "eighteen.atlas": "Memory nebula map",
      "learning.enabled": "Self-learning (from conversations)",
      "learning.maxPerTurn": "Max learned per turn",
      "freeApi.enabled": "Show free-quota invitation",
      "freeApi.inviteUrl": "Invitation link",
      "autonomy.think": "Have her own intents",
      "autonomy.act": "Act on them / speak up",
      "autonomy.intervalSeconds": "Interval between intents (seconds)",
      "autonomy.maxPerHour": "Max intents per hour",
      "autonomy.minMotivation": "Minimum motivation",
      "shortvideo.enabled": "Short-video master switch",
      "shortvideo.defaultPlatform": "Default platform",
      "shortvideo.scrollPauseMs": "Pause per scroll (ms)",
      "shortvideo.maxScrollPerRun": "Max scrolls per run",
      "shortvideo.commentReply": "Allow comments / replies",
      "shortvideo.dmEnabled": "Allow DMs / DM replies",
      "shortvideo.publishEnabled": "Allow publishing videos",
      "shortvideo.makeEnabled": "Allow making videos",
      "shortvideo.autoDownloadFfmpeg": "Download ffmpeg automatically if missing (~80 MB)",
      "shortvideo.collectEnabled": "Allow collecting",
      "shortvideo.shareEnabled": "Allow sharing videos to owner",
      "shortvideo.ownerName": "How to call the owner",
      "shortvideo.videoOutDir": "Video output folder",
      "shortvideo.videoFontPath": "Subtitle font file",
      "shortvideo.chromePath": "Chrome/Edge executable path",
      "shortvideo.port": "Browser debug port",
      "chat.enabled": "Chat master switch",
      "chat.defaultPlatform": "Default platform",
      "chat.allowVoice": "Allow voice messages",
      "chat.allowSticker": "Allow stickers",
      "chat.allowCall": "Allow voice calls",
      "chat.seekOwner": "Allow seeking out the owner",
      "chat.ownerOnlineWindowMinutes": "Owner-online window (minutes)",
      "chat.autoReply": "Auto-reply to incoming messages (QQ only)",
      "chat.replyTimeoutSeconds": "Reply timeout (seconds)",
      "chat.onebot.baseURL": "OneBot HTTP address",
      "chat.onebot.accessToken": "OneBot access token",
      "chat.onebot.ownerId": "Owner QQ number",
      "chat.onebot.wsUrl": "OneBot WebSocket address",
      "chat.napcatDir": "NapCat (QQ) folder (blank = find it automatically)",
      "chat.napcatQQ": "The QQ Aqi uses (bot account, blank = auto)"
    }

    /**
     * 界面是英文时，拼句子用的连接符也得跟着走：中文「：（）；，」、英文 ': () ; ,'。
     * 以前这些符号写死在模板里，英文界面就成了 'Evidence：xxx'、'Owner（1）'。
     */
    function localeMarks(t) {
      const zh = /[\u4e00-\u9fff]/.test(t('beatMaintain') || '')
      return zh
        ? { en: false, c: '：', lp: '（', rp: '）', s: '；', d: '，', dash: '——', dot: '　· ', wrap: (x) => '「' + x + '」' }
        : { en: true, c: ': ', lp: ' (', rp: ')', s: '; ', d: ', ', dash: ' — ', dot: '  · ', wrap: (x) => '"' + x + '"' }
    }

    /**
     * 界面语言是英文时，服务端发来的中文标签（情绪、驱动、成长、人味、对方情绪）也换英文。
     * 只在英文界面用；中文界面仍用服务端原来那份，数据一个字段没少。
     */
    const EN_SOFT_LABELS = {
      emotion: { joy: 'joy', anger: 'anger', sorrow: 'sorrow', fear: 'fear', love: 'love', disgust: 'disgust', desire: 'desire' },
      drive: { curiosity: 'curiosity', expression: 'expression', connection: 'connection', rest: 'rest', novelty: 'novelty', control: 'control' },
      growth: { curiosity: 'curiosity', novelty: 'novelty', expression: 'expression', connection: 'connection', rest: 'rest', control: 'control', joy: 'joy', sorrow: 'sorrow', love: 'love', desire: 'desire' },
      other: { happy: 'happy', sad: 'low', anxious: 'anxious', angry: 'angry', tired: 'tired', thanks: 'grateful', neutral: 'calm' },
      word: { '很强': 'very strong', '明显': 'clear', '有一点': 'a touch' },
      human: { envy: 'envy', pride: 'pride', greed: 'greed', sloth: 'sloth', gluttony: 'gluttony', wrath: 'wrath', lust: 'lust', anger: 'anger', doubt: 'doubt', ignorance: 'ignorance', eye: 'eyes', tongue: 'tongue', ear: 'ears', nose: 'nose', mind: 'mind', body: 'body', wine: 'wine', wealth: 'wealth', temper: 'temper', anxiety: 'anxiety', hesitation: 'hesitation', desire: 'desire' },
      organ: { '心': 'heart', '肝': 'liver', '脾肺': 'spleen/lungs', '肾胆': 'kidneys/gallbladder', '肺': 'lungs', '肾': 'kidneys' },
      note: { '过喜伤心': 'too much joy strains the heart', '怒伤肝': 'anger strains the liver', '思伤脾，悲伤肺': 'worry strains the spleen, grief the lungs', '恐伤肾，惊伤胆': 'fear strains the kidneys, shock the gallbladder', '忧伤肺': 'sorrow strains the lungs', '厌恶堵心': 'disgust clogs the heart', '纵欲伤肾': 'indulgence strains the kidneys' },
    }

    /** 英文界面把概念/关键词换成英文；认不出的回原值。 */
    const labelIn = (M, kind, raw, key) => {
      if (!M || !M.en) return raw
      const table = EN_SOFT_LABELS[kind] || {}
      const k = key || raw
      return table[k] || raw
    }

    function Stat(props) {
      return h('span', { style: C.stat }, `${props.label} `, h('span', { style: C.statValue }, String(props.value)))
    }

    function Toggle(props) {
      return h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': props.checked ? 'true' : 'false',
        onClick: () => props.onChange(!props.checked),
        style: {
          ...C.button,
          borderColor: props.checked ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l2)',
          color: props.checked ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-label-secondary)',
        },
      }, props.checked ? '● ' : '○ ', props.label)
    }

    /**
     * 一行设置：左边标签，右边控件。
     * 用于把所有可配置项都摆进设置页 —— 目标要求「所有功能可设置」，
     * 所以凡是 DEFAULT_SETTINGS 里有的字段，面板上都得有入口。
     */
    function Field(props) {
      return h('div', {
        style: { display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap' },
      },
        h('span', { style: { ...C.label, marginBottom: 0, flex: '1 1 160px' } }, props.label),
        props.children,
      )
    }

    /**
     * 文本设置行：本地存草稿，失焦 / 回车才写回设置。
     * 之前是受控 + 每敲一个字就 POST 一次再整页 reload —— 回包稍慢输入框就把你打的字冲回旧值，
     * 所以「主人 QQ 输不上」。草稿在本地，写的时候只提交一次。
     */
    function TextField(props) {
      const [draft, setDraft] = React.useState(props.value ?? '')
      const [focused, setFocused] = React.useState(false)
      const commitRef = React.useRef(props.onCommit)
      commitRef.current = props.onCommit
      React.useEffect(() => { if (!focused) setDraft(props.value ?? '') }, [props.value, focused])
      // 停手 700ms 自动存一次（不整页 reload，草稿不会被冲掉）——打完字直接切页/关页也不会丢
      React.useEffect(() => {
        if (!focused) return undefined
        if (draft === (props.value ?? '')) return undefined
        const timer = setTimeout(() => { const fn = commitRef.current; if (fn) fn(draft) }, 700)
        return () => clearTimeout(timer)
      }, [draft, focused])
      const commit = () => {
        if (draft !== (props.value ?? '')) props.onCommit(draft)
      }
      return h('input', {
        style: { ...C.input, ...(props.style || {}) },
        type: props.type || 'text',
        inputMode: props.inputMode,
        placeholder: props.placeholder,
        value: draft,
        spellCheck: false,
        autoComplete: 'off',
        onFocus: () => setFocused(true),
        onBlur: () => { setFocused(false); commit() },
        onChange: (event) => setDraft(event.target.value),
        onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } },
      })
    }

    /**
     * 数字设置行：真的做到「失焦或回车才写」。
     * 之前注释这么写、代码却在 onChange 里逐字 saveSettings → POST + 整页 reload，
     * 打字被回包冲回去（输入框叫你打的字吃掉了）。草稿放本地，提交只发生一次。
     */
    function NumberField(props) {
      const text = (v) => (v === undefined || v === null ? '' : String(v))
      const [draft, setDraft] = React.useState(text(props.value))
      const [focused, setFocused] = React.useState(false)
      React.useEffect(() => { if (!focused) setDraft(text(props.value)) }, [props.value, focused])
      const commit = () => {
        const raw = draft.trim()
        if (raw === '' || !Number.isFinite(Number(raw))) { setDraft(text(props.value)); return }
        let n = Number(raw)
        if (props.min !== undefined) n = Math.max(Number(props.min), n)
        if (props.max !== undefined) n = Math.min(Number(props.max), n)
        setDraft(String(n))
        if (n !== Number(props.value) && props.onChange) props.onChange(n)
      }
      return h('input', {
        style: { ...C.input, flex: '0 0 120px', minWidth: 90, ...(props.style || {}) },
        type: 'number',
        min: props.min,
        max: props.max,
        step: props.step,
        value: draft,
        disabled: props.disabled,
        onFocus: () => setFocused(true),
        onBlur: () => { setFocused(false); commit() },
        onChange: (event) => setDraft(event.target.value),
        onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } },
      })
    }

    /** 环形/条形 HUD 读数：一个名字 + 0..1 值 + 一行说明。 */
    function Gauge(props) {
      const value = Math.max(0, Math.min(1, Number(props.value) || 0))
      const pct = Math.round(value * 100)
      const color = props.color || THEME.accent
      return h('div', { style: { minWidth: 118, flex: '1 1 118px' } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 } },
          h('span', { style: { color: THEME.inkDim } }, props.label),
          h('span', { style: { color, fontVariantNumeric: 'tabular-nums', fontWeight: 600 } }, `${pct}%`),
        ),
        h('div', { style: { height: 6, borderRadius: 3, background: 'rgba(90,209,255,0.12)', overflow: 'hidden' } },
          h('div', { style: { width: `${pct}%`, height: '100%', borderRadius: 3, background: color, boxShadow: `0 0 8px ${color}` } }),
        ),
      )
    }

    /**
     * 鲸鱼状态 HUD（参考「流浪地球」面板）：
     * 情绪 / 驱动 / 困倦（生命状态） / 记忆块数 / 影响计数。
     * 全是 /state 里已有的真实数据，不编数。
     */
    function WhaleHud(props) {
      const s = props.state
      const t = props.t
      const M = localeMarks(t)
      if (!s) return null
      const emo = (s.emotion && s.emotion.emotions) || {}
      const drv = (s.emotion && s.emotion.drives) || {}
      const life = s.lifeState || {}
      const birthday = s.emotion && s.emotion.at ? new Date(s.emotion.at) : new Date()
      const topEmotions = Object.keys(emo)
        .map((k) => ({ key: k, label: labelIn(M, 'emotion', (s.emotionLabels && s.emotionLabels[k]) || k, k), v: Number(emo[k]) || 0 }))
        .sort((a, b) => b.v - a.v).slice(0, 3)
      const topDrives = Object.keys(drv)
        .map((k) => ({ key: k, label: labelIn(M, 'drive', (s.driveLabels && s.driveLabels[k]) || k, k), v: Number(drv[k]) || 0 }))
        .sort((a, b) => b.v - a.v).slice(0, 3)
      const sleepy = Number(life.sleepiness) || 0
      const sleepyColor = sleepy >= 7 ? THEME.warn : THEME.accent
      const mem = s.memory || {}
      return h('div', {
        style: {
          marginBottom: 12, padding: '14px 16px', borderRadius: 14,
          border: `1px solid ${THEME.accentLine}`,
          background: 'radial-gradient(circle at 12% 0%, rgba(90,209,255,0.16), rgba(8,16,28,0.7) 60%)',
        },
      },
        // 第一行：名字 + 一句话状态
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8, marginBottom: 10 } },
          h('div', { style: { fontSize: 15, fontWeight: 700, letterSpacing: '0.06em' } }, t('hudTitle')),
          h('div', { style: { fontSize: 12, color: THEME.inkDim, fontVariantNumeric: 'tabular-nums' } },
            `${t('hudNow')} ${String(birthday.getHours()).padStart(2, '0')}:${String(birthday.getMinutes()).padStart(2, '0')}  ·  ${life.asleep ? t('hudAsleep') : t('hudAwake')}`),
        ),
        // 情绪 & 驱动 & 困倦 & 记忆 四条 gauge
        h('div', { style: { display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 10 } },
          h(Gauge, { label: `${t('hudEmotion')} · ${topEmotions[0] ? topEmotions[0].label : '-'}`, value: topEmotions[0] ? topEmotions[0].v : 0 }),
          h(Gauge, { label: `${t('hudDrive')} · ${topDrives[0] ? topDrives[0].label : '-'}`, value: topDrives[0] ? topDrives[0].v : 0 }),
          h(Gauge, { label: t('hudSleepy'), value: sleepy / 10, color: sleepyColor }),
          h(Gauge, { label: t('hudMemory'), value: Math.min(1, (Number(mem.chunks) || 0) / 20000) }),
        ),
        // 第二行：数字读数（等宽）+ 情绪/驱动 chips
        h('div', { style: { display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 12, color: THEME.inkDim, fontVariantNumeric: 'tabular-nums' } },
          h('span', {}, `${t('hudMemory')} ${Number(mem.chunks) || 0}`),
          h('span', {}, `${t('hudMind')} ${(s.mindTree && s.mindTree.total) || 0}`),
          h('span', {}, `${t('hudInfluence')} ${(s.influence && s.influence.total) || 0}`),
          h('span', {}, `${t('hudLearned')} ${(s.learning && s.learning.total) || 0}`),
        ),
        h('div', { style: { marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' } },
          topEmotions.map((e) => h('span', { key: 'e-' + e.key, style: { fontSize: 11, padding: '2px 8px', borderRadius: 999, background: THEME.accentSoft, border: `1px solid ${THEME.line}` } }, `${e.label} ${(e.v * 100).toFixed(0)}`)),
          topDrives.map((d) => h('span', { key: 'd-' + d.key, style: { fontSize: 11, padding: '2px 8px', borderRadius: 999, background: 'rgba(90,209,255,0.06)', border: `1px solid ${THEME.line}`, color: THEME.inkDim } }, `${d.label} ${(d.v * 100).toFixed(0)}`)),
        ),
        // 成长印记：经历把阿栖一点点变成现在的样子
        (s.growth && s.growth.traits && Object.keys(s.growth.traits).length > 0)
          ? h('div', { style: { marginTop: 10, paddingTop: 8, borderTop: `1px solid ${THEME.line}` } },
              h('div', { style: { fontSize: 12, color: THEME.inkDim, marginBottom: 4 } },
                `${t('growthTitle')} · ${t('growthExperience')} ${Number(s.growth.experienceCount) || 0}`),
              h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 4 } },
                Object.entries(s.growth.traits).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => h('span', {
                  key: 'g-' + k,
                  style: { fontSize: 11, padding: '2px 8px', borderRadius: 999, background: 'rgba(255,180,84,0.12)', border: `1px solid ${THEME.warn}`, color: THEME.warn },
                }, `${labelIn(M, 'growth', (s.growthLabels && s.growthLabels[k]) || k, k)} ${Math.round(Number(v) * 100)}%`)),
              ),
              ((s.growth.lessons || []).length > 0
                ? h('div', { style: { fontSize: 12, color: THEME.ink } },
                    `${t('growthLesson')}${M.c}${s.growth.lessons.slice(-2).map((x) => x.text).join(M.s)}`)
                : null),
            )
          : null,
      )
    }

    function makePage(rt) {
      const t = rt.t

      return function WhaleSettingsPage() {
        // 每次渲染现算：界面语言切换后（测试里也是）不用重建页面也能跟上，不能在建页那一刻就定死。
        const M = localeMarks(t)
        const [state, setState] = React.useState(null)
        const [tab, setTab] = React.useState('persona')
        const [busy, setBusy] = React.useState(false)
        const [notice, setNotice] = React.useState('')
        const [error, setError] = React.useState('')

        const [persona, setPersona] = React.useState('')
        const [stimulus, setStimulus] = React.useState('')
        const [memoQuery, setMemoQuery] = React.useState('')
        const [memoHits, setMemoHits] = React.useState(null)
        const [memoText, setMemoText] = React.useState('')
        const [mindText, setMindText] = React.useState('')
        const [mindNodes, setMindNodes] = React.useState([])
        const [mindParent, setMindParent] = React.useState(null)
        const [svText, setSvText] = React.useState('')
        const [svResult, setSvResult] = React.useState('')
        const [svIndex, setSvIndex] = React.useState(0)
        const [svFile, setSvFile] = React.useState('')
        const [svDuration, setSvDuration] = React.useState(30)
        // 分镜稿：一行一段，格式「标题｜旁白」。留空则由主题自动切段。
        const [svScenes, setSvScenes] = React.useState('')
        const [chatText, setChatText] = React.useState('')
        const [chatResult, setChatResult] = React.useState('')
        const [qqLogin, setQqLogin] = React.useState(null)
        const [learnText, setLearnText] = React.useState('')
        const [learnResult, setLearnResult] = React.useState('')
        const [health, setHealth] = React.useState(null)
        const [chatGroup, setChatGroup] = React.useState('')

        const load = React.useCallback(async () => {
          setError('')
          try {
            const data = await call('/state')
            setState(data)
            setPersona(data.settings.persona || '')
          } catch (caught) {
            setError(String(caught.message || caught))
          }
        }, [])

        React.useEffect(() => { load() }, [])

        // 在「聊天」页时自动看 QQ 登录态：未登录会拿到二维码；已登录就停。
        React.useEffect(() => {
          if (tab !== 'chat') return undefined
          let alive = true
          const pull = async () => {
            try { const r = await call('/qq/login'); if (alive) setQqLogin(r) } catch {}
          }
          pull()
          const timer = setInterval(() => { if (alive) pull() }, 4000)
          return () => { alive = false; clearInterval(timer) }
        }, [tab])

        const run = async (fn, message) => {
          setBusy(true)
          setError('')
          setNotice('')
          try {
            const out = await fn()
            setNotice(message || (typeof out === 'string' && out) || t('actionDone'))
            await load()
          } catch (caught) {
            setError(String(caught.message || caught))
          } finally {
            setBusy(false)
          }
        }

        const saveSettings = (patch, message) => run(
          () => call('/settings', { method: 'POST', body: JSON.stringify(patch) }),
          message ?? t('saved'),
        )

        if (state === null) {
          return h(Card, {}, h('p', { style: C.hint }, error || t('loading')))
        }

        const settings = state.settings
        const emotion = state.emotion
        // 界面里会直接碰到不少内部枚举值（kind / role / source / action / reason…）。
        // 认得的翻成人话，认不出的才回退原值——不丢信息，也不把英文键名糊到用户脸上。
        const camel = (s) => String(s ?? '').split(/[-_\s]+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('')
        const enumLabel = (prefix, raw) => {
          const value = String(raw ?? '')
          if (!value) return ''
          const key = prefix + camel(value)
          const text = t(key)
          return text && text !== key ? text : value
        }
        // 影响总线最近一条是「源:动作」两段式（maintain:ran / sv:like / chat:reply…），按两段各自翻。
        const influenceLabel = (key) => {
          const raw = String(key ?? '')
          if (!raw) return ''
          const [src, ...rest] = raw.split(':')
          const act = rest.join(':')
          const left = enumLabel('infSource', src)
          const right = act ? enumLabel('infAction', act) : ''
          return right ? `${left} · ${right}` : left
        }
        // 心跳的「多久以前」：真机上 QQ 回话一次之后几万秒没动，印成「62008 秒前」谁也读不出来。
        // 认得出的大单位用中文说（刚刚 / 几分钟前 / 几小时前 / 几天前），其他语言保持同一结构。
        const agoText = (agoSec) => {
          const s = Math.max(0, Number(agoSec) || 0)
          const isZh = !/^[\x20-\x7E]+$/.test(t('beatMaintain') || '')
          if (s < 60) return isZh ? '刚刚' : 'just now'
          if (s < 3600) return isZh ? `${Math.floor(s / 60)} 分钟前` : `${Math.floor(s / 60)} min ago`
          if (s < 86400) return isZh ? `${Math.floor(s / 3600)} 小时前` : `${Math.floor(s / 3600)} h ago`
          return isZh ? `${Math.floor(s / 86400)} 天前` : `${Math.floor(s / 86400)} d ago`
        }
        const tabs = [
          ['persona', t('tabPersona')],
          ['mood', t('tabMood')],
          ['memory', t('tabMemory')],
          ['auto', t('tabAuto')],
          ['mind', t('tabMind')],
          ['sv', t('tabSv')],
          ['chat', t('tabChat')],
          ['learn', t('tabLearn')],
          ['maint', t('tabMaint')],
          ['all', t('tabAll')],
        ]

        const header = h(Card, {},
          h('div', { style: { ...C.row, justifyContent: 'space-between' } },
            h('div', {},
              h('h2', { style: C.title }, t('title')),
              h('p', { style: C.sub }, t('subtitle')),
            ),
            h('div', { style: C.row },
              h(Toggle, {
                checked: settings.enabled !== false,
                label: t('enabled'),
                onChange: (value) => saveSettings({ enabled: value }),
              }),
              h('button', { type: 'button', style: C.button, onClick: () => load() }, t('reload')),
            ),
          ),
          error ? h('div', { style: C.error }, `${t('error')}: ${error}`) : null,
          notice ? h('div', { style: C.ok }, notice) : null,
        )

        const tabBar = h('div', { style: C.tabs },
          tabs.map(([key, label]) => h('button', {
            key,
            type: 'button',
            style: key === tab ? C.tabActive : C.tab,
            onClick: () => setTab(key),
          }, label)),
        )
        // 回执条：钉在页签下面（原来只在顶部 header，长页签里点了按钮根本看不到）
        // /state 被降级兜底时（有字段算错）在页头明确告知，而不是静默当没事
        const degradedBanner = state && state.degraded
          ? h('div', { style: { ...C.error, marginTop: 6 } }, t('degradedPrefix') + String(state.error || ''))
          : null
        // 上游有新版：在任何页签顶部都提示一下，点一下直接跳去「自主」页更新
        const ups = (state.autonomy && state.autonomy.agency && state.autonomy.agency.upgrades) || {}
        const updateBanner = ups.upstream && ups.upstream.ok && ups.upstream.behind && tab !== 'auto'
          ? h('div', {
              style: {
                marginBottom: 10, padding: '8px 12px', borderRadius: 8, fontSize: 13, lineHeight: 1.5,
                border: '1px solid ' + neatLine(), color: THEME.ink, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
              },
            },
              h('span', {}, '↑ ' + t('updateAvail')),
              h('button', { type: 'button', style: C.button, onClick: () => setTab('auto') }, t('updateAvailGo')),
            )
          : null
        const feedback = (busy || error || notice)
          ? h('div', {
              style: {
                position: 'sticky', top: 0, zIndex: 5, marginBottom: 10, padding: '8px 12px', borderRadius: 8,
                fontSize: 13, lineHeight: 1.5,
                border: '1px solid ' + (error ? 'rgba(255,120,120,.55)' : neatLine()),
                background: error ? 'rgba(80,20,26,.92)' : 'rgba(10,28,44,.92)',
                color: error ? '#ffd6d6' : '#d9f1ff',
              },
            },
              busy ? t('actionWorking') : (error ? t('error') + ': ' + error : notice),
            )
          : null
        function neatLine() { return 'rgba(90,209,255,.35)' }

        let body = null

        if (tab === 'persona') {
          // 「人物卡」：身份（人格文本）+ 当前状态（困倦/醒着 → 来自 life）+ 相关计数。
          // 参考用户给的人物卡（AstrBot 初初·人物卡：困倦 7/10 · 正在睡 · 07:00）。
          const lifeNow = state.lifeState || {}
          const lifeLine = state.life || ''
          body = h(Card, {},
            h('div', { style: { fontSize: 14, fontWeight: 700, marginBottom: 6, letterSpacing: '0.04em' } }, t('cardTitle')),
            h('div', { style: { ...C.item, marginBottom: 10 } },
              h('div', { style: { fontSize: 12, color: THEME.inkDim, marginBottom: 4 } }, t('cardNow')),
              h('div', { style: { fontSize: 14, letterSpacing: '0.02em' } }, lifeLine || `${t('hudSleepy')} ${Math.round(Number(lifeNow.sleepiness) || 0)}/10`),
              h('div', { style: { fontSize: 12, color: THEME.inkDim, marginTop: 6 } },
                `${t('hudMemory')} ${(state.memory && state.memory.chunks) || 0}  ·  ${t('hudMind')} ${(state.mindTree && state.mindTree.total) || 0}  ·  ${t('hudLearned')} ${(state.learning && state.learning.total) || 0}`),
            ),
            // 机制：人格卡不是贴纸 —— 展示/调节现在是怎么活的
            h('div', { style: { ...C.item, marginBottom: 10 } },
              h('div', { style: { fontSize: 12, color: THEME.inkDim, marginBottom: 4 } }, t('cardMechanism')),
              h('div', { style: { fontSize: 12, lineHeight: 1.8 } },
                `${t('mechEmotion')} ${t('mechRest')} · ${t('mechGrowth')}`),
              h('div', { style: { ...C.row, marginTop: 6 } },
                h(Field, { label: t('growthEnabled') },
                  h(Toggle, {
                    checked: (settings.growth && settings.growth.enabled) !== false,
                    label: (settings.growth && settings.growth.enabled) !== false ? t('on') : t('off'),
                    onChange: (value) => saveSettings({ growth: { enabled: value } }),
                  }),
                ),
                h(Field, { label: t('growthEvery') },
                  h(NumberField, {
                    min: 1, max: 20, value: (settings.growth && settings.growth.lessonEvery) ?? 3,
                    onChange: (value) => saveSettings({ growth: { lessonEvery: value } }),
                  }),
                ),
              ),
              h('div', { style: { fontSize: 11, color: THEME.inkDim, marginTop: 4 } }, t('growthHint')),
            ),
            h('p', { style: C.hint }, t('personaHint')),
            h('textarea', {
              style: C.textarea,
              value: persona,
              onChange: (event) => setPersona(event.target.value),
            }),
            h('div', { style: { ...C.row, marginTop: 10, justifyContent: 'flex-end' } },
              h('button', {
                type: 'button',
                style: C.buttonPrimary,
                disabled: busy,
                onClick: () => saveSettings({ persona }),
              }, busy ? t('saving') : t('save')),
            ),
          )
        }

        if (tab === 'mood') {
          const sliders = []
          for (const key of state.emotions) {
            sliders.push(h('div', { key: `e-${key}`, style: { marginBottom: 8 } },
              h('label', { style: C.label }, `${labelIn(M, 'emotion', state.emotionLabels[key], key)} (${key})  ${(emotion.emotions[key] * 100).toFixed(0)}`),
              h('input', {
                type: 'range', min: 0, max: 100, value: Math.round(emotion.emotions[key] * 100),
                style: { width: '100%' },
                onChange: (event) => {
                  const value = Number(event.target.value) / 100
                  run(() => call('/emotion', { method: 'POST', body: JSON.stringify({ set: { [key]: value } }) }))
                },
              }),
            ))
          }
          for (const key of state.drives) {
            sliders.push(h('div', { key: `d-${key}`, style: { marginBottom: 8 } },
              h('label', { style: C.label }, `${labelIn(M, 'drive', state.driveLabels[key], key)} (${key})  ${(emotion.drives[key] * 100).toFixed(0)}`),
              h('input', {
                type: 'range', min: 0, max: 100, value: Math.round(emotion.drives[key] * 100),
                style: { width: '100%' },
                onChange: (event) => {
                  const value = Number(event.target.value) / 100
                  run(() => call('/emotion', { method: 'POST', body: JSON.stringify({ set: { [key]: value } }) }))
                },
              }),
            ))
          }
          body = h(Card, {},
            h('p', { style: C.hint }, t('moodHint')),
            h('div', { style: C.item }, state.mood || t('none')),
            // 七情六欲滑杆：0.37.x 一次改版把 `sliders` 建好了却没挂回页面，情绪/驱动的数值从此只能看不能调。
            h('div', { style: { marginTop: 12 } }, sliders),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('input', {
                style: C.input,
                placeholder: t('stimulusPlaceholder'),
                value: stimulus,
                onChange: (event) => setStimulus(event.target.value),
              }),
              h('button', {
                type: 'button', style: C.buttonPrimary, disabled: busy,
                onClick: () => run(
                  () => call('/emotion', { method: 'POST', body: JSON.stringify({ stimulus }) }),
                  t('saved'),
                ),
              }, t('apply')),
            ),
            // 三层情感：对方此刻的情绪（共情评估）+ 牵挂账本
            (() => {
              const aff = state.affect || {}
              const other = aff.other
              const concerns = (state.concerns && state.concerns.pending) || []
              // 「三层情感」「生活节律」「跨日项目」关了以后这块别再把旧数据摆出来。
              const affOn = aff.enabled !== false
              const rhyOn = !state.rhythm || state.rhythm.enabled !== false
              const pjOn = !state.projects || state.projects.enabled !== false
              return h('div', { style: { ...C.item, marginTop: 12 } },
                affOn ? h('div', { style: { fontSize: 12, color: THEME.inkDim, marginBottom: 4 } }, t('affectTitle')) : null,
                affOn ? h('div', { style: { fontSize: 13 } },
                  other && other.key && other.key !== 'neutral'
                    ? `${t('affectOther')}${M.c}${labelIn(M, 'other', other.label || other.key, other.key)}${M.lp}${Math.round((Number(other.intensity) || 0) * 100)}%${M.rp}`
                    : `${t('affectOther')}${M.c}${t('none')}`) : null,
                affOn ? h('div', { style: { fontSize: 12, color: THEME.inkDim, marginTop: 6 } },
                  concerns.length > 0
                    ? `${t('affectConcerns')}${M.c}${concerns.slice(-3).map((c) => c.text.slice(0, 30)).join(M.s)}`
                    : `${t('affectConcerns')}${M.c}${t('none')}`) : null,
                rhyOn ? h('div', { style: { fontSize: 12, color: THEME.inkDim, marginTop: 6 } },
                  `${t('rhythmNow')}${M.c}${(state.rhythm && state.rhythm.rendered) || t('none')}${state.rhythm && state.rhythm.quiet ? t('rhythmQuiet') : ''}`) : null,
                pjOn ? (() => {
                  const pj = (state.projects && state.projects.items) || []
                  if (pj.length === 0) return h('div', { style: { fontSize: 12, color: THEME.inkDim, marginTop: 6 } }, `${t('projectsNow')}${M.c}${t('none')}`)
                  return h('div', { style: { marginTop: 10, borderTop: '1px solid rgba(255,255,255,.08)', paddingTop: 8 } },
                    h('div', { style: { fontSize: 12, color: THEME.inkDim, marginBottom: 4 } }, t('projectsNow')),
                    ...pj.map((p) => {
                      const cs = p.currentStage || null
                      const stages = (p.stages || [])
                      const stageWord = (s) => s === 'running' ? t('projectStageDoing') : s === 'done' ? t('projectStageDone') : t('projectStagePending')
                      return h('div', { key: 'proj-' + p.id, style: { fontSize: 12, color: THEME.inkDim, marginTop: 4 } },
                        h('div', { style: { fontSize: 13, color: THEME.ink } }, p.title),
                        p.reason ? h('div', {}, p.reason) : null,
                        cs ? h('div', {}, `${t('projectNow')}${M.c}${t('projectStage')} ${cs.n}${cs.title ? M.wrap(cs.title) : ''} · ${stageWord(cs.status)}`) : null,
                        ...stages.map((s) => h('div', { key: 'st' + s.n }, `${t('projectStage')} ${s.n}${s.title ? M.c + s.title : M.c + t('projectNoTitle')} · ${stageWord(s.status)}`)),
                      )
                    }),
                  )
                })() : null,
                h('div', { style: { fontSize: 12, color: THEME.inkDim, marginTop: 6 } },
                  (() => {
                    const c = state.contact
                    if (!c || c.enabled === false) return `${t('contactNow')}${M.c}${t('contactOff')}`
                    if (c.canContact) return `${t('contactNow')}${M.c}${t('contactOk')}`
                    const why = { 'owner-chatting': 'contactWhyOwnerChatting', unanswered: 'contactWhyUnanswered', 'too-soon': 'contactWhyTooSoon', quota: 'contactWhyQuota' }[c.reason]
                    return `${t('contactNow')}${M.c}${t('contactBlocked')}${why ? M.dash + t(why).replace('{n}', String(Number(c.windowMinutes) || 120)) : ''}`
                  })()),
              )
            })(),
            // 人性六边形（七宗罪·五毒·六欲·四戒·四贼）：由当前情绪/驱动/生命状态实时算出
            (() => {
              const hm = state.human
              if (!hm || hm.enabled === false) return null
              const top = (list) => (list || []).filter((x) => Number(x.value) >= 0.3).sort((a, b) => b.value - a.value).slice(0, 2)
              const line = (name, list) => {
                const t2 = top(list)
                return t2.length > 0 ? `${name}${M.c}${t2.map((x) => `${labelIn(M, 'human', x.label, x.key)} ${labelIn(M, 'word', x.text || '', x.text || '')}${M.lp}${Math.round(Number(x.value) * 100)}%${M.rp}`).join(M.d)}` : `${name}${M.c}—`
              }
              const labels = ['sins', 'poisons', 'desires', 'fasts', 'thieves']
              return h('div', { style: { ...C.item, marginTop: 12 } },
                h('div', { style: { fontSize: 12, color: THEME.inkDim, marginBottom: 4 } }, t('humanTitle')),
                ...labels.map((k) => h('div', { key: k, style: { fontSize: 12, color: THEME.inkDim, marginTop: 4 } }, line(t('human_' + k) || k, hm[k]))),
                ...((hm.organs || []).length > 0 ? [h('div', { key: 'organs', style: { fontSize: 12, color: THEME.inkDim, marginTop: 4 } }, `${t('human_organs')}${M.c}${hm.organs.map((o) => `${labelIn(M, 'emotion', o.label, o.emotion)}→${labelIn(M, 'organ', o.organ)}`).join(M.d)}`)] : []),
              )
            })(),
          )
        }

        if (tab === 'memory') {
          const brain = (state.memory && state.memory.brain) || {}
          const brainCfg = (settings.memory && settings.memory.brain) || {}
          body = h(Card, {},
            h('p', { style: C.hint }, t('memoryHint')),
            h('div', { style: { marginBottom: 10 } },
              h(Stat, { label: t('memoryStats'), value: state.memory.chunks }),
              h(Stat, { label: t('memoryTokens'), value: state.memory.tokens }),
              h(Stat, { label: t('memoryChars'), value: state.memory.chars }),
            ),
            // 类人脑记忆：正在淡忘多少、多少已经巩固、连出多少联想
            h('div', { style: { marginBottom: 10 } },
              h(Stat, { label: t('brainSemantic'), value: brain.semantic ?? 0 }),
              h(Stat, { label: t('brainForgotten'), value: brain.forgotten ?? 0 }),
              h(Stat, { label: t('brainLinks'), value: brain.links ?? 0 }),
              h(Stat, { label: t('brainAvgAct'), value: brain.avgActivation ?? 0 }),
            ),
            // 经历记忆分层：细节 / 概要 / 淡出 / 保留
            (() => {
              const layers = (state.memory && state.memory.layers) || {}
              return h('div', { style: { marginBottom: 10 } },
                h(Stat, { label: t('layerDetail'), value: layers.detail ?? 0 }),
                h(Stat, { label: t('layerSummary'), value: layers.summary ?? 0 }),
                h(Stat, { label: t('layerFaded'), value: layers.faded ?? 0 }),
                h(Stat, { label: t('layerKept'), value: layers.kept ?? 0 }),
              )
            })(),
            h(Field, { label: t('layersEnabled') },
              h(Toggle, {
                checked: (settings.memory && settings.memory.layers && settings.memory.layers.enabled) !== false,
                label: (settings.memory && settings.memory.layers && settings.memory.layers.enabled) !== false ? t('on') : t('off'),
                onChange: (value) => saveSettings({ memory: { layers: { enabled: value } } }),
              }),
            ),
            h(Field, { label: t('brainEnabled') },
              h(Toggle, {
                checked: brainCfg.enabled !== false,
                label: brainCfg.enabled !== false ? t('on') : t('off'),
                onChange: (value) => saveSettings({ memory: { brain: { enabled: value } } }),
              }),
            ),
            h(Field, { label: t('brainHalfLife') },
              h(NumberField, {
                min: 1, max: 365, value: brainCfg.halfLifeDays ?? 12,
                onChange: (value) => saveSettings({ memory: { brain: { halfLifeDays: value } } }),
              }),
            ),
            h(Field, { label: t('brainSemanticHalfLife') },
              h(NumberField, {
                min: 1, max: 3650, value: brainCfg.semanticHalfLifeDays ?? 60,
                onChange: (value) => saveSettings({ memory: { brain: { semanticHalfLifeDays: value } } }),
              }),
            ),
            h(Field, { label: t('brainConsolidateAt') },
              h(NumberField, {
                min: 1, max: 20, value: brainCfg.consolidateAt ?? 3,
                onChange: (value) => saveSettings({ memory: { brain: { consolidateAt: value } } }),
              }),
            ),
            // 记忆的四个可配置项（之前只有统计、没有设置入口）
            h(Field, { label: t('memoryEnabled') },
              h(Toggle, {
                checked: settings.memory?.enabled !== false,
                label: settings.memory?.enabled !== false ? t('on') : t('off'),
                onChange: (value) => saveSettings({ memory: { enabled: value } }),
              }),
            ),
            h(Field, { label: t('recallLimit') },
              h(NumberField, {
                min: 1, max: 30, value: settings.memory?.recallLimit ?? 6,
                onChange: (value) => saveSettings({ memory: { recallLimit: value } }),
              }),
            ),
            h(Field, { label: t('maxChars') },
              h(NumberField, {
                min: 200, max: 20000, step: 100, value: settings.memory?.maxChars ?? 1400,
                onChange: (value) => saveSettings({ memory: { maxChars: value } }),
              }),
            ),
            h(Field, { label: t('backfill') },
              h(Toggle, {
                checked: settings.memory?.backfill !== false,
                label: settings.memory?.backfill !== false ? t('on') : t('off'),
                onChange: (value) => saveSettings({ memory: { backfill: value } }),
              }),
            ),
            h(Field, { label: t('maxSessions') },
              h(NumberField, {
                min: 1, max: 500, value: settings.memory?.maxSessions ?? 40,
                onChange: (value) => saveSettings({ memory: { maxSessions: value } }),
              }),
            ),
            h('div', { style: C.row },
              h('input', {
                style: C.input,
                placeholder: t('searchPlaceholder'),
                value: memoQuery,
                onChange: (event) => setMemoQuery(event.target.value),
              }),
              h('button', {
                type: 'button', style: C.button, disabled: busy,
                onClick: () => run(async () => {
                  const result = await call(`/memories?q=${encodeURIComponent(memoQuery)}&limit=10`)
                  setMemoHits(result.hits || [])
                }),
              }, t('search')),
            ),
            memoHits === null ? null : h('div', { style: C.list },
              memoHits.length === 0
                ? h('div', { style: C.item }, t('searchEmpty'))
                : memoHits.map((hit, index) => h('div', { key: index, style: C.item },
                  h('div', { style: C.label }, `${hit.sessionId || '-'} #${hit.seq}  ${enumLabel('role', hit.role)}  ${hit.score}`),
                  hit.text,
                )),
            ),
            h('div', { style: { ...C.row, marginTop: 12 } },
              h('input', {
                style: C.input,
                placeholder: t('rememberPlaceholder'),
                value: memoText,
                onChange: (event) => setMemoText(event.target.value),
              }),
              h('button', {
                type: 'button', style: C.button, disabled: busy,
                onClick: () => run(async () => {
                  await call('/remember', { method: 'POST', body: JSON.stringify({ text: memoText }) })
                  setMemoText('')
                }, t('saved')),
              }, t('remember')),
            ),
          )
        }

        if (tab === 'auto') {
          const intents = (state.autonomy && state.autonomy.intents) || []
          body = h(Card, {},
            h('p', { style: C.hint }, t('autoHint')),
            h('div', { style: C.row },
              h(Toggle, {
                checked: settings.autonomy.think !== false,
                label: t('autoThink'),
                onChange: (value) => saveSettings({ autonomy: { think: value } }),
              }),
              h(Toggle, {
                checked: settings.autonomy.act === true,
                label: t('autoAct'),
                onChange: (value) => saveSettings({ autonomy: { act: value } }),
              }),
            ),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('label', { style: C.label }, t('interval')),
              h(NumberField, {
                style: { flex: '0 0 100px' }, min: 60, value: settings.autonomy.intervalSeconds,
                onChange: (value) => saveSettings({ autonomy: { intervalSeconds: value } }),
              }),
              h('label', { style: C.label }, t('minMotivation')),
              h(NumberField, {
                style: { flex: '0 0 100px' }, min: 0, max: 1, step: 0.05, value: settings.autonomy.minMotivation,
                onChange: (value) => saveSettings({ autonomy: { minMotivation: value } }),
              }),
              h('label', { style: C.label }, t('maxPerHour')),
              h(NumberField, {
                style: { flex: '0 0 100px' }, min: 0, max: 60, step: 1,
                value: settings.autonomy.maxPerHour ?? 2,
                onChange: (value) => saveSettings({ autonomy: { maxPerHour: value } }),
              }),
            ),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('button', {
                type: 'button', style: C.buttonPrimary, disabled: busy,
                onClick: () => run(async () => {
                  await call('/autonomy', { method: 'POST', body: JSON.stringify({ act: false }) })
                }, t('saved')),
              }, t('makeIntent')),
            ),
            h('p', { style: { ...C.label, marginTop: 12 } }, t('recentIntents')),
            h('div', { style: C.list },
              intents.length === 0
                ? h('div', { style: C.item }, t('none'))
                : intents.slice().reverse().map((intent, index) => h('div', { key: index, style: C.item },
                  `[${enumLabel('drive', intent.drive)}] ${intent.text}  ·  ${intent.motivation}`,
                )),
            ),
            (() => {
              const ag = (state.autonomy && state.autonomy.agency) || {}
              const agenda = ag.agenda || []
              const notes = ag.notebook || []
              const audit = ag.voiceAudit || []
              const fails = ag.failures || {}
              const hb = ag.heartbeat || {}
              const line = { fontSize: 12, color: THEME.inkDim, marginTop: 4, whiteSpace: 'pre-wrap' }
              return h('div', { style: { marginTop: 16, borderTop: '1px solid rgba(255,255,255,.08)', paddingTop: 10 } },
                h('div', { style: { fontSize: 13, marginBottom: 6 } }, t('agencyTitle')),
                h('div', { style: C.label }, t('agendaTitle')),
                agenda.length === 0
                  ? h('div', { style: line }, t('agendaEmpty'))
                  : agenda.map((a) => h('div', { key: a.id, style: { ...C.item, marginTop: 4 } },
                    `${a.title}  ·  ${t('status' + a.status.charAt(0).toUpperCase() + a.status.slice(1)) || a.status}${a.why ? '  ·  ' + a.why : ''}`,
                    a.closeWhy ? h('div', { style: line }, `${t('agendaWhyClosed')}${String(a.closeWhy).slice(0, 120)}`) : null,
                    ...(a.steps || []).slice(-2).map((st, i) => h('div', { key: i, style: line }, `  ${enumLabel('step', st.kind)}${M.c}${String(st.text).slice(0, 140)}`)),
                  )),
                h('div', { style: { ...C.label, marginTop: 10 } }, t('notebookTitle')),
                notes.length === 0 ? h('div', { style: line }, t('none')) : notes.map((n, i) => h('div', { key: i, style: line }, String(n.text).slice(0, 180))),
                h('div', { style: { ...C.label, marginTop: 10 } }, t('researchTitle')),
                ag.research
                  ? (() => {
                    const r = ag.research
                    const rs = r.results || []
                    const papers = rs.filter((x) => x.source === 'openalex' || x.source === 'europepmc' || x.source === 'crossref').length
                    const what = papers === 0 ? t('researchNResults') : papers === rs.length ? t('researchNPapers') : t('researchMixed').replace('{n}', String(papers))
                    const head = `${r.query || '—'}  ·  ${!r.ok ? t('researchNotFound') + (r.error || '') : r.relevant === false ? t('researchOffTopic').replace('{n}', String(rs.length)) : rs.length + what}`
                    // 查到的能点开看原文（只认 http/https；旧 state 没 url 的照旧只写标题）
                    const items = r.ok && r.relevant !== false ? rs.slice(0, 3) : []
                    return h('div', null,
                      h('div', { style: line }, head),
                      ...items.map((x, i) => {
                        const label = `${M.dot}${x.title}${x.year ? M.lp + x.year + (x.citedBy ? t('researchCited').replace('{n}', String(x.citedBy)) : '') + M.rp : ''}`
                        const href = typeof x.url === 'string' && /^https?:\/\//i.test(x.url) ? x.url : ''
                        return h('div', { key: 'rs' + i, style: { ...line, marginTop: 2 } },
                          href
                            ? h('a', { href, target: '_blank', rel: 'noopener noreferrer', style: { color: THEME.accent, textDecoration: 'none' } }, label)
                            : label)
                      }))
                  })()
                  : h('div', { style: line }, t('none')),
                h('div', { style: { ...C.label, marginTop: 10 } }, t('voiceTitle')),
                // 「✗ 拦下」只该给验真没过的句子。没送到（stashed-undelivered）是验过、只是 QQ 连不上，
                // 之前也印成「✗ 拦下」，主人一看还以为那句是假的。
                audit.length === 0 ? h('div', { style: line }, t('none')) : audit.map((a, i) => h('div', { key: i, style: line }, `${a.ok ? '✓ ' + t('voicePass') : a.reason === 'stashed-undelivered' ? '⏳ ' + t('voiceQueued') : '✗ ' + t('voiceBlock')}  ${a.evidence || a.why || enumLabel('voiceReason', a.reason) || ''}\n   ${String(a.text || '').slice(0, 140)}`)),
                h('div', { style: { ...C.label, marginTop: 10 } }, t('failureTitle')),
                h('div', { style: line }, `${ag.quietReason || t('none')}`),
                ...(fails.cooling || []).map((c, i) => h('div', { key: 'cool' + i, style: { ...line, color: THEME.warn } },
                  `${t('coolingPrefix')}${c.label} · ${t('coolingLeft')}${Math.max(1, Math.round(Number(c.waitSec) / 60))}${t('coolingMinutes')}`)),
                ...(fails.last || []).slice(-4).map((f, i) => h('div', { key: 'f' + i, style: line }, `${new Date(f.at).toLocaleTimeString()}  [${enumLabel('where', f.where)}] ${f.label || f.reason} — ${f.detail}`)),
                h('div', { style: { ...C.label, marginTop: 10 } }, t('heartbeatTitle')),
                h('div', { style: line }, Object.entries(hb.beats || {}).map(([k, v]) => `${enumLabel('beat', k)}${M.c}${agoText(v.agoSec)}`).join('   ') || t('none')),
                (() => {
                  const up = ag.upgrades || {}
                  const items = up.items || []
                  const done = up.resolved || []
                  const upstream = up.upstream
                  return h('div', { style: { marginTop: 12, borderTop: '1px solid rgba(255,255,255,.08)', paddingTop: 8 } },
                    h('div', { style: { ...C.label, marginBottom: 4 } }, t('upgradeTitle')),
                    items.length === 0
                      ? h('div', { style: line }, t('upgradeNone'))
                      : items.map((it, i) => h('div', { key: 'up' + i, style: line }, '● ' + it.title + '\n   ' + t('upgradeEvidence') + ' ' + it.evidence + '\n   ' + t('upgradeNext') + M.c + (it.next || ''))),
                    done.length > 0 ? h('div', { style: line }, t('upgradeResolved') + M.c + done.map((d) => d.title).join(M.s)) : null,
                    upstream && upstream.ok ? h('div', { style: line }, t('upgradeUpstream') + M.c + String(upstream.local || '').slice(0, 8) + ' · ' + (upstream.behind ? t('upgradeBehind') : t('upgradeSame'))) : null,
                    upstream && !upstream.ok ? h('div', { style: line }, t('upgradeNoGit') + M.c + (upstream.error || '')) : null,
                    (up.lastPull && up.lastPull.note) ? h('div', { style: { ...C.label, marginTop: 6, whiteSpace: 'pre-wrap' } }, t('upgradeLastPull') + String(up.lastPull.note)) : null,
                    h('div', { style: { ...C.row, marginTop: 6 } },
                      h('button', { type: 'button', style: C.button, disabled: busy, onClick: () => run(() => call('/upgrades/check', { method: 'POST' }), t('upgradeCheckDone')) }, t('upgradeCheck')),
                      h('button', { type: 'button', style: C.button, disabled: busy, onClick: () => run(() => call('/upgrades/pull', { method: 'POST' }), t('upgradePullDone')) }, t('upgradePull')),
                    ),
                  )
                })(),
              )
            })(),
          )
        }

        if (tab === 'mind') {
          body = h(Card, {},
            h('p', { style: C.hint }, t('mindHint')),
            h('div', { style: C.row },
              h('input', {
                style: C.input,
                placeholder: t('mindPlaceholder'),
                value: mindText,
                onChange: (event) => setMindText(event.target.value),
              }),
              h('button', {
                type: 'button', style: C.button, disabled: busy || mindText.trim().length === 0,
                onClick: () => run(async () => {
                  const res = await call('/think', { method: 'POST', body: JSON.stringify({ text: mindText, parent: mindParent }) })
                  setMindText('')
                  setMindParent(null)
                  const data = await call('/mindtree')
                  setMindNodes(data.nodes || [])
                  return res && res.node ? `${t('actionDone')} · #${String(res.node.id).slice(-4)}` : undefined
                }, ''),
              }, t('addNode')),
              h('button', {
                type: 'button', style: C.button, disabled: busy,
                onClick: () => run(async () => {
                  const data = await call('/mindtree')
                  setMindNodes(data.nodes || [])
                }),
              }, t('reload')),
            ),
            mindParent
              ? h('div', { style: { ...C.row, marginTop: 6 } },
                  h('span', { style: C.label }, t('mindParentNow')),
                  h('span', { style: { fontSize: 12, color: THEME.accent } }, (mindNodes.find((n) => n.id === mindParent)?.text || mindParent).slice(0, 40)),
                  h('button', { type: 'button', style: C.button, onClick: () => setMindParent(null) }, t('mindRoot')),
                )
              : null,
            h('div', { style: C.list },
              mindNodes.length === 0
                ? h('div', { style: C.item }, t('empty'))
                : (() => {
                    const byId = new Map(mindNodes.map((n) => [n.id, n]))
                    const depthOf = (n) => { let d = 0, cur = n; const seen = new Set(); while (cur && cur.parent && byId.has(cur.parent) && !seen.has(cur.id) && d < 30) { seen.add(cur.id); cur = byId.get(cur.parent); d += 1 } return d }
                    return mindNodes.slice().reverse().map((node) => {
                      const d = depthOf(node)
                      return h('div', { key: node.id, style: { ...C.item, marginLeft: Math.min(d, 8) * 14, borderLeft: d > 0 ? '2px solid rgba(90,209,255,.35)' : '1px solid rgba(255,255,255,.08)', paddingLeft: 8 } },
                        h('div', { style: { ...C.row, justifyContent: 'space-between' } },
                          h('div', { style: C.label }, `${new Date(node.at).toLocaleString()}  ·  ${enumLabel('mindKind', node.kind)}  ·  ${t('mindDepth')} ${d}`),
                          h('button', { type: 'button', style: { ...C.button, padding: '2px 8px', fontSize: 11 }, onClick: () => setMindParent(node.id) }, t('mindParentBtn')),
                        ),
                        node.text,
                      )
                    })
                  })(),
            ),
            h('div', { style: { ...C.label, marginTop: 10 } }, t('mindUsed')),
          )
        }

        if (tab === 'sv') {
          const sv = settings.shortvideo || {}
          const svState = state.shortvideo || {}
          const platforms = svState.platforms || ['douyin', 'toutiao', 'bilibili']
          const actions = [
            ['open', t('svOpen')],
            ['enter', t('svEnter')],
            ['scroll', t('svScroll')],
            ['current', t('svCurrent')],
            ['comments', t('svComments')],
            ['like', t('svLike')],
            ['follow', t('svFollow')],
            ['collect', t('svCollect')],
            ['login', t('svLogin')],
          ]
          body = h(Card, {},
            h('p', { style: C.hint }, t('svHint')),
            h('div', { style: C.row },
              h(Toggle, {
                checked: sv.enabled !== false,
                label: t('enabled'),
                onChange: (value) => saveSettings({ shortvideo: { enabled: value } }),
              }),
            ),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('label', { style: C.label }, t('svPlatform')),
              h('select', {
                style: { ...C.input, flex: '0 0 140px' },
                value: sv.defaultPlatform || 'douyin',
                onChange: (event) => saveSettings({ shortvideo: { defaultPlatform: event.target.value } }),
              }, platforms.map((key) => h('option', { key, value: key }, key))),
              h('label', { style: C.label }, t('svPause')),
              h(NumberField, {
                style: { flex: '0 0 100px' }, min: 200, step: 100, value: sv.scrollPauseMs || 1200,
                onChange: (value) => saveSettings({ shortvideo: { scrollPauseMs: value } }),
              }),
              h('label', { style: C.label }, t('svMaxScroll')),
              h(NumberField, {
                style: { flex: '0 0 90px' }, min: 1, max: 200, value: sv.maxScrollPerRun || 20,
                onChange: (value) => saveSettings({ shortvideo: { maxScrollPerRun: value } }),
              }),
            ),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h(Toggle, {
                checked: sv.commentReply === true,
                label: t('svAllowComment'),
                onChange: (value) => saveSettings({ shortvideo: { commentReply: value } }),
              }),
              h(Toggle, {
                checked: sv.dmEnabled === true,
                label: t('svAllowDm'),
                onChange: (value) => saveSettings({ shortvideo: { dmEnabled: value } }),
              }),
            ),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h(Toggle, {
                checked: sv.collectEnabled !== false,
                label: t('svAllowCollect'),
                onChange: (value) => saveSettings({ shortvideo: { collectEnabled: value } }),
              }),
              h(Toggle, {
                checked: sv.shareEnabled === true,
                label: t('svAllowShare'),
                onChange: (value) => saveSettings({ shortvideo: { shareEnabled: value } }),
              }),
              h(Toggle, {
                checked: sv.publishEnabled === true,
                label: t('svAllowPublish'),
                onChange: (value) => saveSettings({ shortvideo: { publishEnabled: value } }),
              }),
              h(Toggle, {
                checked: sv.makeEnabled !== false,
                label: t('svAllowMake'),
                onChange: (value) => saveSettings({ shortvideo: { makeEnabled: value } }),
              }),
            ),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('label', { style: C.label }, t('svOwner')),
              h(TextField, {
                placeholder: t('svOwnerPlaceholder'),
                value: sv.ownerName || '',
                onCommit: (v) => saveSettings({ shortvideo: { ownerName: v.trim() } }),
              }),
            ),
            // 浏览器路径与 CDP 端口：自动刷平台靠它连本机 Chrome/Edge
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('label', { style: C.label }, t('svChromePath')),
              h(TextField, {
                placeholder: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
                value: sv.chromePath || '',
                onCommit: (v) => saveSettings({ shortvideo: { chromePath: v.trim() } }),
              }),
              h('label', { style: C.label }, t('svPort')),
              h(NumberField, {
                style: { flex: '0 0 100px' }, min: 1024, max: 65535, value: sv.port || 9223,
                onChange: (value) => saveSettings({ shortvideo: { port: value } }),
              }),
            ),
            h('div', { style: { ...C.row, marginTop: 12 } },
              actions.map(([action, label]) => h('button', {
                key: action,
                type: 'button', style: C.button, disabled: busy,
                onClick: () => run(async () => {
                  const data = await call(`/sv/${action}`, {
                    method: 'POST',
                    body: JSON.stringify({ platform: sv.defaultPlatform || 'douyin', count: 5 }),
                  })
                  setSvResult(JSON.stringify(data, null, 2))
                }),
              }, label)),
            ),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('input', {
                style: C.input,
                placeholder: t('svComment') + ' / ' + t('svDm'),
                value: svText,
                onChange: (event) => setSvText(event.target.value),
              }),
              h('button', {
                type: 'button', style: C.buttonPrimary, disabled: busy || svText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/sv/comment', {
                    method: 'POST',
                    body: JSON.stringify({ platform: sv.defaultPlatform || 'douyin', text: svText }),
                  })
                  setSvResult(JSON.stringify(data, null, 2))
                }),
              }, t('svComment')),
              h('button', {
                type: 'button', style: C.button, disabled: busy || svText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/sv/dm', {
                    method: 'POST',
                    body: JSON.stringify({ platform: sv.defaultPlatform || 'douyin', text: svText }),
                  })
                  setSvResult(JSON.stringify(data, null, 2))
                }),
              }, t('svDm')),
            ),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('button', {
                type: 'button', style: C.button, disabled: busy || svText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/sv/reply-comment', {
                    method: 'POST',
                    body: JSON.stringify({ platform: sv.defaultPlatform || 'douyin', text: svText, index: svIndex }),
                  })
                  setSvResult(JSON.stringify(data, null, 2))
                }),
              }, t('svReplyComment')),
              h('label', { style: C.label }, t('svIndex')),
              h('input', {
                style: { ...C.input, flex: '0 0 80px' },
                type: 'number', min: 0, value: svIndex,
                onChange: (event) => setSvIndex(Math.max(0, Number(event.target.value) || 0)),
              }),
              h('button', {
                type: 'button', style: C.button, disabled: busy || svText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/sv/reply-dm', {
                    method: 'POST',
                    body: JSON.stringify({ platform: sv.defaultPlatform || 'douyin', text: svText }),
                  })
                  setSvResult(JSON.stringify(data, null, 2))
                }),
              }, t('svReplyDm')),
              h('button', {
                type: 'button', style: C.button, disabled: busy,
                onClick: () => run(async () => {
                  const data = await call('/sv/share', {
                    method: 'POST',
                    body: JSON.stringify({ platform: sv.defaultPlatform || 'douyin', text: svText }),
                  })
                  setSvResult(JSON.stringify(data, null, 2))
                }),
              }, t('svShare')),
            ),
            h('p', { style: { ...C.label, marginTop: 12 } }, t('svScenesHint')),
            h('textarea', {
              style: { ...C.input, minHeight: 96, resize: 'vertical', fontFamily: 'inherit' },
              placeholder: t('svScenesPlaceholder'),
              value: svScenes,
              onChange: (event) => setSvScenes(event.target.value),
            }),
            h('p', { style: { ...C.label, marginTop: 12 } }, t('svPublishTitle')),
            h('div', { style: { ...C.row, marginTop: 6 } },
              h('input', {
                style: C.input,
                placeholder: t('svFilePath'),
                value: svFile,
                onChange: (event) => setSvFile(event.target.value),
              }),
              h('button', {
                type: 'button', style: C.button, disabled: busy || svFile.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/sv/publish', {
                    method: 'POST',
                    body: JSON.stringify({
                      platform: sv.defaultPlatform || 'douyin',
                      filePath: svFile,
                      title: svText,
                      tags: [],
                    }),
                  })
                  setSvResult(JSON.stringify(data, null, 2))
                }),
              }, t('svPublish')),
              h('button', {
                type: 'button', style: C.button, disabled: busy || svText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/sv/recipe', {
                    method: 'POST',
                    body: JSON.stringify({ platform: sv.defaultPlatform || 'douyin', title: svText }),
                  })
                  setSvResult(JSON.stringify(data, null, 2))
                }),
              }, t('svRecipe')),
              h('button', {
                type: 'button', style: C.buttonPrimary, disabled: busy || svText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/sv/make', {
                    method: 'POST',
                    body: JSON.stringify({
                      platform: sv.defaultPlatform || 'douyin',
                      title: svText,
                      duration: svDuration,
                      scenes: parseScenes(svScenes),
                    }),
                  })
                  setSvResult(JSON.stringify(data, null, 2))
                }),
              }, t('svMake')),
              h('button', {
                type: 'button', style: C.button, disabled: busy || svText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/sv/cover', {
                    method: 'POST',
                    body: JSON.stringify({ platform: sv.defaultPlatform || 'douyin', title: svText }),
                  })
                  setSvResult(JSON.stringify(data, null, 2))
                }),
              }, t('svCover')),
            ),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('label', { style: C.label }, t('svDuration')),
              h('input', {
                style: { ...C.input, flex: '0 0 90px' },
                type: 'number', min: 5, max: 600, value: svDuration,
                onChange: (event) => setSvDuration(Math.max(5, Number(event.target.value) || 30)),
              }),
              h('button', {
                type: 'button', style: C.button, disabled: busy,
                onClick: () => run(async () => {
                  const data = await call('/sv/ffmpeg', {
                    method: 'POST',
                    body: JSON.stringify({ platform: sv.defaultPlatform || 'douyin' }),
                  })
                  setSvResult(JSON.stringify(data, null, 2))
                }),
              }, t('svEnv')),
            ),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('label', { style: C.label }, t('svFontPath')),
              h(TextField, {
                placeholder: 'C:\\Windows\\Fonts\\msyh.ttc',
                value: sv.videoFontPath || '',
                onCommit: (v) => saveSettings({ shortvideo: { videoFontPath: v.trim() } }),
              }),
            ),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('label', { style: C.label }, t('svOutDir')),
              h(TextField, {
                placeholder: t('svOutDirPlaceholder'),
                value: sv.videoOutDir || '',
                onCommit: (v) => saveSettings({ shortvideo: { videoOutDir: v.trim() } }),
              }),
            ),
            h('p', { style: { ...C.label, marginTop: 12 } }, t('svLog')),
            h('div', { style: { ...C.item, whiteSpace: 'pre-wrap', maxHeight: 260, overflow: 'auto' } },
              svResult || t('none'),
            ),
          )
        }

        if (tab === 'chat') {
          const chat = settings.chat || {}
          const chatState = state.chat || {}
          const L = qqLogin || null
          const refreshQq = () => run(async () => {
            const r = await call('/qq/refresh', { method: 'POST', body: '{}' })
            if (r && r.ok) setQqLogin((prev) => ({ ...(prev || {}), qrSvg: r.qrSvg, qrUrl: r.qrUrl, phase: 'waiting_qrcode', text: t('qqLoginNeedScan'), error: '' }))
            else throw new Error((r && r.error) || t('refreshFailed'))
          })
          const loadQq = () => run(async () => {
            let r = await call('/qq/login')
            if (r && r.available === false && (r.error === 'napcat-down' || r.error === 'no-webui-config')) {
              try { await call('/qq/start', { method: 'POST', body: '{}' }) } catch {}
              await new Promise((resolve) => setTimeout(resolve, 4000))
              r = await call('/qq/login')
            }
            setQqLogin(r)
          })
          const qqLoginCard = h('div', {
            style: { marginTop: 14, padding: 14, borderRadius: 12, border: `1px solid ${THEME.accentLine}`, background: 'rgba(90,209,255,0.06)' },
          },
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 6 } },
              h('strong', { style: { fontSize: 15 } }, t('qqLoginTitle')),
              h('div', { style: C.row },
                h('button', { type: 'button', style: C.buttonPrimary, disabled: busy, onClick: loadQq }, t('qqLoginScan')),
                h('button', { type: 'button', style: C.button, disabled: busy || !L || L.loggedIn === true, onClick: refreshQq }, t('qqLoginRefresh')),
              ),
            ),
            h('p', { style: C.hint }, t('qqLoginHint')),
            L && L.loggedIn === true
              ? h('div', { style: C.ok }, `${t('qqLoginOk')}${L.userId ? M.c + L.userId : ''}`)
              : !L
                ? h('div', { style: C.hint }, t('qqLoginScan'))
                : h('div', {},
                    h('div', { style: { ...C.label, marginTop: 4 } }, L.text || ''),
                    L.qrSvg
                      ? h('div', { style: { background: '#ffffff', padding: 10, borderRadius: 12, width: 220, margin: '10px auto' }, dangerouslySetInnerHTML: { __html: L.qrSvg } })
                      : null,
                    (L.error === 'napcat-down' || L.error === 'no-webui-config')
                      ? h('div', { style: { ...C.row, marginTop: 6 } },
                          // 以前 try/catch 把 /qq/start 的报错吞了：这台电脑没有能跑 NapCat 的 Node.js、
                          // 或者刚点过还在 20 秒间隔里，界面照样没反应，只剩一句「点启动 QQ 让它跑起来」。
                          // 现在让报错冒出来，人知道该装什么、该等几秒。
                          h('button', { type: 'button', style: C.button, disabled: busy, onClick: () => run(async () => { await call('/qq/start', { method: 'POST', body: '{}' }); await new Promise((resolve) => setTimeout(resolve, 4000)); setQqLogin(await call('/qq/login')) }) }, t('qqLoginStart')),
                        )
                      : L.error === 'bad-napcat'
                        ? h('div', { style: { ...C.hint, marginTop: 6 } }, t('qqBadNapcatHint'))
                      : L.error === 'no-napcat'
                        ? h('div', { style: { ...C.hint, marginTop: 6 } },
                            h('div', null, t('qqNeedNapcat')),
                            h('a', { href: 'https://github.com/XingYunStar/NapCatQQ/releases/tag/v4.18.42', target: '_blank', rel: 'noopener noreferrer', style: { color: THEME.accent } }, t('qqNapcatDocs')),
                          )
                        : null,
                  ),
          )
          const platforms = (chatState.platforms || ['qq'])
          const caps = chatState.capabilities || []
          const simple = [
            ['open', t('chatOpen')],
            ['login', t('chatLogin')],
            ['read', t('chatRead')],
          ]
          // QQ 近况：收消息连上没有 / 上一句回了什么或错在哪 / 答应去办的事现在到哪一步了。
          // 全是 /state 的 chat.inbound 与 chat.qq 真实数据，不编。
          const qqNow = chatState.qq || {}
          const qqIn = chatState.inbound || {}
          const qqLast = qqNow.status || null
          const qqWork = Array.isArray(qqNow.workTasks) ? qqNow.workTasks : []
          const qqBrowse = Array.isArray(qqNow.browseTasks) ? qqNow.browseTasks : []
          const taskLabel = (st) => st === 'done' ? t('qqTaskDone') : st === 'failed' ? t('qqTaskFailed') : st === 'running' ? t('qqTaskRunning') : t('qqTaskQueued')
          const taskColor = (st) => st === 'failed' ? THEME.danger : st === 'done' ? THEME.accent : st === 'running' ? THEME.warn : THEME.inkDim
          const hhmm = (ms) => { try { const d = new Date(Number(ms) || 0); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` } catch { return '' } }
          // 「上一句回了 · 10:58」只给时分：真机那条是两天前 12-23 10:58 的，卡片看着像今早刚回的话。
          // 今天只写时分；不是今天补上月日；跨年再带年份。
          const whenText = (ms) => {
            try {
              const d = new Date(Number(ms) || 0), now = new Date()
              const hm = hhmm(ms)
              if (d.toDateString() === now.toDateString()) return hm
              const md = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${hm}`
              return d.getFullYear() === now.getFullYear() ? md : `${d.getFullYear()}-${md}`
            } catch { return '' }
          }
          const qqPill = (text, color) => h('span', { style: { fontSize: 11, padding: '2px 8px', borderRadius: 999, border: `1px solid ${color}`, color } }, text)
          const qqOverviewCard = h('div', { style: { marginTop: 14, padding: 14, borderRadius: 12, border: `1px solid ${THEME.line}`, background: THEME.panelAlt } },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 } },
              h('strong', { style: { fontSize: 14 } }, t('qqOverview')),
              h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
                qqPill(`${t('qqInbound')}${M.c}${qqIn.connected ? t('qqInboundOn') : t('qqInboundOff')}`, qqIn.connected ? THEME.accent : THEME.inkDim),
                qqPill(qqNow.busy ? t('qqBusy') : t('qqIdle'), qqNow.busy ? THEME.warn : THEME.inkDim),
              ),
            ),
            qqIn.lastError && !qqIn.connected ? h('div', { style: { ...C.hint, color: THEME.warn } }, `${qqIn.url || ''} ${qqIn.lastError}`) : null,
            qqLast
              ? h('div', { style: { ...C.item, marginTop: 6 } },
                  h('div', { style: { fontSize: 11, color: qqLast.ok === false ? THEME.danger : THEME.inkDim, marginBottom: 2 } },
                    `${qqLast.ok === false ? t('qqLastError') : t('qqLastReply')} · ${whenText(qqLast.at)}${Number.isFinite(qqLast.elapsedMs) ? ' · ' + Math.round(qqLast.elapsedMs / 1000) + 's' : ''}`),
                  qqLast.ok === false
                    ? h('div', { style: { color: THEME.danger } }, String(qqLast.error || '').slice(0, 200))
                    : h('div', {}, String(qqLast.last || '').slice(0, 200)),
                )
              : null,
            h('div', { style: { ...C.label, marginTop: 10 } }, `${t('qqPromises')}${M.lp}${qqWork.length}${M.rp}`),
            qqWork.length === 0
              ? h('div', { style: { ...C.hint, margin: 0 } }, t('qqPromisesEmpty'))
              : h('div', { style: C.list },
                  qqWork.slice(-6).reverse().map((task, i) => h('div', { key: task.id || i, style: C.item },
                    h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: 2 } },
                      qqPill(taskLabel(task.status), taskColor(task.status)),
                      h('span', { style: { fontSize: 11, color: THEME.inkDim } }, whenText(task.at)),
                    ),
                    h('div', { style: { fontSize: 12 } }, String(task.text || '').replace(/\s+/g, ' ').slice(0, 90)),
                    task.status === 'done' && task.report
                      ? h('div', { style: { fontSize: 11, color: THEME.inkDim, marginTop: 2 } }, '↳ ' + String(task.report).replace(/\s+/g, ' ').slice(0, 120))
                      : null,
                    task.error ? h('div', { style: { fontSize: 11, color: THEME.danger, marginTop: 2 } }, String(task.error).slice(0, 120)) : null,
                    (task.status === 'done' || task.status === 'failed') && task.reported !== true
                      ? h('div', { style: { fontSize: 11, color: THEME.warn, marginTop: 2 } }, `${t('qqReportPending')}${task.reportError ? M.c + String(task.reportError).slice(0, 80) : ''}`)
                      : null,
                  )),
                ),
            qqBrowse.length > 0
              ? h('div', { style: { ...C.label, marginTop: 10 } },
                  `${t('qqBrowse')}${M.c}` + qqBrowse.slice(-3).map((task) => `${task.platform || ''} ${taskLabel(task.status)}`).join(' · '))
              : null,
            qqBrowse.some((task) => (task.status === 'done' || task.status === 'failed' || task.status === 'empty') && task.reported !== true && (task.reportError || Number(task.reportTries) > 0))
              ? h('div', { style: { fontSize: 11, color: THEME.warn, marginTop: 2 } },
                  `${t('qqReportPending')}${M.lp}${qqBrowse.filter((task) => (task.status === 'done' || task.status === 'failed' || task.status === 'empty') && task.reported !== true && (task.reportError || Number(task.reportTries) > 0)).length}${M.rp}`)
              : null,
          )
          body = h(Card, {},
            qqLoginCard,
            qqOverviewCard,
            h('p', { style: C.hint }, t('chatHint')),
            h('div', { style: C.row },
              h(Toggle, {
                checked: chat.enabled === true,
                label: t('enabled'),
                onChange: (value) => saveSettings({ chat: { enabled: value } }),
              }),
            ),
            // QQ 走 OneBot 11：填 NapCat / LLOneBot 暴露的 HTTP 端地址、access token、主人 QQ 号
            (() => {
              const ob = chat.onebot || {}
              return h('div', {},
                h(Field, { label: t('onebotUrl') },
                  h(TextField, {
                    placeholder: 'http://127.0.0.1:3000', value: ob.baseURL || '',
                    onCommit: (v) => saveSettings({ chat: { onebot: { baseURL: v.trim() } } }),
                  }),
                ),
                h(Field, { label: t('onebotToken') },
                  h(TextField, {
                    placeholder: t('onebotTokenHint'), value: ob.accessToken || '',
                    onCommit: (v) => saveSettings({ chat: { onebot: { accessToken: v.trim() } } }),
                  }),
                ),
                h(Field, { label: t('onebotOwner') },
                  h(TextField, {
                    placeholder: t('onebotOwnerHint'), value: ob.ownerId || '',
                    inputMode: 'numeric',
                    onCommit: (v) => saveSettings({ chat: { onebot: { ownerId: v.replace(/\D/g, '') } } }),
                  }),
                ),
                h(Field, { label: t('onebotWs') },
                  h(TextField, {
                    placeholder: 'ws://127.0.0.1:3001', value: ob.wsUrl || '',
                    onCommit: (v) => saveSettings({ chat: { onebot: { wsUrl: v.trim() } } }),
                  }),
                ),
                h(Field, { label: t('onebotNapcat') },
                  h(TextField, {
                    placeholder: t('onebotNapcatHint'), value: chat.napcatDir || '',
                    onCommit: (v) => saveSettings({ chat: { napcatDir: v.trim() } }),
                  }),
                ),
                h(Field, { label: t('onebotNapcatQQ') },
                  h(TextField, {
                    placeholder: t('onebotNapcatQQHint'), value: chat.napcatQQ || '',
                    inputMode: 'numeric',
                    onCommit: (v) => saveSettings({ chat: { napcatQQ: v.replace(/\D/g, '') } }),
                  }),
                ),
              )
            })(),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('label', { style: C.label }, t('svPlatform')),
              h('select', {
                style: { ...C.input, flex: '0 0 140px' },
                value: chat.defaultPlatform || 'qq',
                onChange: (event) => saveSettings({ chat: { defaultPlatform: event.target.value } }),
              }, platforms.map((key) => h('option', { key, value: key }, key))),
            ),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h(Toggle, {
                checked: chat.allowVoice === true, label: t('chatAllowVoice'),
                onChange: (value) => saveSettings({ chat: { allowVoice: value } }),
              }),
              h(Toggle, {
                checked: chat.allowSticker === true, label: t('chatAllowSticker'),
                onChange: (value) => saveSettings({ chat: { allowSticker: value } }),
              }),
              h(Toggle, {
                checked: chat.allowCall === true, label: t('chatAllowCall'),
                onChange: (value) => saveSettings({ chat: { allowCall: value } }),
              }),
              h(Toggle, {
                checked: chat.seekOwner === true, label: t('chatSeekOwner'),
                onChange: (value) => saveSettings({ chat: { seekOwner: value } }),
              }),
            ),
            // 「主人在线」判定窗口：超过这么多分钟没互动就算不在线，不主动打扰
            h(Field, { label: t('ownerOnlineWindow') },
              h(NumberField, {
                min: 1, max: 720, value: chat.ownerOnlineWindowMinutes ?? 5,
                onChange: (value) => saveSettings({ chat: { ownerOnlineWindowMinutes: value } }),
              }),
            ),
            h('div', { style: { ...C.row, marginTop: 12 } },
              simple.map(([action, label]) => h('button', {
                key: action,
                type: 'button', style: C.button, disabled: busy,
                onClick: () => run(async () => {
                  const data = await call(`/chat/${action}`, {
                    method: 'POST',
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'qq', count: 20 }),
                  })
                  setChatResult(JSON.stringify(data, null, 2))
                }),
              }, label)),
            ),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('input', {
                style: C.input,
                placeholder: t('chatNeedText'),
                value: chatText,
                onChange: (event) => setChatText(event.target.value),
              }),
            ),
            h('div', { style: { ...C.row, marginTop: 8 } },
              h('input', {
                style: C.input,
                placeholder: t('chatGroupId'),
                value: chatGroup,
                inputMode: 'numeric',
                onChange: (event) => setChatGroup(event.target.value.replace(/\D/g, '')),
              }),
              h('button', {
                type: 'button', style: C.button, disabled: busy || chatText.trim().length === 0 || chatGroup.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/chat/group', {
                    method: 'POST',
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'qq', groupId: chatGroup, text: chatText }),
                  })
                  setChatResult(JSON.stringify(data, null, 2))
                }),
              }, t('chatGroup')),
            ),
            h('div', { style: { ...C.row, marginTop: 8 } },
              h('button', {
                type: 'button', style: C.buttonPrimary, disabled: busy || chatText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/chat/send', {
                    method: 'POST',
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'qq', text: chatText }),
                  })
                  setChatResult(JSON.stringify(data, null, 2))
                }),
              }, t('chatSend')),
              h('button', {
                type: 'button', style: C.button, disabled: busy || chatText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/chat/reply', {
                    method: 'POST',
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'qq', text: chatText }),
                  })
                  setChatResult(JSON.stringify(data, null, 2))
                }),
              }, t('chatReply')),
              h('button', {
                type: 'button', style: C.button, disabled: busy,
                onClick: () => run(async () => {
                  const data = await call('/chat/voice', {
                    method: 'POST',
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'qq', seconds: 2 }),
                  })
                  setChatResult(JSON.stringify(data, null, 2))
                }),
              }, t('chatVoice')),
              h('button', {
                type: 'button', style: C.button, disabled: busy,
                title: chat.allowCall === true ? '' : t('chatCallHint'),
                onClick: () => run(async () => {
                  const data = await call('/chat/call', {
                    method: 'POST',
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'qq' }),
                  })
                  setChatResult(JSON.stringify(data, null, 2))
                }),
              }, t('chatCall')),
              h('button', {
                type: 'button', style: C.button, disabled: busy || chatText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/chat/sticker', {
                    method: 'POST',
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'qq', name: chatText }),
                  })
                  setChatResult(JSON.stringify(data, null, 2))
                }),
              }, t('chatSticker')),
              h('button', {
                type: 'button', style: C.button, disabled: busy || chatText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/chat/seek', {
                    method: 'POST',
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'qq', text: chatText }),
                  })
                  setChatResult(JSON.stringify(data, null, 2))
                }),
              }, t('chatSeek')),
              h('button', {
                type: 'button', style: C.button, disabled: busy || chatText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/chat/moments', {
                    method: 'POST',
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'qq', text: chatText }),
                  })
                  setChatResult(JSON.stringify(data, null, 2))
                }),
              }, t('chatMoments')),
            ),
            h('p', { style: { ...C.label, marginTop: 12 } }, t('chatCaps')),
            h('div', { style: C.list },
              caps.length === 0
                ? h('div', { style: C.item }, t('none'))
                : caps.map((row) => h('div', { key: row.platform, style: C.item },
                  `${row.label}${M.lp}${enumLabel('chatKind', row.kind)}${M.rp}  ` + ['text', 'voice', 'sticker', 'read', 'reply', 'seekOwner', 'voiceCall', 'videoCall']
                    .map((k) => `${enumLabel('cap', k)}=${row[k] ? '✓' : '✗'}`).join(' '),
                )),
            ),
            h('p', { style: { ...C.label, marginTop: 12 } }, t('svLog')),
            h('div', { style: { ...C.item, whiteSpace: 'pre-wrap', maxHeight: 260, overflow: 'auto' } },
              chatResult || t('none'),
            ),
          )
        }

        if (tab === 'learn') {
          const learning = settings.learning || {}
          const learnState = state.learning || {}
          body = h(Card, {},
            h('p', { style: C.hint }, t('learnHint')),
            h('div', { style: C.row },
              h(Toggle, {
                checked: learning.enabled !== false,
                label: t('learnEnabled'),
                onChange: (value) => saveSettings({ learning: { enabled: value } }),
              }),
              h('label', { style: C.label }, t('learnMax')),
              h(NumberField, {
                style: { flex: '0 0 90px' }, min: 1, max: 10, value: learning.maxPerTurn || 3,
                onChange: (value) => saveSettings({ learning: { maxPerTurn: value } }),
              }),
            ),
            h('div', { style: { marginTop: 10 } },
              h(Stat, { label: t('learnTotal'), value: learnState.total || 0 }),
              h(Stat, {
                label: t('learnLast'),
                value: learnState.lastAt ? new Date(learnState.lastAt).toLocaleString() : t('none'),
              }),
            ),
            h('p', { style: { ...C.label, marginTop: 12 } }, t('learnManual')),
            h('textarea', {
              style: C.textarea,
              placeholder: t('learnManualPlaceholder'),
              value: learnText,
              onChange: (event) => setLearnText(event.target.value),
            }),
            h('div', { style: { ...C.row, marginTop: 10, justifyContent: 'flex-end' } },
              h('button', {
                type: 'button', style: C.buttonPrimary, disabled: busy || learnText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/learn', { method: 'POST', body: JSON.stringify({ text: learnText }) })
                  setLearnResult(JSON.stringify(data, null, 2))
                }),
              }, t('learnRun')),
            ),
            h('div', { style: { ...C.item, whiteSpace: 'pre-wrap', maxHeight: 220, overflow: 'auto', marginTop: 10 } },
              learnResult || t('none'),
            ),
          )
        }

        if (tab === 'maint') {
          const maintenance = (health && health.maintenance) || state.maintenance || null
          const stats = (health && health.stats) || {}
          body = h(Card, {},
            h('p', { style: C.hint }, t('maintHint')),
            h('div', { style: C.row },
              h('button', {
                type: 'button', style: C.buttonPrimary, disabled: busy,
                onClick: () => run(async () => {
                  const data = await call('/maintain', { method: 'POST', body: JSON.stringify({}) })
                  setHealth(data && data.ok ? { maintenance: data.report, stats: data.report.stats } : data)
                }),
              }, t('maintRun')),
              h('button', {
                type: 'button', style: C.button, disabled: busy,
                onClick: () => run(async () => {
                  const data = await call('/health')
                  setHealth(data)
                }),
              }, t('reload')),
            ),
            h('div', { style: { marginTop: 10, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' } },
              // 健康分：0–100，毛病变多会掉分
              (() => {
                const score = (health && health.score != null) ? health.score
                  : (stats && stats.health != null) ? stats.health
                  : (maintenance && maintenance.stats && maintenance.stats.health != null) ? maintenance.stats.health
                  : null
                if (score == null) return null
                const color = score >= 85 ? THEME.accent : score >= 60 ? THEME.warn : THEME.danger
                return h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
                  h('span', { style: { fontSize: 12, color: THEME.inkDim } }, t('maintScore')),
                  h('span', { style: { fontSize: 22, fontWeight: 800, color, fontVariantNumeric: 'tabular-nums' } }, String(score)),
                )
              })(),
              h(Stat, {
                label: t('maintLast'),
                value: maintenance && maintenance.at ? new Date(maintenance.at).toLocaleString() : t('none'),
              }),
            ),
            h('p', { style: { ...C.label, marginTop: 10 } }, t('maintActions')),
            h('div', { style: C.item, whiteSpace: 'pre-wrap' },
              (maintenance && (maintenance.actions || []).join(', ')) || t('none')),
            h('p', { style: { ...C.label, marginTop: 10 } }, t('maintDetails')),
            h('div', { style: C.item, whiteSpace: 'pre-wrap' },
              (maintenance && (maintenance.details || []).join('\n')) || t('none')),
            h('p', { style: { ...C.label, marginTop: 10 } }, t('maintWarnings')),
            h('div', { style: C.item, whiteSpace: 'pre-wrap' },
              (maintenance && (maintenance.warnings || []).join('; ')) || t('none')),
            h('p', { style: { ...C.label, marginTop: 10 } }, t('maintStats')),
            h('div', { style: { ...C.item, whiteSpace: 'pre-wrap' } },
              JSON.stringify(stats && Object.keys(stats).length ? stats : {}, null, 2)),
            h('p', { style: { ...C.label, marginTop: 14 } }, t('influenceTitle')),
            h('p', { style: C.hint }, t('influenceHint')),
            h('div', { style: { marginTop: 8 } },
              h(Stat, {
                label: t('influenceTotal'),
                value: String((state.influence && state.influence.total) || 0),
              }),
              h(Stat, {
                label: t('influenceLast'),
                value: state.influence && state.influence.last
                  ? `${influenceLabel(state.influence.last.key)} · ${new Date(state.influence.last.at).toLocaleString()}`
                  : t('none'),
              }),
            ),
            h('div', { style: { marginTop: 18, borderTop: '1px solid rgba(255,255,255,.08)', paddingTop: 10 } },
              h('div', { style: { ...C.label, marginBottom: 4 } }, t('aboutTitle')),
              h('div', { style: { ...C.row, gap: 18, flexWrap: 'wrap' } },
                h(Stat, { label: t('aboutVersion'), value: (state.pluginInfo && state.pluginInfo.version) || '—' }),
                (state.pluginInfo && state.pluginInfo.repo)
                  ? h('a', { href: state.pluginInfo.repo, target: '_blank', rel: 'noreferrer', style: { color: THEME.accent, fontSize: 13, alignSelf: 'center' } }, t('aboutRepo'))
                  : null,
              ),
              (state.pluginInfo && state.pluginInfo.restartNeeded)
                ? h('p', { style: { ...C.hint, marginTop: 6, color: '#ffd27d' } }, t('aboutInstalled') + ' — ' + String(t('aboutRunningOld')).replace('{v}', String(state.pluginInfo.loadedVersion || '')))
                : null,
              (state.pluginInfo && Array.isArray(state.pluginInfo.releases) && state.pluginInfo.releases.length > 0)
                ? h('div', { style: { marginTop: 8 } },
                    h('div', { style: { ...C.label, marginBottom: 4 } }, t('aboutUpdates')),
                    ...state.pluginInfo.releases.map((r, i) => h('div', { key: 'rel' + i, style: { ...C.item, marginBottom: 6 } },
                      h('div', { style: { fontWeight: 700, marginBottom: 2 } }, r.title),
                      ...(r.points || []).map((pt, j) => h('div', { key: 'pt' + j, style: { paddingLeft: 12 } }, '· ' + pt)),
                    )),
                  )
                : null,
              h('p', { style: { ...C.hint, marginTop: 6 } }, t('aboutHint')),
            ),
          )
        }

        if (tab === 'all') {
          // 「全部设置」里每一组是一个设置前缀（memory.brain / chat.onebot / shortvideo…）。
          // 以前直接把前缀当标题显示，满屏英文键；这里给每组一个人话名字，认不出的才回退到键名。
          const SECTION_LABEL_KEYS = {
            memory: 'secMemory', 'memory.brain': 'secMemoryBrain', 'memory.layers': 'secMemoryLayers',
            mood: 'secMood', growth: 'secGrowth', affect: 'secAffect', rhythm: 'secRhythm',
            projects: 'secProjects', contact: 'secContact', human: 'secHuman', agency: 'secAgency',
            upgrade: 'secUpgrade', eighteen: 'secEighteen', learning: 'secLearning', freeApi: 'secFreeApi',
            autonomy: 'secAutonomy', shortvideo: 'secShortvideo', chat: 'secChat', 'chat.onebot': 'secChatOnebot',
            '（总开关）': 'secRoot',
          }
          // 英文界面（宿主把界面切成 en）：全部设置里的标签也得跟着走英文，不能只剩中文说明。
          const enUi = /^[\x20-\x7E]+$/.test(t('beatMaintain') || '')
          const sectionLabel = (sec) => {
            const key = SECTION_LABEL_KEYS[sec]
            if (!key) return sec
            const text = t(key)
            return text && text !== key ? text : sec
          }
          const sections = {}
          const walk = (obj, prefix) => {
            for (const [k, v] of Object.entries(obj || {})) {
              const p = prefix ? prefix + '.' + k : k
              if (v && typeof v === 'object' && !Array.isArray(v)) { walk(v, p); continue }
              if (p === 'persona') continue
              const sec = p.includes('.') ? p.slice(0, p.lastIndexOf('.')) : '（总开关）'
              if (!sections[sec]) sections[sec] = []
              sections[sec].push([p, v])
            }
          }
          walk(settings, '')
          const setDeep = (path, value) => {
            const parts = String(path).split('.')
            const root = {}
            let cur = root
            parts.forEach((k, i) => {
              if (i === parts.length - 1) cur[k] = value
              else { cur[k] = {}; cur = cur[k] }
            })
            return saveSettings(root)
          }
          const count = Object.values(sections).reduce((n, a) => n + a.length, 0)
          body = h(Card, {},
            h('p', { style: C.hint }, t('allHint') + t('allCount').replace('{n}', String(count))),
            ...Object.entries(sections).map(([sec, items]) => h('div', { key: 'sec-' + sec, style: { marginBottom: 16 } },
              h('div', { style: { ...C.label, marginTop: 12, marginBottom: 6, color: THEME.accent, fontWeight: 700, letterSpacing: '0.03em' } }, sectionLabel(sec)),
              ...items.map(([path, value]) => {
                const label = (enUi && SETTING_LABELS_EN[path]) || SETTING_LABELS[path] || path
                if (typeof value === 'boolean') {
                  return h('div', { key: path, style: { ...C.row, marginBottom: 6 } },
                    h(Toggle, { checked: value === true, label, onChange: (val) => setDeep(path, val) }),
                  )
                }
                if (typeof value === 'number') {
                  return h(Field, { key: path, label },
                    h(NumberField, { value, onChange: (val) => setDeep(path, val) }),
                  )
                }
                return h(Field, { key: path, label },
                  h(TextField, { value: value == null ? '' : String(value), onCommit: (val) => setDeep(path, val) }),
                )
              }),
            )),
          )
        }

        // 最显眼处：免费模型 API 额度（AMD AI 开发者计划）—— 邀请码只在链接里，不单独显示。
        const inviteUrl = (settings.freeApi && settings.freeApi.inviteUrl)
          || 'https://developer.amd.com.cn/register?invite=pp3kt4wwhk2s'
        const inviteBanner = h('div', {
          style: {
            margin: '12px 0', padding: '16px 18px', borderRadius: 12,
            border: `1px solid ${THEME.accentLine}`,
            background: 'linear-gradient(135deg, rgba(90,209,255,0.14), rgba(8,16,28,0.6))',
            boxShadow: `0 0 24px ${THEME.accentSoft}`,
          },
        },
          h('div', { style: { fontSize: 16, fontWeight: 700, marginBottom: 8, letterSpacing: '0.04em' } }, t('amdInviteShort')),
          h('div', { style: { marginBottom: 10 } },
            h('a', {
              href: inviteUrl, target: '_blank', rel: 'noopener noreferrer',
              style: {
                display: 'inline-block', fontSize: 15, fontWeight: 700, padding: '10px 20px',
                borderRadius: 10, background: 'linear-gradient(135deg, #1d8fd6, #5ad1ff)', color: '#06131f',
                textDecoration: 'none', boxShadow: `0 0 18px ${THEME.accentSoft}`,
              },
            }, t('amdInviteLink')),
          ),
          h('div', { style: { fontSize: 13, lineHeight: 1.75, color: THEME.inkDim } }, t('amdInviteBody')),
        )

        // 深空科幻 HUD 外壳：顶部标题 → 鲸鱼状态仪表盘 → 免费额度邀请 → 页签 → 当前页
        return h('div', { style: C.shell },
          header,
          h(WhaleHud, { state, t }),
          (settings.freeApi && settings.freeApi.enabled === false) ? null : inviteBanner,
          tabBar,
          feedback,
          degradedBanner,
          updateBanner,
          body,
        )
      }
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, 'zh', ZH), 'whale: locale zh')
        ctx.effect(() => ctx.locale.register(NS, 'zh-CN', ZH), 'whale: locale zh-CN')
        ctx.effect(() => ctx.locale.register(NS, 'en', EN), 'whale: locale en')
        const t = ctx.locale.bind(NS)
        const Page = makePage({ t })
        ctx.slots.inject('settings.section', function* () {
          yield ctx.slots.register({
            name: 'settings.section',
            id: 'dsh-whale',
            order: 35,
            label: () => t('nav'),
          }, Page)
        })
      },
    }
  },
})
