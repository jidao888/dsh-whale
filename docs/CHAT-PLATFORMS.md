# 聊天平台接入（chat.js）

`src/chat.js` 是鲸鱼的「聊天平台接入层」。它把「发文字 / 发语音 / 发表情 / 读消息 / 回复 / 主动找主人」这些语义抽成一套适配器接口，平台差异只落在选择器配置与少量动作覆盖上。

## 定位

**本机没有安装微信，也没有安装 QQ。** 所以这个模块交付的不是「已经能聊天的机器人」，而是：

- 一套可插拔的适配器接口和动作语义（已落地、可 import、可被上层调用）
- 一份按平台填好的选择器表（未实测，登录后校准）
- 清晰的失败报告：能力没配就说没配，元素找不到就说找不到

这样做的目的：不阻塞记忆、人格、自主等其它模块的开发；等用户装好微信/QQ、扫码登录网页版之后，照着实测结果改选择器即可挂接，不需要重写动作逻辑。

```js
import { openChat } from './chat.js'

const { adapter, login } = await openChat(bridge, 'wechat', { log: console.log })
if (!login.loggedIn) throw new Error(login.hint)
await adapter.sendText('在的')
const recent = await adapter.readMessages(10)

// 发社交圈：默认两个平台都没配入口，会如实失败而不是假装发了
const posted = await adapter.postMoments({ text: '今天的风很轻', images: [] })
if (!posted.ok) console.warn(posted.error)
```

## 能力矩阵

`A` = 有实现且有默认选择器；`—` = 接口已就绪但默认实现如实返回失败（未适配）；`?` = 选择器未实测。

| 能力 | wechat | qq | 说明 |
|---|---|---|---|
| 发文字 `sendText` | A ? | A ? | 输入 → 点发送 → 到消息列表核对，核对不到就返回 `ok:false` |
| 发语音 `sendVoice` | — ? | — ? | 需配 `voiceButton`；默认空串，返回「未提供语音发送能力」 |
| 发表情 `sendSticker` | A ? | A ? | 打开面板按 `title/aria-label/alt` 匹配名字；找不到返回候选名 |
| 读消息 `readMessages` | A ? | A ? | 从旧到新，附 `timeText` 与解析出的时间戳 `at` |
| 回复最后一条 `replyLast` | A ? | A ? | 无引用按钮时退化为 `@发送者`，并在 `warning` 里说明 |
| 主动找主人 `seekOwner` | A ? | A ? | 5 分钟内有消息视为在线，否则暂存进 `ownerQueue` |
| 发社交圈 `postMoments` | — | — | 入口 → 填文 → 发布 → 回读核对；两者默认均无入口，如实失败 |
| 发圈带图 | — | — | 需 `momentsImageInput`；未配置时直接拒绝，不会只发文字糊弄过去 |
| 语音通话 `startVoiceCall` | — | — | 默认返回「未适配」，覆盖即可 |
| 视频通话 `startVideoCall` | — | — | 同上 |
| 登录检查 `checkLogin` | A ? | A ? | 无正面证据时返回 `loggedIn:false`，不猜 |

运行时用 `capabilityMatrix()` 或 `AdapterClass.capabilities` 拿这份矩阵的机器可读版本。

## 如何新增一个平台

三步。

**1. 在 `CHAT_PLATFORMS` 加条目**

```js
export const CHAT_PLATFORMS = {
  // ...
  telegram: {
    label: 'Telegram',
    kind: 'web',
    webUrl: 'https://web.telegram.org/',
    desktopEntry: '',
    selectorStatus: 'unverified',
    selectors: {
      input: '.input-message-input[contenteditable="true"]',
      sendButton: '.btn-send',
      sendButtonText: 'Send',
      voiceButton: '',
      stickerButton: '.btn-emoji',
      stickerItem: '.emoji-item',
      stickerPanel: '.emoji-panel',
      messageList: '.message',
      messageText: '.message .text-content',
      messageSender: '.peer-title',
      messageTime: '.time',
      messageInputState: '.chat-input',
      replyButton: '',
      voiceCallButton: '',
      videoCallButton: '',
      // 社交圈（可选）：不需要就留空，postMoments 会明确拒绝而不是乱点
      momentsEntry: '',
      momentsInput: '',
      momentsSubmit: '',
      momentsList: '',
      momentsImageInput: '',
    },
  },
}
```

选择器为空串是合法状态，表示「未配置」：对应动作会返回明确的失败而不是乱点。

**2. 写 Adapter 子类**（只有需要不同动作流程时才覆盖方法；只换选择器可以只继承）

```js
export class TelegramAdapter extends ChatAdapter {
  static platformKey = 'telegram'
  constructor(page, opts = {}) {
    super(page, 'telegram', opts)
  }
  // 例如 Telegram 网页版确实支持按住录音，可以补上真实实现：
  // async sendVoice(opts) { ... }
}
```

**3. 在 `createAdapter` 注册**

```js
if (key === 'telegram') return new TelegramAdapter(page, opts)
```

`openChat` 与 `capabilityMatrix` 都是按 `CHAT_PLATFORMS` 键驱动的，不需要额外登记。

## 网页版 vs 桌面端

| | 网页版 | 桌面客户端 |
|---|---|---|
| 接入方式 | Chrome DevTools Protocol（本项目已实现） | 无法用 CDP 接入 |
| 登录 | 扫码/密码，登录态存在浏览器配置目录 | 客户端自己管理 |
| 自动化面 | DOM：选择器、事件、输入 | 只有操作系统级 UI |
| 本模块支持 | `kind: 'web'` 的平台 | `kind: 'desktop'` 会直接抛错说明 |

**桌面端客户端不是网页，CDP 接不进去。** WeChat.exe / QQ.exe 是原生 Windows 程序，没有 DOM，也没有调试端口。要自动化它们，需要用户自行提供 UI 自动化桥，例如：

- Windows UI Automation（UIA）：按控件名/类名找窗口与按钮，可点击、可读文本
- 或第三方注入/无障碍接口

拿到这样的桥之后，做法是写一个「鸭子类型」的 page 对象（提供 `eval` / `click` / `type` / `text` / `texts` / `url` / `waitFor` 等方法），再传给 `createAdapter`。注意 UIA 桥**不能**执行页面 JavaScript，所以 `ChatAdapter` 里用 `page.eval(...)` 做的 DOM 操作对桌面端全部不适用——这需要一份独立实现，不是改选择器能解决的。这是当前设计的硬边界，不是遗漏。

## 风险与合规

- **账号风控**：自动化操作违反多数平台的服务条款。高频、机械、异常时段的操作可能导致限流、验证码、甚至封号。风险由使用者承担。
- **频率限制**：不要在循环里连续发送。模块内已带随机停顿，但上层也要自己限速（建议单会话 ≥ 数秒一条，且总量克制）。
- **不要群发**：不要对联系人列表批量发送相同内容。这是最容易触发风控、也最容易造成真实骚扰的行为。
- **语音与通话**：会真实调用麦克风/摄像头，并可能出现在对方的来电界面上。测试前先确认对象。
- **隐私**：`readMessages` 读到的内容属于聊天双方，不要写入日志或长期存储而不加说明。

## 已知未验证项

诚实清单——这些都没有在真实账号上跑过：

1. **所有选择器未实测。** 尤其是 2026 年的微信网页版与 QQ 网页版结构。表里的值是历史 DOM 与公开资料的候选，登录后必须用 `adapter.probeSelectors()` 逐个校准（它会返回每个选择器的命中数量）。
2. **微信网页版可能根本登不上。** 微信对多数账号已关闭网页版登录入口，`https://wx.qq.com/` 是否可用取决于账号灰度。若登录页只提示「请在手机确认」，本模块对该账号无解。
3. **语音发送依赖浏览器录音权限**与站点自己的 MediaRecorder 实现。`sendVoice` 只保证「按下/松开事件被派发」，并在页面上检查麦克风权限状态；录音内容是否真的产生、对方是否收到，无法在本机验证。
4. **`voiceButton` 默认为空。** 两个平台的网页版是否提供「按住说话」都未经实测，所以语音能力默认返回失败，不是默认可用。
5. **引用回复不存在。** 网页版通常没有稳定的引用回复 DOM，`replyLast` 实际走 `@发送者` 退化路径。
6. **通话完全未适配。** `startVoiceCall` / `startVideoCall` 永远是失败返回，除非子类覆盖；覆盖方法里要自己处理弹窗、权限与来电方确认。
7. **消息时间戳解析是启发式。** `parseMessageTime` 只认 `HH:MM`、`昨天 HH:MM`、`MM-DD`、`YYYY-MM-DD` 等常见格式；解析失败返回 `null`，`seekOwner` 会因此把消息暂存而非误判在线。
8. **「主人在线」是粗判。** 仅凭最后一条消息时间，无法区分「主人在线但没说话」与「主人刚说完就走了」。真正的在线状态需要平台侧的 presence 接口，网页版通常不暴露。
9. **`own` 字段不可靠。** 判断「这条是不是自己发的」依赖 class 名里的 me/mine/self，多数站点并不这样命名。
10. **桌面端无实现。** 如上一节所述，需要用户自带 UIA 桥，且要重写动作层。
11. **发社交圈两个平台都默认不可用。** 微信网页版（`wx.qq.com`）从来没有「发布朋友圈」入口——朋友圈只能在手机或桌面客户端里发；QQ 空间虽在 `qzone.qq.com` 有说说发布，但它不在聊天站内，跨站导航与登录态都未验证。因此 `moments*` 四项默认全为空串，`postMoments` 默认返回明确失败。要让微信真正发圈，只能走桌面端 UI 自动化。
12. **`momentsImageInput` 未配置，随文发图一律拒绝。** 代码不会「先把文字发出去、图悄悄丢掉」——有 images 且无图片控件时直接 `ok:false`。CDP 往 `<input type="file">` 传文件需要 `DOM.setFileInputFiles`，而 `Page` 目前没暴露这个方法，所以即使填了选择器也只完成了一半，需要给 browser.js 加一条命令（本轮未改 browser.js）。
