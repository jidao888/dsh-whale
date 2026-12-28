# QQ 通道（OneBot 11）

`src/chat.js` 是聊天适配器接口，真正的实现只有一条路：QQ，走 OneBot 11。
`src/onebot.js` 调协议端的 HTTP 接口发消息，`src/inbox.js` + `src/qqchat.js` 负责收消息
和自动回话。不靠浏览器，也不自动化桌面客户端。

## 要先准备什么

插件自己不带 QQ。要在 QQ 上说话，本机得有一个把 QQ 能力暴露成 OneBot 11 的协议端
（NapCat、LLOneBot、Lagrange 之类），并在它的设置里打开 HTTP 服务器（默认本机 3000）
和 WebSocket 服务器（默认 3001）。

然后到设置 → 聊天：

- **QQ 协议端**：填 HTTP 地址、access token、WebSocket 地址；填主人 QQ 号（消息只认这个人）。
- **QQ 登录**卡片：能自动找到 NapCat 时，直接出二维码，扫完就能用；找不到就在
  「全部设置」里填 `chat.napcatDir`，或者自己把协议端跑起来。
- 「收到消息自动回」默认开着：回话走当前模型，带上人格、情绪、生活状态和记忆，
  不会塞进编程会话。回话超时 `chat.replyTimeoutSeconds`（默认 60 秒）。

NapCat 的查找顺序：设置里的 `chat.napcatDir` → 环境变量 `DSH_WHALE_NAPCAT` →
`$DSH_HOME/napcat` → 数据目录旁的 `napcat/` → 家目录下常见位置。
登录走 NapCat 自己的管理页（`127.0.0.1:6099`），二维码是插件读它的登录接口后自己画的，
不经过外部图片服务。「启动 QQ」用 NapCat 目录自带的 node，没有再找系统 PATH 里的。

## 能做什么

| 动作 | 走哪条路 | 说明 |
|---|---|---|
| 发私聊文字 | `POST /chat/send`、`whale_chat send` | 调 `send_private_msg`；对方默认主人 QQ 号，没填就取好友列表第一个 |
| 主动找主人 | `POST /chat/seek`、`whale_chat seek` | 要先打开 `chat.seekOwner`。OneBot 这段直接发，不判断在线 |
| 看登录态 | `POST /chat/login`、`whale_chat login` | 调 `get_login_info`；没有正面证据就是 `loggedIn:false` |
| 看平台和能力 | `GET /chat/platforms`、`whale_chat platforms / capabilities` | 只有 `qq` 一个平台，能力矩阵由适配器自己声明 |
| 收消息并自动回 | 连 `chat.onebot.wsUrl` 的 WebSocket | 只认主人发来的私聊；按 message_id 去重；断了 15 秒后重连 |
| 发群消息 | `POST /chat/group`、`whale_chat group`、设置页「发到群」 | 要先填群号（`groupId`）；走 `send_group_msg`，返回 `groupId` 和 `messageId` |

`whale_chat send` 会先过联系协调（`contact.*`）：连着没回、刚说过、主人在聊天里，都会挡下并
说明原因；`force: true` 跳过协调。设置页的「发文字」直接调 `/chat/send`，不过协调。

## 做不到什么

这些动作接口都在，但 QQ 适配器没有实现——调用会返回 `ok:false` 和
「没有实现 xxx」，不会抛 TypeError，也不会假装发出去：

- 发语音、发表情、回复最后一条、语音通话、发社交圈（说说/朋友圈）。
- 读历史消息：OneBot 11 没有标准的私聊历史接口，`readMessages` 直接返回失败；
  要读得靠协议端自己的扩展接口。
- 群聊收消息：入站只处理 `message_type === 'private'`，群消息不会自动回。
- 群消息要自己填群号，不查群列表；发群不经过联系协调，也不记主动联系的额度。

不要为了凑能力去打开网页版或桌面客户端的自动化：QQ 网页版早已不是主路径，
桌面客户端没有 DOM，CDP 接不进去。

## 风险与边界

- 账号风控在平台侧。自动化发消息、主动找人可能触发验证码或限流，频率别拉满；
  不要群发。联系协调的默认额度（两小时一条、连发没回就收手）就是为了别烦到主人。
- access token 存在设置里，不出本机；NapCat 的登录凭证只在 `127.0.0.1:6099` 上换，
  不发给外部。
- 发出去的消息以协议端返回的 `message_id` 为准；没返回时结果里会写
  `verified:false`，不冒充已核对。
