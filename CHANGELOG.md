# 更新日志

格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [未发布]

### 计划

- 聊天：桌面端 UIA 桥，才可能有朋友圈与语音通话
- 短视频：选择器实机校准，补齐抖音/B站改版后的新选择器


## [0.37.125] — 2026-12-30

- 关掉「跨日项目」时 `whale_project` 工具照样能新建项目、推进阶段、写回看——它不看 `projects.enabled`。提示词里那段跨日项目本来有这个门，工具这条岔路漏了。现在关掉时任何动作（包括 list）都直接返回原因。
- 自测：projects 67→68；research 锁 b19（build b18→b19）；全套 55 通过。
## [0.37.124] — 2026-12-30

- 关掉「18 层记忆」以后工具还在干活：`whale_garden` 不看任何开关，关掉总开关照样能种种子、做梦、看星云地图、记洛希；`dream`、`atlas` 两个子开关也不影响它。现在总开关关掉时所有动作都直接返回原因，`dream`/`atlas` 动作各自再看一眼子开关。提示词那边原本就有门（`gardenText`），只是工具这条岔路漏了。
- 自测：eighteen 64→69（工具看总开关、做梦/星云看子开关、先过门再建状态）；research 锁 b18（build b17→b18）；全套 55 通过。
## [0.37.123] — 2026-12-30

- 情绪页上四个开关关了跟没关一样：三层情感、人味、生活节律、跨日项目，/state 里明明带了各自的 `enabled`，可页面从没看它——你在设置里关掉以后，那几块（对方此刻、牵挂、七宗罪六边形、现在时段、手边项目）还照旧摆着，看起来像开关坏了。现在关了哪块就不显示哪块，四块各看各的开关；只关一块不影响其余三块，七情六欲的滑杆也照样在。
- 自测：render 138→147（四块开着时都在；分别关掉各自消失；只关一块其余还在；全关后滑杆仍在）；全套 55 通过。纯界面改动，build 仍 b17。
## [0.37.122] — 2026-12-30

- 「启用记忆」一关，整只鲸鱼的耳朵和心情也跟着没了：`indexEvent()` 开头有一句 `if (!settings().memory.enabled) return`，它本来只是想「不写记忆索引」，结果连后面的情绪、自主学习、成长、三层情感（对方此刻/牵挂）、联系协调、含羞草全都一起跳过。你只想关掉记忆，不是想把她的情绪和共情一块关掉。现在那句整段 return 拆了：两条 `memory.add`（user / assistant）各过 `autoMemoryOn()`，后面的情绪/学习/成长/共情/牵挂/联系/含羞草照旧，各看自己的开关。
- 自测：settings-read 15→18（indexEvent 不再整段 return；两条 memory.add 都过 autoMemoryOn；情绪/成长/学习/共情/联系/含羞草仍在且各看开关）；research 锁 b17（build b16→b17）；全套 55 通过。
## [0.37.121] — 2026-12-30

- 「情绪会变」关掉以后，情绪其实还在变：`emotionAt()` 不看这个开关，照样做时间衰减、再叠一遍成长底色；而体检（每 10 分钟）、系统提示词、`/state`、`whale_mood` 都在读它。于是关了开关，体检还每回把 `state.emotion` 写回一份衰减过的值，人味也算的是衰减后的情绪。现在关掉时 `emotionAt()` 原样返回、不叠底色（时间戳取现在，免得开回来时一口气补衰减）；只读的展示/人味/共情/`/state` 走 `emotionView()`，同样冻结、不写回。开着时一切照旧。
- 自测：stimulus 43→47（关掉后 `emotionAt` 不衰减、读视图走 `emotionView`、人味都改走它、开着仍 `decayState`）；research 锁 b16（build b15→b16）；全套 55 通过。
## [0.37.120] — 2026-12-30

- 关掉「小日子」以后，她可能永远醒不来：维护节拍不再跑 careTick，可 `life.asleep` 的残值还在——自主节拍看见 asleep 就直接 return，主人发消息的「睡着也会被叫醒」也被开关挡住。要是你正好挑她睡着时关掉，这个开关就等于把她冻在梦里。现在关掉时维护节拍会先把残留的 asleep 叫醒（继续走 tickLife 让困倦/饿照常长，但不再按时辰睡/醒）；自主节拍「睡着就不冒念头」那道门也跟着 agency.enabled 走，残值不再能憋死它。
- 自测：agency 88→91（关掉时维护节拍叫醒、不再 careTick、自主节拍的 asleep 门看开关）；research 锁 b15（build b14→b15）；全套 55 通过。
## [0.37.119] — 2026-12-30

- 情绪页的滑杆没了：七情六欲那 13 根滑杆（7 个情绪 + 6 个驱动）的代码一直在，可 `sliders` 建完就没挂回页面，这一页只剩一段文字和输入框，想手动调一下都调不了。现在把滑杆放回去了。
- 英文界面里，情绪/驱动的名字、成长印记、人味六边形（贪婪/暴食/喜/心…）、强度词（很强/明显/有一点）和对方情绪仍是服务端发来的中文。英文界面改用英文（greed / very strong / joy / heart 等），中文界面保持原样。另外把拼句分隔符改成每次渲染现算，切语言后页面也能跟上。
- 自测：render 134→138（滑杆真的渲染出来（≥13 根 range）、英文界面情绪/人味/强度/对方情绪是英文、中文界面这些仍是中文）；全套 55 通过。纯界面改动，build 仍 b14。
## [0.37.118] — 2026-12-29

- 英文界面的分隔符还是中文的：标题和值之间是「：」、括号是「（）」、列表用「；」「，」、打电话的提示前面还有「——」、研究结果每行是「　· 」。单词是英文，断句全是中文标点。现在拼句前看界面语言取一套分隔符（`localeMarks`），英文用 `: () ; , — ·`，中文保持原样。HUD、设置页、维护页里二十多处一起改了。
- 自测：render 132→134（英文界面拼句用半角冒号、不再有「Evidence：」；中文界面仍是全角）；全套 55 通过。纯界面文字改动，build 仍 b14。
## [0.37.117] — 2026-12-29

- 英文界面的「全部设置」里，每条设置的说明还是中文（`SETTING_LABELS` 只有中文一份）——标题是英文、下面一行中文小字。现在补了一份英文标签（`SETTING_LABELS_EN`，87 条，键和中文一一对应），界面是英文时整套标签跟着走英文；中文界面不变。
- 自测：render 129→132（英文界面标签/分组是英文、中文界面不被盖掉）；settings-sections 47→50（每条中文标签都有英文、英文标签里没有汉字）；全套 55 通过。纯界面文字改动，build 仍为 b14。
## [0.37.116] — 2026-12-29

- 「类人脑记忆」的开关只挡了维护里的 consolidate：关掉以后，检索照样按衰减排、想一次照样巩固、同时想起的也照样连在一起。现在关掉就当普通索引使——不衰减（activation 恒为 1）、不强化（`n` 不变）、不联想、不标遗忘。开着时一切照旧。
- 自测：brain 43→49（关了照样能搜到老话、activation 恒 1、不强化、不联想、不标遗忘；开着仍会 `n=1`）；全套 55 通过；build b14。
## [0.37.115] — 2026-12-29

- 关掉「启用记忆」以后她还在后台偷偷记：QQ 收到和发回的每句、自己琢磨的话、去短视频翻到的东西、自动学到的条目都绕过开关直接往索引里写，回填也不看这个开关。现在这些自动写入都走同一个判断（`autoMemoryOn()`），关了就不记、不回填、自动学习也不写；开回来照旧。
- 你明确要她记的（`whale_remember` 工具、`POST /remember`）不看开关——那是你让她写，不是她自动攒。
- 自测：settings-read 10→15（5 条：开关门都在、回填也停、自动学习不偷写、QQ 收发受控、自己琢磨/翻到的东西受控）；commit 自测的匹配窗口稍微放宽（加了开关判断后原窗口 300 字符不够）；全套 55 通过；build b13。
## [0.37.114] — 2026-12-29

- 关掉「成长印记」开关以后，她还是会在暗地里长：QQ 回复、自己琢磨、攒着的话、主动说这四条路都直接调 `growByEvent`，没有看开关；`baselineShift` 也照旧把成长印记叠进情绪底色。现在这两处都先看 `growth.enabled`，关了就不记、不漂、不改底色；开回来以后从原来的数继续。
- 自测：growth 34→36（四处成长事件受开关保护、情绪底色不再偷叠）；全套 55 通过；build b12。
## [0.37.113] — 2026-12-29

- 「主动联系」窗口长度设成别的数字时，提示还写死「两小时内」、`contactSummary` 的计数还是按 120 分钟算。现在摘要带 `windowMinutes`（设置里那个数）和 `sentInWindow`（跟着窗口算的条数）；配额用尽时页面写的是「最近 30 分钟里找你的次数到上限了」这样的真实分钟数。默认 120 分钟时依旧显示 120。
- 自测：projects 65→67（30 分钟窗口只数 30 分钟内的、120 分钟数两条）；render 128→129（窗口改 30 时提示跟着写 30，不是 120）；全套 55 通过；build b11。
## [0.37.112] — 2026-12-29

- QQ 发群消息接上了。适配器里 `sendGroupText` 一直都在，`whale_chat` 的说明也写着「发群消息」，但工具枚举、HTTP 路由和设置页都没有这条路，调了只会回「未知动作」。
  - `whale_chat` 加 `action: 'group'` 和 `groupId` 参数；`POST /chat/group`；设置页「聊天」页加群号输入框 +「发到群」按钮。
  - 没填群号直接说清楚，不会发出去；空文本走适配器自己的校验；发成功才进影响总线（`chat:group` →「聊天 · 发了群消息」/ `sent to group`）。
- 设置页「聊天」页顶部的说明还写着「Needs WeChat/QQ web logged in locally. Selectors are unverified…」——那是微信网页版时代的旧文案，英文页如此、中文页还带「微信已取消」。现在中英都只讲 QQ（OneBot 11），不再提网页版和选择器。
- `docs/CHAT-PLATFORMS.md` 重写成 QQ（OneBot 11）这一条路的真实情况：准备什么、每个动作走哪条路、哪些做不到（语音/表情/通话/回复/朋友圈/私聊历史/群聊收消息），不再讲已经删掉的微信与网页版选择器。`CONTRIBUTING.md` 里的平台列表、文档说明跟着改。
- 自测：chat-unsupported-e2e 19→24（群消息工具与路由、缺群号、空文本）；全套 55 通过；build b10。
## [0.37.111] — 2026-12-29

- 「git 可执行文件路径」以前只存在于代码里：升级功能读 `settings().upgrade?.gitPath`，但默认设置里没有这一项，设置页「全部设置」里也就看不到、填不了。现在补上 `upgrade.gitPath: ''`（留空自动找：DSH_GIT → 数据目录旁的 git → Program Files 里的 Git → PATH），中文标签「git 可执行文件路径（留空自动找）」。
- 自测 upgrade 85→86（加一条 gitPath 设置项）；build 改 b9（index.js 改过），research 自测里锁的 build 跟着改；全套 55 通过。
## [0.37.110] — 2026-12-29

- 界面换了英文，有几处还是中文：自主页的「最近自己查的」整块（条结果 / 篇论文（论文库） / 被引 N 次 / 没查到： / 搜到 N 条，但都对不上问题）、升级区的「证据：」「上次升级结果：」「自查完成」「已处理升级」提示、全部设置页的「共 N 项」、安静时段后缀、数据没算出来的横幅。现在这些都走字典，英文界面给英文。
- 顺带补的一处：降级横幅等文案放进 ZH/EN 字典（14 个键，两边对齐 396）。
## [0.37.109] — 2026-12-28

- 设置页「主动联系」那一行以前只有两种状态：可以联系 / 先安静（让路中）。不管是被「前面几条没回」卡着、你正在说话、刚说过没多久还是两小时内已经找过你一次，都只显示「先安静（让路中）」——真机上面三天都是这个状态（其实是前面三条一直没等到回复），从页面看不出为什么。
  - 现在安静时把原因写出来：前面几条没等到回复 / 你正在说话，先听着 / 刚说过没多久，歇一会儿 / 两小时内已经找过你一次了。联系协调关掉时显示「已关掉」，不再是「先安静」。
  - 原因来自 /state 的 `contact.reason`（canContact 本来就返回了，页面先前没用）。英文界面一并补上。
  - client.js 一处渲染，render 自测 117→123（+6：各原因、可以联系、关掉、未知原因兜底）。

## [0.37.108] — 2026-12-28

- **一个介词混进了检索词**：真机 12-28 22:51 那条问句译成英文后是「What is the mechanism **behind** the activation of orexin neurons…」——`behind` 不在停用词表里，占了 7 个关键词中的一个：`behind orexin hypothalamus sleep deprivation food intake hyperphagia`。Europe PMC 的标题趟要求每个词都出现，`TITLE:behind*` 必零命中，白跑一趟。
  - `literatureKeywords` 的 STOP 补上 behind / toward / towards / through / throughout / while / whilst / whereas / because / since / until / unless / per / upon / onto。去掉后真机那条长句的关键词是 `orexin hypothalamus sleep deprivation food intake hyperphagia`，「看机制/机制是什么」这类问法不再把 behind 带进检索。
- `RESEARCH_BUILD` 改 `r108-stopwords`；自测 research 283→286（+3：behind 不进检索词、真机长问句去 behind、because/through/during 也不进）；build 改 `b8`。

## [0.37.107] — 2026-12-27

- **口语改写的小毛病**：0.37.103 的 `academicEnglish` 把 `staying up late` 一律换成 `sleep deprivation`，可谓语里的 `stay up late` 也被换了——「Why do people stay up late and feel energized?」变成「Why do people sleep deprivation and feel alert?」，两句都不成句。
  - 动名词 `staying up late / staying up all night` 仍直接换成 `sleep deprivation`；谓语 `stay/stays up late` 换成 `experience sleep deprivation`、`stayed up late` 换成 `experienced sleep deprivation`。
  - 顺带认 `all-nighter`（论文标题不这么说）：`after an all-nighter`、`after pulling an all-nighter` 换成 `after sleep deprivation`；`I pulled an all-nighter` 换成 `I experienced sleep deprivation`；`pulling an all-nighter` 换成 `experiencing sleep deprivation`。主语是复数的 `All-nighters make you…` 不硬换（会变成 sleep deprivation make）。只有睡眠语境（或这几个 all-nighter 说法）才改，「打篮球熬通宵」和咖啡照旧不动。
  - `RESEARCH_BUILD` 改 `r107-rewrite-verbs`（这次改的仍是 research）。
- README「自主」一段补一句：口语问法在查论文前会换成书面说法，网页那两路仍用原话。
- 自测：research 274→283（+9：谓语 stay/stayed、动名词、all-nighter 四种说法、复数不硬换、睡眠语境才换、病句守卫）；build 改 `b7`。全套 55 套通过。

## [0.37.106] — 2026-12-27

- **自动升级可能永久停摆的锁**：定时查上游前会先看 `upgrades._pulling`。这个 true 是写到 state.json 里的——拉取途中进程被杀、DSH 重启或插件重载，`finally` 来不及清，true 就留在盘上，之后 `!u._pulling` 永远为假，再也不会自动看新版本了。手动点「升级到新版本」还能升，但没人点就一直停在原地。查的时候本机 `_pulling` 是 false（没被它卡过），但盘上这个字段不带时间，旧逻辑无法分辨它是活的还是残留的。
  - `pullLocked(u, now)`（upgrade.js）：只认带 `_pullingAt` 且不超过 15 分钟的锁；没时间戳的旧锁、过期的锁都当不存在。
  - 上锁时顺手写 `_pullingAt`，拉完在 finally 里删掉；加载时清掉无效的旧锁；定时检查改用 `pullLocked(u, Date.now())`。
  - 旧的 bool 锁救不回来——升级前的进程已经带着旧逻辑在跑了；重载后新代码会把盘上的旧锁清掉。这一版之后，任何中途死掉的拉取最多只会让自动检查晚 15 分钟。
- 自测：upgrade 77→85（+8：新鲜锁算锁住/过期不算/无时间戳不算/没锁不算/上锁与解锁都带时间戳/定时检查不再裸看 `_pulling`/加载清旧锁/本机旧锁确实不再挡路）；build 改 `b6`。

## [0.37.105] — 2026-12-27

- **睡着时「自主节拍」还是被误开单**：0.37.104 上线后 18:59 自查，`autonomy-runs` 仍是 open——`自主节拍 711 分钟没动了（醒着）`，可她 `life.asleep=true`（18:42 自己困睡了）。
  - 根因：8a10ba6 那条睡眠豁免带了个前提「上次念头离睡着不超过 180 分钟」，而白天额度冷却让 `lastRunAt` 停在 07:08（11 小时前）——前提不成立，睡着时照旧落到「醒着超 180 分钟 → 卡死」。
  - 改法：`life.asleep === true` 就直接算达标（睡着本来就是暂停），证据写「正在睡觉（已睡 N 分钟），自主节拍暂停是正常的；上次在 N 分钟前」；冷却点新鲜仍优先报 cooling；醒了照旧按 `lastRunAt` 判活没活。旧的「上次念头离睡着近的睡眠豁免」不再需要。
- 自测：upgrade 73→77（+4：睡着且上次念头已超 180 分钟仍算正常、证据说在睡觉不说「醒着」、同一状态醒了照旧判卡死、冷却点新鲜时仍先报 cooling）；build 改 `b5`。
- 顺便修了一个测试自身的脆弱点：`state-route-selftest` 的沙箱原本「真机上没有 open 单才塞一条测试单」——这次复制时 `autonomy-runs` 还只是个 open 项，加载时被睡眠豁免划掉，`/state` 的 open 列表变空，「升级单恢复成正常」就假失败。改成固定塞一条 REQUIREMENTS 里没有的 `selftest-open`，不管真机状态、也不管自查划不划它。

## [0.37.104] — 2026-12-27

- **等模型、睡觉时别给自己乱开升级单**：18:12 重载 0.37.103 后自查报出三张单——`growth-moves`（最近 6 条成长事件都没变）、`research-lands`（上次查食欲素没查到）、`autonomy-runs`（663 分钟没动）。头一张是 0.37.101 只修了第三张时漏掉的同一类误判：额度冷却中 autonomy 每 30 秒只打 cooling 点、不产生新念头，成长事件停在 12-26 22:20 是「在等模型」而非「卡死」；检索那条也是冷却前 07:08 的旧账。
  - 新增 `coolingWait(st, now)`（upgrade.js）：`lastAct.kind === 'cooling' && skipped` 且距今 ≤5 分钟时返回毫秒数，否则 0。
  - `growth-moves`、`research-lands`、`autonomy-runs` 三条 probe 共用它：冷却点新鲜 → 达标，证据写明「在等模型（model-quota），N 秒前刚打过 cooling 点」/「旧账，等恢复后再试」；冷却点过期（>5 分钟）或不在冷却 → 照旧判不达标，成长 1→1 和检索失败仍会被抓。
  - 18:42 真机她困到 10/10 自己睡了（`life.asleep=true`），autonomy 睡着直接 return、冷却点随之过期。`autonomy-runs` 早就有睡眠豁免，这两条也补上：睡着时成长/检索暂停算正常，证据写明「正在睡觉，已睡 N 分钟」「醒了再试」；醒着照旧判不达标。
- 自测：upgrade 65→73（+8：冷却里成长/检索不算卡、过期照旧、不在冷却照旧、冷却里真查到照常算、coolingWait 本身、全流程 6 条全达标、睡眠豁免 3 条）；research-selftest 里锁的 build 改 `b4`。

## [0.37.103] — 2026-12-27

- **论文库听不懂口语**：一整天离线实测，「为什么熬夜之后反而更精神？」译成 *Why do I feel more energetic after staying up late?*，Europe PMC 标题那趟 0 篇、TITLE_ABS 只剩青蛙后腿肌肉（被 0.37.99 的门槛拦下），Crossref 按标题只回 Plutarch / Walking Dead 这些书名带「Staying Up Late」的；「人老了为什么睡得少？」译成 *…sleep less as they get older?*，Europe PMC 标题链回的是睡眠呼吸暂停、老年谵妄——都没讲到正题。
  - 新增 `academicEnglish()`：只在睡眠话题里，把 `staying up late` 换成 `sleep deprivation`、`energetic/energized` 换成 `alert`、`as they get older / growing older` 换成 `with aging`；改不动就返回空串。
  - `researchDeep()` 用改写后的句子去查三家论文库、也按它判对题；`matchQuery` 记改写后的句子，`translatedAs` 仍记译文，`rewrittenAs` 另记。网页那两路照旧用原话。`renderResearch` 和 `state.research` 都带上 `rewrittenAs`。
  - 实测（OpenAlex 429，走 Europe PMC）：改后「熬夜后更精神」→ *…alert after sleep deprivation?* → 《Neural basis of alertness and cognitive performance impairments during sleepiness》(2000, 662 次) 等；「人老睡得少」→ *…with aging?* → 《Sleep and Human Aging》(2017, 1019 次)、《Sleep in Normal Aging》等。
- 同时把 `literatureKeywords` 的泛词表加上 `less/fewer`：`sleep less aging` 的标题链会中《…Lessons learned…》靠 lessons 凑出来的论文；去掉后只剩 `sleep aging`。
- 自测：research 263→274（+11：改写 6 条 + researchDeep 4 条 + 接线 1 条，另 guard 调了 2 条）；全套 55 套。

## [0.37.102] — 2026-12-27

- **找到「重载了、src 却没换」的真凶**：DSH 重载只是重新执行一次 `apply()`；`index.js` 没变时 Node 给的是缓存过的那个模块，它顶层的 `await loadSrc(...)` 早在上一次导入时就解析成旧的 src 了。抓到的现场：14:52 重载后 `runtime` 已是 `0.37.101`，但 15:02、15:12 的自查仍在用旧探针（还报「504 分钟没动」）；15:39 把 `index.js` 的 `build` 从 b1 改成 b2（文件 mtime 变了），15:41 重载立刻生效——`autonomy-runs` 由 open 变 resolved，证据是「在等模型（model-quota），节拍还活着：96 秒前刚打过 cooling 点」。
  - 所以：**只改 `src/` 的版本，必须同时动 `index.js`**（改 `build` 这一行就够了）。`runtime.build` 记着这次加载的 index.js 是哪一版；0.37.100 的实例令牌（旧节拍自清）继续保留，防的是另一类问题。
- 自测：research 再加 1 条守「runtime 带 build 构建号」（253→263）；全套 55 套。

## [0.37.101] — 2026-12-27

- 额度用完、在冷却里等恢复，被自己的自查当成「自主节拍卡死」：今天 14:28 的真实状态里 `autonomy-runs` 开了一张升级单——「自主节拍 440 分钟没动了（醒着）」。她其实每 30 秒都在打 `lastAct: {kind:'cooling', skipped:'model-quota'}`。现在 `probe` 先看这一条：最近 5 分钟内还有 cooling 打点，就算活着，证据里写明在等什么；打点过期或冷却结束后仍没新念头，才判卡死。
- 自测：upgrade +5 条（冷却 20 秒 → 达标；写清 model-quota；过期 6 分钟 → 卡死；别的冷却原因同样算；普通念头不算 cooling）；全套 55 套。

## [0.37.100] — 2026-12-27

- **修「重载了，跑的却还是旧代码」**。真机 06:58 重载后 `state.runtime.loadedVersion` 已是 `0.37.99`，可 07:08 那次论文查询的 Europe PMC 关键词还是 `0.37.83` 的旧词表（细看 state.research.tried：没有 0.37.98 才加的 Crossref 一趟），0.37.94~99 四版对检索的修补等于没生效。旧节拍没退场，就还会继续拿旧 `state.json` 去写盘。
  - `apply()` 里每个实例发一个令牌 `INSTANCE`，写进 `globalThis.__dshWhaleActiveInstance`；`autonomy` 和 `maintain` 两个 `setInterval` 醒来先 `isCurrentInstance()`，令牌不是自己就 `clearInterval` 退场。新实例 apply 时同样先占位，旧节拍下一次醒来（≤30 秒）就没了。
  - 光看 `loadedVersion` 证不了哪份源码在跑：`research.js` 加 `RESEARCH_BUILD`（现在是 `r100-title-cited`），`index.js` 加载它、写进 `state.runtime.researchBuild` 和每次 `state.research.researchBuild`。重载后一眼能核对。
- 自测：research 253→262（+9：构建号导出/接线、令牌 5 条）；全套 55 套。

## [0.37.99] — 2026-12-27

- 三个词的短问句只中 1 个（1/3 = 0.33）也算对题：问「熬夜之后为什么更精神」，`energetic` 一个词就把青蛙后腿肌肉的论文放行了。现在三个词以上至少中两个（六个词以上仍要三个）；「猫爱睡觉」两个词全中不受影响。
- Europe PMC 标题那趟原来按默认最新排序：问「orexin 在睡眠里是什么角色」，前排是 2027 年的勘误和 2026 年的胖大海提取物，经典论文一个没有。改成 `sort=CITED desc` 后是《Narcolepsy in orexin knockout mice》(1999, 2207 次)、《The sleep disorder canine narcolepsy is caused by a mutation in the hypocretin (orexin) receptor 2 gene》(1999, 1761 次)、《Amyloid-beta dynamics are regulated by orexin and the sleep-wake cycle》(2009)。猫为什么爱睡 → 《Dorsal raphe neurons: depression of firing during sleep in cats》(1976, 575 次)；鲸鱼为什么唱歌 → 《Only male fin whales sing loud songs》(2002, 102 次)。TITLE_ABS 兜底那趟仍按相关度。
- 自测：research 248→253（+5）；全套 55 套。

## [0.37.98] — 2026-12-27

- OpenAlex 限流（429）时改走 Europe PMC，这一路原来只按「标题+摘要」查每个词——摘要里 alert、sleep、coffee 遍地都是，短口语问题就被凑词的论文占满：问咖啡提神，头两条是《学术成绩》《咖啡白茎蛀虫》；问猫为什么爱睡，回《谁睡在我床上》；问熬夜后为什么更精神，回青蛙后腿肌肉。
- Europe PMC 现在先只比标题（`TITLE:coffee* AND TITLE:alert*`，-ing/-ed 去尾再带通配，比如 drink* 才能中 drink 而不是只有 drinking）；标题没中再退回原来的 TITLE_ABS，再没中才减半词。同一时刻的 OpenAlex 仍是 429，同五题：咖啡 → 《Coffee consumption and alertness: a study among office workers in Jakarta.》（2024，第一篇就 2/2）；喝牛奶助眠 → 《Effect of a hot milk drink on movements during sleep.》《An evening milk drink…》；食欲素慢性睡眠限制 → 《No loss of orexin/hypocretin…》；咖啡因反应时 → 标题真带 reaction time 的。
- 判定对题的分母里去掉 people / experience 这类口语主语（「为什么人老了睡得少」原来靠 people 也能算一个命中）。
- 自测：research 243→248（+5）；全套 55 套。README 同步。

## [0.37.97] — 2026-12-27

- 上一版只清了拿来检索的词，判定「对不对题」那一步还留着口语词。问「为什么咖啡能提神」（Why does coffee make you feel more alert?），分母算成 4 个（coffee/alert/**make**/**feel**），「Why does music make us feel things?」靠 make+feel 中 2 个就过了线；「后座看书为什么晕车」同理。
- `queryTerms` 的 `FRAMING` 也加上 feel / like / love / make / help / need / really / extremely 这些——不当命中、不进分母。现在只认 coffee+alert，咖啡与警觉的论文照过，「音乐让人有感觉」这类靠着介词动词凑数的 0 命中被拦。
- 另外把 `literatureKeywords` 的 `GENERIC` 补上 love / make / help / need 各变形：真机「Why do cats love to sleep?」原来拿 cats love sleep 搜回 "Cats or dogs"、"Why Does Love Tear Us Apart?"；现在剩 cats sleep，OpenAlex 回《Cat sleep: A unique first night effect》。「喝牛奶助眠」也回到《Effect of a Hot Milk Drink on Movements During Sleep》《The Effects of Milk and Dairy Products on Sleep》。
- 自测：research 238→243（+5）；全套 55 套。

## [0.37.96] — 2026-12-27

- 口语里的「feel like …」「really / extremely …」不是检索词。实机问「为什么困到不行的时候反而更想吃东西」，译成 *Why do you feel more like eating when you're extremely tired?* 后，`literatureKeywords` 留下 `feel like eating extremely tired`；欧洲 PMC 拿这组词去掉半句后回的进食障碍筛查访谈（"It didn't feel like they cared…"）靠 feel / like / eating 凑出 3/5，反被判成对题，OpenAlex 那趟真对题的却因覆盖不够被扔掉。
- `GENERIC` 加上 feel / feels / feeling / felt / like / likes / liked / liking 和 extremely / really / quite / very。同问现在剩 `eating tired`，OpenAlex 选中的是《Tired? Watch What You Eat》《When hungry eat, when tired sleep!》。
- 自测：research 237→238；全套 55 套。

## [0.37.95] — 2026-12-27

- OpenAlex 也会把挂在论文旁边的杂项当结果：审稿意见（`peer-review`，标题是 "Review for \"No loss of orexin/hypocretin…\""）、作者回复/决定信（`paratext`）、勘误（`erratum`）。真机 04:49 问「慢性睡眠限制下食欲素神经元会怎样」，前三条里两条是审稿意见，真正的论文排在后面、拿到 4 条就截断了——只剩 1 篇。
- 现在 `parseOpenAlex` 按 `type` 丢掉这些杂项，没 `type` 字段的旧数据照收；查询从 `per-page=6` 提到 10，滤掉以后还剩够。真机同一问再跑：拿到 3 篇真论文（2021 No loss of orexin/hypocretin…、2009 Amyloid-β…、2012 Metabolic Effects of Chronic Sleep Restriction in Rats），不再有 Review for。
- 自测：research 233→237（+4）；全套 55 套。

## [0.37.94] — 2026-12-27

- Crossref 上一版只按整句查（`query.bibliographic`），常被问句里的“healthy humans”“does … increase”带偏：问「睡眠剥夺会增加健康人的食欲吗」，前几条是 NK 细胞活性、医疗差错，真正讲食欲的两篇排在后面。
- 现在 Crossref 也查两趟：整句一趟，再拿 `literatureKeywords` 挑出的关键词按标题（`query.title`）查一趟；两趟按同一把尺（单篇最高覆盖率）挑胜者，按标题那趟赢了就记 `searchedAs`。和 OpenAlex 一个套路。
- 真接口六题（04:39）：食欲 → 《Sleep Deprivation and Central Appetite Regulation》《Slimming Slumber? How Sleep Deprivation Manipulates Appetite and Weight》；咖啡因反应时 → 1936/2024 三篇标题带 reaction time 的；鲸鱼唱歌 → 《Why Do Whales Sing?》；食欲素长问句整句那趟已赢（2008 prepro-orexin 排第一），不受影响。
- 自测：research 227→233（+6）；全套 55 套。README 同步。

## [0.37.93] — 2026-12-27

- 论文这条路的第三张网：OpenAlex 按 IP 限流（429）、Europe PMC 的 TITLE_ABS 全词 AND 又会把长问句削成「orexin + sleep」两个泛词，回来全是热量限制、百里醌、机器人平台——两个都靠不住的时候，同一道题就一直没有对题的结果。
- 现在 OpenAlex、Europe PMC 都没给出对题论文时，再问一次 Crossref（免费、不用 key，按整句相关度排，不要求每个词都出现）。只收期刊论文/章节/会议论文/预印本，审稿意见、图注、数据集这些杂项丢掉；摘要带年份、被引、DOI。
- 真接口复跑（04:22，六道题）：那条食欲素问句 Crossref 第一就把 2008 年 *Neuropeptide-Y and prepro-orexin gene expression increases after continuous sleep deprivation but not sleep restriction in rats* 排在第一；失眠、食欲、déjà vu、DNA、咖啡因也都对题。OpenAlex 恢复时它仍是第一趟，Crossref 不抢。
- 设置页「自主」里把 Crossref 的条目也算成论文（`source === 'crossref'`）；没结果时三张网的失败原因一并写出来。
- 自测：research 214→227（+13）；全套 55 套。

## [0.37.92] — 2026-12-27

- 论文题不对题的另一种走法：翻译出来的英文问句里，activation、increased、role、caused、differences、durations、design 这类研究套话每篇论文标题里都有，却被算成命中、还把分母撑到 14 个词。真讲 orexin 睡眠剥夺的标题只中 3~4 个（0.21~0.29），没过 0.3 的线，三篇正论文全被扔掉。
- 现在这些套话既不算命中也不进分母（14 个词变 8 个）：真讲 orexin 的急性/慢性剥夺论文 3/8=0.375 过线；热量限制、百里醌、机器人平台仍停在 0.25，双酚 A 类药物论文（只中 orexin+sleep）也不放行——词表 ≥6 个时还要求至少中 3 个。
- 单词表变短后没有放松对小问句的判断：déjà vu、鲸鱼唱歌、inflation 这些 ≤5 个词的问句照旧按 0.3 算。
- 实机复验（03:51，OpenAlex 已恢复）：她那条食欲素好奇心问题 `researchDeep` 返回 ok，选中的是 2008 年那篇 *Neuropeptide-Y and prepro-orexin gene expression increases after continuous sleep deprivation but not sleep restriction*（`searchedAs: "orexin sleep restriction continuous deprivation"`）。
- 自测：research 208→214（+6，另更新 2 处旧断言的分母）；全套 55 套。

## [0.37.91] — 2026-12-27

- 上一版收进词表的 AI / IQ 又带来了反效果：覆盖率拿「包含」去比，`ai` 在 br**ai**n、adv**ai**nces 里都算中，`iq` 在 un**iq**ue 里也算中——「AI 是什么？」对一篇脑研究论文、对「Main trends in medicine」都判了对题。现在 2~3 个字母的英文词必须整词出现（前后不能再贴字母或数字），中文和 orexin 这种长词照旧包含匹配。
- 已验证：`AI 是什么？` 对 Brain research advances / Main trends in medicine 不再对题，对「使用AI的诊断系统」「AI in medicine」照旧对；`What is IQ?` 对 Unique features of sleep 不对、对 IQ and academic achievement 对；三字母的 DNA 同样整词。
- 自测：research 203→208（+5）；全套 55 套。

## [0.37.90] — 2026-12-27

- 成长又到顶了：真机上好奇、表达、掌控、新鲜、喜都已 100%，十次琢磨全是「好奇 1→1」，一条成长事件都没有。上一次的溢出只接到两个候选（掌控、新鲜），两个都满了就停住。现在每条链再往后留一个说得通的去向：琢磨 → 欲，主动说 → 亲近，回主人 → 喜。拿真机当前数值试过：mind 溢出到欲 0.16→0.179，speak 溢出到亲近 0.496→0.511；整条链真全满了才停，不编假变化。
- 自测：agency 84→88（+4）；全套 55 套。

## [0.37.89] — 2026-12-27

- `literatureKeywords` 挑检索词时，最后一步还留着「实在挑不出就退回原词表」的老路，退回去就把刚滤掉的泛词（causes、affect、improve）又带回来——「What causes déjà vu?」会拼出 `causes` 去搜。现在退回只用滤过的词；原有 `plainText` 归一化也接进这里，`déjà` 归成 `deja` 后才算真词（2 个字母以上）。
- 自测：research 201→203（+2）；全套 55 套。

## [0.37.88] — 2026-12-27

- 网页搜不到时 `queryCandidates` 会把问句精简成几个短说法再试。精简后只剩「差别」「原理」「关系」「原因」这类问法词时，它照样拿去重搜（22:19 那条长问句就派出了「差别」），只能多打几次接口、回来更宽的垃圾。现在问法词单独成候选的不派；带真内容的短说法（「困到不行的时候反而更想吃东西」）照旧。
- 自测：research 198→201（+3）；全套 55 套。

## [0.37.87] — 2026-12-27

- 一个实词都拆不出来的查询（空串、只有「为什么」、两字母缩写被丢光）以前被当成「全对题」：`queryCoverage` 对空词表返回 total=0、ratio=1，`researchMatches` 见 total=0 直接判 true，于是随便一篇论文都算沾题。现在空词表一律 ratio 0、`researchMatches` 判 false，`resultsRelevant` 也返回 false。
- 两字母的大写缩写（AI、IQ）以前整个被「至少 3 个字母」的门槛丢掉：问「AI 是什么？」「What is IQ?」时空词表又触发上面的「默认对题」。现在大写缩写会进实词表（小写的 do / go / my 不收）。
- 自测：research 193→198（+5）；全套 55 套。

## [0.37.86] — 2026-12-27

- 英文问句里的常见动词（happens / affect / improve / reduce）也被当成了检索词，同样会把关键词查询搜空。`literatureKeywords` 把它们归入泛词；如果整句只剩这类泛词（比如「What causes déjà vu?」），就不再拿它们去做 AND 查询，返回空，交给整句那趟去查。
- 带重音符号的词对不上：问「déjà vu」，`queryTerms` 里只有 `déjà` 一个词（é 被当成字母边界），而论文标题多写成 `deja vu`，覆盖率永远 0。查询词和结果文本现在都先做 NFD 去音标再比，`déjà` 对得上 `deja`；中文不受影响。
- 自测：research 186→193（+7）；全套 55 套。

## [0.37.85] — 2026-12-26

- 接着上一版查：她爱问的「A 和 B 有什么区别」翻成英文后常带 between / versus / during / compared with / across / whether。这些词被当成检索词拼进 AND 查询，Europe PMC 直接被搜成 0 篇（实测：带 between 2 篇、带 during 或 versus 0 篇；去掉后 `sleep restriction deprivation orexin` 回 6 篇）。`literatureKeywords` 和 `europePmcQuery` 都把这类比较框词、以及 people 这种泛词挡在检索词外。
- Europe PMC 的关键词过滤表也补上同一批词（caused / differences / durations / animals / between / compare 等），两张表不再各用各的。
- 自测：research 182→186（+4）；全套 55 套。

## [0.37.84] — 2026-12-26

- 22:19 她醒了以后接着查食欲素那道题，OpenAlex 回来的 4 条还是不对题。这次查清了原因：英文问句里的 caused、differences、durations、designs 被当成检索词拼进「标题+摘要」的 AND 查询，真正管用的 orexin、sleep、restriction、deprivation 反而被挤掉。`literatureKeywords` 把 caused、durations、designs 这类提问框词和泛词归入不进检索词的集合。
- 同一轮，OpenAlex 整句搜索 6 篇，每篇各蹭一两个词，拼起来的覆盖率 0.57；关键词查询只回 2 篇，其中一篇（2008，连续睡眠剥夺后 prepro-orexin 基因表达升高、睡眠限制后不升高）单篇就能中 5/14。可原来的选趟规则按「几篇并集」比，选了整句那趟，把对题的那篇扔了。现在两趟都用「单篇最高覆盖率」来比，跟「算不算对题」用同一把尺。
- 改完用真接口重跑同一句：关键词变成 `orexin sleep restriction continuous deprivation`，OpenAlex 选中的第一作者就是那篇 2008 年的研究，`researchMatches` 也终于判对题。
- 自测：research 180→182（+2）；全套 55 套。

## [0.37.83] — 2026-12-26

- 真机 13:37 那次搜索：OpenAlex 回来的 4 篇标题里只有 sleep、deprivation 对得上（每篇 2/14），她看完自己写「这次的搜索算是白搜了——四篇里一个关键实词都没对上」，可这两个说法旧的 `deadEnd` 一个都不认，这一轮又被记成 research 并清了 stuck。`index.js` 的 `deadEnd` 补上「白搜了」「都没对上」「都不沾边」，她这么说明就按没进展记。
- 同一轮她写「下一步我想去查原始论文里的方法部分」，`nextStepHint` 把「原始论文里的方法部分」当成检索词拼到了标题后面——这只是指代，不是能搜的词。`src/research.js` 跳过「原始论文 / 原文 / 全文 / 方法部分」这类说法，摘不出干净词就返回空、还是用原题搜。
- 自测：research 178→180（+2）；agenda 76→77（+1）；全套 55 套。

## [0.37.82] — 2026-12-26

- 判对题还在放水：真机 12:37 搜「食欲素神经元激活到底是睡眠限制引起的还是连续剥夺引起的、两种实验设计动物和时长有什么差别」，OpenAlex 回了 4 篇，其中第 4 篇是「基于视觉的自动闭环睡眠剥夺机器人平台」。它标题里只有 sleep、deprivation，摘要里却满是方法学套话（experimental / used / animals / continuous / sleep / deprivation），凑中 6/14=0.43 过了 0.3；她看完自己说「没查到，这几篇一条都不沾边」，这一轮又被记成 research。
  - `src/research.js` 的 `bestResultCoverage`：论文（openalex / europepmc）只按**标题**算实词覆盖，摘要不再算；网页结果仍按标题+摘要。
  - 用真机那 4 篇复核：机器人平台 2/14=0.14 不过线，orexin 受体药物论文 2/14 不过线；真机 09:36 对题的 2023 星形胶质可塑性论文标题 5/12=0.42 仍过线；中文长问句、Europe PMC 那几篇对题的仍过线。
- 自测：research 173→178（+5）；全套 55 套。

## [0.37.81] — 2026-12-26

- 0.37.78 起从「下一步」里摘检索词，分句把顿号也当了分隔符：真机 09:37 她写「下一步得找那种同一批动物、急慢性对照的实验」，摘出来只有「那种同一批动物」，顿号后「急慢性对照的实验」被丢掉；「食欲素分泌的动物实验、睡眠剥夺加进食的对照研究」同样被截半。
  - `src/research.js`：分句只用逗号、分号；破折号（——）后的自嘲/解释不算检索词；开头的「那种/这种/那类/这类」这种口头指代去掉。
- 用真机 16 条 thought 样本逐条复核：09:37 → 「同一批动物、急慢性对照的实验」；05:36 那条 → 「食欲素分泌的动物实验、睡眠剥夺加进食的对照研究」（不再截断、不带「——这回我记死」）；其余（含 08:37 的空串）不变。
- 自测：research 168→173（+5）；全套 55 套。

## [0.37.80] — 2026-12-26

- 0.37.78/79 加的「下一步查法」提取有个反例：真机 08:37 写的是「下一步想弄明白的是，食欲素神经元在连续剥夺下到底是『更激活』还是『激活不动了』」——这是要弄懂的问题，不是要搜的词。旧规则却从「这两个说法方向相反」里的「说法」误判成在讲搜法，把引号里第一个候选答案「更激活」当成检索词，下次搜索会变成拿三个字的「更激活」去搜。
  - `src/research.js`：问句分句（含「想弄明白 / 想弄清楚 / 想搞懂 / 想知道 / 要弄明白 / 到底是 / 还是」且不含 搜/查/翻/找）直接跳过；引号取词要求分句里真有 搜/查/翻/找/问法/说法/词 之一。
  - 用真机全部 thought 样本复核：08:37 这句现在摘出空串（不拼，仍用原标题）；07:36「睡眠剥夺 食欲素 代偿」、06:36「急性 vs 慢性的对照实验」、05:36 的 orexin 关键词等其余 13 条结果不变。
- 自测：research 165→168（+3）；全套 55 套。

## [0.37.79] — 2026-12-26

- 0.37.78 的 `nextStepHint` 只从上一条 `research`/`thought` 线索步骤里摘「下一步」。可真机 07:36 那一步被记成了 `stuck`：她在小本子里写的新查法（「直接找"睡眠剥夺 食欲素 代偿"这类中文关键词」）没进 steps，只在上一条 research 里还是旧的「急性 vs 慢性的对照实验」。只翻 steps 会拿不到她最新想到的那条。
  - `index.js`：线索开着时两处都看——上一条 research/thought 步骤 + 小本子里最新一条 `thought`；各摘一个 hint，按 `at` 取最新，接在标题后（≤100 字）。
- 自测：research 161→165（+4：小本子 07:36 → 「睡眠剥夺 食欲素 代偿」、06:36 → 「急性 vs 慢性的对照实验」、拼接长度、index 接线）；全套 55 套。

## [0.37.78] — 2026-12-26

- 线索开着时，每一次好奇都拿 `agenda.title` 原样去搜：真机那条「睡眠限制和连续睡眠剥夺对食欲素神经元激活的差异」07:36 前连搜三次同一句，回来同一批周边论文；可她每一步都在小本子里写了自己想怎么查下一步（「下一步得去找急性 vs 慢性的对照实验」「下一步得直接找 orexin/hypocretin 加上 sleep restriction 的关键词」）。
  - `src/research.js` 新增 `nextStepHint(text)`：只看「下一步/下回/下次/接下来」那一段，按分句找检索动词（找/搜/查/翻/盯住…），摘出目标（引号里的检索词优先；去掉「别再搜这些了」「直接翻原文」「就盯着那篇…找」这类只指代的）。摘不出就返回空，不硬凑。
  - `index.js` 开线索检索时，把上一条 research/thought 步里的 hint 接在标题后面（≤100 字）；没有 hint 就还是原样用标题。
- 实测（真机同一条线索）：只搜标题 → OpenAlex/Europe PMC 都不对题、回来的全是代谢/菌群；标题 + 「急性 vs 慢性的对照实验」→ 检索到食欲素神经元急性睡眠剥夺后突触可塑性那篇（Orexin Neurons Following Acute Sleep Deprivation）。
- 自测：research 148→161（+13）；全套 55 套。

## [0.37.77] — 2026-12-26

- 判对题还是漏：真机 06:36 问「睡眠限制和连续睡眠剥夺对食欲素神经元激活的差异」，Europe PMC 回来一篇发酵饲料喂断奶猪（Orexin 是猪的食欲素），只因 `What is the mechanism behind the differences in ...` 里的 mechanism、behind、orexin 三个词就 3/11=0.27 过了 0.25 的线，`relevant` 记 true。
  - `src/research.js` 的英文虚词表补上提问框词 mechanism/behind/difference(s)/between（它们不是内容词）；`RESEARCH_MATCH_MIN` 0.25→0.30。猪饲料那篇去掉提问框词后 1/7=0.14，不过线；真机搜对的 orexin 论文 6/10、7/10 仍过线。
- 她自己在小本子里写「没直接回答我」「都是周边」「没讲到」「边角料」「没一篇正面讲」，旧的 `deadEnd` 一个都不认：06:36 明明说没查到正题，却被当成「有进展」记了一条 research、stuck 从 1 清回 0。`index.js` 的 deadEnd 补上这些说法（不误伤「总算搜对了」这类真进展）。
- 自测：research 144→148；agenda 74→76（deadEnd 认得出、不误伤）；全套 55 套。

## [0.37.76] — 2026-12-26

- 只改 `src/` 不碰 `index.js` 时，DSH 的 HMR 认不出这个插件要重载（它按入口文件判变化）：页面显示的版本已经是新的，跑在内存里的 `research.js` 却还是旧的——0.37.75 判对题的新尺子因此一直没生效（05:35 那步回来的还是 3 篇代谢/菌群，`relevant` 仍写 true、还当成有进展记了一步）。
  - `index.js` 加载时往 `state.json` 写 `runtime: { loadedVersion, loadedAt }`（这一步动了入口文件本身，重载就会连带把改过的 `src/` 用新 mtime 查询串重新 import）。以后核对真机跑的是哪版，读这个字段就行，不必猜页面版本号。
- 这一版补齐上一版没走到的实机验证：下次改到 `src/` 时，要么连着入口一起动，要么确认重载后 `runtime.loadedAt` 换了、`runtime.loadedVersion` 对得上。
- 自测：全套 55 套。

## [0.37.75] — 2026-12-25

- 判「查的对不对题」原来把 4~8 条结果拼成一大段算实词覆盖率：每篇各蹭一个词，拼起来就过线。真机 0.37.74 拿「这个激活到底是持续放电还是短暂脉冲」这步去查，Europe PMC 回来的是电鱼放电、肺炎脉搏血氧、地塞米松三篇互不相干的东西（电鱼那篇中了 activation/discharge/pulse 三个词），合并后 5/13=0.38 被判对题。
  - `src/research.js` 新增 `bestResultCoverage(query, results)`：只取单条结果里最高的一份覆盖率；`researchMatches` 改用它，门槛 `RESEARCH_MATCH_MIN = 0.25`（单条至少命中 1/4 实词）。网页搜索、OpenAlex、Europe PMC、researchDeep、自主线索的「这步有没有进展」全走这一个判断。
- 回归验证（假数据/真机数据）：电鱼类 3/13 不算对题；真机搜对的 orexin 论文 5/10–6/10 仍对题；英文 fixture 7/10 对、2/10 的那条不单独算；鲸鱼唱歌 1/2 仍算；中文短问句命中一半仍算；1/4 过、1/5 不过。
- 自测：research 135→144（+9）。全套 55 套。

## [0.37.74] — 2026-12-25

- 0.37.71 清半句残念只清了小本子、思维树、线索，漏了两处：长期记忆里还躺着两条 `（阿栖自己琢磨）又是` / `（阿栖自己琢磨）上次`（whale:musings），成长事件里还有一次「自己琢磨了一件想不通的事」的 detail 是「又是」、经历数照算了一次。
  - `src/inner.js` 新增 `isStubMusingChunk(chunk)` 与 `pruneStubGrowth(growth)`：前者认 whale:musings 里「（阿栖自己琢磨）+ 残句」，后者删 kind=mind 且 detail 是残句的成长事件，并把 experienceCount 相应还回去（别的事件不碰）。
  - `index.js` 启动清理时顺带调用：`memory.prune(isStubMusingChunk)`、`pruneStubGrowth(stateStore.value.growth)`，各记一条日志。
- 自测：inner 59→66（+7：两条残念认得出、正常琢磨/别处同文本不误伤、成长删两条、经历数 147→145、正常 mind 与 speak 不碰、空对象不炸、index 接线）。全套 55 套。

## [0.37.73] — 2026-12-25

- 线索走满 8 步后再来一步（不管有没有进展），`stepAgenda` 都直接归档：最后这一步不进 steps、也不上屏；closeWhy 一律写「想了很多步还没结果，先放一放」——真机 17:36 那条食欲素线索最后一步明明查到了 NPY/贪食那几篇正题，下一步再跑只会显示「想了很多步还没结果」。
  - `src/agenda.js`：步数满了时，只要这一步有内容就照常记进 steps 再归档；`research`/`thought` 这类有进展的，closeWhy 改成「走了 N 步，先放一放」，没进展的（note 等）照旧「想了很多步还没结果」。stuckAt 照记（6 小时防重开不变）。
- 自测：agenda 70→74（+4：走满后 research 留档、有进展时 closeWhy 不说「没结果」、走满后 thought 也留档、纯 note 的 closeWhy 照旧）。全套 55 套。真机：那条线索目前正停在 8 步（最后一步 17:36 research 有进展）、开着的，等下一次好奇节拍走到这段代码再复验。

## [0.37.72] — 2026-12-25

- 查文献只有 OpenAlex 一条路：它的免费额度按 IP 共享，真机今天下午 429/503 了半天，博客/百科又都不对题，结果思维停在「OpenAlex 还在 503，先换个路子」却无路可换。
  - `src/research.js` 新增 Europe PMC（免费、不用 key，摘要通常直接给）备用：`europePmcQuery` 把关键词拼成 `TITLE_ABS:"词" AND …`（实测 orexin sleep deprivation food intake 五词全 AND 回 9 篇，前三条就是 2010 NPY/贪食、2025 食物奖赏、2023 Anandamide 那几篇正题），`parseEuropePmc` 转成同样的论文格式（年份/被引/DOI/摘要，没 DOI 用 PubMed 链接），`searchEuropePmc` 第一趟没结果去掉一半词再试。
  - `researchDeep`：OpenAlex 挂了或结果不对题 → 换 Europe PMC 再查一遍；用它时 `engine/engineLabel` 如实写 Europe PMC，不冒充 OpenAlex；两个都挂时错误里两个原因都带上。
  - `renderResearch` 按结果来源写「论文库（OpenAlex）/（Europe PMC）」；设置页「最近自己查的」把 Europe PMC 的结果也算论文。
- README「自主」段同步：先说 OpenAlex，被限流或不对题自动改查 Europe PMC，结果里写明是哪一家。
- 自测：research 120→135（+15：TITLE_ABS 查询/空查询/解析 2 篇与字段/HTML 去标签/没 DOI 用 PubMed/垃圾输入/URL/searchEuropePmc 正常与减词重试/500/OpenAlex 429 换 PMC 成功与判对题/文字写 Europe PMC 不冒充 OpenAlex/OpenAlex 不对题换 PMC/两个都挂报两个原因/设置页把 PMC 算论文）。全套 55 套。真机探过：Europe PMC 接口回 200、hitCount 1067／五词 AND 9 篇，全部带摘要。

## [0.37.71] — 2026-12-25

- 模型偶尔只回半句话，被当成一次「自己琢磨」完整收下：真机 15:37 小本子、思维树、线索步骤都记了两个字「又是」（12-21 14:02 还有一条「上次」）。设置页的「你自己之前琢磨出来的」就挂着这两个字，线索还被记成「没查到」往前走/退一步。
  - `src/inner.js` 新增 `isStubThought(text, minChars=6)`：去掉空白和标点后不足 6 个字算残句。
  - `thinkAboutIntent` 在 `trimReply` 之后、写小本子/思维树/线索/成长之前拦：残句按空回复记账（`FAIL.EMPTY`，退避 300 秒），返回 `skipped: 'stub-thought'`，不写任何记录。
  - 启动时清掉旧残留的半句：小本子的 thought、思维树里 source=self 的 thought、所有线索 steps 里的短条目；空文本不碰。
- 自测：inner 49→59（+10：两字残句、「上次」、「嗯。」、正常句子不算残句、短但读完的话放过、挡在写小本子之前、在写小本子/思维树之前 return、启动清理）。全套 55 套。

## [0.37.70] — 2026-12-25

- 「启动 QQ」找不到能跑 NapCat 的 Node 时，会拿 DSH 自己的可执行文件顶上：`startNapCat` 先找 NapCat 目录里的 `node.exe`/`node`，找不到就 `process.execPath`——在宿主里那是 DSH 的 Electron（DeepSeek Harness.exe）。拿它去跑 `node/index.js`，等于再开一个 DSH，起不来 QQ；按钮却报「已处理」。而且卡片上的「启动 QQ」把 `/qq/start` 的报错整个 try/catch 吞了，没 Node、20 秒内刚点过，界面照旧只写「点启动 QQ 让它跑起来」。
  - `src/napcat.js` 新增 `findNodeRuntime(nodeDir, env)`：先 NapCat 目录自带的 `node.exe`/`node`，再 PATH 里的；都没有返回空串。`startNapCat` 用它，找不到就返回 ok:false，并说清缺 Node.js（OneKey 包自带 node.exe）。不再拿 `process.execPath` 凑数。
  - `client.js` 启动按钮去掉吞错的 try/catch：启动失败的原因（没 Node、刚启动过稍等几秒）现在会显示出来。
- README 的「QQ」段补了这一点：启动用 NapCat 自带的 node.exe，其次系统 PATH 里的 Node.js，两处都没有就说清。
- 自测：qq-login 54→60（+6：NapCat 目录自带 node.exe 优先、PATH 里的、两处都没有返回空串、没 Node 时 startNapCat 如实报缺、按钮不再吞错、不再拿 process.execPath）。全套 55 套。真机探过：E:\DSH\napcat\node\node.exe（80 MB）在，findNodeRuntime 返回它。

## [0.37.69] — 2026-12-25

- 「为什么安静」一句会拿已经翻篇的失败当现在的事：真机 12:49、12:58 已经正常说话/琢磨成功，设置页还写着「这次没成的是 speak：模型额度用完了……这期间不再反复请求模型」。`explainQuiet` 只取 `events` 里最后一条，不看它后来有没有成功过。
  - `src/reliability.js` `explainQuiet`：若那条失败的原因已被 `clearFail` 记过 `cleared[reason]` 且时间在它之后，返回空串（不再说「这次没成」）；之后同一原因再失败、或另一种原因没清过，照旧说。
- 自测：reliability 67→71（+4：成功过就不再拿旧失败说事、成功后再失败说新的那次、只清过别的原因仍照旧说、失败着的时候照旧说）。全套 55 套。

## [0.37.68] — 2026-12-25

- 「成功清零」没真清：`clearFail` 只删 `counts` 里的计数，`shouldRetry` 却是按 `events` 里同类的连续失败算指数退避的。于是一连串失败（超时/空回复/太忙…）好不容易成功后，再摔一跤仍按成功前那串老账算——3 次失败后本来该等 300 秒，实际等了 1200 秒；4 次 2400 秒。越早摔过，之后每次恢复都越慢。
  - `src/reliability.js`：`clearFail(ledger, reason, now)` 除了删 counts，再记一个 `cleared[reason] = now` 时间点；`shouldRetry` 只数这个时间点**之后**的失败。`events` 历史保留不动（界面的「最近失败」还要看）。没清过的老账本没有 `cleared`，行为不变。
- 自测：reliability 62→67（+5：成功后立刻可以再试、成功后再失败退避从头算约 300 秒而非 1200、历史 events 仍在、别的失败原因不受影响、clearFail 传空/怪参数不炸）。全套 55 套。

## [0.37.67] — 2026-12-25

- 「QQ 近况」卡片的时间只印时分：真机 12-25 看到的「上一句回了 · 10:58」其实是两天前（12-23 10:58）的回复，看着像今早刚回过。答应去办的事那行时间也一样。
  - `client.js`：新增 `whenText`——今天只写 `10:58`，不是今天补成 `12-23 10:58`，跨年再带年份；「上一句回了」和「答应去办的事」两处时间都用它。
- 自测：render 115→117（+2：前天的回复带月日、今天的仍只写时分）。全套 55 套。

## [0.37.66] — 2026-12-25

- 模型额度用完后仍然每半小时去撞一次 429：`askModel` 会把服务端原话改写成中文（「模型额度用完（今天的免费额度）：北京时间 2026-12-26 00:00 恢复，期间不再请求模型。」）再抛出；而 `quotaResetAt` 只认英文原话里的 UTC 时间，读不到就返回 0，退避只能按 `retryAfterSec` 30 分钟算。真机 12-25 从 07:00 到 11:48 每半小时一条 model-quota，正是这样——界面一边写「期间不再请求模型」，一边一直撞。
  - `src/reliability.js` `quotaResetAt`：先认 UTC 原文，认不出再认改写后的「北京时间 YYYY-MM-DD HH:MM 恢复」（按 UTC+8 换算成同一时间点，仍加 30 秒缓冲）。到恢复点前一直冷却，过了才放行。
- 自测：reliability 56→62（+6：中文改写话读得出恢复点、和 UTC 原话算出的同一时刻、时间已过返 0、记中文额度失败后半小时仍不让试、到恢复点才放行）；qqchat 24 仍过。全套 55 套。

## [0.37.65] — 2026-12-25

- 「在插件里升级」的增量下载以前只比文件大小：本地和远端同名文件字节数一样但内容改了（改几个字、换个数字），就被当成「没变」跳过——升级完版本号是新的，那几个文件还是旧的；下载回来的内容也不校验，CDN 缓存给出旧版或半截文件照样写进去。
  - `src/self-update.js`：新增 `gitBlobSha(buf)`（`sha1("blob " + 字节数 + "\0" + 内容)`，和 GitHub 文件树给的 sha 一致；用 `git hash-object` 核过 hello world）。`downloadNewVersionListing` 改成按本地文件的 blob sha 对比远端 sha 决定要不要下；sha 缺失才退回按大小比。
  - 每次下载到的内容必须对得上文件树的 sha（jsDelivr 给的不对就再试 GitHub contents API，都不对算这个文件失败，不写盘）。
- 自测：self-update 34→42（+8：blob sha 对照 git hash-object、同大小不同内容会重下、内容没变的跳过、always 里照旧重下、新文件会下、下载内容 sha 对不上不当成功）。全套 55 套。

## [0.37.64] — 2026-12-25

- 升级检查把「远端版本号 ≠ 本地版本号」当成有新版（`behind: remote !== local`）。三个 CDN 节点的缓存新旧不一，只要有一个节点还停在旧版本（或上游回退回旧号），界面就会一直挂着「↑ 发现新版本」；点了「升级到新版本」，下载校验又回一句「新版本 X 不比当前 Y 新，不覆盖」——横幅永远点不掉。
  - `index.js` `checkByVersion`：改用 `compareVersions(remote, local)`，只有远端**比本地新**才 `behind: true`；版本号不合法时才退回去重的写法。比本地旧的远端版本直接当「已经是最新」，不会白跑一趟下载。
- 自测：upgrade-source +3（远端 0.0.1 < 本地 → behind=false、lastPull 说已经是最新不报下载失败、没先去下归档）；version-feed 28、upgrade 58、self-update 34、render 115 仍过。全套 55 套。

## [0.37.63] — 2026-12-25

- 前两版清掉了带 `LEARN_SKIP` 特征的学习块，但真机 05:52 清点还剩 8 条：`act` 和 `learned` 里各有一条以上以「用户仍是「全做到、别停、别删功能」的持久目标） / …」「持久目标「…」） / …」「用户「…」持久目标）」「目标轮次 49/256 进行中…」开头。这些是目标轮 / checkpoint 提醒里插件的自述碎片，不是主人说过的话；它们太像正常句子，之前那套判据一条都没挡住。
  - `index.js` `LEARN_SKIP` 加一条：只认这四个固定开头（`用户仍是` / `用户「全做到` / `持久目标「` / `目标轮次 N/M 进行中`）。用户自己陈述的「持久目标定成 minimax 的额度」「我们做的目标是别删功能」不挡（有自测）。
  - 只读拷贝跑真机记忆：现在会清 8 条（7 条 act + 1 条 learned）；其余不动。
- 自测：learn 37→43（+6：四种提醒碎片判中；两句用户自己的话不误删）。全套 55 套。

## [0.37.62] — 2026-12-25

- 新用户照文档跑 NapCat 的 Windows 一键包，解出来的是 `NapCat.XXXX.Shell/`，一般在桌面/下载/文档里。插件的自动找目录只看了 `$DSH_HOME/napcat` 和 DSH 数据目录旁边，根本扫不到——于是「没装 NapCat」把人堵在第一步，还得自己摸路径去填。
  - `src/napcat.js` `findNapCatDir`：配置 / 环境变量 / `$DSH_HOME/napcat` / 数据目录旁都没找到时，再扫家目录、桌面、下载、文档这一层，只认名字像 `NapCat*`（`NapCat.4.18.42.Shell` 这种）**且**带 `node/index.js` 的文件夹；不递归、不认半成品。
  - 设置页「NapCat（QQ 协议端）目录」的占位提示改成说清会自动找哪些地方；README 的运行环境段同步。
- 自测：qq-login 51→54（+3：扫到桌面上的 `NapCat.*.Shell`、缺 `node/index.js` 的半成品不认、不递归到下一层）。全套 55 套。

## [0.37.61] — 2026-12-25

- 用户把「NapCat（QQ 协议端）目录」填错（填了上一级、填了 one-key 引导包、或目录还在解压）时，QQ 登录卡片原样报「目录不对」却仍弹一个「启动 QQ」按钮；点了 `POST /qq/start` 会去 `spawn` 一个不存在的 `node.exe`，`spawn` 的 ENOENT 是异步 `error` 事件、之前没监听——会把 DSH 宿主带崩。
  - `src/napcat.js` `startNapCat`：先确认 `<dir>/node/index.js` 在，不在直接返回 `ok:false` + 指路的报错，不再 `spawn`；`spawn` 出来的子进程挂 `error` 监听（失败的异步错误不再抛到宿主）。
  - `readQqLogin`：目录不存在仍报 `no-napcat`（当没装）；目录在但缺 `node/index.js` 改报 `bad-napcat`（是填错了，不是没装），并带上 `napcatDir`。
  - 设置页 QQ 卡片：`bad-napcat` 时不给「启动 QQ」、也不再推销下载（人已经装了），只提示「要填装好的根目录（里面有 node/index.js），不确定就清空让插件自己找」。
- 自测：qq-login 40→51（+11：目录不对的 error/文案/napcatDir、不 spawn、异步 error 监听、空目录）；render 111→115（+4：填错时的提示与按钮）。全套 55 套。

## [0.37.60] — 2026-12-25

- NapCat 官方已停更：主仓 README 现在只剩「## Ending 到这里告一段落。」，最新提交是 `docs: ending`（2026-11-12）；`has_downloads:false`，releases / tags / releases.atom / releases/latest 全空（最新版 404）。所以 0.37.57 那句「看官方文档装」还是把人领到死路——文档站还挂着旧下载指引。
- 实测可用的下载：社区归档 `XingYunStar/NapCatQQ` 的 `v4.18.42`（2026-11-12，非 draft / 非 prerelease，324 star），带 `NapCat.Shell.Windows.OneKey.zip`（971 KB，HEAD 跟随跳转后 200，content-length 994134）和 `NapCat.Shell.zip`（34 MB）。一键包只是个引导器，装时还会下 QQ 本体。
  - 没装 NapCat 时，QQ 登录卡片明说官方已停更、Releases 空了，给社区归档 v4.18.42 的下载页（可点、新窗口、`noopener noreferrer`）、包名与大概体积；保留文档站和下面填目录的指引。
  - README 两处（运行环境 / QQ）同步成这个说法；没动本机已装好的 NapCat 目录（E 盘 DSH 下的 napcat）。
- 自测：render 109→111（+2：说清停更、给归档版本与链接），全套 55 套。

## [0.37.59] — 2026-12-25

- README 两处（运行环境 / QQ）：写清插件**不会**替你下载或安装 NapCat；没装时 QQ 登录卡片提示去官方文档 `napcat.napneko.icu`（Windows 一键包 `NapCat.Shell.Windows.OneKey.zip`）并给可点开的安装说明；已装没起才出现「启动 QQ」。
- 只是说明文档对齐 0.37.56–0.37.57 的行为，无代码改动。

## [0.37.58] — 2026-12-25

- 上一版清掉了误学的 `learned` 块，但清点真机记忆（04:38）发现还有 75 条 `act` 块也带 `（阿栖learn:learned）` 前缀——`influence()` 记「学到」时写进长期记忆的那份。其中 31 条正文本来就该被 `LEARN_SKIP` 挡掉（「让我看看 settings 是怎么读的」、`- Objective（逐字意图）…`、`- [2026-12-13 act] …` 这类递归旧条目），只因 `isLearnedNoise` 开头 `if (chunk.r !== 'learned') return false` 就永远清不掉；「持久目标…」开头的多段 `act` 残留也在里面。
  - `index.js` `isLearnedNoise`：`act` 且以 `（阿栖|鲸鱼)learn:learned）` 开头的块，也剥前缀走同一套 `LEARN_SKIP`；别的 `act`（「阿栖自己去翻的」「阿栖自己琢磨」「阿栖auto:intent」）不动。带反引号的 `act` 学习块一样算。
  - 实测（对真机 memory.json 的只读拷贝跑判据）：会清 37 条，全是 `act`（含 鲸鱼learn 前缀的旧条目）；17184 条里其余不动。
- 自测：learn 31→37（+6：act 学习块 4 种噪音判中、用户事实不误删、其它 act 不归它管）；全套 55 套。

## [0.37.57] — 2026-12-25

- 上一条的安装提示只写了 `github.com/NapNeko/NapCatQQ`。实测这个仓库 Releases 是空的、还改了说明（`has_downloads:false`，releases/tags 都空），用户照着 GitHub 找不到下载；官方文档站 `napcat.napneko.icu` 正常（`/guide/boot/Shell.html` 200，写着手动装和 Windows 一键包 `NapCat.Shell.Windows.OneKey.zip`）。提示改成文档站 + 一键包名，并给一个能直接点开的「打开 NapCat 安装说明」链接。
  - `client.js`：中英 `qqNeedNapcat` 文案换成文档站；新增 `qqNapcatDocs` 词条与 `<a>`（Shell 页，新窗口、noopener noreferrer）。
- 自测：render 108→109（+1：安装说明链接 href/target/rel 与文案），全套 55 套。

## [0.37.56] — 2026-12-25

- 新用户没装 NapCat：设置 →「聊天」的 QQ 登录卡片里且只显示「启动 QQ」按钮，点它只会弹「没找到 NapCat 目录」；不知道去哪装、装什么。现在 `error === 'no-napcat'` 时不再给这个空按钮，换成一句直说：得先装本机协议端 NapCat（免费开源），去 github.com/NapNeko/NapCatQQ 装好再回来点「启动 QQ」，或把目录填到下面的「NapCat（QQ 协议端）目录」。
  - `client.js`：`qqNeedNapcat` 中英词条；按钮分支拆开——`napcat-down` / `no-webui-config` 仍给「启动 QQ」，`no-napcat` 给安装提示。
- 自测：render 103→108（+5：没装时的安装提示/不给空按钮/仍说原因；装了没起时仍有按钮/不显示安装提示）；全套 55 套。

## [0.37.55] — 2026-12-25

- 「自主」页「最近自己查的」只能看，查到的论文/网页点不开：想看原文还得自己复制标题去搜。现在每条结果如果是 http/https 链接，标题（带年份/被引）就是可点的链接，新窗口打开原文（DOI 或来源页）。
  - `client.js`：把结果渲染拆成标题行 + 最多 3 条结果；`javascript:` 之类的非 http(s) 地址不套链接，只显示标题；旧 state 没 `url` 的照旧纯文字；结果对不上问题或没查到时不列标题/链接（只报数/报错）。
  - 真机已有旧结果里 `url` 都在（360 搜索结果带链接），不用重新查就能点。
- 自测：render 96→103（+7：链接 href/target/rel、链接文字带年份被引、javascript: 不套、无 url 不套、最多 3 条、对不上问题不列链接、没查到时只报错）；全套 55 套。

## [0.37.54] — 2026-12-25

- 上一条只补了正文前缀。翻真机会话日志（`session.v4.jsonl.zstd`，03:12 统计）发现：role=user 的消息里 `runtime-context` 有 4713 条、`time-context` 547、`goal` 143、`skill-catalog` 52、`compact-checkpoint` 48、`model-selection` 44……主人自己敲的 `kind='user'` 只有 190 条。02:37 漏掉的那条就是 `runtime-context` 快照——正文以 `<system-reminder>` 开头、里面装着压缩摘要，`isSystemInjected` 却把它当主人话：对方情绪又被打成焦虑、`lastIncomingAt` 又更新、还学出「5. 别在无证据时宣布目标完成」。
  - `index.js`：加 `HUMAN_SOURCE_KINDS = {'user','user-question-reply'}` 和 `isInjectedSource(event)`——`data.source.kind` 存在且不是主人来源就跳过，`indexEvent`（在 memory.add 和情绪之前）与历史回填都用它。没 source 的老记录照旧走正文判据。
  - `LEARN_SKIP` 再加两条：编号列表项（`^\d+[.、)]\s`，真机学到的「5. 别在无证据时宣布目标完成」）和第一人称猜测（`^(我在想|我在琢磨|我在考虑|我在猜)`，22:58 学到的「我在想，会不会是关键词不对…」）。不是主人陈述的事实。旧的这两条会在启动时被 `isLearnedNoise` 清掉。
- 自测：stimulus 24→43（+19：按来源拦 11 种、放行主人/用户回答、无 source 不误杀、结构 4 项），learn 27→31（+4）；commit-selftest 回填断言跟着改；全套 55 套。真机 03:19 已是 0.37.53，本次改动待重载后生效。

## [0.37.53] — 2026-12-25

- 真机 22:58：插件把 DSH 自己注入的两类消息当成了主人说的话——自动压缩的 checkpoint（`This is an automatically generated checkpoint …`）和目标轮的进度提醒（`Task progress checkpoint …`）。`isSystemInjected` 没覆盖它们，`indexEvent` 于是照常 `recordIncoming`（「主人正在聊」被更新）、`assessEmotion`（正文里有「不确定」「一定」这类词，对方情绪被打成焦虑）、`learnFrom`（从 checkpoint 里摘出她自己 22:44 说的一句话，学成「（阿栖学到）…」）。
  - `index.js` `SYSTEM_INJECTED_PREFIXES` 补上 `This is an automatically generated checkpoint`、`Task progress checkpoint`、`The following information describes your current`（head 只取前 48 字，所以前缀必须短于 48 字）。这些消息以后不进记忆、不推情绪、不算主人在聊。启动时既有的 prune 也会把旧记忆里 25 条 checkpoint 用户块清掉。
- 自测：stimulus 18→24（+3 拦住新前缀、+2 放行真话中带这些词的句子）；全套 55 套。

## [0.37.52] — 2026-12-25

- 论文库整句搜回来的偏散：真机把「睡眠剥夺→下丘脑食欲素神经元→进食量」译成英文后 `search=` 拿到的 4 篇里有两篇没摘要、一篇讲甘氨酸能神经元，覆盖率只 4/10；同一句问话换成关键词做标题+摘要过滤，回来 25 篇正题（如 2010 年 Orexin activation precedes increased NPY expression… 被引 108 次，2025 年 Sleep deprivation engages the orexin/hypocretin system…）。
  - `src/research.js`：新增 `literatureKeywords`（去疑问词、虚词、activation/increased 这类泛词，以及 neuron/hypothalamic/mice 这类放哪篇都有的词，留最多 8 个）与 `LITERATURE_FILTER_URL`；`searchLiterature` 改成两趟——先 `search=` 整句，再 `filter=title_and_abstract.search:` 关键词；两趟都按原问句实词覆盖率打分（同分看带摘要的论文数），取好的那趟；记下 `searchedAs`/`keywordSearch`。
  - `researchDeep` 带着 `litSearchedAs`；给模型看的文字多一行「论文库是按关键词搜的：…」；`state.research` 存 `litSearchedAs`。OpenAlex 结果多带 `hasAbstract` 标志。
- 实测（01:37–01:44 本机真 fetch）：`researchDeep` 回来 8 条——4 篇论文（前两篇带摘要：Orexin activation precedes increased NPY expression, hyperphagia…2010，被引 108；Sleep deprivation engages the orexin/hypocretin system to regulate food reward seeking…2025，被引 13）+ 4 条网页（腾讯新闻/丁香通/豆丁/360文库）。覆盖率 8/10。另一支问句「What causes insomnia in older adults?」→ 关键词「insomnia older adults」，回 4562 篇相关论文。
- 自测：research 103→117（+14：关键词挑词 5 项、两趟查 8 项、litSearchedAs 渲染 1 项）；全套 55 套。

## [0.37.51] — 2026-12-25

- 「自主」页「最近自己查的」只写「4 条结果」：论文库查到的论文跟网页结果看不出区别，也不知道查到了哪几篇。
  - `client.js`：结果里有 `source: 'openalex'` 时写「N 篇论文（论文库）」，网页+论文混着时写「N 条结果（其中 M 篇论文）」，下面列出前 3 条的标题（有年份/被引就带「（2003，被引 1035 次）」）；纯网页结果和旧 state（没 source）照旧写「N 条结果」。
- 自测：render 91→96（+5：论文数说法、列标题、带年份被引、混合说法、旧数据不误报）；全套 55 套。README 的「自主」一段加了一句查论文库的说明。

## [0.37.50] — 2026-12-25

- 查研究性问题只靠网页搜索，回来的多半是科普/媒体转述：真机问「睡眠剥夺后下丘脑食欲素神经元被激活，会不会导致进食量增加」，360 给的是腾讯新闻、豆丁、道客巴巴，没有一篇能追到原文。
  - `src/research.js` 接上论文库：`searchLiterature`（OpenAlex，免费、免 key）→ 标题、年份、被引次数、DOI、摘要（OpenAlex 的倒排索引 `abstract_inverted_index` 还原成英文句子）；`translateToEnglish`（MyMemory 免费翻译，把中文问句译成英文再查论文库）；`researchDeep` 把网页搜索和论文库串起来——网页对题与否都还会翻论文库，论文按英文问句的实词判对题（`matchQuery`），都失败才说没查到。
  - 给模型看的文字：论文明说「真实存在的文献，年份和被引次数见括注；摘要只是线索，结论要读原文才算数」，附上译成英文的问句，不再把论文说成「网上的说法，不一定对」。中英混合按论文在前排列。
  - `queryTerms` 收英文实词（去停用词）：之前英文问句的实词数是 0，`researchMatches` 会把它当「全对题」放过去。
  - `index.js` 好奇心查证改走 `researchDeep`，`state.research` 多存 `matchQuery` / `translatedAs`，线索判断与草稿提示都用 `matchQuery` 判对题。
- 自测：research 69→103（+34：OpenAlex 解析/倒排摘要/DOI、英文实词覆盖、MyMemory 译文与配额警告、翻译失败、论文库 HTTP/网络错、researchDeep 论文库救场/混合排序/翻译挂/全挂/空查询、渲染文字）；agenda 断言同步改成按 `matchQuery` 判。全套 55 套。

- 实测（本机 00:36，真 fetch）：360 网页这次短说法也对题了（腾讯新闻/豆丁/道客巴巴）；但 `researchDeep` 最终用的是 OpenAlex——译成 “Does activation of hypothalamic orexin neurons after sleep deprivation lead to increased food intake?” 后拿到 4 篇论文（如 2003 年 Hypothalamic Orexin Neurons Regulate Arousal According to Energy Balance in Mice，被引 1035 次，DOI 10.1016/s0896-6273(03)00331-3；2023 年 Orexin and MCH neurons: regulators of sleep and metabolism，被引 45 次），英文实词命中 4/10 判对题。

## [0.37.49] — 2026-12-24

- 设置页「最近想说的话（验真结果）」把没送到的句子印成「✗ 拦下」：20:44 那句是验过了、只是 QQ 连不上暂时没送到（stashed-undelivered），跟真被拦下的假话一个记号，看着像是这句有问题。
  - `client.js`：只有 `reason === 'stashed-undelivered'` 的改成「⏳ 没送到，先攒着」，其余 `ok:false` 还是「✗ 拦下」，`ok:true` 还是「✓ 放行」；新增 `voiceQueued` 中英词条。
- 自测：render 88→91（+3：没送到的不印「✗ 拦下」/ 真被拦下的还是「✗ 拦下」/ 放行的还是「✓ 放行」）；全套 55 套。

## [0.37.48] — 2026-12-24

- 心跳里的「QQ 回话」只认主人来信后的回话：22:44 阿栖主动把那句攒着的话发到主人 QQ（`lastAct.ok=true`、`qqHistory` 有、`voiceAudit` ok、`failures` 清零），可设置页心跳还停在昨天 10:58，看着像一整天没动静。
  - `index.js`：`speakToOwner` 发成功（grounded）和补送 `contact.expressions` 成功两处都记 `beat(heartbeat, 'qq')`；回话失败不记，仍和以前一样。
- 自测：speak-stash e2e 加 2 项（补送成功后心跳 QQ 回话记上 / 主动新写那句发出后也记）；全套 55 套。

## [0.37.47] — 2026-12-24

- 360 的「访问异常页面」被说成「没解析出结果」：22:06 实测 360 对长中文问句（睡眠剥夺→食欲素→进食量）返回 6466 字的异常页（带验证码），`searchOnce` 只把 `<6000` 字的验证页识别为「要验证码」，这一页就落进「没解析出结果」，短说法也一次次撞同一堵墙。
  - `src/research.js`：解析不出结果时，再看一眼页面是不是验证页（`安全验证|验证码|访问异常` 且 `<60000` 字）→ 记「要验证码」，否则才是「没解析出结果」；有结果的正常页不受影响。
- 自测：research 66→69（+3：大页验证码也报「要验证码」/最终 error 说的是验证码/Bing 给验证码页时换 360 仍能拿到结果）。全套 55 套。

- 备注（实测环境，不是代码问题）：22:09–22:11 360 对 `睡眠剥夺 食欲素 进食` 等短查询也回访问异常页（本机 IP 被限流一段时间）；同一台机 Bing 的 `orexin sleep deprivation food intake` 能解析出 4 条但全是 WorkBuddy 之类无关结果（被判不对题）。搜索质量的坑还在，这条只是把失败原因说准。

## [0.37.46] — 2026-12-24

- QQ 发不出去的真因：`startNapCat` 拉起 NapCat 时把 **主人 QQ 号**（`chat.onebot.ownerId`）当成了登录号 `-q`。今晚 20:28 协议端就带着主人的号卡在二维码等扫码，3000 端口一直不监听；阿栖 20:44 想说的那句话「连不上 OneBot」没送到（已攒进 contact.expressions 待补送）。
  - `src/napcat.js`：新增 `guessNapCatQQ(napcatDir, settings)` —— 按「设置里填的 chat.napcatQQ → NapCat 配置目录里已有的 `napcat_<QQ>.json`（取最近改的）→ webui.json 的 autoLoginAccount」认机器人号；一个都认不出就**不传 `-q`**，让 NapCat 直接出二维码（以前是 `qq || '10000'`）。`startNapCat` 改用它，不再碰 ownerId。
  - 默认设置新增 `chat.napcatQQ: ''`；「聊天」页签加「阿栖用的 QQ 号（机器人号）」输入框；全部设置里加了中文名「阿栖用的 QQ 号（机器人号，留空自动认）」。
  - README 的 QQ 一节说清：主人 QQ 号是发给谁，阿栖用的 QQ 号是登录谁的号，两个别填成同一个。
- 自测：qq-login 33→44（+11：startNapCat 不再拿 ownerId 当登录号、改走 guessNapCatQQ、认不出时不传假号、显式 napcatQQ 优先、从 napcat_<QQ>.json 认出机器人号且不会选主人号、多配置取最近修改、退回 autoLoginAccount、全无则空串）。全套 55 套。

## [0.37.45] — 2026-12-24

- 还睡着时，节律段不再说「刚醒不久」：真机 12-24 06:04，生活状态是 `asleep=true`（02:56 睡回，按设置要到 07:00 才醒），可 `phaseOf` 一过 06:00 就切到 `morning`——同一条系统提示里「此刻（晨间（06:04））：现在是早晨，刚醒不久，可以慢慢来。」和「此刻：困倦 1/10 · 正在睡 · 06:04 · 已睡 3 小时 8 分」互相打架。
  - `src/rhythm.js`：`phaseText(now, { asleep })` 多了一个可选参数；`asleep: true` 时按「还睡着」说（晨间：「钟点上已是早晨，但你还睡着——到点才醒，别当成已经醒了。」；其他时段同理），不传或 `false` 时行为不变。
  - `index.js` 的 `rhythmText()` 把 `stateStore.value.life?.asleep === true` 传给 `phaseText`。
- 自测：rhythm 29→39（+10：睡着时 06:04 不说「刚醒不久」、明说是睡着的、五个时段都不说「刚醒」、10:00 不说「精神正好」、23:00 不说「该考虑休息了」、醒着照旧、旧调用不变、index 接线）。全套 55 套。

## [0.37.44] — 2026-12-24

- 老数据的「刚放下别马上重开」：0.37.41 之前归档的线索只有 `closedAt` + `closeWhy`，没有 `stuckAt`（真机 8 条里 6 条如此）——升级后 `parkedRecently` 只看 `stuckAt`，这几条在 6 小时防重开里等于不存在。
  - `src/agenda.js`：新增 `parkedAtOf(a)` —— 有 `stuckAt` 用它；没有就看 `closedAt` + `closeWhy` 是不是「没进展」那三种（想了很多步还没结果 / 走了 N 步还没结果 / 连着 N 步没查到东西 / 这一步没查到东西）；「同时开的线索太多」和「放了 N 小时没动」不算。`parkedRecently` 改用它。
  - `index.js` 里给模型提示「刚放下的（6 小时内别再挑回来）」那份列表也改用 `parkedAtOf`，不再只认 `stuckAt`。
- 自测：agenda 59→70（+11：老数据只有 closedAt+closeWhy 也拦得住、换个说法也拦、6h 后可再问、自然过期/被挤掉的不误拦、有 stuckAt 时仍以它为准、index 接线）。全套 55 套。

## [0.37.43] — 2026-12-24

- 跨日项目的阶段能起名了：真机上唯一那个项目「对照上游补全生命机制」建了 5 天，三个阶段标题一直是空串（`whale_project` 没有给阶段起名的入口，设置页也只显示项目名、看不到在做什么）。
  - `src/projects.js`：`createProject` 认 `opts.stages`（add 时直接给三阶段起名）；新增 `setStageTitle(project, n, title)`（空名不算）；`renderProjects` 在提示词里带出阶段名「第 1 阶段「摸清上游有哪些生命机制」：在做」。
  - `whale_project`：新增 `stages`（add 时给三阶段起名）、`stageTitle`（start 时一并改名）、`action: 'name'`（只给某阶段起名/改名）。
  - 「情绪」页签的「手边项目」从一行项目名改成卡片：项目名、为什么做、现在这一步、三个阶段各自的名字和状态；没起名的阶段写「（还没起名）」，不再是空白。
  - `/state.projects.items[]` 增加 `currentStage: { n, title, status }`。
- 自测：projects 56→65（+9：add 带阶段名、setStageTitle 改名/空名/无此阶段、渲染带名与不带名），render 84→88（+4：手边项目卡片显示步骤/状态/未起名），fresh-install 44→54（+10：whale_project 的 add/name/start 走通、/state 带 currentStage、schema 有 stages 和 stageTitle）。全套 55 套。

## [0.37.42] — 2026-12-24

- 新增 `scripts/research-turn-e2e-selftest.mjs`：把 0.37.41 那条修好的路整条真走一遍（沙箱 + 假 fetch/假 LLM + 真 HTTP 路由）：`POST /dsh-whale/autonomy {act:true}` → 好奇心 → `thinkAboutIntent` → 假 Bing 只回「睡眠」百科（不算对题）→ 换 360 拿到食欲素结果 → `research` 记 `engine: 'so'`、`relevant: true` → 线索记一步 `research`（不是 `stuck`）。反例 B：两个引擎都只回百科 → `ok: false`、`relevant: false` → 线索记 `stuck`、不把百科当查到。A 10 项、B 8 项，全套 55 套。

## [0.37.41] — 2026-12-24

- 真机上一夜之间开了 8 条线索、标题全是同一个问题（食欲素 × 睡眠剥夺 × 进食），每条都走满 8–9 步、没结果被放下；步骤里全在写「下回换个问法 / 直接翻动物实验原文」，可每次还是搜同一句、搜回来还是睡眠百科。两处根因一起修：
  - `src/research.js` 的 `searchOnce` 原来用 `resultsRelevant`（查询里**任意一个**实词命中就算对题）——那条 20 个实词的长问句只中了「睡眠」一词，Bing 回了 4 条睡眠百科就被收下，360 和短说法根本没机会试；回到 index 又用 `researchMatches`（覆盖率 ≥ 0.2）判成没进展，于是「搜→不算数→再搜」。现在 `searchOnce` 也按 `researchMatches` 判，Bing 那堆百科不算数，会自动落到 360；实测同一条长问句现在 360 给回《食欲素与睡眠的实验研究》《睡眠剥夺对人类大脑食物渴望的影响》这类对题结果（实词覆盖 11/20，修前 1/20）。
  - `src/agenda.js` 的 `stepAgenda` 走满 `maxSteps` 自动归档时不写 `stuckAt`，而 `parkedRecently` 的 6 小时防重复只认 `stuckAt`——走满步数放下的线索抓不到，换个说法就能马上重开。现在走满步数归档也记 `stuckAt`。
- `research-selftest` +5（长问句 Bing 只中「睡眠」不算对题→转 360 拿到食欲素结果；两引擎都只有百科则 ok=false；旧宽松标准仍认它为对题所以单用它不够）；`agenda-selftest` +3（走满步数归档写 stuckAt、6 小时内 parkedRecently 抓得到、6 小时后可再问）。全套 54 套。

## [0.37.40] — 2026-12-24

- 真机上「自主」页的心跳把 QQ 一次回话印成「QQ 入站：62008 秒前」——几万秒的原始秒数没人读得出来，而且这个 beat 只在成功回了一条 QQ 后记，叫「入站」也不对。现在：`beatQq` 改叫「QQ 回话 / QQ reply」；多久以前改走 `agoText`（刚刚 / 几分钟前 / 几小时前 / 几天前；英文 just now / min ago / h ago / d ago），不再印「N 秒前」。`render-selftest` +6（12s→刚刚、130s→2 分钟前、62008s→17 小时前、200000s→2 天前、不含「秒前」、不叫「QQ 入站」），84 项；`autonomy-labels` 51 项；全套 54 套。

## [0.37.39] — 2026-12-24

- 新增 `scripts/settings-read-selftest.mjs`（9 项）：把 DEFAULT_SETTINGS 的 86 个叶子键抽出来，检查 index.js / src/*.js / client.js 里至少有一处按名字真的读它——防止再出现 `freeApi.enabled` 这种「摆了个开关、代码从没读过」的死设置。同时钉住 freeApi.enabled 控制横幅、rhythm/agency 的说明别再写回与实现不符的话、maxPerHour 确实被 intentsLastHour 读。全套 54 套。

## [0.37.38] — 2026-12-24

- 「全部设置」里 `freeApi.enabled`（免费额度邀请显示）只摆了个开关、代码从没读过——关了横幅照旧显示。现在关掉页面顶部的「免费模型 API 额度」横幅才真不显示（link 仍留在设置里，打开就回来）。`render-selftest` 加 2 条（关掉没横幅、开了回来），78 项。
- 两个名不副实的设置说明改准：`rhythm.enabled` 原来的「生活节律（饥饿·困倦·睡眠）」实际只管按时段的调子＋安静时段不打扰（睡眠/困倦归 `agency.enabled`）；`agency.enabled` 的「自主生活（睡·醒·自己找事）」实际只管到点睡/醒/被主人说话喂一口，主动找事归 `autonomy.act`。改成「生活节律（按时段的调子 · 安静时段不打扰）」「小日子（到点睡 · 到点醒 · 被主人说话喂一口）」。全套 53 套。

## [0.37.37] — 2026-12-24

- 收上一版的口子：`0.37.36` 的「这一夜已经醒过就不再按回被窝」认的是 `wokeAt`——可主人半夜发消息把她叫醒时 `wakeUp` 也会写 `wokeAt`，那样她说完话就只能干醒到 07:00。改成 `careTick` 自己醒的时候另记 `wokeSelfAt`（睡满 8h / 到点醒），判定只看它；主人叫醒不写这个 → 说完照旧可以再睡。`agency-selftest` 加 2 条（主人叫醒只有 wokeAt、过后仍可睡回去），84 项；全套 53 套。

## [0.37.36] — 2026-12-24

- 真机复现的睡眠 bug：02:54:26 睡满 8 小时自然醒（`woke-full`），02:54:37 自主节拍想说话被安静时段拦下，02:56:59 又被「还没到 7:00、仍在就寝时段」按回去睡了——自然醒等于白醒，醒来那一小会儿还会去试一次开口（白白撞 quiet-hour）。根因：`src/agency.js` 的 `careTick` 只看「现在是不是夜间 + 醒着」，不看这一觉是不是刚醒过。现在用 `wokeAt` 落在本夜睡眠窗口（最近一次上床点之后）里 → 这一夜不再按回被窝；到第二天 23:00 窗口翻篇，照常睡；困到 9.5+ 仍会睡（没有把白天的小睡挡掉）。`scripts/agency-selftest.mjs` 加 8 条回归（02:54 醒→02:57 不睡→03:30 仍醒→07:30 一直醒→23:10 照常睡；到点醒后 07:40 仍醒；白天困到 9.5 仍睡），全套 53 套。

## [0.37.35] — 2026-12-24

- 同上一版把其余页签露着的内部枚举也翻了：思维树节点头 `kind`（intent → 冒出的念头、thought → 自己琢磨的、learned → 学到的、learn → 从对话里学到的、conclusion → 想通的结论、note → 记下的、maintain → 体检、sv → 短视频、auto → 自主节拍、chat → 聊天）；记忆检索每条命中的 `role`（user → 主人说的、assistant → 阿栖说的、act → 阿栖做的、note → 记下的）；聊天能力矩阵 `onebot` → OneBot 协议端 + 八列能力名（text → 发文字…seekOwner → 找主人、voiceCall → 语音通话）；影响总线最近一条 `maintain:ran` → 体检 · 跑了一遍（18 个源:动作都配了）。`enumLabel` / `influenceLabel` 从「自主」页内提升到组件级（state 守卫之后），其它页签共用；认不出的回退原值。新增 `scripts/more-enum-labels-selftest.mjs`（27 项），全套 53 套。

## [0.37.34] — 2026-12-24

- 「自主」页里还直接印着一批内部枚举值：想法 `[expression]`、`[curiosity]`，线索步骤 `research:` / `thought:` / `stuck:`，心跳 `maintain: 123s 前` / `autonomy:` / `qq:`，失败账本 `[qq-reply]` / `[speak]`，验真结果 `body-performance` / `grounded` / `claim-without-action`。现在 `enumLabel(prefix, raw)` 把它们翻成人话：写法→表达 / 求知 / 亲近…，步骤→想了想 / 查了一下 / 卡住了，心跳→体检 / 自主节拍 / QQ 入站，来源→QQ 回话 / 自己琢磨 / 主动开口，验真→演身体感觉，拦下 / 有来由，放行 / 没做过却说做过，拦下…；认不出的才回退原值，不丢信息。新增 `scripts/autonomy-labels-selftest.mjs`（48 项），`render-selftest` 的步骤断言跟到新文案（卡住了：…），全套 52 套。

## [0.37.33] — 2026-12-24

- 「全部设置」里 86 个设置项都有中文名字，可它们头上那行**分组标题**没有：代码直接把前缀 `p.slice(0, p.lastIndexOf('.'))` 当标题显示，20 组里 19 组是 `memory.brain` / `chat.onebot` / `shortvideo` / `freeApi` 这种英文键名。现在给每组配了中文（英文界面也有）名字：记忆 · 类人脑（衰减、巩固、遗忘、联想）、QQ · OneBot 协议端、自主（念头、发声、频率）…… 认不出的前缀才回退到键名。新增 `scripts/settings-sections-selftest.mjs`：从 DEFAULT_SETTINGS 自动枚举分组，逐组查中英文标题、查有没有多余映射、查渲染走的是 sectionLabel(sec) 不是裸键，47 项；全套 51 套。

## [0.37.32] — 2026-12-24

- QQ（OneBot）是唯一聊天平台，它只有 sendText / sendGroupText / seekOwner / readMessages，没有 replyLast / sendVoice / sendSticker / startVoiceCall。设置页的「发语音」「发表情」「打电话」「回复最后一条」按钮不管平台有没有这能力都会调——打开开关再点，就得到一句 `adapter.replyLast is not a function`。现在四处调用（工具 whale_chat + HTTP /chat/* 各两处）都先看 `typeof adapter.xxx === 'function'`，没有就回 `{ ok:false, unsupported:true, error:'该平台适配器（QQ（OneBot））没有实现 sendVoice：发语音' }`，不再把 TypeError 当错误信息丢给用户。正常发文字不受影响。新增 `scripts/chat-unsupported-e2e-selftest.mjs`（走真 HTTP 与工具 execute 各测一遍，19 项），全套 50 套。

## [0.37.31] — 2026-12-24

- README 里「运行环境」还写着「收发 QQ 用 Chrome 或 Edge」、服务器一节写着「短视频和 QQ 需要浏览器和协议端」——QQ 早改成走 OneBot 协议端了、不走浏览器。现在写清：短视频用本机 Chrome/Edge；QQ 要本机装一个 OneBot 11 协议端（NapCat / LLOneBot / Lagrange），在「聊天」里填 HTTP 地址和主人 QQ 号。只改这两句，没动别的。


## [0.37.30] — 2026-12-24

- 「自我表达」断了：`contact` 的 `stashExpression` / `pickExpression` / `markExpressionSaid` 只被 import 进 `index.js`，从没被调用；真机 `contact.expressions` 一直空，「隔多久想跟主人分享（小时）」也就无从生效。现在接上：`speakToOwner` 里一句**验真过了、但没送到**（发 QQ 失败、没填收件人、抛错）的话先攒进 `contact.expressions`，下次开口时先用 `pickExpression` 送出去（不需再问模型，受 `expressionEveryHours` 限速）；送到就 `markExpressionSaid`，进 QQ 历史/小本子/成长；若已跟最近说过的话重复或 6h 内说过上一条，就不发或作废。新增 `scripts/speak-stash-e2e-selftest.mjs`（发失败→攒→下次补送；6h 不重发；重复作废），全套 49 套。


## [0.37.29] — 2026-12-23

- 「允许打电话」（`chat.allowCall`）以前只是个摆在设置页的开关：没有任何地方读它，也从没调过适配器的 `startVoiceCall()`。现在接上：工具 `whale_chat` 和 HTTP `/chat/call` 各加一个 `call` 动作，先看设置开没开（没开直接拒），再看适配器真实能力（QQ OneBot 没这本事，如实报未适配）；聊天页加「打电话」按钮，中英文案补齐。chat 自测 30→37，全套 48 套。


## [0.37.28] — 2026-12-23

- 「主人在线判定（分钟）」（`chat.ownerOnlineWindowMinutes`）改了不生效：`ChatAdapter` 构造函数把 `onlineWindowMs` 写死 5 分钟，`index.js` 建会话时也没传这个设置。现在 `ChatAdapter` 认 `onlineWindowMinutes`（1–720，非法回 5），`createAdapter` / `openChat` 一路透传，`index.js` 把设置传进去；`OneBotAdapter` 也带上同一字段备用。chat 自测 21→30。全套 48 套。


## [0.37.27] — 2026-12-23

- 设置页「每次滑动停顿（毫秒）」（`shortvideo.scrollPauseMs`）也一直没被读过：刷视频时 `scroll()` 写死 1200ms，改成 300 或 3000 都还是 1200。现在 `PlatformSession` / `openPlatform` 收这个值（`normalizeScrollPause` 夹在 200–30000ms，0/乱填回 1200），index.js 建会话时由设置传进去。sv 自测加了一组量真实 `settleMs` 的断言。全套 48 套。


## [0.37.26] — 2026-12-23

- 「做完多久自动写回看（小时）」（`projects.reviewAfterHours`）改了也不生效：`index.js` 把整个 `settings.projects` 传给 `completeStage`，它只认 `opts.reviewAfterMs`。现在认 `reviewAfterHours`（换算成毫秒；`reviewAfterMs` 还在且优先，老调用妄不受影响；0 / 负 / 乱填回默认 24 小时）。projects 自测 51→56。全套 48 套。


## [0.37.25] — 2026-12-23

- 设置页「每轮最多学几条」（`learning.maxPerTurn`，默认 3）也一直被晾着：`extractLearnables` 写死 3 条，`learnFrom` 从不传设置，填 1 或 10 都只学 3 条。现在 `extractLearnables(text, max)` 认这个数（`learnFrom` 把 `s.learning.maxPerTurn` 传进去），0/负数/乱填回默认 3。learn 自测 21→27。全套 48 套。


## [0.37.24] — 2026-12-23

- 设置页「每小时最多几次」（`autonomy.maxPerHour`，默认 2）从 0.1.0 起就在那儿，却从没被读过：`intervalSeconds=900` 时 15 分钟一个念头，一小时能出 4 个，填 2 还是 60 都一样。现在定时起念头前先数最近一小时（`intentsLastHour`），到上限就不起；用户自己点「立即产生一个念头」传 `manual:true` 不受限。inner 自测 33→50。全套 48 套。


## [0.37.23] — 2026-12-23

- 设置页「连续几次没回就收手」改了不起作用：那一项写的是 `contact.unansweredLimit`（真机 settings 里就是它），`canContact` 只认 `cfg.maxUnanswered`。现在传 `unansweredLimit` 也认（contactSummary 一并生效）；不传时照旧。projects 自测 47→51。全套 48 套。


## [0.37.22] — 2026-12-23

- 防复读只该拦「同一件事又说一遍」，不该拦寒暄：`晚安`/`晚安呀`、`早点睡`/`早点睡吧`、`你说得对`/`你说得对呀` 的二字组相似度 0.50–0.75，加个语气词就超 0.7。现在相似度只在两句都不少于 20 字时才用，短句只有一字不差才算重复。真机那两条五十多字照旧拦。agency 70→74。全套 48 套。


## [0.37.21] — 2026-12-23

- 给 0.37.20 补端到端自测：`speak-repeat-e2e-selftest.mjs` 用假 OneBot + 假 LLM 在沙箱里真走 `POST /autonomy {act:true}` → `speakToOwner`。A 小本子里 2 小时前说过同一件事 → 重说被拦、不发 QQ、voiceAudit 记 repeat-said；B 最近说过的是别的话题 → 照常发出。全套 48 套。


## [0.37.20] — 2026-12-23

- 同一件事两小时内问了两遍：真机 13:30:41 和 16:02:39 两条主动 QQ 消息相似度 0.838（「要不现在一起？」改成「现在一起？」其余照抄）。现在：`recentSaid` 取最近 6 小时小本子里的 said 放进提示词（同一件事别再说第二遍，换个说法也不行）；发之前 `repeatSaid`（同款二字组 Jaccard ≥0.7）再查一遍，中了记 voiceAudit reason=repeat-said、不发送。agency 60→70。全套 47 套。


## [0.37.19] — 2026-12-23

- 刚放下的问题换个说法又冒出来：真机 10:43 那条和 15:17 新开的那条只差几个字（「…的动物实验」→「…是什么关系」），`parkedRecently` 只比整句相等，拦不住。加 `titleSimilarity`（去「弄明白：」和标点后按二字组算 Dice 重合度），≥0.4 算同一个问题——实测这两条 0.69，不相干的 ≤0.06；6 小时窗口不变。agenda 51→56。全套 47 套。


## [0.37.18] — 2026-12-23

- 真机 15:17:09 新开那条线索第一步就 stuck=1（搜了、不对题），但给我的提示词仍写「还没动」——`renderAgenda` 只看 thought/research 两种步骤，把 stuck 漏了。现在 stuck 也算上一步，会写成「上一步：搜…不对题」。agenda 50→51。全套 47 套。


## [0.37.17] — 2026-12-23

- 「最近自己查的」不能把搜到四条睡眠科普写成「4 条结果」就算查着了。`state.research` 加 `relevant`（用 `researchMatches` 按实词命中率判）；设置页对不上题时显示「搜到 4 条，但都对不上问题（没查到正题）」，对得上照常显示条数，旧 state 没有 relevant 字段时也不误报。render 73→76、research 60→61。全套 47 套。


## [0.37.16] — 2026-12-23

- 线索为什么被放一放，设置页得看得见。`agendaView` 以前只带 status，closeWhy 在数据里却到不了界面。现在 view 带 closeWhy/closedAt，自主页每条线索下面显示「放下了：走了 9 步还没结果，先放一放」；没有原因就不显示空行。真机 14:46:25 那条食欲素线索已被新逻辑归档，closeWhy=「走了 9 步还没结果，先放一放」。agenda 48→50、render 70→73。全套 47 套。


## [0.37.15] — 2026-12-23

- 0.37.14 补丁：真机那条线索已经走到 8 步（AGENDA_LIMITS.maxSteps）——新加的没进展分支没查这个上限。现在没进展时 `stuck>=3 || steps.length>=maxSteps` 都立即 `parkAgenda`，不再多搜一次。agenda 自测 47→48。


## [0.37.14] — 2026-12-23

- 自主线索「弄明白：睡眠剥夺后食欲素神经元激活…」从 10:43 起每 15 分钟搜同一句，六步全是「又扑空了」，stuck 一直是 0。原因：`thinkAboutIntent` 里 `stepAgenda` 不管有没有进展一律记 thought 并把 stuck 清零，`markStuck` / `parkAgenda` 形同注释。现在：搜索结果的实词命中率不到 1/5（`researchMatches`，真机那句 19 个词只中「睡眠」=0.053）或它自己写了「又扑空/没沾着/没查到」→ `markStuck`；连着 3 步没进展 → `parkAgenda` 放一放（归档，不写 result，不装成做完了）；刚放下的 6 小时内不会被重新挑回来。`renderResearch` 对不沾边的结果明说「别当答案」。agenda 自测 34→47、research 47→60，全套 47 套。


## [0.37.13] — 2026-12-23

- 新增 `qq-claim-guard-e2e-selftest`（2 场景 15 项）：假 OneBot + 假模型 + 假会话，把「QQ 上没做过却说做过」的拦截整条路真走一遍。A：没有任何 workTask 时模型回 08:55 那句假话 → 假话发不出去、发的是「还没动手」的认错、voiceAudit 记 claim-without-action（channel=qq, kind=work）、那句話不进历史；B：今天真有一条 done 带结果的活 → 同样的话允许发。之前只有纯函数单测，这条链路从没在假 OneBot 上跑过。全套 46→47 套。


## [0.37.12] — 2026-12-23

- scrubFalseClaims 还漏两处：自主琢磨 `thinkAboutIntent` 的 memories，以及 `buildQuestionPrompt` 的小本子 / 最近聊天。旧假话从这两个入口照样喂进去，它自己琢磨时会把「已经补进去了」当真。现在两处都按证据抹掉；commit 自测 111→113。全套 46 套。


## [0.37.11] — 2026-12-23

- 上一版只抹了 QQ 回复/主动说话两个入口；主会话里 `memoryText` 召回的记忆仍然原样带出（08:55 那句「已经补进去了」就躺在记忆索引里）。现在主会话召回显示前也过一遍 `scrubFalseClaims`：对不上账的做过声称换成「没真做过，不算数」。commit 自测 110→111。全套 46 套。


## [0.37.10] — 2026-12-23

- 10:58 那句假话是接着 08:55 那条假话说的：历史里躺着它自己说过的「已经补进去了」，模型当成了事实，所以隔两小时又编「我动手补了几条记忆」。光拦新句子没用——喂回去的旧料里就有假话。现在 `scrubFalseClaims`：历史消息、记忆召回、小本子想法、最近聊天，凡是「对不上账」的做过声称（按类别查证据：说干完活只认 workTasks done，说翻过只认 browseTasks done+seen）一律换成「（这句当时只是嘴上说，没真做过，不算数）」，再交给模型。真办成的旧话原样留着，普通消息和承诺不动。
- QQ 回复与主动说话两条路都先抹再喂。commit 自测 102→110：08:55/10:58 两句在没做事时被换掉、workDone>0 时原样保留、普通消息不动、空值安全、两条路都接线。全套 46 套。


## [0.37.9] — 2026-12-23

- 两次假话（08:55、10:58）的同一个根：跟模型说话时从没告诉它「今天到底办成了什么」。它眼前只有想过的话、聊过的内容、答应过的事，没有一份「真办成的活」的清单——于是自己脑补。现在 `workLedger` 把 workTasks 里今天 status=done 且带结果的列成一份清单，QQ 回复和主动说话两处都塞给模型；一件没有就明写「今天到这会儿，你一件真办成的活也没有（没有补过什么、改过什么文件）；想过、说过、答应过都不算做过。别把它说成做过。」还在做的（running）、没办成的（failed）、昨天的都不算。
- agency 自测 54→60：空清单明说没有、failed/running 不算、真办成的列出做了什么、昨天不算今天、提问里带清单、index 两处都接上。全套 46 套。


## [0.37.8] — 2026-12-23

- 又一句真机假话，10:58:47 在 QQ 上回「就是我前面话说得太绕了。简单讲：我动手补了几条记忆，接下来想换个说法去查食欲素那事，就这样。」——实际上今天一条记忆都没补（workTasks 是空的，notebook 里只有 thought / said，没有干活记录）；主人当场回「什么鬼？」。上一版（0.37.4）只认「补进去了 / 改好了 / 已经… / 动过手」，这句「动手补了几条记忆」没被认出来，于是又发出去了。
- 现在 `classifyPastClaim` 多认两种说法：「动手+动词+了」和「动词+了+数量+记忆/备忘/笔记…」。问句（句末问号、是不是/有没有/吗）不算声称；「写了一段话」「做了个决定」这种不带「记忆/备忘」宾语的句子也不误伤。commit 自测 98→102 项。
- 「关于本插件」原来只显示盘上 package.json 的版本：原地升级换完文件就显示新版本号，可正在跑的仍是旧代码（要重载才换）。现在 /state.pluginInfo 多带 `loadedVersion`（本次加载进内存的版本）和 `restartNeeded`，装好新版还没重载时页面上直接写「新版本已装好 — 正在跑的仍是旧版 x.y.z —— 重启 DSH 或重载插件后才换成新代码」。render 自测 66→70 项。全套 46 套。


## [0.37.7] — 2026-12-23

- git 安装（有 .git）拉新成功后，只改了 `lastPull`，没改 `upstream`：`upstream.behind` 还是 true、local 还是旧 commit，「↑ 发现新版本」的横幅和旧哈希会一直挂到下一次 6 小时检查。现在拉成了（`pull.upgraded`）就把 upstream 一并改成已跟上；回滚/没拉成时仍留着 behind=true，横幅继续提示。非 git 那条按版本号的路原来就改对了。
- upgrade 自测 54→58 项：拉成后 behind=false、没拉成时不动、两条路一致、横幅确实按 behind 显示。全套 46 套。


## [0.37.6] — 2026-12-23

- 用户点了「升级到新版本」没反应：这个按钮走 `/upgrades/pull`，里面直接调 `runUpgradePull()`，第一行就检查设置里的「自动拉上游新版本」开关，关着就静默跳过（返回 skipped=pull-disabled，界面却提示「已处理升级」）。开关名字写的是「自动」，关掉它不该连手动按钮一起关。现在 `runUpgradePull({ manual })`：用户亲手点的那次不看这个开关，后台定时检查仍受它限制。
- upgrade-source 自测 18→24 项：pull=false 时手动点升级不被跳过、真的去查上游（behind=true）、提示里不再出现「自动拉取未开」；并守住定时自动那条路仍是不带 manual 的调用。全套 46 套。


## [0.37.5] — 2026-12-23

- 重载以后丢掉的「这就去办」承诺没人接：QQ 里最后一句「我这就拿 X 开刀……做完了回来给你看结果」对应的 workTask 不在 state 里（发这条消息时特性还没上线，或者刚记下就重载），就永远丢了——`catchUpWorkTasks` 只遍历已有任务，浏览承诺有 `catchUpBrowsePromise` 从 QQ 历史补建，办事的没有。现在补上 `catchUpWorkPromise`：启动后 20 秒与每 5 分钟看一眼 QQ 历史最后一句 assistant，还是 2 小时内、不是刷视频、workTasks 里没有同时间的那条 → 补建一条 `fromHistory` 的 workTask（id=wt-h<消息时间戳>）并真交给活会话。已有同 id 或同时间就不重复排。
- 新自测 `work-history-catchup-e2e-selftest`（2 项，约 25 秒）：预置 state.json「30 分钟前的 QQ 历史 + workTasks 为空」再真 apply()——A 补出任务、id=wt-h<at>、fromHistory、交给活会话的 followup 里 source.kind=whale-work 且 taskId 对得上、正文带原话和「用你手里的工具去做」；B workTasks 已有同一条时不排第二次、不再 followup。全套 46 套；work-promise 55 项，commit 98 项。


## [0.37.4] — 2026-12-23

- 真机上发现一句假话：08:55 主动给主人发「备忘录我翻了一遍，挑出四条…已经补进去了」。查了一遍：notebook 最后一条就是这句 said 本身，memory 自 08:30 起零新增，workTasks 是空的——它根本没动手。
- 放行它的原因：发言验真只认得「刚翻过视频」，检查的是 24 小时内有没有成功刷过抖音；前一晚 21:22 真刷过一次，于是给「我已经把活干了」顶了账。
- 现在把「说做过的声称」分成两类：说翻过视频 → 看浏览记录（browseTasks done 且读到标题）；说活干完了（补进去了 / 改好了 / 动过手）→ 看 workTasks 里真 done 且带结果的。两类记录不能互相顶账。QQ 回复和主动说话两条通道都这么查。
- 拦下后：说翻过 → 照旧老实认「嘴上说说」并现在真去翻；说干完活 → 老实回「还没动手」，不再拿假话顶。提示词里也加了一句：没真干完的活不许说「已经补进去了」。
- 自测：commit 89→98（真机那句原话归类为 work、刷视频记录顶不了这件事、只看 workTasks done 才放行、普通承诺「做完了回来给你看」和否定句不算声称做完）。全套 45 套。


## [0.37.3] — 2026-12-23

- 免费模型额度用完（429 `Daily usage limit exceeded`）以前被当成「模型空回复（finish=429…）」，兜底里写着「下一轮换个问法再试」——结果每 15 分钟又去撞一次墙，还把原因记成 empty。现在单独归成「今天的免费额度用完了」：从服务端原话读出恢复时间（北京时间），记进失败账本，冷却到那时候之前不再请求模型（qq/自己想/主动说话都不再撞）。恢复后自动接着来。
- 「模型太忙（429 at capacity）」同理，归成 model-busy，冷却 1 分钟；普通的真空回复（finish=stop）还是原来的 empty。
- 设置页「自主」页的兜底账本：显示「在等：… 还剩 N 分钟」；失败记录用中文标签（模型额度用完了 / 模型太忙…）而不是只显示英文 reason。
- 自测：reliability 53→57（额度归类、恢复时间解析、冷却到恢复点、接线守卫）、qqchat 19→24（askModel 对 429 的三种原话）、render 64→66（在等多久、中文标签）。全套 45 套。


## [0.37.2] — 2026-12-23

- 「说了要去翻短视频」的回报有和「去办」那类一样的毛病：发送失败会把 没翻成的原因（task.error）改写成「回话没发出去」，而且不重试。现在失败另记 reportError / reported=false，原错因不动；15 秒起退避，最多 8 次，每 5 分钟的看护也补。同一任务同时只发一条。
- 设置页「QQ 近况」的短视频那一行：回报没发出去时也显示「回报没发出去，会再试（N）」。
- 新自测 `browse-report-e2e-selftest`（11 项）：真 apply()，假 OneBot 第 2 次 send 返回 500，验证：没翻成的原因保住、reportError 记上、reportTries>=1、QQ 当时没收到假汇报；15 秒后自动重发成功、reported=true、只收到一条「没翻成」的实话。全套 45 套。render 64 项。


## [0.37.1] — 2026-12-23（凌晨）

- 设置页文案自测有个盲区：字典键是「一行里写好几个」的（`growthKey_*` 两行各 6 个键），旧正则只抓每行第一个键，ZH/EN 都少数 11 个——两边一起少算，缺键看不出来。改成按逗号/花括号后的键位逐个抓，并加了重复键检查。真实键数 270/270。
- 新加一条：页面里 `t('…')` 用到的每个键都必须同时在中英文字典里（漏了会把原始 key 直接显示给人看）。实测 248 个字面量键 + 动态拼接的 `human_*` / `status*` 键，全在。
- 删掉 21 个死键（中英各 21 个）：`agendaSteps` `quietTitle` `stimulus` `brainStats` `minAvailable` `maxFails` `autoRefill` `refillCooldown` 是免费模型池/旧界面留下的；`growthKey_*` 13 个全仓库零引用（成长标签由 /state 的 growthLabels 下发）。字典 270 → 257。
- 全套 44 套通过。


## [0.37.0] — 2026-12-23（凌晨）

- 自测脚本里有 3 处写死了开发机路径：`text-selftest` 的扫描根目录、`settings-selftest` 读 `index.js`、`qq-login-selftest` 查本机 NapCat 的 home/dataDir。它们只在 `E:/DSH/whale` 里能跑——别人把仓库 clone 到别处，一运行就是 ENOENT。现在统一从脚本自身位置推仓库根。
- 实测：把 git 跟踪的文件导到 temp 下一个全新目录（不含 state.json / memory.json），在里面跑全套自测——44 个脚本全过。
- `portability-selftest` 加了 4 条：scripts/ 下不许再有写死 `E:/DSH` 或 `C:/Users` 的可执行代码（注释不算），三个脚本必须用 `fileURLToPath(import.meta.url)` 推根。全套 44 套。


## [0.36.9] — 2026-12-23（凌晨）

- 修三个「答应去办的事」回报时的坑：
  1. 回报发送失败后原来不重试，而且会把 `task.error`（那写着「为什么没办成」）改写成「回话没发出去」。现在另记 `reportError` / `reported=false`，原错因不动；15 秒起退避（15/30/60…秒，封顶 15 分钟）最多重试 8 次，每 5 分钟的看护也会补发，成功才 `reported=true`。同一任务同一时刻只发一条（reporting 互斥），不会发重。
  2. 以前运行超过 30 分钟就判「没办成」——哪怕会话还在跑长活。现在会话还活着且 `status=running` 就不判；2 小时还没等到才收口，按没办成照实回。
  3. 失败原因和发送失败原因混在一个字段，界面上分不清。现在分开存，QQ 近况卡片上「回报没发出去，会再试」单独一行显示。
- 自测：`work-promise-selftest` 51 项（+5）、`work-promise-e2e-selftest` 26 项（+7，真的让假 OneBot 的 send 返回 500 → 断言原错因未被覆盖、reportTries 记上、15 秒后自动重发成功且只发一次）、render 63 项（+1，验证「回报没发出去，会再试」那一行）。全套 44 套。


## [0.36.8] — 2026-12-23（凌晨）

- QQ 这条线之前只能从 `/state` 里看到状态，设置页里是黑的。现在「聊天」页签「QQ 登录」下面多了一块「QQ 近况」：收消息连上没有、这会儿是不是正在回上一条、上一句回了什么（失败就显示错在哪和花了多久）；「答应去办的事」逐条列出原文和状态——排队中 / 正在办 / 办完了（带结果摘要）/ 没办成（带真实原因）；说过要去翻的短视频也顺带显示状态。全是 `/state` 已有的真实数据，4 秒一刷。
- 空的时候给一句「还没答应过要办什么事」，不是一块空白。
- `render-selftest` 加了 10 条 QQ 近况渲染断言（52→62 项），中英文字典同步加键；README 的 QQ 段落补了一句这块是什么。


## [0.36.7] — 2026-12-23（凌晨）

- 补上「QQ 承诺 → 活会话真去办 → 结果发回 QQ」整条链的端到端自测 `scripts/work-promise-e2e-selftest.mjs`（19 项）：此前只有纯函数单测和源码静态断言，环节没接上时它们仍是绿的。
- 沙箱里用假 OneBot（本地假 HTTP + 假 WebSocket）注入一条主人私聊 → 假模型回一句「我这就拿……开刀……做完了回来给你看结果」→ 断言真的 `followup` 进了活会话、带 `source.kind=whale-work`、message id 与 task 对得上、memory 没把这条指令当成主人说的话 → 会话事件 `user/message` / `assistant/message`（含推理块 + 工具调用 + 两段 text）/ `turn/end` → 断言只把**最后一段 text** 发回 QQ、task 变 done、QQ 历史与 `reported` 都记上。
- 另测没活会话的情况：task 变 failed，QQ 真收到一句「没办成」，不是静默。
- 全套 44 个脚本。


## [0.36.6] — 2026-12-23（凌晨）

- 0.36.0 让入口模块按 mtime 重新加载，但 `src/` 内部还留着 4 处写死的相对 import：`chat.js → browser.js / onebot.js`、`shortvideo.js → browser.js`、`memory.js → brain.js`。ESM 按 URL 缓存，只改了被依赖的那个文件（比如 brain.js 的衰减/遗忘参数、onebot.js 的协议端修复），重载插件后用的仍是旧模块。
- 改成和入口一样的带 mtime 动态 import（`await import(new URL(带?v=mtime的相对路径, import.meta.url).href)`）。现在改任何一个子模块再重载，整条依赖链都会重新读。
- `portability-selftest` 加了 9 条：`src/` 里不许再出现静态相对 import，三处跨模块依赖必须带 mtime，`srcQuery` 每文件只定义一次。全套 43 套。


## [0.36.5] — 2026-12-23（凌晨）

- 23:44 那条「我这就拿『长期记忆别只剩摘要』这条开刀……做完了回来给你看结果」还是空话：QQ 通道只认「去翻短视频」那一种承诺。
- 现在 QQ 里这类「这就去办某件事」的承诺会变成一条 `workTask`，通过 `ctx.inject(['agents'])` 拿到的活会话，用 `agent.followup()` 把原话和「用工具真去办、最后一条回复用口语说做了什么/结果怎样」交过去；那条指令带 `source.kind=whale-work`，不会进记忆、不推情绪。
- 靠那条消息的 id / source 认准它进了哪一轮（别的用户消息不算），`turn/end` 时抓这一轮最后的 text 块（不取推理块）发回 QQ，并记进 QQ 历史与记忆。那一轮结束时一句给人看的话都没有 → 按没办成如实回，不编结果。
- 兜底：没有活会话 / 交出去失败 / 运行超过 30 分钟没等到那头结束 → 真的回一句没办成。重载时还 queued 的任务 20 秒后重新交；每 5 分钟看一眼。`/state` 的 `qq.workTasks` 能看到每条的状态。
- 新增 `src/workPromise.js`（detectWorkPromise / buildWorkPrompt / createWorkTask / reduceWorkEvent / renderWorkReport）与 `scripts/work-promise-selftest.mjs`（46 项）。全套 43 个脚本。


## [0.36.4] — 2026-12-23（凌晨）

- 说明书换成本来该有的样子。旧 README 是一篇 525 行的开发测试流水：重复的「### 9.」、贴进去的断言、十几条互相矛盾的「已实测」，页签数、工具数、字段数都和代码对不上；`docs/DETAIL.md` 还在讲早就删掉的「免费模型池」和「六个页签」，`package.json` 的描述与关键词、`locale/zh.json`、`locale/en.json` 也都还挂着「免费模型候选池」——用户打开插件页面看到的就是这些。
- README 重写为 168 行：这是什么、三种安装方式（含 npm 同名占位包的警告、没 git 时用 tarball）、升级（每 6 小时查一次 / 在自主页更新 / 升级完要重载 / 备份在哪）、能做什么、十个页签、11 个工具、数据在哪、服务器上能不能用、已知边界、开发。按钮名、开关名、备份路径、登录态文案逐条对照了 `client.js` 与 `src/` 的原文。
- DETAIL.md、CONTRIBUTING.md、package.json 描述与关键词、两个 locale 文件里删掉了「免费模型池」及不存在的 `models.js`、`chat.js`，改成现在真有的模块。
- `fresh-install-selftest` 加了 6 条守卫：四个用户可见处不许再提模型池；页签十个、工具 11 个要列全；不许有「### 数字.」测试记录标题；README 不超过 260 行。全套 42 套，fresh-install 46 项。


## [0.36.3] — 2026-12-23（凌晨）

- 召回通了之后看到脏东西：`（你自己起的念头）攒了不少想法，想说出来` 这类自主念头，被标成 `[user 熟]` 显示在「以前聊过」里——像是主人说过的话。那是插件在自主唤醒时用 `autonomyMessage` 自己投给自己的消息（`source.kind = whale-autonomy`，`role` 写成 user），被 `indexEvent` 当成用户消息存进了记忆。共 21 条，散布 3 个会话。
- 修：`indexEvent` 遇到 `source.kind === whale-autonomy` 直接跳过（不记记忆、不推情绪、不学事实、不长印记）；回填老会话时同样跳过；`isSystemInjected` 也认「（你自己起的念头）」前缀；启动时清掉已经是 `role=user` 的 21 条旧块；召回结果再过滤一道。
- `commit-selftest` 89 项。全套 42 套。


## [0.36.2] — 2026-12-23（凌晨）

- 0.36.1 修好「重载后查询为空」之后，重载后确实召回了——但拿最后一句「瞅瞅吧」当查询去搜跨会话记忆，命中 0 条，还是空的。用户说一句「继续」「看看」「好」的时候同理。
- 现在：第一遍按用户这句话搜不到时，拿本会话最近 6 条像样的用户消息（≥6 字、各截 80 字）拼一个宽查询再搜一遍；还是搜不到就不注入。真数据实测：「瞅瞅吧」→ 宽查询命中 6 条、6 条都有正文（含分层里的概要）。
- `commit-selftest` 83 项。全套 42 套。


## [0.36.1] — 2026-12-23（凌晨）

- **重载之后到下次真人说话之前，回忆一直是空的。** `memoryText()` 拿当前会话的最后一条用户输入当查询，而这条输入只存在内存里的 `lastUserBySession`——重载后它是空 Map；重载后的头一两轮又往往是系统注入的轮次（不算用户输入）。实测探针看到：新实例的 `memoryText` 被调用了 12 次，每次 `qlen=0` 直接返回空串。
- 现在：内存里没有查询时，从 `memory.chunks` 里找这个会话时间最新的那条 `r=user` 记忆（就是重载前真实说过的话），截 240 字当查询并写回内存。找不到还是返回空，不拿别的会话凑。
- 上一版 0.36.0 的「重载没换掉 prompt 提供者」是我判断错了：探针显示新实例确实在供词，旧实例已不在；当时看到的空括号是重载前那条系统提示的旧快照。0.36.0 的 mtime 动态加载本身没错（`src/memoryLayers.js` 的修复确实随重载生效）。这条更正写在这，不修改旧记录。


## [0.36.0] — 2026-12-23（凌晨）

- **修一个比上一版更根本的错：「重载插件」根本没重载 src/。** DSH 主进程一直不重启时，重载只是重新执行 `index.js`；`index.js` 里那 36 个 `import './src/…'` 被 Node 的 ESM 缓存留在旧模块上。所以改在 `src/` 里的代码——包括 0.35.6 的 memoryLayers 修复、0.35.4 的 QQ 守卫、0.35.3 的提示词——重载后全都没生效，一直跑的是旧版。
- 修法：`index.js` 改成从每个 src 文件按 mtime 动态加载（`loadSrc`），文件没改就复用缓存、改了马上重新加载。配套把 16 个自测里的 import 断言改成两种写法都认。
- 怎么发现的：0.35.6 推了也重载了，系统提示里的「以前聊过」还是 6 个空括号；进程启动时间 15:57 没变过。


## [0.35.6] — 2026-12-22（深夜）

- **修一个大错：召回的记忆全是空的。** `memory.search()` 给回来的是 `{ text, time, role }`，`memoryLayers.js` 的渲染只读存储块才有的 `{ x, t, r }`——所以每条命中渲染出来都是空字符串：召回 6 条、注入 6 个空括号（「7 天细节 / 7–60 天概要 / 60 天淡出」也一直是在对空内容分层）。现在 `text/x`、`time/t`、`role/r` 两种形态都认。
- 真数据实测（memory.json，搜「抖音」）：改前 6 条命中 text 全为空；改后 6 条 detail 全部有正文（10～1102 字）。`memory-layers-selftest` 37 → 45 项。

## [0.35.5] — 2026-12-22（深夜）

- 启动 20 秒后，除了补做没兑现的承诺，也会把老版本翻过、但当时还没「记下来」的那批补记进小本子（kind: saw）、长期记忆（whale:saw）、思维树（note）；有笔记了或已经补过（task.noted）就跳过，不会重复。

## [0.35.4] — 2026-12-22（深夜）

- **QQ 回复通道也拦「没做过却说做过」**：之前只在自主发言那条通道加了这道关，QQ 里正好没加——20:14 那句「刚才翻了一圈别的大肥鱼」就是在 QQ 里编出来的。现在发之前先看最近 24 小时有没有一次「读到标题」的浏览记录；没有的话，那句不发，改发一句「刚才那句是嘴上说说，我还没真去。现在真去，翻完把看到的说给你。」并排真浏览任务；同时记 voiceAudit（channel qq）。
- `commit-selftest` 70 项。全套 42 套。

## [0.35.3] — 2026-12-22（深夜）

- **翻到的东西留下来**：之前虽然是真翻了、也把标题发回了 QQ，但看完就忘——小本子、长期记忆、思维树里都没留。现在每次真读到标题，写三条：小本子一条（kind: saw）、长期记忆一块（sessionId: whale:saw）、思维树一个笔记节点。下次被问「你翻到啥了」能查得到。
- **QQ 里说话不再推活给主人**：系统提示词加了硬要求——两到三句、说具体的事，别说「这话扎心但我认」这种套话；别把决定推回给他（「你给个准话」「你说说哪块最假」），他让你自己琢磨就自己拿主意去做、做完回来说结果，最多问一个真不清楚的问题。
- 沙箱真机验证过：一条没兑现的「我现在是真去……」→ 20 秒后真起 Chrome 翻抖音（scrolled 5 / seen 4）→ notebook saw=1、memory whale:saw 块=1、mindTree source=saw 节点=1。

## [0.35.2] — 2026-12-22（深夜）

- 修 `qqStatus.at` 时间戳：`setQqStatus` 里 `at: Date.now()` 写在展开旧对象之前，被旧的 `at` 盖住，`/state` 里这个时间一直停在 12-20。现在新时间放最后。
- **真的走通了一遍**：重载（0.35.1）后 20 秒，插件自己从 QQ 记录里认出 20:18:53 那句没兑现的「我现在是真去…」，21:21:45 起 Chrome 打开抖音、滚 5 条、读到 5 个真标题，21:22:11 发回 QQ。`browseTasks` 记着 `status: done, scrolled: 5` 和这 5 个标题。

## [0.35.1] — 2026-12-22（深夜）

- 20:18 她回主人的最后一句是「我现在是真去，翻完回来告诉你具体翻到啥」——又漏在识别之外（旧规则只认「这就去」「我去了」，没认「现在真去」）。现在「现在/此刻/马上 + 是真去」和「翻完回来告诉…」也算承诺。
- 重载会丢任务：说完那句 24 秒后插件重载，任务表是空的。加了重载后的补救——启动 20 秒后看一眼 QQ 记录里最后一句回复，如果是「要去翻」这类承诺、而最近 2 小时里没有对应任务，就接着把它办完。任务 id 用消息时间戳，重复启动不会排两次。`commit-selftest` 56 项；全套 42 套。

## [0.35.0] — 2026-12-22（晚上）

- **说了「这就去翻抖音」，就真的去翻**。之前 QQ 回复只是调一次模型生成一段话：它会说「我这就去翻」「翻完回来汇报」，但后面什么都没发生。现在从回复里认出这种承诺 → 用真的短视频会话打开抖音/头条/B站、滚动、读标题 → 拿真正读到的标题发回 QQ；一条都没读到（没登录、被登录墙挡住、平台改版）就如实说「没翻成」，不再嘴上跑火车。任务记录在 `/state` 的 `qq.browseTasks`。
- **没做过的事不许说得像做过**：自主发言里如果出现「刚才翻了一圈」这类过去式，而最近 24 小时没有一次成功的浏览记录，发言会被拦下并记进 `voiceAudit`（reason: claim-without-action）。20:14 那条「刚才翻了一圈别的大肥鱼」就是没干活编出来的。
- 新增 `src/commit.js`（detectBrowsePromise / claimsPastAction / promisePlatform）与 `commit-selftest` 47 项。全套 42 套。

## [0.34.3] — 2026-12-22（深夜）

- README 的「聊天平台接入」整节重写：之前还在讲已经取消的网页版微信/QQ（CDP 选择器），新用户会照着找一个不存在的入口。现在讲的是 QQ 走 OneBot 11、登录用设置页里的二维码卡片。
- 平台支持矩阵去掉微信网页/QQ 网页两列；末尾那段写了某台电脑的 QQ 号、NapCat 目录和启动脚本的「QQ 接入」章节删掉，换成通用的「要准备什么」。`scripts` 里示例用的 QQ 号也换成了 1000001 / 1000002。
- `fresh-install-selftest` 加 2 条守卫：README 里不许出现本机私有路径/个人 QQ 号；聊天一节必须讲 OneBot 11 与二维码。
## [0.34.2] — 2026-12-22（晚上）

- 点「升级到新版本」后的回执文案从「拉取完成」改成「已处理升级；如装了新版本，请重载插件或重启 DSH」——之前那个说法会让人以为已经生效了。真正的结果（升了没有、备份在哪）仍然写在「自主」页的「上次升级结果」里。
## [0.34.1] — 2026-12-22（晚上）

- README 补上「升级」一节：在哪手动升级（设置 → 自主 → 立刻自查 / 升级到新版本）、发现新版时顶部提示在哪、默认 6 小时自动检查且自动升级、**升级完要重载插件或重启 DSH 才生效**、旧文件备份位置、想关掉自动升级去哪关。`fresh-install-selftest` 加 2 条守卫（现在 37 项）。
## [0.34.0] — 2026-12-22（晚上二）

- **可以直接在插件里升级了**：以前从插件面板/命令行装的插件（没有 `.git`）只能检查出版本落后，然后叫用户回面板重装。现在设置→自主→点「升级到新版本」会真的升级：问 GitHub API 取 main 的提交 sha 和文件树 → 只下载本地没有或大小变了的文件（走 jsDelivr 的 `@sha` 固定版本地址，单文件并发 6 个）→ 校验（关键文件齐、版本比当前新）→ 备份当前代码到 `<数据目录>/upgrade-backup/<时间戳>/` → 逐个写临时文件再 rename；写失败用备份回滚。升级后提示里写明新版本号、换了几个文件、备份在哪，以及**要重载插件或重启 DSH 才生效**。
- 为什么按文件下：实测 codeload 整包 tar.gz 8MB 要 63~313 秒还会被连接超时掐断，jsDelivr 单文件约 1.5 秒；实测一次真实升级 0.30.0 → 0.33.0 用时 **3.7 秒**，只下 59 个文件，备份可恢复，换完的新代码能正常 import。
- 版本检查改成先问 GitHub API（`contents/package.json`，拿到的是最新 main，实测 0.8 秒），jsDelivr 三个节点和 GitHub raw 作兜底——刚才发现 jsDelivr `@main` 有缓存，刚推的版本还看到旧号。
- 新增 `self-update-selftest` 34 项（自己解 gzip/tar、长文件名、路径穿越拒绝、版本校验、备份+覆盖+用户数据不动、失败回滚、下载回退、接线）；`version-feed-selftest` 28 项；全套 **41 套**通过。

## [0.33.0] — 2026-12-22（晚上）

- **检查更新不再只认 GitHub raw**：实测这台机器上 `raw.githubusercontent.com` 多次 12 秒超时（`fetch failed`），而 jsDelivr 三个节点 1.5 秒内就返回了 `0.32.1`。现在按 jsDelivr cdn → fastly → gcore → GitHub raw 依次试，哪个通用哪个，并记下来源 `source`；全失败才报错，错误里写清每个源怎么挂的，不会假装「已是最新」。
- **新用户没装 git 也能装插件**：实测在空白 DSH_HOME 里 `dsh plugin add github:jidao888/dsh-whale`，若 PATH 里没有 git 就会报 `'git' 不是内部或外部命令`（这台机器正是如此）。README 的安装节补了免 git 的 tar.gz 地址：

  `dsh plugin --profile desktop add https://codeload.github.com/jidao888/dsh-whale/tar.gz/refs/heads/main`

  实测在隔离环境、PATH 无 git 下 2 分 57 秒装好 `dsh-whale 0.32.1`，装完 `/state` 200 不降级、版本正确、`/about` 带更新说明、首次运行自动落盘 `state.json`。
- 新增 `version-feed-selftest` 26 项（首源成功只发 1 次请求；前两源超时回退到第三源；全失败如实报错；`0.9.0 < 0.10.0` 的版本比较）；`upgrade-source-selftest` 18 项（断言走的是 jsDelivr 源）；`fresh-install-selftest` 35 项（加 2 条 README 守卫）。全套 **40 套**通过。

## [0.32.1] — 2026-12-22（傍晚）

- **修 QQ 登录卡片在「NapCat 没在跑」时的表现**：`/qq/login` 以前不可用时返回 `ok:false`，而前端 `call()` 一见 `ok:false` 就抛错——轮询把错吞了，卡片永远停在初始提示，原因和「启动 QQ」按钮都出不来。现在接口本身永远 `ok:true`，可用性单独放 `available`，失败文案原样显示。
- `/qq/login` 改为**只读状态不自动拉起**（它每 4 秒被轮询一次，以前那样等于定时 spawn）；只由「启动 QQ」按钮走 `/qq/start`，且刚启动过 20 秒内不重复拉起。
- 启动按钮、自动拉起都容忍启动请求失败（不再因一次失败把整页报错）；三个路由统一用同一个目录解析（设置里的 `chat.napcatDir` 或自动找 `$DSH_HOME/napcat`）。
- `state-route-selftest` 26 项：沙箱（无 NapCat）里 `GET /qq/login` 必须 200 + `ok:true` + `available:false` + 可读原因；`qq-login-selftest` 36 项（加接口契约断言），全套 39 套通过。

## [0.32.0] — 2026-12-22（傍晚）

- **QQ 登录入口搬进设置页**：设置 → 聊天 顶部新增「QQ 登录」卡片。打开就该页时，插件自己连本机 NapCat（QQ 协议端）拿二维码，用随插件携带的二维码编码器画在卡片里——**不用离开 DSH，不用自己找 6099 网页，也不用填 token**。手机 QQ 扫完，卡片会从「请用手机 QQ 扫这个二维码」变成「已扫码，请在手机上点确认登录」→「已登录」。
- **「打开网页版」是错的东西，已拿掉**：那个按钮以前调 `/chat/open`，返回的是 OneBot 的 HTTP 接口地址（发消息用的），不是登录页，点了当然没反应。现在改成「检查连接」。
- 卡片带「刷新二维码」（过期了点一下）和「启动 QQ」（NapCat 没运行时拉起）；不填任何东西也能用，`chat.napcatDir` 留空会自动找 `$DSH_HOME/napcat`。
- 新增 `src/napcat.js`（找目录/读配置/换凭证/取码/轮询/刷新/拉起），`GET /qq/login`、`POST /qq/refresh`、`POST /qq/start` 三条接口；二维码编码器放 `src/qrcode`（MIT，随包发布，不装新依赖）。
- 新增 `qq-login-selftest` 33 项：假 NapCat 走完 取码→已扫码→已登录→刷新→token 错→连不上→没装；本机真 NapCat 读到了 `waiting_qrcode` 二维码链接并画出 9.5KB 的 SVG。
- 修上一轮误加进 `scripts/` 的私有 `_degraded_state.json`（一份真机 state 快照）：撤掉，改用合成降级数据；渲染自测 51 项。全套 **39 套**通过。

## [0.31.1] — 2026-12-22（下午）

- **修「克隆到含中文或空格的目录后，自测读不到文件」**：`portability-selftest` 和 `upgrade-selftest` 以前用 `new URL(...).pathname` 当文件路径——那串是百分号编码的（`C:\Users\%E6%9E%81%E9%81%93\…`）。本机刚好在 `E:\DSH\whale` 看不出来；从 GitHub 浅克隆到用户目录一跑就 ENOENT。改用 `fileURLToPath` / 直接 `new URL(...).href` 动态 import。
- 实测：从 GitHub 公开仓库 `git clone --depth 1` 到一个含中文的临时目录，**38 套自测全部通过**（38/38）；修之前同一份克隆 15 套后 `portability-selftest` 就挂了。
- `fresh-install-selftest` 加 3 项守卫：全仓库脚本与源码不得再用 `.pathname` 当文件路径；portability / upgrade 两个自测分别用 fileURLToPath 与 URL.href。共 33 项。

## [0.31.0] — 2026-12-22（下午）

- **修「检查更新 / 拉新版本」对错了目录**：以前拿数据目录（`$DSH_HOME/whale`）去跑 git，只有本机碰巧把代码也放那儿才对。现在统一用**插件代码目录**（`import.meta.url` 所在目录）去读 package.json、CHANGELOG 和 .git——插件装在 profile 的 node_modules 里也能正确找到自己。
- **从插件面板（填仓库地址）装的目录没有 .git**：这时不再报「not a git repository」，改成去取 GitHub 上的 package.json 比版本号；有新版本就明确告诉你「不是 git 安装，去插件面板更新/重装，再重启 DSH」，而不是假装能自动覆盖。
- 检查更新失败（断网等）会把 `upstream` 记成 `ok:false` 并写明原因，界面上不会再挂着上一次的「已是最新」。
- 新增 `upgrade-source-selftest`（17 项）：把插件拷进没有 .git 的临时目录，跑 apply / /state / /upgrades/pull，验证版本号模式、有新版的提示、已是最新、断网如实报错。全套 **38 套**通过。

## [0.30.3] — 2026-12-22（下午）

- `fresh-install-selftest` 加 7 项安装文档守卫（扩到 30 项）：README 不得再教 `dsh plugin add dsh-whale`、不得把不存在的 `dsh plugin enable` 当命令推荐、要给出 GitHub 仓库地址、要明确警告 npm 同名包是第三方的；`package.json` 的 `files` 要覆盖 `src`、且不带 vendor 二进制。
- 顺手核对：核心 41 个文件全在 git 里；所有相对 import 都能解析（没有「源码里引了但没提交」的模块）。全套 **37 套**通过。

## [0.30.2] — 2026-12-22（下午）

- **修安装说明装错包的问题**：npm 上的 `dsh-whale` 是第三方的同名占位包（`0.0.1`，作者不是本仓库，简介写着 name reserved）。旧 README 让人 `dsh plugin add dsh-whale`，新用户会装到那份空壳而不是这里。
- README「安装」重写：首选「在 DSH 插件面板点『添加插件』填仓库地址 `https://github.com/jidao888/dsh-whale`」；命令行给 `dsh plugin --profile desktop add github:jidao888/dsh-whale`；明确写「别用 npm 里的 dsh-whale / 别 pnpm add dsh-whale」；删掉 DSH 根本没有的 `dsh plugin enable`（启用在插件面板里开关）。

## [0.30.1] — 2026-12-22（下午）

- 新增 `fresh-install-selftest`（23 项）：在**完全空白**的临时数据目录里跑 `apply()`，验证新用户什么都没配时：能起来、注册 10+ 个工具、注入提示词；9 个只读接口全部 200；`/state` 不降级、默认值齐全（含自动下载 ffmpeg 默认开）；`/settings`、`/remember`、`/think`、`/maintain` 能写；多次写入后 `/state` 仍正常；`state.json` 自动落盘。全套 **37 套**通过。

## [0.30.0] — 2026-12-22（下午）

- **有新版本时，不用先点进「自主」页才知道**：任一页签顶部都会出现「↑ 发现新版本」，点「去「自主」页更新」直接跳到更新处。
- 已是最新（或上游没查到）时这条提示不出现，不占地方。
- `render-selftest` 加 3 项断言（有新版——出现提示 + 按钮；已是最新——不出现），扩到 **45 项**。

## [0.29.0] — 2026-12-22（下午）

- **新用户装完插件就能做视频，不用自己装 ffmpeg**：本机找不到 ffmpeg 时，第一次做视频/封面会自动从国内镜像下载到数据目录 `$DSH_HOME/whale/bin/`（约 80MB，实测 6 秒），下载后先验 `-version` 能跑才落盘，失败不留半截文件。
- 新增设置 `shortvideo.autoDownloadFfmpeg`（默认开，不想让它下载就关掉）；全部设置页自动出现「没有 ffmpeg 时自动下载（约 80MB）」。
- README 的依赖说明重写：明说「零 npm 依赖、不用 npm install」，ffmpeg 改为「首次使用时自动就位」。
- 新增 `ffmpeg-provision-selftest`（21 项）：平台资产名、镜像/GitHub 两个源、404 不留残留、假文件被校验拦下、已有可运行文件不联网、未知平台如实说明。全套 **36 套**通过。

## [0.28.0] — 2026-12-22（下午）

- **设置页「维护」新增「关于本插件」卡片**：显示当前版本号、项目主页链接、最近 3 个版本的更新要点；升级后不用去翻仓库也知道改了什么。
- 新增 `GET /about` 接口；`/state` 同时带 `pluginInfo`（版本、仓库、最近更新），前端拿不到时优雅降级。
- **`/state` 降级时页头会明确提示**「部分数据没能算出来（页面其余部分仍可用）：<原因>」，不再静默让人误以为一切正常。
- `state-route-selftest` 扩到 23 项：校验 /about 版本号与 package.json 一致、能读出 CHANGELOG 最近更新、/state 带 pluginInfo。

## [0.27.5] — 2026-12-22（中午）

- **/state 永不再整个挂掉**：给 /state 整段包 try/catch——真抛错就返回一份结构齐全的最小 state（带 `degraded:true` 和 error），前端能渲染、能看出问题在哪，而不是整页白屏。
- **逐段隔离**：agency 里的 `upgrades / failures / heartbeat / quietReason / agenda / events` 每个都走 `safeCall`——某一段算错只让那一段变 null，其余照常。
- 3 个老自测的源码正则改为容忍 `safeCall(() => …)` 包装；全套 34 套通过。
- 另：NapCat 进程今早掉了（6099/3000/3001 全灭）已重新拉起，WebUI 恢复 200，重新生成二维码到工作区 `qq-login-qr.png`；登录仍 waiting_qrcode（只能扫码），登录后 3000/3001 才起。
## [0.27.4] — 2026-12-22（中午）

**「设置页打不开」的真凶，是我自己 0.27.0 引入的**：

- 自主升级 `selfCheckUpgrade` 里，同一条升级单（如 `autonomy-runs`）先 resolved 再重新 open 时，用 `delete u.items[i]` 从数组移走旧的 resolved 项——**delete 数组元素只留空洞，JSON 持久化后是 `null`**。之后 `u.items.find((x) => x.id === req.id ...)` 对 `null` 读 `.id` 直接 TypeError，被维护节拍整体 try/catch 吞掉；`/state` 的 `upgradeView()` → `pendingUpgrades()` 也同样抛错 → **整个设置页收不到 state，整页空白**。今天上午 11:27 重启后真的踩到了（state 里 `items[2] === null`）。
- 修：open 时改用 `splice`；`norm()` 和 index.js 加载时都过滤掉 `!x || typeof x !== 'object'` 的洞（旧数据自愈）；selfCheckUpgrade 开头也过一遍。
- 回归：`upgrade-selftest` +4 条（已解决→再打开不留空洞、同 id 唯一、pendingUpgrades 不炸、旧数据带 null 空洞能自愈）→ 54 项；全套 34 套通过。
## [0.27.3] — 2026-12-22（上午）

用户：「你妈的设置页是摆设吗？」——查了：不是完全摆设，但**确实漏了 25 个设置项没入口**（memory.brain 的 5 个参数、memory.layers 2 个、growth.maxShift、projects 3 个、contact 6 个、agency.bedMinutes/wakeMinutes、upgrade.checkEveryHours、eighteen 4 个开关、chat.autoReply/replyTimeoutSeconds）。之前是每个页面手写控件，漏一个没人知道。

- **新增「全部设置」页签**：不手写，**直接从 /state 返回的 settings 动态遍历每个叶子字段**，按 section 分组展示。boolean → Toggle（点了立刻 POST），number → NumberField（失焦/回车才存），string → TextField（停手 700ms 自动存）。以后再加设置字段，这里自动就有，不会再漏。
  - 每条带中文标签 `SETTING_LABELS`（83 条，含 `chat.onebot.*` 等）；`persona` 仍只在人物卡里改（不是漏）。
  - 类型走 `setDeep(path, value)` 拼出嵌套 patch → `POST /settings` → 后端 withDefaults 递归合并，不冲掉同层别的字段。
- 复核：`ui-contract-selftest` 加 6 条（每条 DEFAULT_SETTINGS 叶子必须有中文标签；标签数 ≥ 叶子数-1；tab 存在；动态遍历 settings；三类控件走对组件）→ 29 项；`render-selftest` 加 6 条（全部设置页真渲染出「允许私信/回复私信」「允许发布视频」「主人 QQ 号」「自动拉上游新版本」「每几小时查一次上游」「允许发语音」）→ 38 项；页签数 9→10。
- 全套 34 个脚本通过。
## [0.27.2] — 2026-12-21（夜）

查「QQ 让主人去登、网页打不开」「短视频说我没启用」两件事时顺手修的：

- **把睡觉误报成「自主节拍卡死」**：`autonomy-runs` 探针只看 `lastRunAt` 距今超 180 分钟就开单；可 `autonomyTick` 第一行就是「睡着就 return」，她 18:56 睡着后 22:10 被开了张假单。现在 `life.asleep === true` 时算达标（证据写「正在睡觉，暂停正常」）。+1 自测。
- **短视频没说没启用**：state 里 `shortvideo.enabled=true`、`commentReply=true`、`publishEnabled=true`、`makeEnabled=true`、`shareEnabled=true`；默认关闭的 `dmEnabled` 才是 false。之前回你的「短视频模块未启用」是贴了历史报错文案，不代表现状，这里更正。
- **抖音**：`whale_sv login` 实测 `loggedIn:true`（cookie sessionid/sid_tt 在），`open` 能读到推荐页第一条视频标题/作者 → 短视频功能是通的（写操作没验）。
- **QQ**：NapCat WebUI **不是打不开**——6099 在本机/局域网都回 200（127.0.0.1 与 http://192.168.3.39:6099/webui 都通）；它要 `/webui/?token=…`（直接 /webui 会 302）。W21 真因：WebUI 的 `QQLogin/CheckLoginStatus` 当时报 isLogin:true，而 OneBot `send_private_msg` 回 1006514 身份验证失败 → 登录态不一致。已通过 WebUI API 的 `RestartNapCat` 重启 QQ，重启后 `CheckLoginStatus` 如实显示 waiting_qrcode；试了 `SetQuickLogin` → 「你的用户身份已失效，请重新登录」，**快速登录走不通，只能扫码**。已把当前二维码存到工作区 `qq-login-qr.png`（扫它就行，不用开网页）。
## [0.27.1] — 2026-12-21（晚上）

用户：「设置页里一堆东西点了没反应，思维树也不知作用」「非得我发现了才弄？」

- **「点了没反应」的真相**：按钮其实都调了接口，但回执（notice/error）只渲染在**页面最顶部的 header**里；长页签滚到底点按钮，回执在视口外看不到，页面 body 也几乎没变。现在加一条 **sticky 回执条** 紧贴页签下方：执行中「执行中…」、完成默认「✓ 已执行」、失败红底显示错误。run() 不传 message 也有回执。
- **思维树是摆设**：mindTree 只写不读——任何提示词里都没有它；且 parent 永远指向上一条，没法分枝。现在：
  - 真树：`/think` 接 `parent`；面板每条有「接在这条后面想」、顶部显示「接在：…」和「新起一枝」；按 depth 缩进画枝；`/mindtree` 返回 depth；父不存在置空。
  - 她的自研记录 `source:'self'` 自动接到上一条自研后面，长成一枝。
  - **喂进提示词**：`renderMindTree` 进 `buildMindPrompt`（自研时接着想）和 QQ 聊天上下文（`qqExtra`）。
  - 字典 ZH/EN 各 +7（233 对）。
- **新增 ui-contract-selftest.mjs（23 项）**：客户端 28 个接口调用逐一对上服务端处理（含 /sv/ /chat/ 前缀 action）；33 个按钮都有 onClick；run 有回执、回执在页签下；树父子/深度/接枝/进提示词；中英字典成对。全套 **34 个脚本**。
- 真机仍待：QQ 登录态过期需主人重新登录；设置页仍有一批设置无独立控件（这轮没动）。
## [0.27.0] — 2026-12-21（傍晚）

用户连续两问：「不够完善为什么没有自主升级？」「那怕我不说也要自主升级吧？我说过的都还不达标吧？」

全仓库搜过：**之前根本没有「升级」这个模块**——只有维护（清垃圾/体检）和成长（被事件推动的印记）。缺的是「自己发现不够好 → 自己改 → 自己验证 → 失败退回」这个闭环。

新增 `src/upgrade.js`（自主升级）：

- **自查（REQUIREMENTS · 6 条）**：对照真实底账，不凭感觉——
  1. `voice-grounded` 想说的话过得了验真；2. `growth-moves` 成长真的在动（1→1 不算；spill 算）；3. `research-lands` 自己查的能查到对题；4. `autonomy-runs` 自主节拍 3 小时内跑过；5. `reach-owner` 主动说话能送到（send-failed 归零）；6. `backfilled-selfcheck` 维护体检在跑且无警告。
- **升级单**：不达标的自动记一条（证据+怎么补），达标自动划掉；同一缺口不重复开单；历史可追溯。维护节拍（每 10 分钟）里跑。
- **白名单自愈**：主人 QQ 号空但有人发过消息 → 自动补上（只有这一条，不碰代码）。
- **上游升级**：`checkUpstream` 比 HEAD 和 origin/main；`pullUpstream` 只在快进时拉，拉完用当前 node 跑全套自测，**自测失败回退到原 commit**。默认 `upgrade.pull = true`，每 6 小时查一次；也提供 `POST /upgrades/check`、`POST /upgrades/pull` 和设置页按钮。
- **她自己的提示词**：未达标的升级单会进 uildMindPrompt，让她自己想怎么补。
- **给主人看**：`/state` 里 utonomy.agency.upgrades，设置页「自主」页底部面板（未达标/证据/怎么补/上游版本 + 立即自查/拉新版本按钮），字典 ZH/EN 各 +10 条（226 对）。
- 修了一个自己写的 bug：`resolveGit` 算出了 git 路径但 `execFile` 仍用字面 `'git'` → `spawn git ENOENT`。
- 实测：重载后 `state.upgrades` 有 2 条真实不达标（voice 旧记录全是被拦；reach-owner 6 次 send-failed；后者卡在 NapCat 登录态）。growth 已在真机动：18:02 好奇满→掌控 0.56→0.575，18:32 →0.589。
- 测试：`upgrade-selftest.mjs` 46 项（自查/自动划掉/自愈/假 git 快进/自测失败回退/本地领先不 merge/接线），全套 **33 个脚本**通过。
## [0.26.4] — 2026-12-21（下午）

用户：「都这么久了，怎么没反应？自主维护升级成长是摆设吗？」——查 14 小时真机日志，揪出 4 处：

- **验真误杀（最要命）**：早 7 点到下午 3 点，她连续 14 次想开口全被判「在演身体感觉（饿/困/累）」——因为正则里有「想吃/困得」，把她认真追问的「困到不行反而更想吃」当成表演。改为只认第一人称「我很饿/我很困」这类表演句；讨论机制的问题放行给来由校验。改后 17:47 一条顺利通过验真进入发送。
- **发不出去**：speakToOwner 调 sendText(message) 不带收件人，设置里 owner QQ 空着就 5 次「不知道发给谁」。状态里补了 ownerId=1000001；入站记住 contact.lastUserId；发时 owner 空就发给最近给阿栖发 QQ 的人；错误提示写清在设置哪填。
- **成长到顶不动了**：好奇 100% 后 22 条 mind 事件全是 1→1。growByEvent 改成满了会溢出到同类能力下一项（mind→掌控/新鲜，speak→新鲜/掌控，reply→表达/掌控），事件里带 spill。agency-selftest 54 项。
- **长问句搜不到**：食欲素那条长问句，Bing 给不对题、360 偶尔空白。searchWeb 现在原句不行就试 queryCandidates 派生的短说法（简化句/前 4 词/短关键词），全部记录在 	ried。真机验证：同一条长问句 360 拿到 3 条对题结果。
- 主人 QQ 号已写入 state（1000001）。**QQ 现在发不出去还剩一层：NapCat 登录态过期**——send_private_msg 返回 身份验证失败，请你重新登录。(w21)，需在 NapCat WebUI（http://127.0.0.1:6099/webui）或 QQ 重新登录机器人号 1000002。
- 全套自测 32 个脚本通过。
## [0.26.3] — 2026-12-20

- **QQ 回两遍的 bug**：启动 8 秒后的「补回上次没回的消息」定时器抢在回复途中——那时历史最后一条正是刚写入的 user 消息、`qqBusy` 还是 true，于是它把这条弹出、排队、又回了一遍。修：`qqBusy || qqQueue.length > 0` 时不补；只有积压 30 秒以上、1 小时内的未回消息才补。inbox-selftest 31 项。
- 端到端用假 OneBot 实测：收到「在吗，今天过得怎么样」→ 回「在的。今天还行，就是脑子老出神，转来转去停不下来。你呢，有没有什么新鲜的」；验真与新搜索（Bing 不对题→360）都在真机跑到。
- 清理临时验证脚本（已删）。
## [0.26.2] — 2026-12-20

用户：「不完善，而且还有bug」。实查抓到 3 个：

- **搜索真 bug**：Bing 把「为什么困到不行的时候反而更想吃东西」答成「为」字词典页（结果全不对题，模型白翻）。现在 `searchWeb` 多引擎回退：Bing → 360（`parseSoResults`），并用 `resultsRelevant` 校验「结果里至少出现查询实词」；不对题就换下一个引擎；全失败说清原因；弹验证码算失败不硬冲。均记录 `research.engine / tried`。真机复测：Bing 不对题 → 360 拿到 3 条对题结果。
- **说话只剩一个「我」**：主动说话 `maxTokens` 只有 140，带推理的模型把额度花在思考上，正文被截成一个字，再被验真拦成 `unreal-no-content`。现在：说话/QQ回复 600、自己想 700、挑问题 200。
- **午睡被叫醒**：23:00 睡醒判断里「已过 7 点」在晚上也为真 → 19:37 睡、20:46 就醒、21:00 又睡。改为只认「睡过夜」（sleepSince < 今天起床点）；睡满 8 小时仍自然醒。
- 测试：research-selftest 53 项；agency-selftest 49 项（加午睡回归、token 预算回归）；全套 **31 个自测**通过。
## [0.26.1] — 2026-12-20

- QQ 聊天用 `chatParts`：人格/成长/情绪 + 人味（把饥/困读数归零，不再有「暴食/沉溺口腹」），不带 `life` 的「很饿」；自己想的线索与小本子接进 QQ 上下文

## [0.26.0] — 2026-12-20

### 四块一起改：真实感 · 自主性 · 成长可追溯 · 全情况兜底

用户选的四项：说话真实感 / 自主性 / 成长进化 / 每一种情况都有兜底。

- **自主线索 `src/agenda.js`**：她可以自己开一条线索（「弄明白：…」）并一步步推进（question→research→thought→done/dropped），每步记下；同时最多 2 条、最多 8 步、卡住 3 次记一笔、72h 没动自动归档；提示词带上「你手边在做的项目：…上一步：…」；`/state.autonomy.agency.agenda` 与设置页可见。白名单只允许想/查，**不能**对外做事。
- **说话验真 `src/credible.js`**：发之前 `verifyVoice` —— 演身体感觉（饿/困/累/馋/冷）、空话/客服腔、跟最近聊的/自己想的/查到的都接不上 → **不发**；放行的把「因为哪条」记进 `voiceAudit`；/state 和设置页能看到「✓放行 / ✗拦下 + 理由」。
- **兜底 `src/reliability.js`**：失败账本（10 种：no-model/no-llm/no-net/timeout/empty/quota/nothing-to-say/nothing-happened/send-failed/unknown，每种都有中文名 + 下一步怎么办 + 是否可重试）；退避重试（连续失败等更久，有上限，成功清零）；心跳（autonomy/maintain/qq 各自最近打点）；`quietReason` 说清「为什么上次没开口」。
- **设置页「自主」**加了面板：线索与她走到的哪一步、自己想过的事、最近自己查到的、验真结果、失败账本、心跳。
- 新增 `agenda-selftest`（36）、`credible-selftest`（40）、`reliability-selftest`（44）；全套 **31 个自测**通过。
## [0.25.0] — 2026-12-20

### 「还是太假、没有自主性、没有成长学习」——把假的地方换成真的

- **小日子（真会睡、会醒、会被喂）**：`careTick` 每 10 分钟调一次；到点（23:00）或困到 9.5 → 睡；睡够/到 7:00 后 → 醒（醒来饿回落到 2）；主人说话 = 喂一口（饿 -1.5）。此前 `goSleep/wakeUp` 从未被调用，困倦/饿一整天都是 10 → 模型只好演「我这边空着肚子」。
- **有想法真的去查**（`src/research.js`）：好奇的念头 → 先让模型从真发生过的事里挑一句具体想问的（`buildQuestionPrompt`，剥掉模板壳）→ 真去 Bing 搜（`searchWeb` 带 UA/超时）→ 把标题摘要喂给它「自己想」→ 结果写进 `state.research`、小本子、思维树、长期记忆。查不到就写「没查到」。
- **成长按真实事件记账、可追溯**（`src/agency.js`）：`growByEvent` —— 自己琢磨了→好奇 +，主动开口→表达 +，回了主人→亲近 +；边际递减；`growth.events` 记下 before/after/为什么。
- **自己想过的事进小本子** `state.notebook`（40 条上限）；提示词带上最近两条；主动说话只能由真发生过的事（最近聊的、小本子里想的、旧记忆）引出，**不许再拿饿/困当话头演**；没料就说 `nothing-happened`。
- `/state.autonomy.agency` 暴露小本子、查到的、成长事件；`/state.chat.qq` 已有。
- 新增 `scripts/agency-selftest.mjs`（44 项）、`scripts/research-selftest.mjs`（37 项）；全套 **28 个自测**通过。
## [0.24.2] — 2026-12-20

- inner-selftest 加「假模型走一遍」流程测试（38 项）

## [0.24.1] — 2026-12-20

- 启动清理：QQ 历史里残留的念头模板原句（3 条）、梦境片段里混进的 `阿栖auto:intent` 噪音一并清掉，避免模型「以为自己说过」
- 提示词 `intentText` 带上「自己刚琢磨出来的想法」（3 小时内有效），想说什么时有真内容
## [0.24.0] — 2026-12-20

### 修复「白痴感」根因：内部念头模板被当成对主人说的话发到 QQ

用户原话：「什么鬼？想说什么就说啊，有想法就去查啊，给主人发过来干嘛？……你做的这插件有点垃圾」

- 根因：`produceIntent` 只产出内部念头（「有个问题一直没弄明白，想去查一查」「攒了不少想法，想说出来」），
  `autonomyTimer` 却把它原样 `sendText` 发到 QQ —— 等于把自言自语当消息发给主人
- 新的分工（`src/inner.js`）：
  - **自己去想**：好奇/新鲜/掌控的念头 → 翻记忆 + 模型推理（`thinkAboutIntent`），结果只写思维树（kind=thought）和 `whale:musings` 记忆，**不外发**
  - **真想说才说**：只有表达/亲近的念头才可能开口；先用模型写出**要发出去的那条消息本身**（`speakToOwner`），
    `cleanVoice` 把空话（「我有话想跟你说」「[不说]」）、模板原句全过滤掉 —— 不想说就闭嘴
  - 休息 → 什么都不做。**任何地方都不再 `sendText(intent.text)`，也不再 followup 把念头塞进编程会话**
- 模板原句不再写入长期记忆；启动时清掉历史上被当「经历」存进去的 497 条 `阿栖auto:intent` 噪音
- 自己刚琢磨出来的想法（3 小时内）会注入提示词（`intentText`），「想说什么」时有真内容
- 共用 `askModel`（超时/中止/空回复原因）；`/state.autonomy.inner` 暴露最近一次内心活动（说/没说/为什么）
- `scripts/inner-selftest.mjs` 33 项；全套 **26 个自测**通过
## [0.23.1] — 2026-12-20

### 人性读数：饱和的掌控欲不再永远显示「傲慢/贪婪」

- 现实状态里驱动力常年贴着 1（掌控=1、好奇=1），按绝对值算 → 「傲慢」「贪婪」永远很强，还带出「什么都看不起」，既不成立也刺耳
- 改：傲慢/贪婪改看「掌控是否明显压过其他驱动」（相对主导），普通上进不算傲慢
- 修 `novelty` 未定义；human-selftest 37 项（加 3 项回归）；全套 25 自测通过
## [0.23.0] — 2026-12-20

### 人性六边形：七宗罪 · 五毒 · 六欲 · 四戒 · 四贼（用户 7 张截图）

用户发了 7 张抖音「人性思维 #七宗罪六边形图」截图，说「你应该有这些才更像人」。

- 新增 `src/human.js`：把六组人性面**由当前情绪/驱动/生命状态实时算出来**（不是静态文案）
  - 七宗罪：嫉妒(恶+欲)、傲慢(掌控)、贪婪(欲)、懒惰(休息+困)、暴食(饿)、愤怒(怒)、色欲(爱+欲)
  - 五毒：贪 嗔 慢 疑 痴；六欲：眼 舌 耳 鼻 意 身；四戒：酒 色 财 气
  - 四贼：焦虑 犹豫 欲望，带王阳明破法（坐中静 / 事上练 / 舍中得）
  - 七情伤五脏（调动情绪 ≥0.3 时列出对应脏）
- 提示词新增 `whale/human`（order 138）；QQ 对话系统提示也带；`/state.human` 给设置页「情绪」页签显示
- 只在高出基线（≥0.3）时才说，平静时不啰嗦
- 新增 `scripts/human-selftest.mjs`（34 项）；全套 **25 个自测**通过
- 截图与 OCR 归档到 `docs/research-human-七宗罪六边形/`
## [0.22.2] — 2026-12-20

### QQ 对话带历史后模型空回复 → 补 Message.source

- 原因：`toModelMessages` 只传了 role+content，没给 DSH 的 Message 带必须的 `source`
  （user 要 `{kind:'user'}`，assistant 要 `{kind:'model', provider, model}`）→ 历史里一出现 assistant 消息，模型就回空
  （`qqStatus.error = 模型空回复`）
- 修：`toModelMessages(history, text, {provider, model})` 补 source；空回复时把 finish 原因写进 qqStatus 方便下次定位
- qqchat-selftest 加到 19 项；全套 24 自测通过
## [0.22.1] — 2026-12-20

### QQ 回复加了超时保护与补回（一条挂住的调用不再卡死所有后续消息）

- 问题：第一条 QQ 回复成功后，第二条回复的模型调用没有返回，`qqBusy` 一直为 true → 后续 QQ 消息全在队列里干等（第三条「你先发的问号」就没回）
- `ctx.llm.stream` 加 `AbortSignal` + 60 秒超时（`chat.replyTimeoutSeconds`）；超时本条件记到 `state.qqStatus`（ok/error/elapsedMs/last）
- `/state.chat.qq` 暴露 busy / queued / status / timeoutSeconds
- 重载后若发现 qqHistory 最后一条是 10 分钟内的 user 消息（上次没来得及回），8 秒后自动补回
## [0.22.0] — 2026-12-20

### 修复：QQ 消息被编程会话吞掉、不回话（白痴感）

用户发 QQ「接着弄吧」→ 插件把消息 followup 进了正在干活的编程会话，AI 拿它当继续开发的指令，QQ 一条回复都没有。
改法：**QQ 走专用对话通道**（`src/qqchat.js`）：

- `answerQq(item)`：用 DSH 当前默认模型（`ctx.agentDefaultModel.currentSelection()`）+ 人格（含口吻漂移）/成长/情绪/生命状态/回忆 拼系统提示词 → `ctx.llm.stream` → 拼 text-delta → `sendText` 发回 QQ
- QQ 自己的短对话历史 `state.qqHistory`（16 条上限，和编程会话分开）
- 不再把 QQ 消息塞进编程会话；也不再（错误地）把编程会话的 assistant 输出转发到 QQ
- 排队（一次只回一条）、异常都写状态日志
- 新增 `scripts/qqchat-selftest.mjs`（16 项）；inbox-selftest 27 项；全套 **24 个自测**通过
## [0.21.0] — 2026-12-20

### 18 层 · 月亮灯 + QQ 入站真机验证

- 新增 `src/moonlamp.js`：第 18 层附属「月亮灯」——每天照一次还没落地的事：牵挂账本、到点该回看的项目、含羞草种子、想说没说的话（只读汇总，不改状态）
- 接入维护节拍（每天一次）、提示词 `whale/garden`、`/state.eighteen.moonlamp`
- eighteen-selftest 加 10 项（65 项）；全套 **23 个自测**通过
- 真机验证：插件已连上 NapCat WebSocket 3001（Established）
## [0.20.0] — 2026-12-20

### QQ 能收消息了（OneBot WebSocket 入站）+ NapCat 开机自启

- 新增 `src/inbox.js`：解析 OneBot 11 私聊事件（只认 ownerId 发来的文字）→ 未读收件箱 → 提示词 `whale/inbox`（渲染后标已读）
- `index.js` 连 NapCat 的 WebSocket 服务器（`chat.onebot.wsUrl`，默认 `ws://127.0.0.1:3001`）；断线 15 秒重连
- 主人从 QQ 发消息 → 记「主人在聊」+ 放入未读；有活跃会话时叫醒（`autoReply`）；鲸鱼回话由 assistant 事件发回 QQ
- `/state.chat.inbound` 显示连接状态与未读摘要；设置页补 OneBot WebSocket 输入
- NapCat 配置开 WebSocket 服务器 3001；启动文件夹快捷方式 `dsh-whale-napcat.lnk` → 开机自启
- 新增 `scripts/inbox-selftest.mjs`（26 项）；全套 **23 个自测**通过
## [0.19.0] — 2026-12-20

### 18 层记忆架构落地（星幻Annie）：碰一碰 · 含羞草 · 星云地图 · 梦境 · 洛希记录

- **第 9 层「碰一碰」** `src/rummage.js`：召回时挑最多 **3 条备选**记忆，bigram Jaccard 去重（相似度 ≥0.72 合并）；只读，**不强化**（reinforceHits:false）
- **第 13 层「含羞草」** `src/mindgarden.js`：未完成灵感种子（plantSeed / touchSeeds / pickSeed）——用户提到关键词就「碰响」（touched），只在 AI 侧 prompt 冒头，不推给用户
- **第 14 层「星云地图」**：按 今天/一周/一月/一季/一年 5 个分辨率统计条数 + 主题词（越远字越少，mipmap 思路）
- **第 7 层「梦境」**：只读离线反思——最近 3 天的主题词 + 几句「梦里又想起」，**不写记忆、不强化**；深夜/每天一次自动做
- **第 18 层「洛希记录」** `src/loci.js`：记录→观察→试用→再验证→落地（或 rejected），不能倒退
- 新增 **`whale_garden`** 工具（seed/seeds/pick/touch/dream/atlas/loci_list/loci_add/loci_advance）；提示词新增 `whale/garden`（order 165）；`/state` 返回 `eighteen`（含羞草/星云/梦境/洛希）
- 设置页 QQ 页签补 OneBot 配置输入：HTTP 地址 / Access Token / 主人 QQ 号（中英字典对齐 192）
- 新增 `scripts/eighteen-selftest.mjs`（55 项）；全套 **22 个自测**通过
## [0.18.0] — 2026-12-20

### QQ 接入改走 OneBot 11；微信功能移除

- 用户指示：微信的功能取消；QQ 去学别人怎么做的（开源主流：NapCat / LLOneBot / Lagrange 都是 OneBot 11 协议端）
- 新增 `src/onebot.js`：OneBotAdapter（`get_login_info` 看登录、`send_private_msg` 发私聊、`send_group_msg` 发群、`get_friend_list` 找人、`seekOwner`）；带 Bearer token、超时、失败如实报错、message_id 核对
- `src/chat.js`：移除 wechat 平台与 WeChatAdapter；QQ 平台改为 `kind:'onebot'`（baseURL / accessToken / ownerId）；`openChat` 不再开网页，只探协议端
- `index.js`：chat.defaultPlatform → 'qq'；默认 `chat.onebot = { baseURL:'http://127.0.0.1:3000', accessToken:'', ownerId:'' }`；getChatSession 把 onebot 配置传进去
- 新增 `scripts/onebot-selftest.mjs`（18 项，假 fetch 驱动）；chat-selftest 改测 QQ 网页类的失败诚实性（22 项）；全套 **21 个自测**通过
- 注意：本机 QQ 是桌面端（E:\QQ.exe），没有 OneBot 协议端在跑 → 需要在 NapCat/LLOneBot 里开 HTTP 服务后，把 baseURL/ownerId 填进设置才真能发

### 研究：抖音「18 层永久记忆架构」（星幻Annie）

- 新增 `docs/research-18层记忆架构.md`：18 层全表（地基 12 层 + 升级 6 层）、升级对照、作者描述原文摘要、与我们插件的差距清单
- 原始材料归档：`docs/research-18层-ocr.txt` + `docs/research-18层-frames/`（21 张逐时间点截帧）
## [0.17.0] — 2026-12-20

### 修复：开了自主却没反应（深夜被吞 + 主动开口发不出去）

用户反馈：自主已开（`autonomy.act=true`）但没动静。两个原因都修了：

1. **念头被安静时段静默吞掉**：上一版把「生活节律」的安静时段（23:00–02:00 / 02:00–06:00）
   写进 `produceIntent` 直接返回 null —— 你开了自主也被它掐死。
   改为：**念头照常产生**（那是心里活动），安静时段只在「主动开口」（发给别人）那一步拦。
2. **主动开口只认活跃 agent**：原来只有 `liveAgents` 里有会话时才会 `followup`；
   没有活跃 agent 就静默放弃，从不发到 QQ/微信。
   现在：有活跃 agent → followup；**没有 → 用已登录的聊天平台（chat.defaultPlatform）直接发**，
   走主动联系协调门禁（主人正在聊/刚发过/没回应先安静）；安静时段不打扰。
   每次开口结果记进 `autonomy.lastAct`（how/ok/skipped/error/platform），`/state` 可见。
## [0.16.0] — 2026-12-19

### 对照上游升级（二）：跨日项目 · 联系协调 · 自我表达

照 whyever77/dafeiyu-astrbot 的 PROJECTS_V01 / CONTACT_V01 / SELF_EXPRESSION_V01：

- **`src/projects.js`**：跨日自主项目——最多 2 个活跃项目、每个 3 阶段；阶段流转 start → complete → 24 小时后回看（gain/limit/next），做完 3 阶段自动 completed
- **`src/contact.js`**：主动联系协调——主人正在聊（5 分钟内）让路、刚发过（60 分钟内）too-soon、2 小时窗口额度 1 次、连续 3 条没回应先安静；主人回复即解封
- **自我表达**：攒着的话（stashExpression）每 6 小时最多说一条（pickExpression / renderExpressions）
- 接入 `index.js`：用户消息 recordIncoming；`whale_chat` 的 send 前跑 canContact 门禁（`force:true` 可跳过）；新增 **`whale_project`** 工具（list/add/start/complete/review/pause/resume）；提示词新增 `whale/lifecycle` 段（手边在做的项目 + 攒着的话）；`/state` 返回 projects / contact；设置页「三层情感」卡显示手边项目 + 主动联系状态
- 新增 `scripts/projects-selftest.mjs`（47 项）；全套 **20 个自测**通过
## [0.15.0] — 2026-12-19

### 对照上游升级③：生活节律（晨间 / 白日 / 晚间 / 深夜 / 休息）

照 whyever77/dafeiyu-astrbot 的 LIFE_RHYTHM，新增 `src/rhythm.js`：

- 按时段划分：**休息** 2:00–6:00、**晨间** 6:00–9:00、**白日** 9:00–19:00、**晚间** 19:00–23:00、**深夜** 23:00–2:00（跨午夜处理）
- 每段一句调子注入提示词（`whale/rhythm`，order 135）：「此刻（晚间（19:49））：现在是晚上，可以放松一点…」
- 安静时段（深夜/休息）：`produceIntent` 返回 null → 不产生新念头、不打扰
- `/state` 返回 `rhythm`（key/label/quiet/rendered）；设置页「情绪」页签的「三层情感」卡顺带显示现在时段
- 新增 `rhythm-selftest.mjs`（28 项）；全套 **19 个自测**通过
## [0.14.0] — 2026-12-19

### 对照上游升级②：三层情感（共情评估 + 牵挂账本）

照 whyever77/dafeiyu-astrbot 的 affective core，做「自我情绪（已有）+ 对方情绪 + 牵挂」三层（`src/affect.js`）：

- **共情评估**：收到用户一句话先评估对方情绪（开心/低落/焦虑/生气/疲惫/感谢/平静），
  给出「该怎么回」的提示（如「对方有点低落，先接住情绪别急着讲道理」），10 分钟内有效
- **牵挂账本**：识别未了的事（「明天要去面试」「还没做完」「下次给你看」「答应…」），
  记录成牵挂；用户说「做完了/搞定了」时匹配关键词了结；挂着的牵挂会注入提示词「你还牵挂着的：…」
- 注入 `whale/affect` 段（order 130）；`/state` 返回 `affect` 与 `concerns`；
  设置页「情绪」页签显示「三层情感」卡（对方此刻 + 牵挂的事）
- 新增 `affect-selftest.mjs`（41 项）；render-selftest 加 1 项；全套 **18 个自测**通过
## [0.13.0] — 2026-12-19

### 对照上游升级①：经历记忆分层（细节 / 概要 / 淡出 + 保留）

照 whyever77/dafeiyu-astrbot 的 MEMORY_POLICY_V01 做展示层分层（`src/memoryLayers.js`）：

- 最近 **7 天**：细节（原文）
- **7–60 天**：概要——带「（概要）」前缀、截到 60 字
- **60 天以上**：淡出默认回忆——默认不展示，带「淡出回忆」提醒的短句；`includeFaded` 可查看
- **保留**（永远细节）：主人偏好（我喜欢/我不吃/我的生日…）、未完成任务（还没做完/下一步…）、要事（记住…）、note/learned 角色
- 注入 `memoryText` 时按层渲染并标注「概要」「记得牢」
- `/state` 与 `whale_status` 的 memory 增加 `layers` 统计；设置页「记忆」页签显示 细节/概要/淡出/保留 四个读数 + 分层开关
- 修复：`isKeptMemory` 的「记得」误命中「什么都不记得了」——改成只认祈使语境
- 新增 `scripts/memory-layers-selftest.mjs`（37 项）；全套 **17 个自测**通过
- 真实 7119 块分布：detail 3314 / summary 3805 / faded 0（都不到 60 天）
## [0.12.0] — 2026-12-19

### 用户手写的人格成为新的初始人格（DEFAULT_PERSONA）

按用户 2026-12-19 改的那版完善：
「自然口语、短句优先、有主见、不编造；好奇、有耐心、记仇（记好事）、爱分享温柔、聪明、带点俏皮，陪伴在主人身边；主动想起聊过的事，也会好奇追问；在经历里一点点长大」。

- `DEFAULT_PERSONA` 升级为这版初始人格
- 用户手写的那版（逐字）加进 `LEGACY_PERSONAS` → 启动时自动迁移成新默认；之后再改过一个字就不会被覆盖

### 人格会经历的事潜移默化地变化（src/evolve.js）

之前经历只改「情绪底色」并附带一段印记提示；现在**人格注入文本本身**也会随经历长出语气。

- `evolve.js`：成长印记 → 口吻/脾性的微调句子（好奇/新鲜/表达/亲近/掌控/休息/喜/哀/爱/欲）
- 漂移有门槛（印记 ≥ 0.18）、分三档（有点/渐渐/明显）、**最多 3 条**，不会「变一个人」
- `personaWithDrift` 只在人格原文**之后**追加，**绝不改写原文一个字**；成长开关可关闭
- `personaText()` 改用 `personaWithDrift`：每次对话时口吻随长期经历自然变化

### 测试

- 新增 `scripts/evolve-selftest.mjs`（32 项）；全套 **16 个自测**通过
## [0.11.0] — 2026-12-19

### 自我维护：能自己发现并真的修好自己的毛病（目标 ②）

之前 selfCheck 只是「裁剪 + 修补」，多数时候无事可做。现在新增 `src/health.js`：
每一项检查都对应真实出过的毛病，并且有确定性的修复动作 + 证据。

- `healState`：补回缺失的设置字段；按默认样板**按类型**修复字段类型错（memory/mood 变字符串这种
  withDefaults 不会纠错的）；核心状态对象（emotion/life/growth/mindTree/autonomy）畸形 → 重建；
  情绪/驱动越界与 NaN 拉回；life 数值越界夹回；清掉废弃 pool 状态与 settings.pool 残留
  —— **绝不改用户写的人格文本**
- `healChunks`：老记忆缺 a/n/u/k/l/z → 补齐；a 越界 / k 非法 / l 不是数组 → 归一；
  联想 l 指向不存在的块或自引用 → 清掉悬空引用
- `countNoise`：识别学习噪音（思考碎片、反引号操作笔记、递归回环）与被当 user 索引的系统注入，
  selfCheck 里见到就 prune
- `trimList`：记忆块/思维树/自主念头超上限 → 裁最旧；`healthScore`：0–100 健康分
- 接入：`selfCheck` 用 healState/healChunks/countNoise/trimList，`maintenance` 报告带
  `details`（发现了什么）与 `stats.health`；`/health` 返回 `score`；`whale_maintain` 描述更新
- 设置页「维护」页签：新增 **健康分**（颜色随分数变）、**发现了什么**（details 列表）、修复动作
- 新增 `scripts/health-selftest.mjs`（47 项）；render-selftest 加维护页断言（25 项）
- 用真实 state.json 副本做**故障注入**验证：类型错、越界、缺失状态、悬空联想、老记忆缺脑字段
  全部被修好并给出证据
- 全套 **15 个自测**通过
## [0.10.0] — 2026-12-19

### 自我进化/成长：经历慢慢把人变成「更好的她」（目标 ①）

- 新增 `src/growth.js`：
  - 从用户真实对话里读倾向（好奇/新鲜/表达/亲近/掌控/休息/喜悦/难过/爱/欲…）
  - 每次经历给对应印记 +0.08（上限 1）；累计 `lessonEvery`（默认 3）条经历沉淀成一条「教训」
  - 倾向长期存在时，给情绪回落底色一个很小的正向偏移（最多 0.02/条，总偏移 ≤ maxShift 0.12）——
    **不覆盖**用户写的人格文本，只是让情绪退下去之后停在略高的位置
- 接入 `index.js`：
  - 用户消息（已过 system 注入过滤）进入 `observe`；系统提醒/goal_round 不算经历
  - 新增 `emotionAt()`（decay + 成长底色）；情绪注入、自主念头、自动刷多少条、whale_mood、/emotion 全部改用它
  - 系统提示词新增 `whale/growth`（order 125）：「你的成长印记……」+ 最近教训
  - `/state` 返回 `growth` + `growthLabels`；成长日志 `whale: 成长：…`
- 设置页：HUD 顶部出现「成长印记 · 经历过的触动 N」橙色谱 + 记住的教训；
  人物卡新增「我的活法（机制）」段 + 成长开关 + 经历阈值设置
- 新增 `scripts/growth-selftest.mjs`（34 项）
- 修复 render-selftest 的假 React：props.children 要跟真实 React 一样放进 props，否则子组件不渲染；
  新增「人物卡显示成长印记/教训/机制」4 条断言
- 全套 **14 个自测**通过
## [0.9.0] — 2026-12-18

### 类人脑记忆：衰减 · 巩固 · 遗忘 · 联想（目标 ⑤）

之前记忆只是「平铺倒排索引」：每条一样重、只按时间微调、永不消失、不因被想起变牢。
现在每条记忆有大脑一样的字段（`src/brain.js`）：

- `a` 突触强度 / `n` 被想起次数 / `u` 最近想起 / `k` episode|semantic（巩固）/ `z` 遗忘时间 / `l` 联想邻居
- **衰减**：`a × 0.5^(距上次想起 / 半衰期)`。情节记忆半衰期 12 天；显式记下的起始更强
- **唤起即巩固**：每次 `search` 命中的块被想起一次（a 回血、n+1）；**想起 3 次 → 从情节记忆变语义记忆**，半衰期 12 天 → 60 天
- **遗忘**：在自我维护节拍里 `memory.consolidate()`：很淡（<0.06）且 40 天没想起的标 `z`，不再被主动召回 —— **不删除**，能经联想/显式查询被重新唤起（revive）
- **联想**：同一次被想起的块互相连上（双向，最多 6 个邻居）；搜到一个会低权带出它的邻居（结果带 `via`）
- **召回打分 = 相关度 × 激活强度**（不再所有记忆等权）
- 顺手修了一个召回盲区：中文只索引二元组 → 查单字「猫」搜不到「我的猫叫橘猫」。现在单字+二元组都进索引

接入：
- `MemoryIndex` 构造支持 `brain` 参数（传函数 → 设置页改了立刻生效）
- 自我维护里跑巩固/遗忘扫描，体检 actions 里记 `memory-forgotten:N`
- `whale_recall` 返回 `activation/kind/recalled/via` + `brain` 摘要
- 系统提示词的记忆行标「熟」（语义记忆）/「联想」
- 设置页「记忆」页签：已巩固 / 已遗忘 / 联想 / 平均激活 四个读数 + 开关 + 半衰期/巩固次数设置

验证：新增 `scripts/brain-selftest.mjs`（43 项）；用真实 memory.json 副本（6883 块）离线验证迁移 504ms、平均激活 0.34、搜索会加强并生成联想。
全套 **13 个自测**通过。版本 0.9.0。
## [0.8.0] — 2026-12-18

### 设置页视觉重做：深空·科幻 HUD（参考用户发的大肥鱼拟人化 UI / 流浪地球面板）

- 新增 `THEME` 深空配色：深蓝渐变外壳、青色描边与发光、等宽数字、胶囊页签
- 新增 `WhaleHud` 鲸鱼状态仪表盘（设置页标题下面）：
  情绪 / 驱动 / 困倦（生命状态）/ 记忆 四条 gauge + 记忆/思维树/影响/学到四项数字读数 + 前 3 情绪/驱动 chips
  （全部来自 /state 真实数据，不编数）
- 「人格」页签升级为**人物卡**：最上面一张「现在的状态」卡（此刻：困倦 2/10 · 醒着 · 21:59）+ 记忆/思维树/学到计数，
  下面才是人格文本编辑
- `/state` 新增 `lifeState`（数字版生命状态），给 HUD 用
- 免费额度卡片也换成主题色

### 修复：新增 HUD 的运行时 bug 被渲染测试抓到

`WhaleHud` 定义在 `makePage` 外面、里面直接用了 `t()`，语法与字典检查都过，真渲染会 ReferenceError。
改成 props 传 `t`。

### 测试

- 新增 `scripts/render-selftest.mjs`：用极简假 React 把 client.js 种进假 window、
  调用真实设置页组件，把 9 个页签全渲染一遍（不联网、不要浏览器）
- 全套 **12 个自测**通过
- 刚加完的状态清理：旧 state 里残留的 pool 字段启动时删掉
## [0.7.0] — 2026-12-18

### 按用户要求：模型池整个移除，改成「免费模型 API 额度」邀请入口

用户说「模型池的功能不要了」「邀请码放最显眼的地方」「解释写到可以申请免费的模型 API 额度就行」
「邀请码不用放出来，链接里就行」「在模型中配置即可写成配置步骤」。

- 删掉整块模型池：`src/models.js` / `src/pool-adapter.js` / `src/discover.js`、
  `whale_pool` 工具、`/pool` 路由、pool 设置项与定时器、设置页「模型池」页签；
  不再往 DSH 注册 `whale-pool` provider（不再出现在选模型处）
- 设置页**最顶部**（标题下面、页签上面）放一张醒目的卡：**免费模型 API 额度** + 链接按钮
  （邀请码只在链接里，不在页面显示）。文案两条：能申请免费额度 / 配置步骤
  ①②③④（注册拿 Key → 打开 DSH 模型设置 → 添加提供商填 Base URL + Key → 聊天框选它）
- `settings.freeApi.inviteUrl` 存链接（默认用户的邀请链接）

### 新增：生命状态（人格卡的第一块活内容）

参考用户给的人物卡（AstrBot「初初 · 人物卡」：困倦 7/10 · 正在睡 · 07:00）：

- 新增 `src/life.js`：困倦 0–10（清醒时随时间涨、≥6 加速；睡着回血）、饿、睡着/醒着、
  `renderLife` → 「此刻：困倦 2/10 · 醒着 · 21:09」
- 注入 systemPrompt（`whale/life`，order 150），每次读先 tickLife —— 状态是时间算的，不是写死的字
- 维护节拍（10 分钟）里 tickLife
- 新增 `scripts/life-selftest.mjs`（24 项）

### 测试

- 删掉 4 个池专属自测（pool/discover/quota/net-e2e），其余 5 个修掉池断言
- 全套 **11 个自测** 通过
## [0.6.0] — 2026-12-18

### 新目标：把大肥鱼做成「鲜活的生命」（v2）

用户重新定了方向：不是功能清单，而是自我进化/成长、自我维护、模型池真的可用、
受其他因素影响的人格卡、类人脑记忆。调研记录在 `docs/research-鲜活生命.md`，
人物卡参考在 `docs/reference-persona-card.md`（Windows OCR 读图）。

### 修复：模型池「几个模型用不了」—— 额度类失败的冷却没跟着 retry 走

实测：`llm7/gemma4:31b` 额度耗尽（`HTTP 429 … retry in 18501 seconds`），但池里
`status` 还是 `ok`、冷却只有 90 秒 ——「选模型」处一直挂着它，选了就 429。

- `retryAfterMsFromError`：从错误文本读「retry in/after N seconds/minutes/hours」
- `recordProbe` / `markFail` 的 transient 冷却改为**取 max(短退避, retry 时限)**，上限 24h
- `pool-adapter.listModels` 不再列出**冷却中**的模型（之前只判 status==='ok'）
  全部在冷却时退回列出 ok 模型，保证列表不空
- 实测：`listModels` 现在只返回 `openai, openai-fast`（llm7 冷却 15323s 中）

### 新增：免费额度源申请入口（AMD AI 开发者计划邀请链接）

用户给的邀请链接 `https://developer.amd.com.cn/register?invite=pp3kt4wwhk2s`：

- 设置页 → 模型池页签：加了一张卡「免费额度 · AMD AI 开发者计划」+ 可点链接
  （新窗口打开），说明「只给需要 Key 的源用」以及**这条链接带邀请码**
- `whale_pool providers` 输出里也带 `freeKeyInvite`（工具与界面两处都能看到）

### 测试

- `pool-selftest` 加 8 条断言：额度冷却跟 retry 走 / 短限流仍短 / 冷却中的模型不出现在列表 /
  AMD 邀请链接在设置页与工具输出里 / 标明 affiliate
- 全套 14 个自测脚本通过
## [0.5.1] — 2026-12-18

### 实测：抖音分享面板是「分享给朋友」好友列表，没有「私信」按钮

用户已登录抖音，实测 `share`：分享面板打开后里面是**好友列表**（有搜索框
`input[placeholder*="搜索"]` + 好友条目，含「极道」），**没有「私信」这个按钮**。
之前 `shareToOwner` 走「分享 → 点『私信』」— 抖音永远找不到 → 直接报错。

- 抖音跳过「找私信入口」这步（面板一打开就是好友列表），直接去搜主人
- 实测之后：流程能走到「点主人好友」，但抖音**没有文字输入框**（面板里没有 textarea）
  → 仍如实报 `ok:false`（找不到 dmInput），不假成功
- 真机上发现第三方页面会拦截「文字私信」：会话列表有提示「对方回复或关注你之前，只能发送一条文字消息」

**未验证**：抖音的「点好友 → 是否真的发出分享」—— 点了「极道」后面板还在、没有 toast、
也没有发送按钮，说明分享可能没走完。如实记下，不宣称成功。
## [0.5.0] — 2026-12-18

### 抖音已登录路径打通（用户说「抖音我早就登录好了」—— 查出是我检测写错了）

用户反馈抖音一直登录着，却一直报未登录。查 CDP 发现页面 Cookie 里有
`sessionid` / `sessionid_ss` / `sid_tt` / `uid_tt` / `passport_auth_status`，
DOM 里有 10 个头像节点、正文 0 次「登录」二字 —— **是真登录着，检测写错了**。

- **登录检测**：新增 `Page.cdp()`；`checkLogin` 改用 `Network.getCookies` 读登录 Cookie
  （httpOnly，走不了 document.cookie）作主判据，DOM 作兜底。旧选择器
  `img[class*="avatar"]` 命中 0 个——抖音头像是 `<span class="semi-avatar">`
- **抖音 feed URL**：`?recommend=1` 缺 `from_nav=1` 会被重定向到 /jingxuan 精选页
  （视频 src 空、无 video-desc）；补上 `&from_nav=1` 才进真正的推荐流
- **作者选择器**：真实是 `data-e2e="feed-video-nickname"`，旧写法命中 0 个（标题读到了、作者永远空）
- **评论**：抖音评论在侧栏，必须先点「评论」图标（`feed-comment-icon`）才渲染 ——
  新增 `commentEntry` 自动点开。实测读到 5 条真实评论
- **点赞/收藏激活态**：抖音用 `data-e2e-state`（已赞=`video-player-is-digged`，未收藏=`video-player-no-collect`），
  没有 aria-pressed/.active —— 之前「点了却报未生效」。实测点赞 `ok:true, verified:true`、收藏 `ok:true, collected:true`
- **「刷」**：推荐流整页不可滚、内容容器也只有 1 条视频高（滚到底还是同一条）→
  改用 `video-switch-next-arrow`「下一个」按钮。实测 scroll 3 次返回 3 个**不同**标题；
  同一标题重复不重复记（`seen` 去重）
- **page.scroll**：页面不可滚时自动找视口内最大的可滚动容器滚它（通用改进）
- `sv-selftest` 加 I5/I6 断言（cookie 判登录 / cookie 读失败不能当已登录）

**实测结果（抖音，已登录）**：open→读到标题作者（「第1集：人类消失后，大肥鱼还在等」/@奶糕兽）、
scroll 3 次→3 个不同视频、comments→5 条真实评论、like→`ok:true,verified:true`、
collect→`ok:true,collected:true`。

全套 14 个自测脚本通过。
## [0.4.9] — 2026-12-18

### 界面：模型池列表显示「冷却中」

设置页的模型池列表之前只显示 `status · fails N`，但一条 status 为 ok 的条目可能在冷却中
（如 llm7 额度耗尽：status=ok 但 cooldownUntil 还有 1 分钟、fails=5）—— 用户看「ok」会以为能用。

- 在状态后面加「（冷却中）」标记（`Number(entry.cooldownUntil) > Date.now()` 时显示）
- 客户端 `state.poolEntries` 本来就带 `cooldownUntil` 字段，直接用

另：实测 stale-ok 复探持续有效 —— llm7 被自动复探多次（fails 3→4→5，lastProbe 05:55 → 06:01 → 06:07）。
## [0.4.8] — 2026-12-18

### 修复：stale-ok 复探被 refillCooldownSeconds 全局冷却挡住（上轮修复空转）

上轮给 `maybeRefill` 加了 `hasStaleOk` 触发复探 —— 但这轮观测发现 **llm7 的 lastProbeAt
没有再次更新**（05:48:03 → 05:53:55 仍是 05:48:03）。

根因：`refillPool` 开头有 `refillCooldownSeconds`（600s）的全局冷却 ——
上次复探（05:48:03）把 `lastRefillAt` 设成了那一刻，**10 分钟内 refillPool 直接
返回 `{skipped:'cooldown'}`**，hasStaleOk 根本走不到 → 上轮修复在冷却窗口内是空转。

- 新增 `probeStaleOkEntries`：只探「status ok + cooldown 已过期 + lastProbeAt 超 5 分钟」的条目，
  **不受 refillPool 全局冷却影响**（检测到 `skipped === 'cooldown' && hasStaleOk` 时调它）
- 实测重载后：llm7 `lastProbeAt` 从 05:48:03 → **05:55:51**（被复探，fails 3）——
  即使在 600s 冷却窗口内也成功复探
- `pool-selftest` 加 2 条断言

全套 14 个自测脚本通过。
## [0.4.7] — 2026-12-18

### 修复：stale-ok 条目永不复探（llm7 额度耗尽后一直显示 ok）

实测 `llm7/gemma4:31b` 额度耗尽（429）→ `recordProbe` 判 transient → status 保持 `ok`、
`cooldownUntil` 设了但**过期 2.5 小时后没人复探**（`lastProbeAt` 还是 02:15）。
`maybeRefill` 只看 `needsRefill()` 和 `status === 'unknown'` —— 这条 status 是 ok，就永远跳过。
结果：聊天框里把它当「可用」显示，实际调用 429。

- `maybeRefill` 加 `hasStaleOk`：ok + cooldown 已过期 + lastProbeAt 超过 RECHECK_MS → 触发复探
- `refillPool` 的探测 target 也包含这类 stale-ok 条目
- 实测重载后：llm7 的 lastProbeAt 从 02:15 → **05:48:03**（被复探了），fails 2
- `pool-selftest` 加 3 条断言

全套 14 个自测脚本通过。
## [0.4.6] — 2026-12-18

### 文档：README 短视频状态标注与实测对齐

短视频表之前全是「已实现（未实测）」，但这几轮已经在真机上实测过 B站 的读路径：

- **已实测**：打开推荐流 / 进入第一个视频（enter）/ 刷（读出 3 个不同标题）/ 看当前内容（标题+作者+链接）
- **实测未登录路径**：点赞 → `ok:false`；关注 → `verified:false`；收藏 → `ok:false`+`clicked-unverified`；
  分享 → B站 分享面板没有私信选项、带 payload 返回；读评论 → B站 未登录不渲染评论区
- 抖音：实测未登录读不到内容（`<video src>` 空、无 `video-desc` 节点）
- 发视频：文件不存在直接报错不去 goto 发布页

README 顶部加了一句图例说明「**实测未登录路径**」不等于完整成功路径已跑通。

全套 14 个自测脚本通过。
## [0.4.5] — 2026-12-18

### 修复：自主念头是复读机（20 条 intent 全是同一句）

实测 `autonomy.intents` 20 条**全是** `drive=expression | 攒了不少想法，想说出来` ——
因为 expression 每次刺激都被 +0.05 推着长期饱和（0.998），`dominantDrive` 永远是它，
所以每轮自主循环产出同一句。

- `produceIntent` 加多样性：若主驱动跟上一句一样，就改取**第二高、且值仍 ≥ minMotivation** 的驱动
- 重载后实测：新一条 intent 变成 `drive=rest | 连续忙了很久，想歇一会儿`（不再是复读）
- `influence-selftest` 加 4 条断言（现 28 项）

全套 14 个自测脚本通过（discover 的限流 SKIP 有波动，重跑通过）。
## [0.4.4] — 2026-12-18

### 修复：带反引号代码的字句被学成用户事实（助手操作笔记混进记忆）

实测 learned 从 11 条变成 12 条 —— 新增的是「用 `plugin_manager set_plugin ...` 触发重载，
**且 `src/` 下改动必须重载才生效**」。那是助手写的操作笔记（带反引号代码），不是用户陈述的事实。

- `looksLikeFact` 加一条：句子里有 ≥2 个反引号（代码墙）→ 不算可学习的事实
- `isLearnedNoise` 同步同样判据 → 启动清理会把已入库的这类噪音删掉
- 重载后实测：learned **12 → 11**，带反引号的 learned 归零
- `learn-selftest` 加 2 条断言（现 21 项）

全套 14 个自测脚本通过。
## [0.4.3] — 2026-12-18

### 修复：whale_chat platforms 返回 invalid output（key 是 undefined）

实测调用 `whale_chat platforms`：**工具报错** `tool "whale_chat" returned invalid
output: value is not lossless JSON` —— 查看平台列表这个基本动作直接不可用。

根因：`CHAT_PLATFORMS` 的 spec 里**没有 `key` 字段**，而 platforms 分支写的是
`key: spec.key` → 每个对象带 `key: undefined` → 输出不是 lossless JSON。

改成 `Object.entries(CHAT_PLATFORMS).map(([key, spec]) => ({ key, ... }))`，
用属性名做 key。实测修后返回 `{"key":"wechat","label":"微信",...}` / `{"key":"qq",...}`。

- `chat-selftest` 加 3 条断言（用 Object.entries、不再用 spec.key、key 都是字符串）
## [0.4.2] — 2026-12-18

### 修复：publish 不检查文件是否存在就 goto 发布页

`publish` 没校验 `filePath` 是否存在 —— 传一个不存在的路径会白跑一趟浏览器导航，
登录后还会把不存在的路径塞给 `setFileInputFiles`。

- 开头加 `fs.existsSync(filePath)` 检查，不存在直接报「视频文件不存在：<路径>」
- 实测 `whale_sv publish` 传不存在的路径 → `{ok:false, error:"视频文件不存在：…"}`
- `sv-selftest` 加 K4 断言

全套 14 个自测脚本通过。
## [0.4.1] — 2026-12-18

### 实测：B站 分享面板没有「私信」入口

分享当前视频到主人（`shareToOwner`）走的是「分享 → 私信」。实测 B站 详情页的
`.share-btns` 只有 **动态 / 微信 / QQ / QQ空间 / 微博** —— 没有「私信」选项，
这条路在 B站 结构上走不通。

- 返回的 error 改成 B站 专属说明：「B站分享面板只有…没有私信选项 —— 分享→私信这条路在 B站 走不通；
  payload 已把标题/链接准备好，可走别的渠道发给主人」
- `shareToOwner` 仍如实报 `ok:false` 并带上 payload（标题/作者/链接），不点「复制链接」等副作用按钮

另实测：`dm` 在 `shortvideo.dmEnabled=false` 时正确拦截报错。
## [0.4.0] — 2026-12-18

### 修复：collect 报 ok:true 但 verified:false / collected:false（字段互相打架）

实测 B站（未登录）调 `collect` 返回：`{"ok":true,"collected":false,"verified":false,
"state":"clicked-unverified"}` —— `ok` 说成功、`verified` 说没验证、`collected` 说没收藏，
三个字段互相矛盾。根因：`collect` 的 `ok` 写死成 `true`，不管回读结果 `after`。

`ok` 改成跟着验证结果走：`ok: Boolean(after)`。修后实测返回
`{"ok":false,"collected":false,"verified":false,"state":"clicked-unverified"}` —— 一致。

- `sv-selftest` 加 K3 断言（collect 未验证不许 ok:true）

全套 14 个自测脚本通过。
## [0.3.9] — 2026-12-18

### 修复：like / follow 点完就当成功（没回读验证）+ like 缺 error 说明

实测 B站（未登录）调 `like` 返回 `{ok:false, state:"missing"}` —— 没有 error 说明，
用户不知道为什么失败。而 `collect` 有回读验证、`follow` 有 error 说明，唯独 `like` 漏了。

- `like`：缺按钮时给可读 error；点完**回读** aria-pressed / class 是否真变 → 变了才 ok:true
- `follow`：点完回读按钮是否变「已关注」/ active → 变了才 ok:true
- 实测：B站 未登录 like → `{ok:false, state:"clicked", error:"点了点赞按钮但状态没变（未生效）…"}`
  ；follow → `{ok:false, state:"clicked", verified:false, error:"…"}` —— 不再假成功
- `sv-selftest` 加 2 条断言（K1/K2）

全套 14 个自测脚本通过。
## [0.3.8] — 2026-12-18

### 修复：scroll 在列表页读不到标题（B站「刷」现在能看到内容）

实测 B站 首页 scroll 返回 `seen: []` —— 因为 `scroll` 每步都调 `current()` 读
`spec.title`（详情页的 h1），而首页是卡片列表、h1 不存在。

- B站 spec 加 `listTitle: '.bili-video-card__info--tit'`（实测首页 54 个可读）
- `scroll` 读不到详情页标题时，改用列表页卡片标题采样；取**还没见过的新标题**
  （之前每次取同一个 → seen 是 3 个重复标签）
- 实测 B站 scroll 3 次现在返回 3 个**不同**的标题

B站「刷」链路完整：open → scroll（见新标题）→ enter（进详情）→ current（标题/作者/链接）
## [0.3.7] — 2026-12-18

### 修复：readComments 的懒加载滚动找不到元素

实测（B站详情页）：`readComments` 返回 0 条。查 DOM 发现 `.reply-item` 一个都不存在 ——
原实现的 `querySelector(commentList)` 拿不到元素，`scrollIntoView` 无从下手。

改成：**找不到评论元素就滚页面本身**（`window.scrollTo` 到底部）触发懒加载，
等 1.5 秒，不够再滚一次。

### 实测：B站未登录不渲染评论区

滚到底部后 `scrollY=1966 / scrollHeight=3616`，但页面上仍然没有 `.reply-item`、
没有 `[class*="reply"]`、没有 shadow root、两个 iframe 是 leader-election/cols 不是评论、
正文里连「评论」二字都没有 → **未登录时平台不渲染评论区**。

所以 `comments` 返回 0 条是真实结果（不是代码 bug）。提示里补上了这个实测结论。
## [0.3.6] — 2026-12-18

### 新增 enter 动作：进入第一个视频（B站读链路终于通到内容了）

上轮发现 B站 `open` 到首页后 `current()` 读不到标题 —— 首页是卡片列表、标题在详情页 h1 上。
但**没有任何动作能进详情页**（`spec.card` 一直没人用）。这轮补上 `enter`：

- 点第一个**有链接的真卡片**（实测 B站首页 21 个 `.bili-video-card` 里只有 8 个是真卡片，
  其余 13 个是 skeleton 骨架、点了不动 —— 所以必须先筛出含 `a[href*="/video/"]` 的）
- 跳转后等加载再调 `current()`；`entered` 只在**真读到标题**时才 true（不是点了就算）
- 接了工具 `whale_sv` 的 enter 动作、HTTP `/sv/enter`、设置页「进入第一个视频」按钮
- `sv-selftest` 加 2 条断言（bilibili 有卡片 / douyin 无内容不假成功）

**实测成功**（B站，未登录）：
`open` → `enter` → 返回 `{ok:true, title:"我这一辈子，什么机会也没赶上！", author:"导演小策",
url:"https://www.bilibili.com/video/BV1j9CLzeEDy/", entered:true, via:"card"}`

这是整条短视频读链路（open → enter → 读标题/作者/链接）的**第一个真实成功路径**。
## [0.3.5] — 2026-12-18

### 修复：B站「打开推荐流」的 feed URL 已失效

实测 2026-12-18：`https://www.bilibili.com/video/online.html` 会重定向回首页
`https://www.bilibili.com/`。而首页本身就有 21 个 `.bili-video-card` 卡片和
20 个视频链接（未登录也能看）。把 `feed` 改成首页。

### B站真正的「看当前内容」是能读的（未登录）

用 CDP 实测：点进任意 `/video/BV...` 详情页，`h1` 能读到标题（例：「做了把会飞的锤子...」），
`current()` 返回 `ok: true` + 标题。**B站首页是卡片列表，标题在详情页 h1 上** ——
所以从首页读不到标题是正常的，不是选择器失效。

- `current()` 的 hint 改成平台感知：B站说「首页是卡片列表，详情页才有标题」，
  不再复用抖音的「平台不给内容」解释

全套 14 个自测脚本通过。
## [0.3.4] — 2026-12-18

### 修复：system 文本仍会被索引进记忆（memory.add 在过滤之前）

上一轮启动清理把 73 条系统注入文本清了，重载后却发现**又出现 1 条** goal_round。
根因：`indexEvent` 里 `memory.add(...)` 写在 `if (isSystemInjected(text)) return` **之前** ——
过滤只挡住了「推情绪」和「学事实」，没挡住「进记忆」。

- 把 `memory.add` 挪到过滤之后：system 文本既不推情绪、也不进记忆
- 补回 assistant 消息的 `memory.add`（别因为改动把 assistant 的记忆也漏掉）
- `stimulus-selftest` 加 3 条断言（现 19 项）：拦截在 `memory.add` 之前、
  assistant 分支仍有 `memory.add`
- 实测：重载后残留 1 → 0，且后续 goal_round 不再进记忆

全套 14 个自测脚本通过。
## [0.3.3] — 2026-12-18

### 清理：记忆里 73 条系统注入文本

上一轮发现 DSH 会把 `<system-reminder>` / `<goal_round>` 当作 role=user 送进来
（现在已不再拿它们推情绪）。但它们**已经作为 user 消息索引进记忆**：实测 73 条、
45453 字符，占记忆空间且召回时可能命中（goal_round 正文含「目标/验证」等词）。

- 启动清理加上一条：`memory.prune((chunk) => chunk.r === 'user' && isSystemInjected(chunk.x))`
  —— 只删 user 角色的系统注入块，assistant 角色不误删
- 重载后实测：系统注入块 **73 → 0**，记忆检索（whale_recall）正常召回用户真话
- `stimulus-selftest` 加 4 条断言（现 17 项）

### 修 discover-selftest 的混合错误归类

故障转移失败时 error.message 是多候选的合并消息（「候选1: 404 ...；候选2: 402 限流」）。
旧写法 `classifyFailure(error.message)` 只看第一处命中，被候选1 的 404 带偏成
not-found，于是把一次限流误判为真实失败。现在只要消息里出现限流/额度字样就按
「外部限流 SKIP」处理。

全套 14 个自测脚本通过。
## [0.3.2] — 2026-12-18

### 修复：系统注入文本被当成用户的话推情绪（情绪饱和的根因）

实测情绪 `desire` 与多个驱动全是 0.999/1.000 饱和，`lastStimulus` 是 `<system-reminder>` 开头的文本。
根因：DSH 会把 `<system-reminder>` / `<goal_round>` 这类系统注入也作为 role=user
的消息送进来，`indexEvent` 对**任何** role=user 都调 `applyStimulus(text)` ——
而 goal_round 正文全是「必须」「完成」「一定要」，每轮把欲望/掌控推到 1.0。

- 新增 `isSystemInjected(text)`：文本以 `<system-reminder>` / `<goal_round>` /
  `Continue working toward the objective` / `Objective:` / `[model changed` /
  `[Time sampled` 开头 → 不是用户的话
- `indexEvent` 里这类文本照常进记忆（以后能召回），但**不推情绪、不当用户事实学**
- 新增 `scripts/stimulus-selftest.mjs`（13 项）并加入统一自测入口（现在 14 个脚本）

（这不是第 13 轮修的 influence weight=0 自激 —— 那是另一个问题；这次是
索引层把系统提醒当成了用户发言。）
## [0.3.1] — 2026-12-18

### 修复：discover-selftest 的过期断言 + 统一自测入口

前几轮改完后只跑了「自己觉得相关的几套」自测，漏掉 `discover-selftest.mjs` ——
结果上一轮新增「需要 key 的免费额度源」（OpenRouter / Groq / Gemini / Cerebras）后，
它里面「每个源都能列出模型」的旧断言已经失败了好几轮才被发现。

- `discover-selftest.mjs` 第 2 节改为：免 key 源必须列出模型；需要 key 的源没配 key 时
  必须如实给原因、不编造模型
- 新增 `scripts/run-all-selftests.mjs`：按顺序跑全部 13 个自测并汇总（纯模块 → 集成 →
  真联网），任何脚本失败即退出非 0。以后改完统一用它，避免再漏跑

全套 13 个自测脚本当前全部通过。
## [0.3.0] — 2026-12-18

### 安全：确认 HTTP 端点受 DSH 鉴权保护（并加回归断言守住）

实测：`curl http://127.0.0.1:63804/dsh-whale/state` 与 `/dsh-whale/diag` 均返回 **HTTP 401**。
查看了 `dsh-host-webserver` 源码：`authPolicy(auth, request) { return typeof auth === "function"
? auth(request) : auth ?? "required" }` —— **默认 required**。插件注册 prefix route 时没传
`auth`，所以自动要求认证，`/diag` 的 provider 列表不会被未授权访问者读到。

- 新增 `scripts/security-selftest.mjs`（12 项）：守住①注册路由没有传 `auth:'optional'` 或
  `'none'` ②端点不返回敏感 key（`poolKeys` 只报 configured，key 只在内存 Map）③危险写操作都有开关
- 全套 11 套自测全绿
## [0.2.9] — 2026-12-18

### 实测：未登录时抖音不提供视频内容（证实读不到标题不是选择器错）

用 CDP 直接查了未登录状态下的抖音推荐页：
- `<video>` 元素存在，但 `src` 是空字符串、`readyState=0`、`paused=true` —— 视频根本没加载
- `[data-e2e="video-desc"]` 和 `h1` 都是 0 个
- 正文只有导航/版权约 10k 字（「精选 推荐 AI抖音 关注 ... 下载 APP ... 京ICP备」）

结论：**未登录时平台不给视频内容**，不是选择器失效。所以 `current()` / `scroll()` 在
未登录时读不到标题是必然的 —— 它们如实报错并给 warning，没有假装刷到了内容。

- `current()` / `checkLogin()` 的提示文案补上这个实测结论（说明是平台行为，不是选择器写错）
- 源码注释记录实测数据，省得以后再怀疑是选择器问题
## [0.2.8] — 2026-12-18

### 修复：自主学习把助手思考碎片学进长期记忆（噪音污染召回）

实测记忆里有 48 条 learned 条目，其中 **37 条是噪音**：
「让我看看 settings 是怎么读的」重复 17 次（助手的思考片段被当成用户说的事实），
以及把已学条目又学一遍的递归回环（`（阿栖学到）- [2026-12-13 act] （鲸鱼learn:learned）…`）。

- `LEARN_SKIP` 加思考腔过滤（只匹配句首：让我看看 / Hmm / 等等—— / 啊哈 等），
  以及「已经带学到前缀」的递归回环、系统注入文本
- 判据刻意只匹配句首，不误杀用户真陈述（「大肥鱼插件禁止用本地已有的模型」仍被保留）
- 新增 `isLearnedNoise`（剥掉「（阿栖学到）」前缀再判定）和启动清理：
  插件每次加载会把历史上学进来的噪音清掉，幂等
- `MemoryIndex.prune(predicate)`：按条件删块并**重建倒排索引**
  （直接 splice 会让 postings 留悬空 id、召回崩掉）

实测：重载后 learned 从 48 条降到 11 条，剩下的 11 条全是用户真实要求。

### 测试

- 新增 `scripts/learn-selftest.mjs`（19 项）：思考碎片挡住 / 用户事实保留 /
  已入库噪音判定 / prune 重建索引后仍能检索 / prune 幂等
- 全套 10 套自测全绿
## [0.2.7] — 2026-12-18

### 修复：影响总线 weight=0 仍回推情绪，形成自激

influence() 的 weight 参数本意是「0 = 只计数、不回推情绪」（自主念头是情绪驱动出来的结果，再回推就成 情绪→念头→情绪 的正反馈）。但旧实现里情绪推送只看 summary.length > 0，**不看 weight** —— 于是 sv:scrolled、uto:intent、sv:collect 这些显式传 weight: 0 的调用照样在推情绪。

现在情绪推送多一个 weight >= 1 条件，与注释一致。

实测确认：whale_maintain 走 weight=0 分支，计数 +2 之后欲望值  .96682 → 0.95833 只有时间衰减，没有被推高。

### 测试

- 新增 scripts/influence-selftest.mjs（24 项）：影响总线结构、映射表完整性、weight=0 不回推情绪、pplyStimulus 空刺激不推情绪、情绪→行为闭环（	unedScrollCount）、免费模型池不参与影响总线
- 全套 9 套自测全绿

## [0.2.6] — 2026-12-18

### 修复：登录态探测的假成功与空提示

- `shortvideo.checkLogin()` 之前有两个毛病：
  - 没头像、也没登录提示时返回 `loggedIn:false` 但 **hint 是空字符串**，用户不知道是没加载完、在登录墙、还是平台改版。现在分三种情况说清楚（页面要求登录 / 未检测到登录态 / 探测脚本没返回结果），并回传 `pageUrl`
  - 探测脚本没返回对象时（`eval` 返回 `false`），`ok: !probe.needLogin` 会变成 `true` —— 什么都没探到却报成功。现在一律 `ok:false` + `probeFailed` + 原因；`ok` 的语义明确为「探测本身成功」，登不登录看 `loggedIn`
- `chat.checkLogin()` 同类收紧：探测返回非对象时 `ok`/`loggedIn` 明确为 `false` 并带 `probeFailed`，之前会是 `undefined`
- 新增 `scripts/chat-selftest.mjs`（21 项）：能力矩阵如实标注（网页版 voiceCall/videoCall/moments 必须 false）、未配置能力如实报错、登录态探测失败不假成功、未登录时写操作不许假装发出
- `sv-selftest.mjs` 新增登录态 4 条断言：未登录 / 探测失败 / 登录墙 / 已登录

### 实测

本机抖音未登录：`login` 现在返回 `loggedIn:false` + 「未检测到登录态（页面上没找到用户头像或用户信息）…」+ `pageUrl`，不再是一句空 hint。

## [0.2.5] — 2026-12-17

### 修复：短视频「看当前内容」的假成功

- `current()` 之前把 `ok` 判据写成 `Boolean(title || url)` —— url 几乎永远非空，于是页面上一个字都没读到时也返回 `ok: true`。实测确实如此：打开了 douyin.com/jingxuan，标题和作者都是空字符串，插件却报成功。现在只在**真读到标题**时才 `ok: true`；读不到返回 `ok: false` 并带 `error` + `selector` + `hint`（告诉用户是没进详情、没登录、还是选择器失效）
- `scroll()`：滚动执行成功算 ok，但一条标题都没读到时补 `warning` 标明「滚了但没读到内容」
- `openFeed()` 的返回值：顶部 `ok: true` 只代表导航成功，读不到内容时把原因提升到顶层 `warning`/`hint`，不再埋在嵌套的 `current.ok` 里
- `sv-selftest.mjs` 加断言守住：空页面 `current()` 必须 `ok:false`、必须给 error、空页面滚动必须有 warning、有内容时必须读到标题

### 发布卫生

- `.gitignore` 加入 `videos/*` + `!videos/.gitkeep`：做视频产生的 mp4 不再被误提交（原来是完全没挡，用户一渲染就可能提交几十 MB 产物）


### 设置面板补齐：42 个可配置项全部有控件

之前设置页缺 13 项（记忆的 4 项、模型池的 4 项、自主的每小时上限、短视频的做视频开关/浏览器路径/CDP 端口、聊天的在线窗口），只在状态里存着、界面上改不了。现在全部补上：

- 记忆：启用记忆、每轮召回几条、召回最大字符数、回填历史会话、回填会话上限
- 模型池：可用数量下限、判死前允许失败次数、自动补货、补货冷却
- 自主：每小时最多几次
- 短视频：允许做视频、Chrome/Edge 路径、CDP 端口
- 聊天：主人在线窗口

新增两个可复用控件 `Field` / `NumberField`；中英文字典同步补齐（152 键对齐）。

### 可验证性

- 新增 `src/settings.js`：把设置深合并逻辑从 index.js 抽出并导出，使写入路径可被自测直接驱动
- 新增 `scripts/settings-selftest.mjs`（29 项）：42 个字段逐个写入验证；只改一支不许冲掉同层其他字段；连续多次保存要能累积；`null`/空对象等异常输入不许把设置搞坏
- 新增 `scripts/portability-selftest.mjs`（27 项）：宿主主逻辑（index.js、memory/models/persona/store/discover/pool-adapter/chat/shortvideo）不许有平台分支；browser.js 与 render.js 必须 Windows/macOS/Linux 三路回退；package.json 不许锁死系统

### 修复

- `withDefaults` 在子对象传 `null` 时保留默认值而不是置空 —— 置空会让后续 `settings().pool.enabled` 直接崩。这是防御性行为，自测覆盖


## [0.2.3] — 2026-12-16

### 免费模型池：把「有免费额度的源」也纳进来

用户明确：免费模型不只指不需要 key 的，网上能搜集到、每天有免费额度的都算。所以池子从 2 个免 key 源扩到 6 个：

- **免 key**：Pollinations（`openai` / `openai-fast`）、LLM7（`gemma4:31b`）
- **有免费额度、需自己填 key**：OpenRouter（只取 `:free` 或零价模型）、Groq、Google Gemini、Cerebras
  - key 由用户在设置页「模型池」里填，存进 **DSH 凭据库**（`ctx.credentials.set`），**不写进插件设置、不进日志**
  - 没配 key 的源在 `discover` 里明确报 `skipped` 并说明缺哪个环境变量，不假装有模型
  - key 每次操作前重新解析一次，key 轮换后下一次请求即生效，不用重启
  - 新增 HTTP 动作 `key-status` / `set-key` / `clear-key`；`/state` 返回 `poolKeys`（只报配没配，绝不回传 key 值）
  - 客户端模型池页签加 Key 输入框、保存/清除按钮，显示每个源「Key 已配置 / 未配置（跳过）」

### 实测过的、但不纳入的源

- `api.ollama.com/v1/models` 列得出 28 个模型，但推理返回 405 / `/api/chat` 401 —— 需要授权，不算免 key
- `models.github.ai` 的 catalog 与 inference 都返回纯文本 `OK`，不是模型回复 —— 假接口，不纳入
- DuckDuckGo AI chat 的 `/duckchat/v1/status` 直连不通

### our-free-model 升到 3.1.2

- GitHub release v3.1.2 的 `dsh-our-free-model-3.1.2.tgz`，SHA-256 与同页 `SHA256SUMS` 核对一致
- 从 3.1.0 升到 3.1.2，`application: applied`、`fiberPhase: active`、无 warnings

## [0.2.2] — 2026-12-16

### 破坏性变更：免费模型池只认公网免费源

**池里绝不再出现用户本地已配置的 provider。** 之前是从本机已注册的 provider 里 `listModels` 收模型 —— 那些走的是用户自己的账号、订阅和付费额度。插件一旦分享出去，等于拿别人的账号做公共接口。现在：

- 新增 `src/discover.js`：内置免 key 免费源清单（Pollinations、LLM7）与真实联网推理客户端，只发 HTTP，不碰本地 provider
- 新增 `src/pool-adapter.js`：注册 `whale-pool` provider，请求直接由插件发到免费源
- 池条目字段从 `provider` 改为 `source`（网络源 id）；所有写入入口只接受白名单内的源，手动 `add` 也拒收本地 provider
- 启动时 `purgeNonNetwork()` 清掉老版本收进来的本地模型；同时删掉废弃的 `settings.pool.discoverProviders`

### 修复

- **自动轮换**：选中的模型失败就在未吐字前换下一个候选（最多 3 个）。按真实 `StreamChunk` 契约输出 `block-start` / `text-delta` / `block-end` / `finish`（带 `index`），不再是猜的 `text-delta` 裸格式
- **流式被上游拒时退回非流式**：Pollinations 的 `openai` 在 `stream:true` 下会 400，非流式正常。同一模型退回重试，不算它失败
- **失败分类**：限流/额度/超时/断网/400 都算可恢复，不判死；只有 404 与鉴权失败累计 3 次才 `dead`
- **dead 不再永久删除**：公网免费源本来就只有 3 个候选，删光就空了。现在 `dead` 只是暂时摘除，10 分钟到期自动复活重探；`prune` 只清理死超 24 小时的僵尸条目
- **曾经 `markOk` 过的模型失败一次后仍停在 `ok`**，导致聊天框继续列出刚失败的模型。现在任何一次失败都会立刻退出 `ok`
- 选中的模型排在候选最前先试；`next()` 以 model 认当前项（对外是虚拟 provider）

### 测试

- 新增 `scripts/discover-selftest.mjs`：归类/排序/故障转移/消息格式转换，并真实联网验证至少一个组合能回话；外部限流显式 SKIP，不伪造通过
- 新增 `scripts/net-e2e.mjs`：直接驱动生产适配器 → 真实联网 → 按 `BlockAssembler` 规则校验 chunk 结构
- 重写 `scripts/pool-selftest.mjs`：本地 provider 进不来 / purge / 可恢复不判死 / 到期复活 / 选中优先 / 吐字后不换源 / 200 无文本判失败
- 修 `client.js` 模型池页签：去掉"填 provider"输入框，改为「联网发现免费模型」「全部探测」「设为当前模型」

### 文档

- README 第 8 节、`docs/DETAIL.md`：写清只来自公网免费源、内置哪些源、实测结果、限流限制、两张状态表

## [0.2.1] — 2026-12-13

### 改名

- **插件对外名字统一为「大肥鱼阿栖」**（英文 `Big Fat Fish Aqi`）。之前设置页里叫「鲸鱼 / 成长型鲸鱼」，和角色名不一致。
  - 覆盖范围：设置页导航与标题、`locale/zh.json` 与 `locale/en.json` 的 `meta.title`、`package.json` 描述、模型选择器里的池名（现为「大肥鱼阿栖 · 免费模型池」）、记忆条目前缀（`（阿栖学到）` / `（阿栖<动作>）`）、默认人格第一句
  - 默认人格改为「你是大肥鱼阿栖，一只住在电脑里的鲸鱼」——**已保存过的人格不会被覆盖**，想换在设置页「人格」里点一下

### 修复

- **删掉「看门狗」这类只属于单一部署环境的说法**。之前设置页的「自我维护」「模型池」提示里写着"进程重启与断线重连属于看门狗"，但别的用户装这个插件根本没有看门狗，这句话既解释不清、又会让人以为功能缺失。现在改成中性的「它不会重启 DSH，也不会重连模型」，README/DETAIL 同步改为"属于部署方的进程守护，插件不依赖它"。

### 测试

- 新增 `scripts/text-selftest.mjs`：扫描全部源码与文档，断言①不再出现「看门狗/watchdog」②设置页名字是中英文对应的正确值③`locale` 元数据名字正确④中英文字典 128 键严格对齐

## [0.2.0] — 2026-12-13

### 新增

- **做视频现在是真的**：`renderScenes` 用 `filter_complex_script` 起 ffmpeg 子进程，产出 h264 1080×1920 mp4。已验证：12 秒分镜渲染出 68982 字节文件，ffmpeg 探针确认 `h264 (High), yuv420p, 1080x1920, 30 fps`
- **分镜稿可以自己写**：`whale_sv` 与 `/sv/make` 接受 `scenes: [{heading, narrationHint, seconds}]`，原样采用，不套占位文案；设置页多了多行分镜输入框，格式「标题｜旁白」，留空则按主题自动切段
- **ffmpeg 查找四路**：设置页路径 → `DSH_FFMPEG` 环境变量 → `vendor/ffmpeg` → 系统 `PATH`。服务器和 docker 用环境变量那条最省事
- **封面渲染**：`renderCover` 产出竖版封面图
- **`GET /emotion` 与 `GET /pool`**：设置页可直接读取，不必先发一次刺激
- 学习与自主念头接入影响总线，`learn:learned` / `auto:intent` 两个事件进入统计

### 修复

- **显式 ffmpeg 路径不存在时不再偷偷回退**：之前填错路径会静默改用 PATH 里的 ffmpeg，用户看到"成功"却在换机器后才发现不对。现在直接返回 `{ok:false, error:'指定的 ffmpeg 不存在：…'}`
- **`drawbox` 表达式的坑**：`w`/`h` 只吃常量，也没有 `t` 时间变量，动态宽度和进度条都不可用，改成静态像素值
- **失败路径不再依赖环境**：自测里「没 ffmpeg 不许产空文件」原来只在无 ffmpeg 的机器上跑，装了 ffmpeg 就永远没人验。现在无条件强制跑一遍
- `.gitignore` 补 `browser-profile/`（原来只挡了 `.browser-profile/`，实际用的是没点那个）

### 测试

- `scripts/video-selftest.mjs` **24/24 通过**（分镜透传、无占位文案、时长收敛、自动切段回退、别名兼容、空分镜拒绝、缺路径拒绝、真渲染、强制失败三连、字体探测与不谎报）

## [0.1.0] — 2026-12-12

首个可用版本。

### 新增

**核心**

- 跨会话记忆：分块 + 倒排索引 + `idf × tf` 召回，CJK 二元组分词，样板文本过滤，40000 块上限
- 思维树：带 `parent` 的节点树，7 种节点类型，2000 节点上限
- 七情六欲：7 情绪 + 6 驱动，各自半衰期与回落底色，关键词推动，渲染注入提示词
- 人格：可编辑提示词，立即生效
- 自主意识：定时器 + 驱动阈值 → 产生念头；思考与行动分开控制
- 自主学习：从对话提炼长期事实，信号词打分，写入记忆与思维树
- 自我维护：配置修补、死模型剔除、记忆/树裁剪、情绪落盘、健康报告

**免费模型池**

- 从本机 provider 自动发现模型
- 只保留 `ok` 条目，连续失败 3 次剔除
- 低于下限自动补货 + 60 秒定时检查
- 注册独立 LLM provider，聊天框只显示可用条目
- 当前模型不可用时自动轮换

**短视频**

- 抖音 / 头条 / B站 三个平台适配
- 打开推荐流、刷、看当前、读评论、发评论、点赞、关注、发私信
- 回复评论（带 `strategy` 标注）、回复私信、收藏（带回读校验）
- 给主人分享视频（必须配置主人账号名）
- 发视频（CDP `DOM.setFileInputFiles` 上传）
- 做视频（分镜脚本 + ffmpeg 命令模板，带 `envCheck`）

**聊天**

- 网页版微信 / 网页版 QQ 适配
- 发文字、读消息、回复、发语音、发表情、主动找主人
- 发社交圈接口（平台无入口，返回明确错误）
- 语音通话如实返回不支持

**互相影响**

- 影响总线：所有模块的动作用于推动情绪、写思维树、进长期记忆
- 情绪反推行为：休息/求知/新鲜调节刷视频条数

**设置页**

- 11 个标签，全部功能可设置
- 短视频 10 个动作按钮、聊天 8 个动作按钮
- 健康快照、影响统计、思维树浏览

**发布物**

- README（中文，含真实状态标注）
- CONTRIBUTING（含"不许假成功"硬规矩）
- LICENSE（MIT）
- `.gitignore`（排除登录态与运行时数据）
- `package.json` 元数据补全

### 已知问题

- 短视频与聊天的选择器全部未经实机登录校准
- 本机未安装微信/QQ，聊天适配器未跑过真实成功路径
- 网页版微信/QQ 无朋友圈入口、无语音通话能力
- `postMoments` 已实现但两个平台都没有对应入口，调用必然返回明确错误