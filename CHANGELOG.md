# 更新日志

格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [未发布]

### 计划

- 聊天：桌面端 UIA 桥，才可能有朋友圈与语音通话
- 短视频：选择器实机校准，补齐抖音/B站改版后的新选择器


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