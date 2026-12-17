/**
 * 聊天平台接入层：微信 / QQ。
 *
 * 为什么是「适配器」而不是「写死一套动作」：
 * - 本机没装微信/QQ，也连不上它们的服务，这里能交付的只有接口与语义。
 * - 各平台网页版 DOM 每年都在变，把差异收进 CHAT_PLATFORMS 表 + Adapter 子类，
 *   用户登录后照着实测结果改选择器即可，不用动动作逻辑。
 * - 桌面端（WeChat.exe / QQ.exe）根本不是网页，CDP 接不进去。这里只留 web 通道，
 *   桌面端由使用者自行提供 UI 自动化桥（Windows UIA 之类）后替换 page 适配层。
 *
 * 设计原则（与 shortvideo.js 一致）：
 * 1. 所有动作返回结构化结果 { ok, ... }，失败时带 error 说真实原因。
 * 2. 选择器没配置、元素找不到、结果核对不了，都如实失败，绝不假装成功。
 * 3. 「主动找主人」是独立语义（seekOwner），不混进 sendText：它要判断主人在不在线。
 *
 * 依赖：只用 node 内置能力 + ./browser.js 的 Page/delay，无 npm 依赖。
 */

import { delay } from './browser.js'

/**
 * 平台表：每个平台的选择器与入口地址。改版后只动这里。
 *
 * 选择器约定：
 * - 值是原生 CSS 选择器，可以是逗号分隔的候选组，querySelector 取第一个命中的。
 * - 空字符串表示「未配置 / 桌面端需另行适配」，动作会直接返回明确失败，不会乱点。
 *
 * 重要：2026 年的微信/QQ 网页版结构未经实测。下面是按公开资料与历史 DOM 写的
 * 候选值，登录后必须用 probeSelectors() 校准。selectorStatus 就是用来提醒这件事的。
 */
export const CHAT_PLATFORMS = {
  wechat: {
    label: '微信',
    // 网页版。注意：微信网页版对多数账号已关闭登录入口，能否扫码取决于账号灰度。
    kind: 'web',
    webUrl: 'https://wx.qq.com/',
    // 桌面端（WeChat.exe）不是网页，无法通过 CDP 连接。留空表示未接入。
    desktopEntry: '',
    selectorStatus: 'unverified',
    selectors: {
      // 输入区：老版网页微信是 contenteditable 的 #editArea。
      input: '#editArea, div[contenteditable="true"], textarea[placeholder*="输入"]',
      // 发送按钮：老版是 a.btn_send，新版结构未知，故并列给一个按文本兜底的入口。
      sendButton: 'a.btn_send, button[class*="send"]',
      sendButtonText: '发送',
      // 语音：网页版微信默认不提供「按住说话」，这里保留选择器位，未实测。
      voiceButton: '',
      // 表情：老版是 .btn_emoji。
      stickerButton: '.btn_emoji, [class*="emoji"]',
      stickerItem: '[class*="emoji"] img, .emotion img, [data-emoji]',
      stickerPanel: '.emoji_panel, [class*="emoji-panel"]',
      // 消息列表：老版聊天区是 .chat_bd。
      messageList: '.chat_bd .message, .message_list .message, [class*="message-item"]',
      messageText: '.js_message_plain, [class*="message-text"], .content',
      messageSender: '.title_name, [class*="nickname"]',
      messageTime: '.message_sys .time, .time, [class*="time"]',
      messageInputState: '.chat_list, .chatList, .chat_bd',
      // 引用回复按钮：网页版微信基本没有，留空则 replyLast 退化为 @发送者。
      replyButton: '',
      // 通话入口：网页版没有，必须由子类覆盖 startVoiceCall。
      voiceCallButton: '',
      videoCallButton: '',
      // 朋友圈：网页版微信从来没有「发布朋友圈」入口（朋友圈只能在手机/桌面客户端里发）。
      // 四项全留空，postMoments 会如实返回「该平台未提供朋友圈发布入口」。
      // 想支持得靠桌面端 UI 自动化桥（Windows UIA），不是改选择器能解决的。
      momentsEntry: '',
      momentsInput: '',
      momentsSubmit: '',
      momentsList: '',
      // 可选：图文发布时的图片选择控件。留空 = 不支持随文发图，postMoments 会如实拒绝。
      momentsImageInput: '',
    },
  },
  qq: {
    label: 'QQ',
    // web2.qq.com 是历史网页版入口；im.qq.com 是下载页，不是网页客户端。
    kind: 'web',
    webUrl: 'https://web2.qq.com/',
    desktopEntry: '',
    selectorStatus: 'unverified',
    selectors: {
      // 网页 QQ 输入区历史上是 #chat_input / .chat-input，具体以实测为准。
      input: '#chat_input, .chat-input, div[contenteditable="true"], textarea[placeholder*="输入"]',
      sendButton: '.chat-btn-send, button[class*="send"]',
      sendButtonText: '发送',
      // 网页 QQ 曾支持按住说话；2026 年结构未知，置空待校准。
      voiceButton: '',
      stickerButton: '[class*="face"], [class*="emoji"]',
      stickerItem: '[class*="face"] img, .face img, [data-emoji]',
      stickerPanel: '.face-panel, [class*="face-panel"]',
      messageList: '.chat-message, [class*="message-item"], li[class*="msg"]',
      messageText: '.msg-content, [class*="message-text"], .content',
      messageSender: '.msg-name, [class*="nickname"]',
      messageTime: '.msg-time, .time, [class*="time"]',
      messageInputState: '.chat-list, .chatList, [class*="chat-main"]',
      // 网页 QQ 右键菜单里有「回复」，但依赖上下文菜单，DOM 未实测，先留空。
      replyButton: '',
      voiceCallButton: '',
      videoCallButton: '',
      // QQ 空间：网页版（qzone.qq.com）确实有说说发布，但需要单独导航到空间站，
      // 不是 web2.qq.com 聊天页的一部分。2026 年结构未实测，四项留空待校准。
      momentsEntry: '',
      momentsInput: '',
      momentsSubmit: '',
      momentsList: '',
      // 可选：图文发布时的图片选择控件。留空 = 不支持随文发图，postMoments 会如实拒绝。
      momentsImageInput: '',
    },
  },
}

/** 能力名称 → 用户可读说明。文档里的能力矩阵也按这个口径。 */
const CAPABILITY_LABELS = {
  text: '发文字',
  voice: '发语音（按住录音）',
  sticker: '发表情',
  read: '读最近消息',
  reply: '回复最后一条',
  seekOwner: '主动找主人',
  checkLogin: '登录态检查',
  voiceCall: '语音通话',
  videoCall: '视频通话',
  moments: '发社交圈（朋友圈 / 说说）',
}

/** 页面上按可见文字点按钮：原生 CSS 没有 :has-text()，只能遍历匹配。 */
async function clickByText(page, selector, text) {
  if (!text) return false
  const expression = `(() => {
    const wanted = ${JSON.stringify(String(text))};
    const nodes = document.querySelectorAll(${JSON.stringify(selector || 'button, [role="button"], a, span, div')});
    for (const el of nodes) {
      const label = (el.innerText || '').trim();
      if (!label) continue;
      if (label === wanted || label.startsWith(wanted)) {
        if (el.querySelector('button, [role="button"]')) continue;
        el.scrollIntoView({ block: 'center' });
        el.click();
        return true;
      }
    }
    return false;
  })()`
  return Boolean(await page.eval(expression).catch(() => false))
}

/**
 * 把聊天界面里的时间文本解析成时间戳，用来粗判「主人多久没说话」。
 * 支持：HH:MM、今天 HH:MM、昨天 HH:MM、MM-DD、年-月-日。
 * 解析不出来返回 null —— 上层必须把 null 当「不知道」，不能当「离线」也不能当「在线」。
 */
export function parseMessageTime(text, now = Date.now()) {
  const raw = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (!raw) return null
  const base = new Date(now)
  const year = base.getFullYear()
  const hm = raw.match(/(\d{1,2}):(\d{2})/)
  const full = raw.match(/(\d{4})[-/年.](\d{1,2})[-/月.](\d{1,2})/)
  if (full) {
    const at = new Date(Number(full[1]), Number(full[2]) - 1, Number(full[3]),
      hm ? Number(hm[1]) : 0, hm ? Number(hm[2]) : 0)
    return Number.isNaN(at.getTime()) ? null : at.getTime()
  }
  const md = raw.match(/(\d{1,2})[-/月](\d{1,2})/)
  if (md && !hm) {
    const at = new Date(year, Number(md[1]) - 1, Number(md[2]))
    return Number.isNaN(at.getTime()) ? null : at.getTime()
  }
  if (hm) {
    const at = new Date(year, base.getMonth(), base.getDate(), Number(hm[1]), Number(hm[2]))
    if (raw.includes('昨天')) at.setDate(at.getDate() - 1)
    return Number.isNaN(at.getTime()) ? null : at.getTime()
  }
  return null
}

/**
 * 聊天适配器基类。
 *
 * 一个实例持有一个 Page（网页版标签页）与一份平台选择器配置。
 * 子类只负责填选择器 / 覆盖个别动作；通用流程在这里，避免每个平台抄一遍。
 */
export class ChatAdapter {
  /**
   * @param {import('./browser.js').Page} page 已连上的页面
   * @param {string} platformKey CHAT_PLATFORMS 的键
   * @param {{log?: Function}} [opts]
   */
  constructor(page, platformKey, { log } = {}) {
    this.page = page
    this.key = platformKey
    this.spec = CHAT_PLATFORMS[platformKey]
    this.log = log ?? (() => {})
    if (!this.spec) throw new Error(`未知聊天平台: ${platformKey}`)
    /** 主人不在线时攒下的消息，等下次判定在线再发。 */
    this.ownerQueue = []
    /** 判定「在线」的窗口：最近一条消息在这么久以内就算在线。 */
    this.onlineWindowMs = 5 * 60 * 1000
  }

  get selectors() {
    return this.spec.selectors ?? {}
  }

  get label() {
    return this.spec.label ?? this.key
  }

  /** 该适配器实际支持的能力。有选择器才算支持，空字符串不算。 */
  static get capabilities() {
    const key = this.platformKey
    const spec = key ? CHAT_PLATFORMS[key] : null
    if (!spec) return []
    const sel = spec.selectors ?? {}
    const list = ['checkLogin']
    if (sel.input) list.push('text')
    if (sel.input && sel.messageList) list.push('read')
    if (sel.input) list.push('reply')
    if (sel.input) list.push('seekOwner')
    if (sel.voiceButton) list.push('voice')
    if (sel.stickerButton && sel.stickerItem) list.push('sticker')
    if (sel.voiceCallButton) list.push('voiceCall')
    if (sel.videoCallButton) list.push('videoCall')
    if (sel.momentsEntry && sel.momentsInput && sel.momentsSubmit) list.push('moments')
    return list
  }

  /** 实例视角的能力列表，附中文说明，便于上层/文档展示。 */
  capabilities() {
    const keys = this.constructor.capabilities
    return keys.map((key) => ({ key, label: CAPABILITY_LABELS[key] ?? key }))
  }

  /** 元素是否存在（空选择器直接 false）。 */
  async #exists(selector) {
    if (!selector) return false
    return Boolean(await this.page.eval(
      `(() => Boolean(document.querySelector(${JSON.stringify(selector)})))()`,
    ).catch(() => false))
  }

  /** 清空输入框（含 contenteditable），避免把内容叠加到草稿上。 */
  async #clearInput(selector) {
    return this.page.eval(
      `(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return false;
        el.focus();
        if ('value' in el && typeof el.value === 'string') {
          el.value = '';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
          el.textContent = '';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        return true;
      })()`,
    ).catch(() => false)
  }

  /** 读输入框当前内容，用来核对「发完之后有没有清空」。 */
  async #inputValue(selector) {
    return this.page.eval(
      `(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return null;
        if ('value' in el && typeof el.value === 'string') return el.value;
        return el.innerText ?? el.textContent ?? '';
      })()`,
    ).catch(() => null)
  }

  /** 点发送：先按选择器，失败再按文字兜底。 */
  async #pressSend() {
    const sel = this.selectors
    if (await this.#exists(sel.sendButton)) {
      try {
        await this.page.click(sel.sendButton, { timeoutMs: 3000 })
        return 'selector'
      } catch {}
    }
    if (await clickByText(this.page, 'button, [role="button"], a, span', sel.sendButtonText)) {
      return 'text'
    }
    return null
  }

  /**
   * 发一条文字消息。
   *
   * 结果里 verified 表示「消息列表里确实看到了这条」。看不到就当没发成，
   * 因为「点了发送按钮」和「消息真的出去了」是两件事。
   */
  async sendText(text) {
    const body = String(text ?? '').trim()
    if (!body) return { ok: false, error: '消息内容为空' }
    const sel = this.selectors
    if (!sel.input) {
      return { ok: false, error: `该平台适配器未提供文字发送能力：未配置输入框选择器（${this.label}）` }
    }
    try {
      await this.page.click(sel.input, { timeoutMs: 5000 }).catch(() => {})
      await this.#clearInput(sel.input)
      await delay(200 + Math.random() * 200)
      await this.page.type(sel.input, body)
      await delay(300 + Math.random() * 300)
      const pressed = await this.#pressSend()
      if (!pressed) {
        return {
          ok: false,
          error: '找不到发送按钮，平台可能改版了',
          drafted: body,
          hint: '用 probeSelectors() 校准 sendButton / sendButtonText',
        }
      }
      // 等消息落屏再核对
      await delay(900 + Math.random() * 600)
      const remaining = await this.#inputValue(sel.input)
      const cleared = !remaining
      const messages = await this.readMessages(5)
      const seen = messages.messages?.some((item) => item.text.includes(body.slice(0, 20)))
      if (seen) return { ok: true, sent: body, verified: true, submit: pressed }
      if (!sel.messageList) {
        return {
          ok: false,
          error: '已尝试输入并发送，但未配置消息列表选择器，无法核对是否真的发出',
          sent: body,
          attempted: true,
        }
      }
      return {
        ok: false,
        error: '点击了发送但消息列表里没有出现这条内容，可能未发出或消息列表选择器不对',
        sent: body,
        attempted: true,
        inputCleared: cleared,
        hint: '用 probeSelectors() 校准 messageList / messageText',
      }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error), sent: body }
    }
  }

  /**
   * 发语音：按住语音按钮 recordSeconds 秒再松开。
   *
   * 这是 DOM 事件的模拟（pointerdown/mousedown → 等待 → pointerup/mouseup），
   * 真实录音是否成功取决于浏览器麦克风权限与页面自己的录音实现，这里只能
   * 报告「按钮按下/松开是否成功」，不能替平台保证录音真的产生了。
   */
  async sendVoice(opts = {}) {
    const recordSeconds = Math.max(1, Math.min(60, Number(opts.recordSeconds) || 3))
    const sel = this.selectors
    if (!sel.voiceButton) {
      return {
        ok: false,
        error: '该平台适配器未提供语音发送能力：未配置语音按钮选择器',
        hint: '桌面端或网页版改版后需按实际 DOM 填写 selectors.voiceButton',
      }
    }
    try {
      const probe = await this.page.eval(
        `(async () => {
          const out = { mediaDevices: Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) };
          try {
            if (navigator.permissions && navigator.permissions.query) {
              const status = await navigator.permissions.query({ name: 'microphone' });
              out.permission = status.state;
            }
          } catch { out.permission = 'unknown'; }
          return out;
        })()`,
      ).catch(() => ({ mediaDevices: false, permission: 'unknown' }))
      if (probe.permission === 'denied') {
        return {
          ok: false,
          error: '浏览器已拒绝麦克风权限，无法录音',
          hint: '在浏览器地址栏的站点权限里放行麦克风后重试',
        }
      }
      const pressed = await this.page.eval(
        `(() => {
          const el = document.querySelector(${JSON.stringify(sel.voiceButton)});
          if (!el) return false;
          el.scrollIntoView({ block: 'center' });
          const rect = el.getBoundingClientRect();
          const init = {
            bubbles: true, cancelable: true, view: window,
            clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
            button: 0, buttons: 1,
          };
          if (typeof PointerEvent !== 'undefined') {
            el.dispatchEvent(new PointerEvent('pointerdown', {
              ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true,
            }));
          }
          el.dispatchEvent(new MouseEvent('mousedown', init));
          return true;
        })()`,
      )
      if (!pressed) {
        return {
          ok: false,
          error: '找不到语音按钮，语音未发送',
          hint: '用 probeSelectors() 校准 voiceButton',
        }
      }
      this.log(`按住语音按钮 ${recordSeconds} 秒`)
      await delay(recordSeconds * 1000)
      const released = await this.page.eval(
        `(() => {
          const el = document.querySelector(${JSON.stringify(sel.voiceButton)});
          if (!el) return false;
          const rect = el.getBoundingClientRect();
          const init = {
            bubbles: true, cancelable: true, view: window,
            clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
            button: 0, buttons: 0,
          };
          if (typeof PointerEvent !== 'undefined') {
            el.dispatchEvent(new PointerEvent('pointerup', {
              ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true,
            }));
          }
          el.dispatchEvent(new MouseEvent('mouseup', init));
          el.dispatchEvent(new MouseEvent('click', { ...init, buttons: 0 }));
          return true;
        })()`,
      )
      await delay(1200)
      const messages = await this.readMessages(3)
      // 语音消息通常是 "[语音]" 占位，或列表里多出一条非文本节点。
      const sawVoice = messages.messages?.some(
        (item) => /语音|voice|\[语音\]/i.test(item.text) || !item.text,
      )
      return {
        ok: Boolean(released),
        recordedSeconds: recordSeconds,
        mediaDevices: probe.mediaDevices,
        permission: probe.permission ?? 'unknown',
        verified: Boolean(sawVoice),
        warning: sawVoice
          ? '已在 DOM 里完成按住/松开，并看到疑似语音消息；仍不保证录音内容有效'
          : '已在 DOM 里完成按住/松开，但没在消息列表里看到语音消息，可能录音权限/设备不可用',
      }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error), recordedSeconds: recordSeconds }
    }
  }

  /**
   * 发表情：先点开表情面板，再按名字（title / aria-label / alt / 文本）找表情并点击。
   * 名字是模糊匹配，找不到会返回面板里能看到的候选名，方便用户改成正确的名字。
   */
  async sendSticker(name) {
    const wanted = String(name ?? '').trim()
    if (!wanted) return { ok: false, error: '表情名为空' }
    const sel = this.selectors
    if (!sel.stickerButton) {
      return { ok: false, error: '该平台适配器未提供表情发送能力：未配置表情按钮选择器' }
    }
    if (!sel.stickerItem) {
      return { ok: false, error: '该平台适配器未配置表情项选择器，无法定位具体表情' }
    }
    try {
      const opened = await this.page.eval(
        `(() => { const el = document.querySelector(${JSON.stringify(sel.stickerButton)}); if (!el) return false; el.click(); return true })()`,
      ).catch(() => false)
      if (!opened) {
        return { ok: false, error: '找不到表情入口按钮，无法打开表情面板' }
      }
      await delay(600 + Math.random() * 400)
      const result = await this.page.eval(
        `(() => {
          const wanted = ${JSON.stringify(wanted)};
          const nodes = Array.from(document.querySelectorAll(${JSON.stringify(sel.stickerItem)}));
          const labelOf = (el) => (el.getAttribute('title') || el.getAttribute('aria-label')
            || el.getAttribute('alt') || (el.innerText || '').trim() || '').trim();
          const names = nodes.map(labelOf).filter(Boolean).slice(0, 30);
          const hit = nodes.find((el) => {
            const label = labelOf(el);
            return label && (label === wanted || label.includes(wanted));
          });
          if (!hit) return { clicked: false, candidates: names };
          hit.scrollIntoView({ block: 'center' });
          hit.click();
          return { clicked: true, matched: labelOf(hit) || wanted };
        })()`,
      )
      if (!result?.clicked) {
        return {
          ok: false,
          error: `表情面板里没找到名为「${wanted}」的表情`,
          candidates: result?.candidates ?? [],
          hint: '表情名通常来自 title/alt 属性，用 probeSelectors() 看实际有哪些',
        }
      }
      await delay(800 + Math.random() * 400)
      return { ok: true, name: wanted, matched: result.matched }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error), name: wanted }
    }
  }

  /**
   * 读最近 limit 条消息（从旧到新）。
   * 每条尽量抽出 发送者 / 正文 / 时间文本 / 解析后的时间戳（解析不出是 null）。
   */
  async readMessages(limit = 20) {
    const sel = this.selectors
    const count = Math.max(1, Math.min(200, Number(limit) || 20))
    if (!sel.messageList) {
      return { ok: false, error: '该平台适配器未配置消息列表选择器，无法读取消息', count: 0, messages: [] }
    }
    try {
      const rows = await this.page.eval(
        `(() => {
          const items = Array.from(document.querySelectorAll(${JSON.stringify(sel.messageList)}))
            .slice(-${count});
          const pick = (el, selector) => {
            if (!selector) return '';
            const node = el.matches(selector) ? el : el.querySelector(selector);
            return node ? (node.innerText || node.textContent || '').trim() : '';
          };
          return items.map((el, index) => ({
            index,
            text: pick(el, ${JSON.stringify(sel.messageText || '')}) || (el.innerText || '').trim(),
            sender: pick(el, ${JSON.stringify(sel.messageSender || '')}),
            timeText: pick(el, ${JSON.stringify(sel.messageTime || '')}),
            own: /(^|\\s)(me|mine|self|自己)(\\s|$)/i.test(el.className || ''),
          }));
        })()`,
      )
      const messages = (Array.isArray(rows) ? rows : []).map((row) => ({
        index: row.index,
        text: String(row.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 2000),
        sender: String(row.sender ?? '').trim().slice(0, 80),
        timeText: String(row.timeText ?? '').trim().slice(0, 40),
        at: parseMessageTime(row.timeText),
        own: Boolean(row.own),
      }))
      return { ok: messages.length > 0, count: messages.length, messages, platform: this.key }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error), count: 0, messages: [] }
    }
  }

  /**
   * 回复最后一条消息。
   *
   * 网页版大多没有「引用回复」的稳定 DOM，所以策略是：
   * 有 replyButton 就点它；没有就退化成 @发送者 + 正文。返回里说明用了哪种方式。
   */
  async replyLast(text) {
    const body = String(text ?? '').trim()
    if (!body) return { ok: false, error: '回复内容为空' }
    const read = await this.readMessages(3)
    if (!read.ok || !read.messages.length) {
      return { ok: false, error: read.error ?? '读不到消息，无法确定要回复哪一条', count: read.count }
    }
    const last = read.messages[read.messages.length - 1]
    const sel = this.selectors
    if (sel.replyButton) {
      try {
        const opened = await this.page.eval(
          `(() => {
            const items = document.querySelectorAll(${JSON.stringify(sel.messageList)});
            const el = items[items.length - 1];
            if (!el) return false;
            const btn = el.querySelector(${JSON.stringify(sel.replyButton)});
            if (!btn) return false;
            btn.click();
            return true;
          })()`,
        )
        if (opened) {
          await delay(500)
          const sent = await this.sendText(body)
          return {
            ...sent,
            replyMode: 'quote',
            repliedTo: { text: last.text.slice(0, 120), sender: last.sender },
          }
        }
      } catch {}
    }
    // 退化：@ 对方。没有发送者信息就纯文本发出去，并如实标注。
    const mention = last.sender ? `@${last.sender} ${body}` : body
    const sent = await this.sendText(mention)
    return {
      ...sent,
      replyMode: last.sender ? 'mention' : 'plain',
      repliedTo: { text: last.text.slice(0, 120), sender: last.sender || '' },
      warning: last.sender
        ? '该平台未提供引用回复选择器，已退化为 @发送者'
        : '没读到上一条消息的发送者，已按普通消息发出（不是真正的回复）',
    }
  }

  /**
   * 发社交圈：朋友圈（微信）/ 说说（QQ 空间）。
   *
   * 流程：打开发布入口 → 清空并填入 text → 点发布 → 到列表回读核对。
   * 校验原则和 sendText 一样：回读不到就当没发成，不因为「点过按钮」报成功。
   *
   * @param {{text?: string, images?: string[]}} payload images 目前只做能力检查，
   *   不支持随文发图时直接失败，绝不静默丢掉图片只发文字。
   */
  async postMoments(payload = {}) {
    const text = String(payload.text ?? '').trim()
    const images = Array.isArray(payload.images) ? payload.images.filter(Boolean) : []
    if (!text && !images.length) {
      return { ok: false, error: '发布内容为空：text 与 images 至少要有一样' }
    }
    const sel = this.selectors
    if (!sel.momentsEntry || !sel.momentsInput || !sel.momentsSubmit) {
      const missing = ['momentsEntry', 'momentsInput', 'momentsSubmit']
        .filter((field) => !sel[field])
        .join(' / ')
      return {
        ok: false,
        error: `该平台适配器未提供社交圈发布能力：未配置 ${missing} 选择器（${this.label}）`,
        drafted: text,
        textSent: false,
        hint: '桌面端需 UI 自动化桥；网页端需按实际 DOM 校准 moments* 选择器',
      }
    }
    if (images.length && !sel.momentsImageInput) {
      return {
        ok: false,
        error: '该平台适配器暂不支持随文发图',
        textSent: false,
        drafted: text,
        images,
        hint: '配好 momentsImageInput（file 类型的图片控件）后可扩展；当前不会只发文字糊弄过去',
      }
    }
    try {
      // 1. 打开发布入口
      const opened = await this.page.eval(
        `(() => { const el = document.querySelector(${JSON.stringify(sel.momentsEntry)}); if (!el) return false; el.click(); return true })()`,
      ).catch(() => false)
      if (!opened) {
        return {
          ok: false,
          error: '找不到社交圈发布入口，无法打开编辑框',
          drafted: text,
          textSent: false,
          hint: '用 probeSelectors() 校准 momentsEntry；桌面端需 UIA 桥',
        }
      }
      await delay(800 + Math.random() * 600)

      // 2. 填文本
      if (text) {
        const ready = await this.#exists(sel.momentsInput)
        if (!ready) {
          return {
            ok: false,
            error: '发布入口打开了，但找不到正文输入框',
            drafted: text,
            textSent: false,
          }
        }
        await this.#clearInput(sel.momentsInput)
        await delay(200 + Math.random() * 200)
        try {
          await this.page.type(sel.momentsInput, text)
        } catch (error) {
          // contenteditable 在部分站点不吃 Input.dispatchKeyEvent，退化到直接写值 + 派发 input。
          const filled = await this.page.eval(
            `(() => {
              const el = document.querySelector(${JSON.stringify(sel.momentsInput)});
              if (!el) return false;
              el.focus();
              if ('value' in el && typeof el.value === 'string') el.value = ${JSON.stringify(text)};
              else el.textContent = ${JSON.stringify(text)};
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
              return true;
            })()`,
          ).catch(() => false)
          if (!filled) {
            return {
              ok: false,
              error: `填入正文失败：${String(error?.message ?? error)}`,
              drafted: text,
              textSent: false,
            }
          }
        }
        await delay(400 + Math.random() * 400)
      }

      // 3. 点发布
      const submitted = await this.page.eval(
        `(() => { const el = document.querySelector(${JSON.stringify(sel.momentsSubmit)}); if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true })()`,
      ).catch(() => false)
      if (!submitted) {
        return {
          ok: false,
          error: '找不到社交圈发布按钮，内容未提交',
          drafted: text,
          textSent: false,
          hint: '用 probeSelectors() 校准 momentsSubmit',
        }
      }
      await delay(1500 + Math.random() * 1000)

      // 4. 回读确认
      if (!sel.momentsList) {
        return {
          ok: false,
          error: '已点击发布，但未配置 momentsList，无法核对是否真的发出',
          textSent: false,
          attempted: true,
          drafted: text,
          hint: '配好 momentsList 后即可回读核对；当前不声称成功',
        }
      }
      const listed = await this.page.texts(sel.momentsList, 5).catch(() => [])
      const fingerprint = text.slice(0, 20)
      const seen = fingerprint
        ? listed.some((item) => String(item ?? '').includes(fingerprint))
        : listed.length > 0
      if (!seen) {
        return {
          ok: false,
          error: '点击了发布，但社交圈列表里没看到这条内容，可能未发出或列表选择器不对',
          textSent: false,
          attempted: true,
          drafted: text,
          sample: listed.slice(0, 2),
        }
      }
      return {
        ok: true,
        posted: true,
        textSent: true,
        text,
        images: images.length,
        platform: this.key,
      }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error), drafted: text, textSent: false }
    }
  }

  /** 打语音电话。默认未适配，子类覆盖即可。 */
  async startVoiceCall() {
    return {
      ok: false,
      error: `该平台适配器未适配语音通话（${this.label}）`,
      hint: '在子类里覆盖 startVoiceCall(): 点开聊天窗口的通话菜单 → 选语音通话 → 确认',
    }
  }

  /** 打视频电话。默认未适配，子类覆盖即可。 */
  async startVideoCall() {
    return {
      ok: false,
      error: `该平台适配器未适配视频通话（${this.label}）`,
      hint: '在子类里覆盖 startVideoCall(): 点开聊天窗口的通话菜单 → 选视频通话 → 确认',
    }
  }

  /**
   * 登录态检查：优先看「登录后才有的结构」，其次看页面是否在提示登录。
   * 返回 loggedIn 只在有正面证据时为 true，不确定时给 unknown 而不是猜。
   */
  async checkLogin() {
    const sel = this.selectors
    try {
      const probe = await this.page.eval(
        `(() => {
          const html = (document.documentElement.innerHTML || '').slice(0, 300000);
          const needLogin = /扫码登录|请登录|登录后|立即登录/.test(html);
          const ready = ${JSON.stringify(sel.messageInputState || '')}
            ? Boolean(document.querySelector(${JSON.stringify(sel.messageInputState || '__none__')}))
            : false;
          const input = ${JSON.stringify(sel.input || '')}
            ? Boolean(document.querySelector(${JSON.stringify(sel.input || '__none__')}))
            : false;
          return { needLogin, ready, input, href: location.href };
        })()`,
      ).catch(() => ({ needLogin: true, ready: false, input: false, href: null }))
      // 探测脚本必须返回对象。拿到 false/undefined 之类时不能当「探测成功」，
      // 否则 ok/loggedIn 会变成 undefined —— 契约不干净，调用方没法判断。
      const probeOk = probe !== null && typeof probe === 'object'
      const p = probeOk ? probe : { needLogin: true, ready: false, input: false, href: null }
      const loggedIn = probeOk && !p.needLogin && Boolean(p.input || p.ready)
      return {
        ok: probeOk,                      // ok 表示「探测本身成功」；登不登录看 loggedIn
        platform: this.key,
        loggedIn,
        href: p.href,
        hint: loggedIn
          ? ''
          : (probeOk
            ? '未检测到登录态：请在弹出的浏览器窗口里手动扫码/登录一次，再用 probeSelectors() 校准选择器'
            : '读不到页面状态（探测脚本没返回结果）。可能是页面没加载好或被关闭，稍后重试'),
        ...(probeOk ? {} : { probeFailed: true }),
      }
    } catch (error) {
      return { ok: false, platform: this.key, loggedIn: false, error: String(error?.message ?? error) }
    }
  }

  /**
   * 「主动找主人」——独立于 sendText 的语义。
   *
   * 判断依据：readMessages 里最后一条消息的时间戳。最近 onlineWindowMs 内有消息，
   * 就认为主人在线，立刻发；否则把消息攒进 ownerQueue，等以后判定在线再发。
   * 时间戳解析不出来时既不当作在线也不当作离线：攒着，并如实说明原因。
   *
   * @returns {{ok:boolean, delivered:boolean, reason:string, queued?:number, sent?:string}}
   */
  async seekOwner(message) {
    const body = String(message ?? '').trim()
    if (!body) return { ok: false, delivered: false, reason: '消息内容为空' }
    const read = await this.readMessages(5)
    if (!read.ok) {
      this.ownerQueue.push({ text: body, at: Date.now() })
      return {
        ok: false,
        delivered: false,
        reason: `读不到消息列表，无法判断主人是否在线：${read.error ?? '未知原因'}`,
        queued: this.ownerQueue.length,
      }
    }
    const last = read.messages[read.messages.length - 1]
    if (!last || last.at == null) {
      this.ownerQueue.push({ text: body, at: Date.now() })
      return {
        ok: false,
        delivered: false,
        reason: '最后一条消息的时间解析不出来，不能判断主人在线，先攒着',
        queued: this.ownerQueue.length,
      }
    }
    const idleMs = Date.now() - last.at
    if (idleMs > this.onlineWindowMs) {
      this.ownerQueue.push({ text: body, at: Date.now() })
      return {
        ok: true,
        delivered: false,
        reason: `主人最近一条消息是 ${Math.round(idleMs / 60000)} 分钟前，判定为不在线，已暂存`,
        idleMs,
        queued: this.ownerQueue.length,
      }
    }
    // 在线：先把攒着的旧消息按顺序补发，再发这条。
    const flushed = []
    while (this.ownerQueue.length) {
      const item = this.ownerQueue.shift()
      const sent = await this.sendText(item.text)
      if (!sent.ok) {
        this.ownerQueue.unshift(item)
        return {
          ok: false,
          delivered: false,
          reason: `补发积压消息失败：${sent.error ?? '未知原因'}`,
          queued: this.ownerQueue.length,
          flushed,
        }
      }
      flushed.push(item.text)
      await delay(800)
    }
    const sent = await this.sendText(body)
    return {
      ok: sent.ok,
      delivered: sent.ok,
      reason: sent.ok ? '主人在线，已发送' : `主人在线，但发送失败：${sent.error ?? '未知原因'}`,
      idleMs,
      flushed: flushed.length || undefined,
      sent: sent.ok ? body : undefined,
    }
  }

  /** 查看/清空积压：只读，便于上层展示。 */
  pendingOwnerMessages() {
    return { count: this.ownerQueue.length, messages: this.ownerQueue.map((item) => item.text) }
  }

  /**
   * 选择器自检：把最近消息区里能看到的候选元素打个样，帮用户校准。
   * 这是只读诊断，不改页面。
   */
  async probeSelectors() {
    const sel = this.selectors
    const checks = {}
    for (const [field, selector] of Object.entries(sel)) {
      if (typeof selector !== 'string' || !selector) {
        checks[field] = { selector, found: false, note: '未配置' }
        continue
      }
      const count = await this.page.eval(
        `(() => document.querySelectorAll(${JSON.stringify(selector)}).length)()`,
      ).catch(() => -1)
      checks[field] = { selector, count, found: count > 0 }
    }
    return {
      ok: Object.values(checks).some((item) => item.found),
      platform: this.key,
      url: await this.page.url(),
      selectorStatus: this.spec.selectorStatus ?? 'unknown',
      checks,
    }
  }
}

/** 微信适配器：只填微信自己的选择器，动作逻辑全部继承。 */
export class WeChatAdapter extends ChatAdapter {
  static platformKey = 'wechat'

  constructor(page, opts = {}) {
    super(page, 'wechat', opts)
  }
}

/** QQ 适配器。网页 QQ 的结构未实测，选择器为候选值。 */
export class QQAdapter extends ChatAdapter {
  static platformKey = 'qq'

  constructor(page, opts = {}) {
    super(page, 'qq', opts)
  }
}

/**
 * 工厂：按平台键造适配器。
 * 未知平台直接抛错并列出可选值——静默返回 null 只会让调用方更困惑。
 */
export function createAdapter(page, platformKey, opts = {}) {
  const key = String(platformKey ?? '').trim()
  if (key === 'wechat') return new WeChatAdapter(page, opts)
  if (key === 'qq') return new QQAdapter(page, opts)
  throw new Error(
    `未知聊天平台: ${key || '(空)'}，可选 ${Object.keys(CHAT_PLATFORMS).join(' / ')}`,
  )
}

/**
 * 打开网页版并返回适配器。
 * 只负责导航和登录态初查；不做任何发送动作，也不会替你点任何按钮。
 */
export async function openChat(bridge, platformKey, { log } = {}) {
  const key = String(platformKey ?? '').trim()
  const spec = CHAT_PLATFORMS[key]
  if (!spec) {
    throw new Error(`未知聊天平台: ${key || '(空)'}，可选 ${Object.keys(CHAT_PLATFORMS).join(' / ')}`)
  }
  if (spec.kind === 'desktop' || !spec.webUrl) {
    throw new Error(
      `平台 ${spec.label} 是桌面端客户端，不是网页，CDP 无法接入；` +
      '需用户自行提供 UI 自动化桥（如 Windows UIA）后再接',
    )
  }
  const logger = log ?? (() => {})
  logger(`打开 ${spec.label} 网页版: ${spec.webUrl}`)
  const page = await bridge.open(spec.webUrl, `chat:${key}`)
  const adapter = createAdapter(page, key, { log: logger })
  await adapter.page.waitFor('document.readyState === "complete"', { timeoutMs: 15000 }).catch(() => {})
  const login = await adapter.checkLogin()
  return { adapter, login, platform: key, url: spec.webUrl, selectorStatus: spec.selectorStatus }
}

/** 供文档/上层展示用的能力矩阵（平台 × 能力），基于选择器配置计算。 */
export function capabilityMatrix() {
  return Object.keys(CHAT_PLATFORMS).map((key) => {
    const spec = CHAT_PLATFORMS[key]
    const sel = spec.selectors ?? {}
    return {
      platform: key,
      label: spec.label,
      kind: spec.kind,
      text: Boolean(sel.input),
      voice: Boolean(sel.voiceButton),
      sticker: Boolean(sel.stickerButton && sel.stickerItem),
      read: Boolean(sel.messageList),
      reply: Boolean(sel.input && sel.messageList),
      seekOwner: Boolean(sel.input && sel.messageList),
      voiceCall: Boolean(sel.voiceCallButton),
      videoCall: Boolean(sel.videoCallButton),
      moments: Boolean(sel.momentsEntry && sel.momentsInput && sel.momentsSubmit),
      momentsImages: Boolean(sel.momentsEntry && sel.momentsImageInput),
      selectorStatus: spec.selectorStatus,
    }
  })
}
