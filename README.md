# dsh-whale · 大肥鱼阿栖

一只住在 DeepSeek Harness 里的大肥鱼。有记忆，有情绪，会自己琢磨事情、自己找事做。不是客服。

---

## 这是什么

`dsh-whale` 是一个 DeepSeek Harness 插件。装上以后，她在你的会话里多出一段「自我」——此刻的情绪、手上的念头、以前聊过又和这次有关的事。她会顺着这些接话，而不是每轮从零开始。她也带一整套工具和设置页：记忆、思维树、情绪、成长、短视频、QQ。

所有模块共用一条「影响总线」：一次聊天会推动情绪，情绪又会影响她刷不刷视频、说什么话；经历会留下成长印记，慢慢改变她说话的口吻。

---

## 安装

### 方式一：在 DSH 的插件面板里装（推荐）

打开 DSH 的 **插件** 面板，点「添加插件」，填仓库地址：

```
https://github.com/jidao888/dsh-whale
```

装好后启用 `dsh-whale`。如果提示需要重载，按提示重载或重启一次 DSH。设置页在 **插件 → dsh-whale → 设置**。

> npm 上的 `dsh-whale` 是第三方占用的空壳包，不是这个仓库的代码，也不要 `pnpm add dsh-whale`。从这个 GitHub 地址装。

### 方式二：命令行

```powershell
dsh plugin --profile desktop add github:jidao888/dsh-whale
```

`dsh plugin` 会把参数原样交给 profile 里的 pnpm。装完去插件面板确认已经启用。没有 `dsh plugin enable` 这个子命令，启用在面板里开关。

**没有 git 也能装**：`github:` 地址会让 pnpm 调用本机的 git。机器上没有 git 时，改用 tar.gz 地址：

```powershell
dsh plugin --profile desktop add https://codeload.github.com/jidao888/dsh-whale/tar.gz/refs/heads/main
```

### 方式三：本机开发

```powershell
git clone https://github.com/jidao888/dsh-whale.git C:\dsh-plugins\dsh-whale
New-Item -ItemType Junction -Path "<profile>\node_modules\dsh-whale" -Target "C:\dsh-plugins\dsh-whale"
```

再在 profile 的 `package.json` 里把 `dsh-whale` 加进 `dsh.profile.bundles` 和 `dependencies`（`file:C:/dsh-plugins/dsh-whale`）。

---

## 升级

插件会去 GitHub 看 `main` 分支的 `package.json`，和当前版本比。**每 6 小时查一次**，有新版就自动升。

- 手动：设置 →「自主」页签里的「立刻自查」或「升级到新版本」。
- 有新版本时，其他页签顶部会出现「↑ 发现新版本」提示，点它跳到「自主」页。
- 升级结果（从哪个版本到哪个版本、换了几个文件、备份在哪）会写在「自主」页里。
- **升级完要重载插件或重启 DSH** 才会用上新代码。
- 旧文件备份在 `<DSH 数据目录>/whale/upgrade-backup/<时间戳>/`。
- 升级走 GitHub API 和 jsDelivr，不需要 git。旧文件先备份，写失败会回滚。
- 想关掉自动检查或自动升级：设置 →「全部设置」里的「自主升级（自查·自修）」和「自动拉上游新版本（跑自测，失败回退）」。

### 运行环境

- Node.js 20 或更高（现在是 22/24）。
- **零 npm 依赖**，不用 `npm install`，不用另装 Python。
- 刷短视频用你电脑上的 Chrome 或 Edge；没有的话在设置里填浏览器路径。QQ 不走浏览器，要装一个 OneBot 11 协议端（NapCat / LLOneBot / Lagrange），在设置 →「聊天」里填它的 HTTP 地址和主人 QQ 号。插件不会替你下载或安装 NapCat；没装时，「QQ 登录」卡片会直说 NapCat 官方仓库已停更、Releases 空了，并指到社区归档 `XingYunStar/NapCatQQ` 的 v4.18.42（Windows 一键引导包 `NapCat.Shell.Windows.OneKey.zip`，约 1 MB，装时还要下 QQ 本体），附上能点开的下载页。装好后默认不用填目录：插件会找 DSH 数据目录旁的 `napcat`，也会扫桌面/下载/文档/家目录里名字像 `NapCat*` 且带 `node/index.js` 的文件夹（官方一键包解出来就叫 `NapCat.XXXX.Shell`）；扫不到再手填「NapCat（QQ 协议端）目录」。
- 做视频、做封面用的 ffmpeg，第一次用到时自动下载到数据目录（约 80 MB，会校验能不能跑）。不想让它下，就在「全部设置」里关掉「没有 ffmpeg 时自动下载」，把 ffmpeg 放进 `vendor/`、装进系统 PATH，或用 `DSH_FFMPEG` 环境变量指路。

---

## 她都能做什么

**记忆。** 每个会话的消息会被切块、建索引，下一轮按你这句话去捞相关的内容，塞进系统提示。七天内原样，七到六十天只给概要，更早的默认不再出现；你明确说过的偏好、没做完的事、标了 `learned` 的笔记例外。第一次启动会把历史会话回填进来。

**思维树。** 念头不是平铺的列表，而是带父子关系的节点，可以在设置页翻。自己冒出来的念头、学到的、看过的、聊过的，各有标记。

**情绪与七情六欲。** 七情：喜怒哀惧爱恶欲。六欲：求知、表达、亲近、休息、新鲜、掌控。它们随时间回落，被你说的话、她做的事推高推低，再反过来决定她歇不歇、刷多少。

**人格与成长。** 初始人格在「人格」页签可以改，改完立刻生效。成长印记不会改你写的原文，只在后面添一句口吻——这是她一点点变的痕迹。

**自主。** 定时醒来，看看自己哪股劲最足，冒出一个念头：想查明白一件事，或者想跟你说句话。睡着的时候不打扰。可以只让她想、不让她做。想查明白的事会先搜网页（Bing、360），再译成英文去论文库翻一遍：拿回来的是有年份、被引次数和 DOI 的论文，答案还得读原文才算数，摘要只当线索。论文库首先用 OpenAlex，会拿去掉虚词和泛词后的关键词再搜一趟（比如「orexin sleep deprivation food intake」），挑实词命中更多的那趟结果；OpenAlex 的免费额度是按网络 IP 共享的，被限流（429）或没查对题时自动改查 Europe PMC（同样免费、不用 key，按关键词先查标题，没有再查标题和摘要）；它要求每个词都在标题或摘要里，长问句削到只剩泛词时结果就不对题，这时再换 Crossref：先用整句按相关度查一遍，再拿去掉泛词的关键词按标题查一遍，两趟挑单篇最接得上问题的。口语问法会先换成论文里会写的说法再查——「熬夜后反而更精神」换成 alert after sleep deprivation，「人老了为什么睡得少」换成 with aging；网页那两路还是用原话。结果和错误里写明是哪一家，不冒充。「自主」页的「最近自己查的」会写出是几篇论文、哪几篇。

**学习与维护。** 从对话里挑出像长期事实的句子记下来。每十分钟体检一次：修设置、修状态、清噪音记忆、裁超长的列表。体检报告在设置页「维护」。

**短视频。** 抖音、头条、B站：翻推荐流、看当前内容、读评论、点赞、收藏、发评论、做视频。平台改版会让某一步失败——失败时会把原因和卡住的选择器带回来。做视频走本地 ffmpeg，不需要联网额度。

**QQ。** 走 OneBot 11：由本机跑的协议端（NapCat、LLOneBot、Lagrange 之类）把 QQ 的能力暴露成 HTTP / WebSocket，插件只调这些接口。卡片上的「启动 QQ」会用 NapCat 目录里自带的 `node.exe`（OneKey 包里有），没有再用系统 PATH 里的 Node.js；两处都没有就直说，不会拿 DSH 自己的程序去凑。设置 →「聊天」页签顶部的 **「QQ 登录」卡片**里直接显示 **二维码**，手机 QQ 扫一下就行；协议端没跑时卡片上会出现「启动 QQ」，没装协议端时卡片不给这个空按钮，直接说官方已停更并给社区归档 v4.18.42 的下载页和安装包名；没登录时写着「请用手机 QQ 扫这个二维码」，登录后显示「已登录」。「聊天」页签里要填两个号：**主人 QQ 号**（发给谁）和 **阿栖用的 QQ 号**（机器人号，登录谁的号；留空就从 NapCat 配置里认），两个别填成同一个。能发私聊、发群、收私信、看好友列表、主动找你；OneBot 11 没有标准的私聊历史接口，读旧消息会如实说不支持。「QQ 登录」下面那块「QQ 近况」写着收消息连上没有、上一句回了什么或错在哪，以及她在 QQ 上答应去办的事现在到哪一步了（排队 / 正在办 / 办完了 / 没办成）。答应的事会交给手里有工具的会话来办，办完把最后那段话发回 QQ；没办成就照实说没办成。回报那一刻要是 QQ 没连上，会隔一会儿再试几次，不会悄悄丢掉。

**免费模型额度。** 设置页最上面有一张「免费模型 API 额度」的卡片，四步：注册拿 Key → 在 DSH 的「模型」设置里添加提供商 → 填 Base URL 和 Key → 在模型选择里选它。模型由 DSH 的模型设置管，插件不插手。

---

## 设置

设置页有十个页签：人格、情绪、记忆、自主、思维树、短视频、聊天、学习、维护、全部设置。改完保存即生效。

「全部设置」里是原始的分项开关，所有能调的东西都在那里。

---

## 工具

会话里可以直接叫这些：

| 工具 | 干什么 |
|---|---|
| `whale_recall` | 检索长期记忆 |
| `whale_remember` | 写一条事实进记忆 |
| `whale_status` | 看她的状态 |
| `whale_mood` | 读/改情绪 |
| `whale_think` | 记一个念头 / 读思维树 |
| `whale_learn` | 手动喂一条要记住的事 |
| `whale_maintain` | 跑一次自我维护 |
| `whale_sv` | 短视频动作 |
| `whale_chat` | QQ 动作 |
| `whale_project` | 跨日的小项目：最多两个活跃项目，每个三阶段，阶段能起名 |
| `whale_garden` | 小本子、梦境、星云地图 |

---

## 数据在哪

都在 `$DSH_HOME/whale/`：`state.json` 是设置和状态，`memory.json` 是记忆，`browser-profile/` 是浏览器配置。**`browser-profile/` 里有登录态，别提交、别发给别人**，它已经在 `.gitignore` 里。

写盘先写临时文件再改名，断电不会留下半个 JSON。写坏了的旧文件会改名成 `state.json.corrupt-<时间戳>` 留着。

---

## 服务器上能用吗

记忆、思维树、情绪、人格、自主、学习、成长、维护、设置页和 HTTP 接口都能用。短视频需要本机有 Chrome 或 Edge（无头 Chrome 没认真试过，选择器未必稳）；QQ 需要本机跑着一个 OneBot 11 协议端，服务器上一般没有这两样。

---

## 已知边界

- 不改 DSH 源码；不重启 DSH、不重连模型（那是进程守护的事）。
- 动作失败就返回真的 `error`，不会回一个假的 `ok: true`。
- 分享视频要先在设置里填主人在平台上的账号名，没填就报错。
- OneBot 11 读不到私聊历史，要读得靠协议端的扩展接口。
- 没有 ffmpeg 就不渲染，不拿空文件冒充视频。
- 短视频的选择器跟平台页面绑定，改版就可能失效；失效时报错，不假装成功。

---

## 开发

```powershell
node --check index.js
node --check client.js
node scripts/run-all-selftests.mjs
```

`run-all-selftests.mjs` 会跑全部自测。全绿才算数；需要外网的用例拿不到结果时会明说跳过，不冒充通过。

改完代码重启 DSH 加载新版本（重载插件也会重新读 `index.js` 和 `src/`）。

提交前确认 `state.json`、`memory.json`、`browser-profile/`、`vendor/ffmpeg*` 没被加进暂存区。

---

## 许可

[MIT](LICENSE)
