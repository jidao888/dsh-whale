import fs from 'node:fs'
const p = 'E:/DSH/whale/client.js'
let s = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')
const must = (c, m) => { if (!c) { console.error('MISS: ' + m); process.exit(1) } }

// 1) 字典：页签 + 提示（中英各一条）
const zhAnchor = "    upgradeTitle: '自主升级（自己检查哪里没达标 · 自己修 · 自己能拉新版本）',"
must(s.includes(zhAnchor), 'zh anchor')
s = s.replace(zhAnchor, zhAnchor + "\n    tabAll: '全部设置',\n    allHint: '这里是插件全部设置项（从默认设置自动生成，一个不漏）：开关点了立刻生效，数字失焦或回车才保存，文字停手 700ms 自动保存。',")
const enAnchor = "    upgradeTitle: 'Self-upgrade (self-check gaps · self-fix · pull new version)',"
must(s.includes(enAnchor), 'en anchor')
s = s.replace(enAnchor, enAnchor + "\n    tabAll: 'All settings',\n    allHint: 'Every configurable field of the plugin (generated from the defaults, so nothing is left out). Toggles apply on click; numbers on blur/Enter; text autosaves 700ms after you stop typing.',")

// 2) 标签表 + 全部设置页签的通用渲染：放在 Card 组件定义之后
const labels = {
  'enabled': '插件总开关（关掉后什么都不做）',
  'memory.enabled': '启用记忆',
  'memory.recallLimit': '每次召回条数上限',
  'memory.maxChars': '注入提示词的最大字数',
  'memory.backfill': '启动时回填旧记忆',
  'memory.maxSessions': '最多记几个会话',
  'memory.brain.enabled': '类人脑记忆（衰减·巩固·遗忘·联想）',
  'memory.brain.halfLifeDays': '短期记忆半衰期（天）',
  'memory.brain.semanticHalfLifeDays': '语义记忆半衰期（天）',
  'memory.brain.consolidateAt': '巩固阈值（被想起几次就巩固）',
  'memory.brain.reinforceBoost': '每次被想起的强化加成',
  'memory.brain.minActivation': '最低激活值（低于这个就沉底）',
  'memory.brain.forgetAfterDays': '多少天没想起就忘',
  'memory.brain.linkLimit': '每条联想上限',
  'memory.layers.enabled': '记忆分层（细节→褪色→沉淀）',
  'memory.layers.detailDays': '细节层保留（天）',
  'memory.layers.fadeDays': '褪色层保留（天）',
  'mood.enabled': '情绪会变',
  'growth.enabled': '成长印记',
  'growth.lessonEvery': '每几次经历沉淀一条教训',
  'growth.maxShift': '单次最大变化幅度',
  'affect.enabled': '三层情感（核心影响）',
  'rhythm.enabled': '生活节律（饥饿·困倦·睡眠）',
  'projects.enabled': '跨日项目',
  'projects.maxActive': '同时进行的项目上限',
  'projects.maxStages': '每个项目最多几个阶段',
  'projects.reviewAfterHours': '做完多久自动写回看（小时）',
  'contact.enabled': '联系协调（主动找主人）',
  'contact.maxPerWindow': '一个窗口内最多主动几次',
  'contact.windowMinutes': '窗口时长（分钟）',
  'contact.minGapMinutes': '两次主动最短间隔（分钟）',
  'contact.unansweredLimit': '连续几次没回就收手',
  'contact.ownerActiveMinutes': '主人刚说过话算活跃（分钟）',
  'contact.expressionEveryHours': '隔多久想跟主人分享（小时）',
  'human.enabled': '人味（七宗罪·五毒·六欲·四戒·四贼）',
  'agency.enabled': '自主生活（睡·醒·自己找事）',
  'agency.bedMinutes': '每天几点躺下（自 0 点起的分钟）',
  'agency.wakeMinutes': '每天几点醒来（自 0 点起的分钟）',
  'agency.research': '自己去查想不通的事',
  'upgrade.enabled': '自主升级（自查·自修）',
  'upgrade.pull': '自动拉上游新版本（跑自测，失败回退）',
  'upgrade.checkEveryHours': '每几小时查一次上游',
  'eighteen.enabled': '十八层记忆总开关',
  'eighteen.rummage': '自己翻旧记忆',
  'eighteen.dream': '离线做梦（夜里自己琢磨）',
  'eighteen.atlas': '星云地图',
  'learning.enabled': '自主学习（从对话里提炼）',
  'learning.maxPerTurn': '每轮最多学几条',
  'freeApi.enabled': '免费额度邀请显示',
  'freeApi.inviteUrl': '邀请链接',
  'autonomy.think': '自己冒念头',
  'autonomy.act': '主动去做/去说',
  'autonomy.intervalSeconds': '念头间隔（秒）',
  'autonomy.maxPerHour': '每小时最多几次',
  'autonomy.minMotivation': '最低动机值',
  'shortvideo.enabled': '短视频模块总开关',
  'shortvideo.defaultPlatform': '默认平台',
  'shortvideo.scrollPauseMs': '每次滑动停顿（毫秒）',
  'shortvideo.maxScrollPerRun': '一次最多刷几条',
  'shortvideo.commentReply': '允许评论/回复评论',
  'shortvideo.dmEnabled': '允许私信/回复私信',
  'shortvideo.publishEnabled': '允许发布视频',
  'shortvideo.makeEnabled': '允许做视频',
  'shortvideo.collectEnabled': '允许收藏',
  'shortvideo.shareEnabled': '允许给主人分享视频',
  'shortvideo.ownerName': '主人称呼',
  'shortvideo.videoOutDir': '视频输出目录',
  'shortvideo.videoFontPath': '字幕字体文件路径',
  'shortvideo.chromePath': 'Chrome/Edge 可执行文件路径',
  'shortvideo.port': '浏览器调试端口',
  'chat.enabled': '聊天模块总开关',
  'chat.defaultPlatform': '默认平台',
  'chat.allowVoice': '允许发语音',
  'chat.allowSticker': '允许发表情',
  'chat.allowCall': '允许语音通话',
  'chat.seekOwner': '允许主动找主人',
  'chat.ownerOnlineWindowMinutes': '主人在线判定（分钟）',
  'chat.autoReply': '收到消息自动回（QQ 专用通道）',
  'chat.replyTimeoutSeconds': '回复超时（秒）',
  'chat.onebot.baseURL': 'OneBot HTTP 地址',
  'chat.onebot.accessToken': 'OneBot access token',
  'chat.onebot.ownerId': '主人 QQ 号',
  'chat.onebot.wsUrl': 'OneBot WebSocket 地址',
}
const labelLiteral = JSON.stringify(labels, null, 2)
const anchorCard = "    function Stat(props) {"
must(s.includes(anchorCard), 'Stat anchor')
const decl = "    // 全部设置页签用：每条设置项的中文标签（路径 → 说明）。ui-contract-selftest 会核对这里覆盖了 DEFAULT_SETTINGS 的每个字段。\n    const SETTING_LABELS = " + labelLiteral + "\n\n" + anchorCard
s = s.replace(anchorCard, decl)

// 3) tabs 增加「全部设置」
const tabsAnchor = "          ['maint', t('tabMaint')],"
must(s.includes(tabsAnchor), 'tabs anchor')
s = s.replace(tabsAnchor, tabsAnchor + "\n          ['all', t('tabAll')],")

// 4) 全部设置页签的渲染：动态遍历 settings 的所有叶子
const allAnchor = "        // 最显眼处：免费模型 API 额度（AMD AI 开发者计划）—— 邀请码只在链接里，不单独显示。"
must(s.includes(allAnchor), 'banner anchor')
const allBlock = `        if (tab === 'all') {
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
            h('p', { style: C.hint }, t('allHint') + '  （共 ' + count + ' 项）'),
            ...Object.entries(sections).map(([sec, items]) => h('div', { key: 'sec-' + sec, style: { marginBottom: 16 } },
              h('div', { style: { ...C.label, marginTop: 12, marginBottom: 6, color: THEME.accent, fontWeight: 700, letterSpacing: '0.03em' } }, sec),
              ...items.map(([path, value]) => {
                const label = SETTING_LABELS[path] || path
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

`
s = s.replace(allAnchor, allBlock + allAnchor)

fs.writeFileSync(p, s, 'utf8')
console.log('client: all-settings tab added, labels:', Object.keys(labels).length)
