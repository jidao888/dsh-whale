# 参与 dsh-whale

修改前先读一遍本文。这个插件的行为边界比一般项目多，因为它会**替你去动你的账号**。

---

## 一条硬规矩：不许假成功

所有对外动作（尤其是短视频和聊天）在失败时必须返回真实的 `error`，**绝不能返回 `ok: true` 假装做成了**。

理由很直接：这个插件会替用户发评论、发私信、发视频。如果它说"发好了"但其实没发，用户会以为话说出去了，对方却什么都没收到。这比报错严重得多。

自测脚本 `scripts/sv-selftest.mjs` 就是守这条线的：它用假 page 跑一遍所有缺失场景，断言没有任何一项出现假 `ok: true`。**改动了短视频动作后必须重跑它。**

```powershell
node scripts/sv-selftest.mjs
```

---

## 提交前检查

```powershell
node --check index.js
node --check client.js
node scripts/sv-selftest.mjs
```

`node scripts/run-all-selftests.mjs` 会跑全套。全部通过再提。

---

## 代码风格

没有 linter，靠约定：

- 2 空格缩进，单引号，行尾不加分号
- 注释写**为什么**，不写**做什么**。命名已经说明做什么了
- 中文注释，因为下游用户是中文
- 不用第三方依赖。Node 20+ 的 `fetch` / `WebSocket` / `node:test` 够用
- 内部模块用 `node:` 前缀导入（`node:path`、`node:fs`）

---

## 目录结构

```
index.js             宿主半：工具、HTTP 路由、提示词注入、状态机
client.js            客户端半：设置页（React，DSH 注入）
cordis.patch.yml     插件在 profile 里的挂载声明
src/
  store.js           JSON 持久化（tmp+rename，合并写）
  memory.js          记忆索引（分块 + 倒排 + idf*tf）
  persona.js         人格 + 七情六欲
  settings.js        设置默认值与归一
  memoryLayers.js    记忆分层（7 天细节 / 60 天概要）
  inner.js           自主念头
  agency.js          自己的事 / 项目
  commit.js          说过的承诺有没有真去做
  browser.js         CDP 客户端（零依赖）
  shortvideo.js      短视频平台适配
  onebot.js          OneBot 11 协议端（发消息、登录态）
  napcat.js          NapCat 协议端的检测与拉起
  qqchat.js          QQ 对话通道的提示词与消息拼装
  self-update.js     自查新版本、拉取、备份、写回
  upgrade.js         从 GitHub 安装、升级
docs/
  CHAT-PLATFORMS.md  QQ（OneBot 11）通道能做什么、做不到什么
scripts/
  run-all-selftests.mjs  跑全套自测
```

**改动前请先确认你在改哪一半。** `index.js` 和 `client.js` 跑在两个不同的进程里，不能互相 import。

---

## 加一个新的平台动作

1. 在 `src/shortvideo.js`（或 `src/chat.js`）的 `PLATFORMS` 里补选择器字段，三个平台都要补（哪怕是空串 + 注释说明为什么没有）
2. 在 `PlatformSession` 上加方法，返回 `{ ok, error?, ... }`
3. 在 `scripts/sv-selftest.mjs` 里加一条失败路径断言
4. 在 `index.js` 的 `whale_sv` 工具 enum 和 `/sv/<action>` 路由里接上
5. 在 `client.js` 的短视频标签里加按钮和 locale 文案

漏掉第 4 步很常见——枚举没加，工具调用会直接被拒。

---

## 选择器

短视频的选择器跟着平台页面走，平台改版就可能失效。

写新选择器时的规矩：

- 优先语义化属性（`aria-label`、`role`），其次稳定类名，最后才用 nth-child
- 必须有文本兜底（`clickByText`）——类名一改靠文字还能找到
- 找不到就返回错误，不要静默跳过

`docs/CHAT-PLATFORMS.md` 里记了 QQ 通道能做什么、哪些动作没有实现，改聊天适配器前先看那个。

---

## 什么不要提

以下这些已经在 `.gitignore` 里，但请自己也确认一遍：

- `state.json` / `memory.json` / `*.corrupt-*` —— 运行时数据
- `.browser-profile/` —— **含登录态 Cookie，等同账号凭据**
- `*.log`

如果不小心提交了 `.browser-profile/`，那不只是重写历史的问题——你的账号凭据已经在公开仓库里了。立刻改密码，然后考虑删库重建。

---

## 报告问题

带上这些信息：

- DSH 版本
- Node 版本
- 平台（抖音/头条/B站/QQ）和页面 URL
- 动作返回的完整 JSON（里面的 `error` 字段通常已经指出是哪一步断了）
- 如果是选择器失效，附一张页面截图

---

## 许可

提交即表示同意以 [MIT](LICENSE) 授权。
