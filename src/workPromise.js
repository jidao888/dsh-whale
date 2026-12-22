/**
 * 「QQ 里答应要办的事」——不止「去翻短视频」那种。
 *
 * 2026-12-22 23:44 的真对话：
 *   「我这就拿『长期记忆别只剩摘要』这条开刀……做完了回来给你看结果。」
 * 这句话没有平台、也不是翻/刷/逛，旧的 detectBrowsePromise 认不出来，于是又成了空话。
 *
 * 这里只做纯文本判断 + 事件状态机（不碰网络、不碰状态存储）：
 *   - detectWorkPromise(text)  认「我这就去办 X / 做完了回来告诉你」这类要动真格的承诺
 *   - buildWorkPrompt(task)    变成给有工具的 agent 的指令
 *   - reduceWorkEvent(...)     靠那条 followup 消息的 id 认准它进了哪一轮；那一轮结束时
 *                              把最后一段「给人看的文本」抓出来当成果
 */

const WORK_VERBS = '办|做|改|修|查|写|补|弄|琢磨|研究|整理|动手|开刀|试|学|翻|看|找|读|删|加|配|调|测|跑|建|算|拆|装|搭'

/** 第一人称「这就去干」的起手。 */
const START_RE = /(?:我)?(?:这就|马上|现在|立刻)(?:就)?(?:去|来|动手|开始|拿|把|先)?|(?:^|[，,。！!？?\s])我(?:先)?(?:去|来)(?=[办做改修查写补弄琢磨研究整理试学找翻看读删加配调测跑建算拆装搭])/

/** 「做完了回来告诉你」这种收尾承诺。 */
const DONE_RE = /(?:做|弄|办|改|修|写|查|补|整理|研究|翻|看)完(?:了|好)?[^。！!？?\n]{0,16}(?:回来|再|告诉|给你|拿给|发你|说给你|汇报|回你)|回头(?:告诉|给你|汇报)/

/** 这些句子不是「去干活」的承诺：否定、条件、客套。 */
const NOT_WORK_RE = /(?:不去了|不做了|不弄了|不了|先不|没去|没做|别去|不想|不打算|懒得)|(?:要是|如果|哪天|改天|以后|下次)[^。]{0,16}(?:再|才|就)(?:去|来)?(?:做|改|弄|办)/

/** 看/翻/刷类碰上这些词就是去刷视频，不是干活（那是 detectBrowsePromise 的事）。 */
const BROWSE_WORDS_RE = /(?:翻|刷|逛)[^。！？\n]{0,6}(?:抖音|头条|B站|bilibili|视频|推荐流)|(?:抖音|头条|B站|bilibili)[^。！？\n]{0,6}(?:翻|刷|逛)|(?:翻|刷|逛)完(?:了)?[^。]{0,12}(?:标题|视频|条)/i

/**
 * 是不是在承诺「去干一件要动手的事」。
 * @returns {{ text: string, sentence: string } | null}
 */
export function detectWorkPromise(text) {
  const raw = String(text ?? '').trim()
  if (!raw) return null
  if (BROWSE_WORDS_RE.test(raw)) return null
  const sentences = raw.split(/[。！!？?\n]+/).map((s) => s.trim()).filter(Boolean)
  for (const s of sentences) {
    if (NOT_WORK_RE.test(s)) continue
    if (BROWSE_WORDS_RE.test(s)) continue
    if (!START_RE.test(s)) continue
    const verbOk = new RegExp(WORK_VERBS).test(s.replace(START_RE, ''))
    if (!verbOk) continue
    const donePromise = DONE_RE.test(raw)
    // 没说「做完了回来告诉你」的，得是句像样的话（去标点后 ≥8 字）才算承诺，免得把「我现在去看」这种半句当活
    if (!donePromise && s.replace(/[\s，,。！!？?、；;：「」“”"'‘’]/g, '').length < 8) continue
    return { text: raw.slice(0, 300), sentence: s.slice(0, 200) }
  }
  return null
}

/** 把一条承诺变成给「有工具的会话」的指令。 */
export function buildWorkPrompt(task) {
  const text = String(task?.text ?? '').slice(0, 300)
  return [
    '你刚才在 QQ 上答应主人要动手办一件事（原话）：',
    '「' + text + '」',
    '现在真去办：用你手里的工具去做，别只在嘴上复述，也别再答应一遍。',
    '办完以后，最后一条回复用两三句口语告诉主人：你实际做了什么、改了什么/看到了什么、结果怎样；没办成或只办了一半就照实说哪没成。不要写代码块、不要罗列文件。',
  ].join('\n')
}

/** 新建一条待办。 */
export function createWorkTask(text, now = Date.now(), id = '') {
  const at = Number(now) || Date.now()
  return {
    id: id || ('wt' + at.toString(36) + Math.floor(Math.random() * 1e4).toString(36)),
    at,
    text: String(text ?? '').slice(0, 300),
    status: 'queued',
    sessionId: '',
    messageId: '',
    startedAt: 0,
    finishedAt: 0,
    admitted: false,
    lastText: '',
    report: '',
    error: '',
  }
}

/** 从 assistant/message 的事件数据里只取「给人看的文本」——推理块和工具调用不算。 */
export function visibleAssistantText(data) {
  const msg = data?.message ?? data
  const content = msg?.content
  if (typeof content === 'string') return content.trim()
  if (!Array.isArray(content)) return ''
  return content
    .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('\n')
    .trim()
}

/**
 * 事件状态机：就地更新 tasks 里的 running 任务。
 *   queued -> (followup) -> running -> user/message(id 对上) -> admitted -> turn/end -> done/failed
 * @returns {{ started: string[], progress: string[], finished: string[] }}
 */
export function reduceWorkEvent(tasks, sessionId, event, now = Date.now()) {
  const out = { started: [], progress: [], finished: [] }
  const sid = String(sessionId ?? '')
  const type = String(event?.type ?? '')
  const data = event?.data ?? {}
  const running = (tasks ?? []).filter((t) => t && t.status === 'running' && String(t.sessionId ?? '') === sid)
  if (running.length === 0) return out
  if (type === 'user/message') {
    for (const t of running) {
      const byId = t.messageId && data && String(data.id ?? '') === String(t.messageId)
      const bySource = data?.source?.kind === 'whale-work' && String(data?.source?.taskId ?? '') === String(t.id)
      if (byId || bySource) {
        t.admitted = true
        t.admittedSeq = Number(event.seq) || 0
        out.started.push(t.id)
      }
    }
    return out
  }
  if (type === 'assistant/message') {
    const text = visibleAssistantText(data)
    if (!text) return out
    for (const t of running) {
      if (!t.admitted) continue
      t.lastText = text.slice(0, 2000)
      t.lastAt = now
      out.progress.push(t.id)
    }
    return out
  }
  if (type === 'turn/end') {
    for (const t of running) {
      if (!t.admitted) continue
      t.admitted = false
      const body = String(t.lastText ?? '').trim()
      t.lastText = ''
      if (!body) {
        t.status = 'failed'
        t.error = '那一轮结束了，但没留下一句能给人看的结果'
        t.finishedAt = now
        out.finished.push(t.id)
        continue
      }
      t.report = body
      t.status = 'done'
      t.finishedAt = now
      t.error = ''
      out.finished.push(t.id)
    }
  }
  return out
}

/** 发回 QQ 前把结果收拾成一段能读的话（去掉代码块围栏、压掉多余空行）。 */
export function renderWorkReport(report, max = 600) {
  let t = String(report ?? '').replace(/\r\n/g, '\n')
  t = t.replace(/```[a-zA-Z]*\n?/g, '').replace(/\n{3,}/g, '\n\n').replace(/[ \t]+\n/g, '\n').trim()
  if (t.length <= max) return t
  // 尽量在句末截断
  const cut = t.slice(0, max)
  const m = cut.match(/^[\s\S]*[。！!？?；;]/)
  return (m ? m[0] : cut) + '…'
}
