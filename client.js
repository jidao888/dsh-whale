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
      subtitle: '记忆、思维树、七情六欲、人格、免费模型池、自主念头',
      enabled: '启用插件',
      tabPersona: '人格',
      tabMood: '情绪',
      tabMemory: '记忆',
      tabPool: '模型池',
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
      chatHint: '聊天平台接入：本机需先装好微信/QQ 网页版并登录。选择器未经实机校准，未适配的动作会如实报错。桌面客户端不是网页，CDP 接不进去。',
      chatOpen: '打开网页版',
      chatLogin: '检查登录',
      chatRead: '读消息',
      chatSend: '发文字',
      chatReply: '回复最后一条',
      chatVoice: '发语音',
      chatSticker: '发表情',
      chatSeek: '主动找主人',
      chatMoments: '发社交圈',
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
      maintHint: '自我维护只管插件自己的数据：剔除死模型、裁剪超量记忆、修补畸形配置、控制思维树长度。它不会重启 DSH，也不会重连模型。',
      maintRun: '立即体检',
      maintLast: '上次体检',
      maintActions: '执行动作',
      maintWarnings: '警告',
      maintStats: '当前规模',
      influenceTitle: '功能互相影响',
      influenceHint: '除免费模型池外，各模块的动作都会推动情绪、写思维树、进长期记忆。这里是累计计数。',
      influenceTotal: '累计影响次数',
      influenceLast: '最近一次',
      save: '保存',
      saved: '已保存',
      saving: '保存中…',
      reload: '刷新',
      moodHint: '情绪随时间自然回落，也会被对话内容推动。下面是当前状态。',
      stimulus: '施加一句刺激',
      stimulusPlaceholder: '例如：太好了，终于搞定了',
      apply: '施加',
      memoryHint: '跨会话记忆：历史消息被切成块并建倒排索引，每轮只召回少量相关片段。',
      on: '开',
      off: '关',
      memoryEnabled: '启用记忆',
      recallLimit: '每轮召回几条',
      maxChars: '召回最大字符数',
      backfill: '回填历史会话',
      maxSessions: '回填会话上限',
      minAvailable: '可用数量下限',
      maxFails: '判死前允许失败次数',
      autoRefill: '自动补货',
      refillCooldown: '补货冷却（秒）',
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
      poolHint: '免费模型池：候选只来自插件自己联网搜到的公网免费源，不用你本地已配置的任何 provider（那些走你自己的账号和额度）。池只负责挑出当前能用的模型，不负责重启进程或重连。',
      poolTotal: '总数',
      poolAvailable: '可用',
      poolOk: '已验证',
      poolDead: '已剔除',
      discover: '发现',
      discoverPlaceholder: 'provider，逗号分隔',
      discoverNet: '联网发现免费模型',
      probeAll: '全部探测',
      setDefault: '设为当前模型',
      keyHint: '有免费额度的源需要各自的 API Key（免费申请）。Key 存进 DSH 凭据库，不写进设置、不进日志。没填 Key 的源会被跳过。',
      keyConfigured: 'Key 已配置',
      keyMissing: '未配置 Key（跳过）',
      saveKey: '保存 Key',
      clearKey: '清除 Key',
      amdInviteTitle: '免费额度 · AMD AI 开发者计划',
      amdInviteBody: 'AMD AI 开发者计划可以申请免费的模型 API 额度（注册后用积分兑换）。没配 Key 的源（openrouter / groq / gemini / cerebras）才需要 Key——从这条邀请链接注册后拿到 Key，填到上面任一源里即可。',
      amdInviteNoAffiliate: '（这是用户提供的邀请链接，带邀请码；注册后你和邀请人都可能获得积分）',
      amdInviteLink: '去 AMD AI 开发者计划注册 →',
      prune: '剔除失效',
      remove: '删除',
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
    }

    const EN = {
      nav: 'Aqi',
      title: 'Big Fat Fish Aqi',
      subtitle: 'Memory, mind tree, emotions, persona, free-model pool, self-driven intents',
      enabled: 'Enable plugin',
      tabPersona: 'Persona',
      tabMood: 'Emotions',
      tabMemory: 'Memory',
      tabPool: 'Model pool',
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
      chatHint: 'Chat platform bridge. Needs WeChat/QQ web logged in locally. Selectors are unverified; unsupported actions report the real reason instead of pretending. Desktop clients have no DOM and cannot be driven over CDP.',
      chatOpen: 'Open web',
      chatLogin: 'Check login',
      chatRead: 'Read messages',
      chatSend: 'Send text',
      chatReply: 'Reply last',
      chatVoice: 'Send voice',
      chatSticker: 'Send sticker',
      chatSeek: 'Seek owner',
      chatMoments: 'Post to moments',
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
      maintActions: 'Actions',
      maintWarnings: 'Warnings',
      maintStats: 'Current size',
      influenceTitle: 'Cross-feature influence',
      influenceHint: 'Apart from the free model pool, every module action pushes emotion, writes the mind tree, and enters long-term memory. Counts are cumulative.',
      influenceTotal: 'Total influences',
      influenceLast: 'Most recent',
      save: 'Save',
      saved: 'Saved',
      saving: 'Saving…',
      reload: 'Refresh',
      moodHint: 'Emotions decay over time and are pushed by what you say.',
      stimulus: 'Apply a stimulus',
      stimulusPlaceholder: 'e.g. that worked, thank you',
      apply: 'Apply',
      memoryHint: 'Cross-session memory: messages are chunked and indexed; only a few relevant pieces are recalled.',
      on: 'On',
      off: 'Off',
      memoryEnabled: 'Enable memory',
      recallLimit: 'Recalled per turn',
      maxChars: 'Max recalled characters',
      backfill: 'Backfill past sessions',
      maxSessions: 'Backfill session cap',
      minAvailable: 'Minimum available models',
      maxFails: 'Failures before dead',
      autoRefill: 'Auto refill',
      refillCooldown: 'Refill cooldown (s)',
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
      poolHint: 'Free-model pool: candidates come only from public keyless sources this plugin discovers online — never from providers you configured locally, which bill your own account. The pool only picks a model that works right now; it does not restart processes or reconnect.',
      poolTotal: 'Total',
      poolAvailable: 'Available',
      poolOk: 'Verified',
      poolDead: 'Dead',
      discover: 'Discover',
      discoverPlaceholder: 'providers, comma separated',
      discoverNet: 'Discover free models online',
      probeAll: 'Probe all',
      setDefault: 'Use as current model',
      keyHint: 'Sources with a free tier need their own API key (free signup). Keys are stored in the DSH credential store, never in settings or logs. Sources without a key are skipped.',
      keyConfigured: 'Key configured',
      keyMissing: 'No key (skipped)',
      saveKey: 'Save key',
      clearKey: 'Clear key',
      amdInviteTitle: 'Free quota · AMD AI Developer Program',
      amdInviteBody: 'The AMD AI Developer Program offers free model API quota (register, then redeem with points). Only the keyed sources (openrouter / groq / gemini / cerebras) need a key — register through this invite link, get your key, and paste it into any source above.',
      amdInviteNoAffiliate: '(This invite link was provided by the user and carries an invite code; both of you may earn points after signup.)',
      amdInviteLink: 'Register for the AMD AI Developer Program →',
      prune: 'Prune dead',
      remove: 'Remove',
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

    const C = {
      card: { background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 10, padding: 14, marginBottom: 12 },
      title: { fontSize: 16, fontWeight: 600, color: 'var(--dsw-alias-label-primary)', margin: 0 },
      sub: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)', margin: '4px 0 0' },
      hint: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)', margin: '0 0 10px', lineHeight: 1.5 },
      label: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)', marginBottom: 4, display: 'block' },
      row: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
      input: {
        flex: '1 1 200px', minWidth: 0, padding: '6px 8px', fontSize: 13, borderRadius: 6,
        border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)', outline: 'none',
      },
      textarea: {
        width: '100%', boxSizing: 'border-box', minHeight: 110, padding: '8px 10px', fontSize: 13,
        lineHeight: 1.6, borderRadius: 6, border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)',
        resize: 'vertical', outline: 'none', fontFamily: 'inherit',
      },
      button: {
        padding: '6px 12px', fontSize: 13, borderRadius: 6, cursor: 'pointer',
        border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-primary)',
      },
      buttonPrimary: {
        padding: '6px 12px', fontSize: 13, borderRadius: 6, cursor: 'pointer', border: 'none',
        background: 'var(--dsw-alias-brand-primary)', color: '#fff',
      },
      tabs: { display: 'flex', gap: 4, marginBottom: 12, flexWrap: 'wrap' },
      tab: {
        padding: '5px 10px', fontSize: 13, borderRadius: 6, cursor: 'pointer',
        border: '1px solid var(--dsw-alias-border-l1)', background: 'transparent',
        color: 'var(--dsw-alias-label-secondary)',
      },
      tabActive: {
        padding: '5px 10px', fontSize: 13, borderRadius: 6, cursor: 'pointer',
        border: '1px solid var(--dsw-alias-brand-primary)', background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-primary)',
      },
      list: { display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 },
      item: {
        padding: '8px 10px', fontSize: 12, lineHeight: 1.5, borderRadius: 6,
        border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)', wordBreak: 'break-word',
      },
      stat: { display: 'inline-block', marginRight: 16, fontSize: 12, color: 'var(--dsw-alias-label-secondary)' },
      statValue: { color: 'var(--dsw-alias-label-primary)', fontWeight: 600 },
      error: { fontSize: 12, color: 'var(--dsw-alias-state-error-primary)', marginTop: 6 },
      ok: { fontSize: 12, color: 'var(--dsw-alias-state-success-primary)', marginTop: 6 },
    }

    function Card(props) {
      return h('div', { style: C.card }, props.children)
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

    /** 数字设置行：失焦或回车才写，避免边打字边存。 */
    function NumberField(props) {
      return h('input', {
        style: { ...C.input, flex: '0 0 120px', minWidth: 90 },
        type: 'number',
        min: props.min,
        max: props.max,
        step: props.step,
        value: props.value,
        disabled: props.disabled,
        onChange: (event) => {
          const raw = event.target.value
          if (props.onChange && raw !== '') props.onChange(Number(raw))
        },
      })
    }

    function makePage(rt) {
      const t = rt.t

      return function WhaleSettingsPage() {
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
        const [svText, setSvText] = React.useState('')
        const [svResult, setSvResult] = React.useState('')
        const [svIndex, setSvIndex] = React.useState(0)
        const [svFile, setSvFile] = React.useState('')
        const [svDuration, setSvDuration] = React.useState(30)
        // 分镜稿：一行一段，格式「标题｜旁白」。留空则由主题自动切段。
        const [svScenes, setSvScenes] = React.useState('')
        const [chatText, setChatText] = React.useState('')
        const [chatResult, setChatResult] = React.useState('')
        const [learnText, setLearnText] = React.useState('')
        const [learnResult, setLearnResult] = React.useState('')
        const [health, setHealth] = React.useState(null)
        // 免费额度源的 key 输入框：source id -> 正在输入的 key
        const [keyInputs, setKeyInputs] = React.useState({})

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

        const run = async (fn, message) => {
          setBusy(true)
          setError('')
          setNotice('')
          try {
            await fn()
            if (message) setNotice(message)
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
        const tabs = [
          ['persona', t('tabPersona')],
          ['mood', t('tabMood')],
          ['memory', t('tabMemory')],
          ['pool', t('tabPool')],
          ['auto', t('tabAuto')],
          ['mind', t('tabMind')],
          ['sv', t('tabSv')],
          ['chat', t('tabChat')],
          ['learn', t('tabLearn')],
          ['maint', t('tabMaint')],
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

        let body = null

        if (tab === 'persona') {
          body = h(Card, {},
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
              h('label', { style: C.label }, `${state.emotionLabels[key]} (${key})  ${(emotion.emotions[key] * 100).toFixed(0)}`),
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
              h('label', { style: C.label }, `${state.driveLabels[key]} (${key})  ${(emotion.drives[key] * 100).toFixed(0)}`),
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
            h('div', { style: { marginTop: 12 } }, sliders),
          )
        }

        if (tab === 'memory') {
          body = h(Card, {},
            h('p', { style: C.hint }, t('memoryHint')),
            h('div', { style: { marginBottom: 10 } },
              h(Stat, { label: t('memoryStats'), value: state.memory.chunks }),
              h(Stat, { label: t('memoryTokens'), value: state.memory.tokens }),
              h(Stat, { label: t('memoryChars'), value: state.memory.chars }),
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
                  h('div', { style: C.label }, `${hit.sessionId || '-'} #${hit.seq}  ${hit.role}  ${hit.score}`),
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

        if (tab === 'pool') {
          const entries = []
          const keyRows = (state.poolKeys || []).map((item) => h('div', {
            key: item.id,
            style: { ...C.item, display: 'flex', flexDirection: 'column', gap: 6 },
          },
            h('div', {}, `${item.name}（${item.keyEnv}）· ${item.configured ? t('keyConfigured') : t('keyMissing')}`),
            h('div', { style: C.hint }, item.note || ''),
            h('div', { style: C.row },
              h('input', {
                style: C.input,
                type: 'password',
                placeholder: item.keyEnv,
                value: keyInputs[item.id] || '',
                onChange: (event) => setKeyInputs({ ...keyInputs, [item.id]: event.target.value }),
              }),
              h('button', {
                type: 'button', style: C.buttonPrimary, disabled: busy,
                onClick: () => run(
                  () => call('/pool', {
                    method: 'POST',
                    body: JSON.stringify({ action: 'set-key', source: item.id, key: keyInputs[item.id] || '' }),
                  }),
                  t('saved'),
                ),
              }, t('saveKey')),
              h('button', {
                type: 'button', style: C.button, disabled: busy,
                onClick: () => run(
                  () => call('/pool', { method: 'POST', body: JSON.stringify({ action: 'clear-key', source: item.id }) }),
                  t('saved'),
                ),
              }, t('clearKey')),
            ),
          ))
          body = h(Card, {},
            h('p', { style: C.hint }, t('poolHint')),
            // 池的四个可配置项（之前只有按钮、没有参数入口）
            h(Field, { label: t('minAvailable') },
              h(NumberField, {
                min: 1, max: 10, value: settings.pool?.minAvailable ?? 2,
                onChange: (value) => saveSettings({ pool: { minAvailable: value } }),
              }),
            ),
            h(Field, { label: t('maxFails') },
              h(NumberField, {
                min: 1, max: 20, value: settings.pool?.maxFails ?? 3,
                onChange: (value) => saveSettings({ pool: { maxFails: value } }),
              }),
            ),
            h(Field, { label: t('autoRefill') },
              h(Toggle, {
                checked: settings.pool?.autoRefill !== false,
                label: settings.pool?.autoRefill !== false ? t('on') : t('off'),
                onChange: (value) => saveSettings({ pool: { autoRefill: value } }),
              }),
            ),
            h(Field, { label: t('refillCooldown') },
              h(NumberField, {
                min: 30, max: 86400, step: 30, value: settings.pool?.refillCooldownSeconds ?? 600,
                onChange: (value) => saveSettings({ pool: { refillCooldownSeconds: value } }),
              }),
            ),
            keyRows.length > 0
              ? h('div', { style: { marginBottom: 12 } },
                h('div', { style: C.hint }, t('keyHint')),
                h('div', { style: C.list }, keyRows),
              )
              : null,
            // 免费额度源怎么拿 Key：AMD AI 开发者计划的邀请注册链接（用户提供，带邀请码）
            h('div', { style: { ...C.item, marginBottom: 12 } },
              h('div', { style: C.label }, t('amdInviteTitle')),
              h('div', { style: C.hint }, t('amdInviteBody')),
              h('div', { style: C.hint }, t('amdInviteNoAffiliate')),
              h('a', {
                href: 'https://developer.amd.com.cn/register?invite=pp3kt4wwhk2s',
                target: '_blank',
                rel: 'noopener noreferrer',
                style: { ...C.button, display: 'inline-block', textDecoration: 'none' },
              }, t('amdInviteLink')),
            ),
            h('div', { style: { marginBottom: 10 } },
              h(Stat, { label: t('poolTotal'), value: state.pool.total }),
              h(Stat, { label: t('poolAvailable'), value: state.pool.available }),
              h(Stat, { label: t('poolOk'), value: state.pool.ok }),
              h(Stat, { label: t('poolDead'), value: state.pool.dead }),
            ),
            h('div', { style: C.row },
              h('button', {
                type: 'button', style: C.buttonPrimary, disabled: busy,
                onClick: () => run(
                  () => call('/pool', { method: 'POST', body: JSON.stringify({ action: 'discover' }) }),
                  t('saved'),
                ),
              }, t('discoverNet')),
              h('button', {
                type: 'button', style: C.button, disabled: busy,
                onClick: () => run(
                  () => call('/pool', { method: 'POST', body: JSON.stringify({ action: 'probe-all' }) }),
                  t('saved'),
                ),
              }, t('probeAll')),
              h('button', {
                type: 'button', style: C.button, disabled: busy,
                onClick: () => run(
                  () => call('/pool', { method: 'POST', body: JSON.stringify({ action: 'prune' }) }),
                  t('saved'),
                ),
              }, t('prune')),
            ),
            h('div', { style: C.list },
              (state.poolEntries || []).length === 0
                ? h('div', { style: C.item }, t('empty'))
                : (state.poolEntries || []).map((entry, index) => h('div', {
                  key: index,
                  style: { ...C.item, display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' },
                },
                  h('span', {}, `${entry.source} / ${entry.model}  ·  ${entry.status}${Number(entry.cooldownUntil) > Date.now() ? '（冷却中）' : ''}  ·  fails ${entry.fails}`),
                  h('div', { style: { display: 'flex', gap: 6 } },
                    h('button', {
                      type: 'button', style: C.buttonPrimary, disabled: busy,
                      onClick: () => run(
                        () => call('/pool', {
                          method: 'POST',
                          body: JSON.stringify({ action: 'setDefault', source: entry.source, model: entry.model }),
                        }),
                        t('saved'),
                      ),
                    }, t('setDefault')),
                    h('button', {
                      type: 'button', style: C.button, disabled: busy,
                      onClick: () => run(
                        () => call('/pool', {
                          method: 'POST',
                          body: JSON.stringify({ action: 'remove', source: entry.source, model: entry.model }),
                        }),
                        t('saved'),
                      ),
                    }, t('remove')),
                  ),
                )),
            ),
          )
          body = h('div', {}, body, entries)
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
              h('input', {
                style: { ...C.input, flex: '0 0 100px' },
                type: 'number', min: 60, value: settings.autonomy.intervalSeconds,
                onChange: (event) => saveSettings({ autonomy: { intervalSeconds: Number(event.target.value) } }),
              }),
              h('label', { style: C.label }, t('minMotivation')),
              h('input', {
                style: { ...C.input, flex: '0 0 100px' },
                type: 'number', min: 0, max: 1, step: 0.05, value: settings.autonomy.minMotivation,
                onChange: (event) => saveSettings({ autonomy: { minMotivation: Number(event.target.value) } }),
              }),
              h('label', { style: C.label }, t('maxPerHour')),
              h('input', {
                style: { ...C.input, flex: '0 0 100px' },
                type: 'number', min: 0, max: 60, step: 1,
                value: settings.autonomy.maxPerHour ?? 2,
                onChange: (event) => saveSettings({ autonomy: { maxPerHour: Number(event.target.value) } }),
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
                  `[${intent.drive}] ${intent.text}  ·  ${intent.motivation}`,
                )),
            ),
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
                type: 'button', style: C.button, disabled: busy,
                onClick: () => run(async () => {
                  await call('/think', { method: 'POST', body: JSON.stringify({ text: mindText }) })
                  setMindText('')
                  const data = await call('/mindtree')
                  setMindNodes(data.nodes || [])
                }, t('saved')),
              }, t('addNode')),
              h('button', {
                type: 'button', style: C.button, disabled: busy,
                onClick: () => run(async () => {
                  const data = await call('/mindtree')
                  setMindNodes(data.nodes || [])
                }),
              }, t('reload')),
            ),
            h('div', { style: C.list },
              mindNodes.length === 0
                ? h('div', { style: C.item }, t('empty'))
                : mindNodes.slice().reverse().map((node) => h('div', { key: node.id, style: C.item },
                  h('div', { style: C.label }, `${new Date(node.at).toLocaleString()}  ${node.kind}`),
                  node.text,
                )),
            ),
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
              h('input', {
                style: { ...C.input, flex: '0 0 100px' },
                type: 'number', min: 200, step: 100, value: sv.scrollPauseMs || 1200,
                onChange: (event) => saveSettings({ shortvideo: { scrollPauseMs: Number(event.target.value) } }),
              }),
              h('label', { style: C.label }, t('svMaxScroll')),
              h('input', {
                style: { ...C.input, flex: '0 0 90px' },
                type: 'number', min: 1, max: 200, value: sv.maxScrollPerRun || 20,
                onChange: (event) => saveSettings({ shortvideo: { maxScrollPerRun: Number(event.target.value) } }),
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
              h('input', {
                style: C.input,
                placeholder: t('svOwnerPlaceholder'),
                value: sv.ownerName || '',
                onChange: (event) => saveSettings({ shortvideo: { ownerName: event.target.value } }),
              }),
            ),
            // 浏览器路径与 CDP 端口：自动刷平台靠它连本机 Chrome/Edge
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('label', { style: C.label }, t('svChromePath')),
              h('input', {
                style: C.input,
                placeholder: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
                value: sv.chromePath || '',
                onChange: (event) => saveSettings({ shortvideo: { chromePath: event.target.value } }),
              }),
              h('label', { style: C.label }, t('svPort')),
              h('input', {
                style: { ...C.input, flex: '0 0 100px' },
                type: 'number', min: 1024, max: 65535, value: sv.port || 9223,
                onChange: (event) => saveSettings({ shortvideo: { port: Number(event.target.value) } }),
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
              h('input', {
                style: C.input,
                placeholder: 'C:\\Windows\\Fonts\\msyh.ttc',
                value: sv.videoFontPath || '',
                onChange: (event) => saveSettings({ shortvideo: { videoFontPath: event.target.value } }),
              }),
            ),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('label', { style: C.label }, t('svOutDir')),
              h('input', {
                style: C.input,
                placeholder: t('svOutDirPlaceholder'),
                value: sv.videoOutDir || '',
                onChange: (event) => saveSettings({ shortvideo: { videoOutDir: event.target.value } }),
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
          const platforms = (chatState.platforms || ['wechat', 'qq'])
          const caps = chatState.capabilities || []
          const simple = [
            ['open', t('chatOpen')],
            ['login', t('chatLogin')],
            ['read', t('chatRead')],
          ]
          body = h(Card, {},
            h('p', { style: C.hint }, t('chatHint')),
            h('div', { style: C.row },
              h(Toggle, {
                checked: chat.enabled === true,
                label: t('enabled'),
                onChange: (value) => saveSettings({ chat: { enabled: value } }),
              }),
            ),
            h('div', { style: { ...C.row, marginTop: 10 } },
              h('label', { style: C.label }, t('svPlatform')),
              h('select', {
                style: { ...C.input, flex: '0 0 140px' },
                value: chat.defaultPlatform || 'wechat',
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
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'wechat', count: 20 }),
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
              h('button', {
                type: 'button', style: C.buttonPrimary, disabled: busy || chatText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/chat/send', {
                    method: 'POST',
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'wechat', text: chatText }),
                  })
                  setChatResult(JSON.stringify(data, null, 2))
                }),
              }, t('chatSend')),
              h('button', {
                type: 'button', style: C.button, disabled: busy || chatText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/chat/reply', {
                    method: 'POST',
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'wechat', text: chatText }),
                  })
                  setChatResult(JSON.stringify(data, null, 2))
                }),
              }, t('chatReply')),
              h('button', {
                type: 'button', style: C.button, disabled: busy,
                onClick: () => run(async () => {
                  const data = await call('/chat/voice', {
                    method: 'POST',
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'wechat', seconds: 2 }),
                  })
                  setChatResult(JSON.stringify(data, null, 2))
                }),
              }, t('chatVoice')),
              h('button', {
                type: 'button', style: C.button, disabled: busy || chatText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/chat/sticker', {
                    method: 'POST',
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'wechat', name: chatText }),
                  })
                  setChatResult(JSON.stringify(data, null, 2))
                }),
              }, t('chatSticker')),
              h('button', {
                type: 'button', style: C.button, disabled: busy || chatText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/chat/seek', {
                    method: 'POST',
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'wechat', text: chatText }),
                  })
                  setChatResult(JSON.stringify(data, null, 2))
                }),
              }, t('chatSeek')),
              h('button', {
                type: 'button', style: C.button, disabled: busy || chatText.trim().length === 0,
                onClick: () => run(async () => {
                  const data = await call('/chat/moments', {
                    method: 'POST',
                    body: JSON.stringify({ platform: chat.defaultPlatform || 'wechat', text: chatText }),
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
                  `${row.label} (${row.kind})  ` + ['text', 'voice', 'sticker', 'read', 'reply', 'seekOwner', 'voiceCall', 'videoCall']
                    .map((k) => `${k}=${row[k] ? '✓' : '✗'}`).join(' '),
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
              h('input', {
                style: { ...C.input, flex: '0 0 90px' },
                type: 'number', min: 1, max: 10, value: learning.maxPerTurn || 3,
                onChange: (event) => saveSettings({ learning: { maxPerTurn: Number(event.target.value) } }),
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
            h('div', { style: { marginTop: 10 } },
              h(Stat, {
                label: t('maintLast'),
                value: maintenance && maintenance.at ? new Date(maintenance.at).toLocaleString() : t('none'),
              }),
            ),
            h('p', { style: { ...C.label, marginTop: 10 } }, t('maintActions')),
            h('div', { style: C.item, whiteSpace: 'pre-wrap' },
              (maintenance && (maintenance.actions || []).join(', ')) || t('none')),
            h('p', { style: { ...C.label, marginTop: 10 } }, t('maintWarnings')),
            h('div', { style: C.item, whiteSpace: 'pre-wrap' },
              (maintenance && (maintenance.warnings || []).join('; ')) || t('none')),
            h('p', { style: { ...C.label, marginTop: 10 } }, t('maintStats')),
            h('div', { style: { ...C.item, whiteSpace: 'pre-wrap' } },
              JSON.stringify(stats && Object.keys(stats).length ? stats : (state.pool || {}), null, 2)),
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
                  ? `${state.influence.last.key} · ${new Date(state.influence.last.at).toLocaleString()}`
                  : t('none'),
              }),
            ),
            h('div', { style: { ...C.item, whiteSpace: 'pre-wrap', marginTop: 8, maxHeight: 200, overflow: 'auto' } },
              Object.keys((state.influence && state.influence.byKey) || {}).length === 0
                ? t('none')
                : Object.entries(state.influence.byKey || {})
                  .sort((a, b) => b[1] - a[1])
                  .map(([key, count]) => `${key}  ×${count}`)
                  .join('\n')),
          )
        }

        return h('div', { style: { padding: '4px 2px' } }, header, tabBar, body)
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
