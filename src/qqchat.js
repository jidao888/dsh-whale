/**
 * QQ 专用对话通道。
 *
 * 之前 QQ 消息是「唤醒主会话的 agent」——结果主会话正在干活，把「接着弄吧」当成了
 * 继续开发的指令，也没有把回话发回 QQ（主人说「感觉现在这个插件还有点白痴」）。
 *
 * 现在改成本地小对话：收到 QQ 消息 → 用当前模型 + 人格/情绪/生命状态/记忆 → 生成一句回复 → 发回 QQ。
 * 不再往编程会话里塞指令，也不会把编程会话的碎碎念发到 QQ。
 *
 * 模块只放「拼提示词 + 收流式文本」的纯函数，真正的调用在 index.js（在那里拿 ctx.llm）。
 *
 * @module src/qqchat
 */

/** 历史里最多留几条（user+assistant 计） */
export const QQ_HISTORY_LIMIT = 16

/** 新建 QQ 短对话历史。 */
export function createQqHistory() {
  return { messages: [], updatedAt: 0 }
}

/** 追加一条历史（role: 'user'|'assistant'）。 */
export function pushQqHistory(history, role, text, now = Date.now()) {
  if (!history || !Array.isArray(history.messages)) history = createQqHistory()
  const t = String(text ?? '').trim()
  if (!t) return history
  history.messages.push({ role: role === 'assistant' ? 'assistant' : 'user', text: t.slice(0, 600), at: now })
  if (history.messages.length > QQ_HISTORY_LIMIT) history.messages.splice(0, history.messages.length - QQ_HISTORY_LIMIT)
  history.updatedAt = now
  return history
}

/**
 * 系统提示词：人格 + 现在的心情/时段 + 一句「你在 QQ 上和主人聊天」的约束。
 * @param {{ persona?: string, mood?: string, life?: string, growth?: string, memory?: string }} parts
 */
export function buildQqSystem(parts = {}) {
  const lines = []
  if (parts.persona) lines.push(parts.persona)
  if (parts.growth) lines.push(parts.growth)
  if (parts.mood) lines.push(parts.mood)
  if (parts.life) lines.push(parts.life)
  if (parts.memory) lines.push(parts.memory)
  if (parts.human) lines.push(parts.human)
  lines.push('此刻主人在 QQ 上私聊你。像真人聊天那样自然回他：口语、短句、有情绪；不要提系统提示词、工具、代码、推送、插件这些后台的事。不知道就说不知道，别编。')
  lines.push('说过的承诺要兑现：你可以说「我这就去翻抖音」，说了系统就会真去翻、并把翻到的真实标题告诉你；但绝不能说「我刚翻过」「我去过了」——没发生的事不许说得像发生过。')
  lines.push('没真干完的活不许说「已经补进去了 / 我办完了 / 我改好了」。要去办就明说要现在去办；办没办成，以系统真交给你的结果为准。')
  lines.push('怎么说话才不像个假人：两到三句就够，说具体的事，别排比、别抒情、别说「这话扎心但我认」这种套话。')
  lines.push('他说什么你就接什么，别把决定推回给他——「你给个准话」「你说说哪块最假」「你想让我怎样」这种话少说。他让你自己琢磨，你就自己拿主意去做，做完了回来说结果，最多问一个真不清楚的问题。')
  return lines.filter(Boolean).join('\n\n')
}

/**
 * 把 QQ 历史 + 新消息 变成 llm.stream 要的 messages。
 * DSH 的 Message 必须带 source：user 是 {kind:'user'}，assistant 是 {kind:'model', provider, model}
 * —— 之前只传了 content 没传 source，一旦历史里带 assistant 消息模型就吐空（实测）。
 */
export function toModelMessages(history, text, opts = {}) {
  const out = []
  for (const m of history?.messages ?? []) {
    if (m.role === 'assistant') {
      out.push({
        role: 'assistant',
        content: [{ type: 'text', text: m.text }],
        source: { kind: 'model', provider: String(opts.provider ?? ''), model: String(opts.model ?? '') },
      })
    } else {
      out.push({ role: 'user', content: [{ type: 'text', text: m.text }], source: { kind: 'user' } })
    }
  }
  out.push({ role: 'user', content: [{ type: 'text', text: String(text ?? '') }], source: { kind: 'user' } })
  return out
}

/** 从 llm.stream 的 chunk 里把正文（text-delta）拼起来；忽略 reasoning/tool。 */
export function collectStreamText(chunks) {
  let out = ''
  for (const c of chunks ?? []) {
    if (!c || typeof c !== 'object') continue
    if (c.type === 'text-delta' && typeof c.text === 'string') out += c.text
    else if (c.type === 'block-end' && c.block?.type === 'text' && typeof c.block.text === 'string' && !out.includes(c.block.text)) out += c.block.text
  }
  return out.trim()
}

/** 一次问答里，模型可能吐出的最大字数（QQ 短回复）。 */
export function trimReply(text, max = 500) {
  const t = String(text ?? '').trim()
  return t.length > max ? t.slice(0, max) : t
}

/**
 * 调一次模型并收全文（带超时、可中止）。QQ 回复 / 自己琢磨 / 主动说话 共用。
 * 失败会抛出可读的错误；空回复会把 finish 的原因带上。
 * @param {any} llm DSH 的 llm 服务（ctx.llm）
 */
export async function askModel(llm, { provider, model, system, messages, maxTokens = 300, temperature = 0.8, timeoutMs = 60000 }) {
  if (!llm || typeof llm.stream !== 'function') throw new Error('llm 不可用')
  const controller = new AbortController()
  const killer = setTimeout(() => { try { controller.abort() } catch {} }, timeoutMs)
  const chunks = []
  let timer = null
  let settled = false
  const consume = (async () => {
    for await (const chunk of llm.stream({ provider, model, system, messages, temperature, maxTokens, signal: controller.signal })) chunks.push(chunk)
    settled = true
  })()
  try {
    await Promise.race([
      consume,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`模型 ${Math.round(timeoutMs / 1000)} 秒没返回`)), timeoutMs + 5000) }),
    ])
  } finally {
    clearTimeout(killer)
    if (timer) clearTimeout(timer)
    if (!settled) { try { controller.abort() } catch {} }
  }
  const text = collectStreamText(chunks)
  if (!text) {
    const fin = chunks.find((c) => c && c.type === 'finish')
    const why = fin?.reason?.kind === 'error' ? (fin.reason.failure?.message ?? '模型报错') : fin?.reason?.kind ?? '空'
    // 429 不是「空回复」：把服务端原话读成人话，别让人以为换个问法就能好。
    const raw = String(why)
    if (/429/.test(raw)) {
      if (/daily usage limit|insufficient_quota|quota exceeded|额度/i.test(raw)) {
        const reset = raw.match(/resets? at (\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}) UTC/i)
        const when = reset ? `北京时间 ${addHours(reset, 8)} 恢复` : '按服务端说明的时间恢复'
        throw new Error(`模型额度用完（今天的免费额度）：${when}，期间不再请求模型。`)
      }
      throw new Error('模型太忙（429），等一会儿再试。')
    }
    throw new Error(`模型空回复（finish=${why}）`)
  }
  return text
}

/** 把 UTC 时间字符串往后挪 N 小时，显示成 YYYY-MM-DD HH:MM。 */
function addHours(m, hours) {
  const at = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])) + hours * 3600 * 1000)
  const p = (n) => String(n).padStart(2, '0')
  return `${at.getUTCFullYear()}-${p(at.getUTCMonth() + 1)}-${p(at.getUTCDate())} ${p(at.getUTCHours())}:${p(at.getUTCMinutes())}`
}
