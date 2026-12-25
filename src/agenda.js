/**
 * 自主线程（agenda）：她自己定一件想做/想弄明白的事，分步推进，隔天还记得。
 *
 * 为什么之前「自主性完全没有」：每次念头都是一次性的——冒一句、想一下、结束。
 * 没有一件「她自己在做」的事。这里给她一个跨小时的线索：
 *   - 她可以自己开一个线索（openAgenda）：一句话说清想弄明白/想做的事 + 为什么；
 *   - 每次好奇心来了，先看有没有开着的线索，有就接着它往前推一步（nextStep）；
 *   - 每推一步记一条 step（查了什么、想了什么、结论），没做完就留着，下次继续；
 *   - 一步三次没进展 → 记 stuck 并放一放；隔很久没动 → 自动归档（不占着茅坑）；
 *   - 做成了（done）记结果；做不成（dropped）写原因。全是可追溯的。
 *
 * 纯函数，便于自测；真正调用模型/上网在 index.js。
 *
 * @module src/agenda
 */

export const AGENDA_LIMITS = {
  /** 同时最多开几条线索 */
  maxOpen: 2,
  /** 一条线索最多几步 */
  maxSteps: 8,
  /** 多久没动就归档（小时） */
  staleHours: 72,
  /** 多少天内算「最近」 */
  recentDays: 14,
}

const nowOf = (x) => Number(x) || 0

/** 新建 agenda 状态。 */
export function createAgenda() {
  return { items: [], updatedAt: 0 }
}

/** 开着的线索（没完成、没放弃、没归档）。 */
export function openAgendas(agenda) {
  return (agenda?.items ?? []).filter((a) => a.status === 'open')
}

/** 新建一条线索。title 为空返回 null。同标题不重复开。 */
export function openAgenda(agenda, { title, why = '', tags = [] } = {}, now = Date.now()) {
  if (!agenda || typeof agenda !== 'object') agenda = createAgenda()
  if (!Array.isArray(agenda.items)) agenda.items = []
  const t = String(title ?? '').trim()
  if (!t) return null
  if (openAgendas(agenda).some((a) => a.title === t)) return null
  const open = openAgendas(agenda)
  // 满了就先归档最老又最久没动的
  if (open.length >= AGENDA_LIMITS.maxOpen) {
    const oldest = open.slice().sort((a, b) => nowOf(a.lastStepAt) - nowOf(b.lastStepAt))[0]
    if (oldest) { oldest.status = 'archived'; oldest.closedAt = now; oldest.closeWhy = '同时开的线索太多，先放一放' }
  }
  const item = { id: `ag${now.toString(36)}${Math.random().toString(36).slice(2, 5)}`, title: t.slice(0, 120), why: String(why ?? '').slice(0, 200), tags: Array.isArray(tags) ? tags.slice(0, 5) : [], status: 'open', openedAt: now, lastStepAt: now, steps: [], result: '', stuck: 0 }
  agenda.items.push(item)
  if (agenda.items.length > 20) agenda.items.splice(0, agenda.items.length - 20)
  agenda.updatedAt = now
  return item
}

/**
 * 推进一条线索：记一步。
 * @param {object} agenda
 * @param {string} id
 * @param {{kind:'question'|'research'|'thought'|'done'|'dropped'|'note', text?:string, done?:boolean, dropped?:boolean, why?:string}} step
 */
export function stepAgenda(agenda, id, step = {}, now = Date.now()) {
  const item = (agenda?.items ?? []).find((a) => a.id === id)
  if (!item) return null
  if (item.status !== 'open') return null
  const kind = String(step.kind ?? 'note')
  const text = String(step.text ?? '').trim()
  if (kind === 'done') {
    item.status = 'done'; item.closedAt = now; item.doneAt = now
    item.result = text.slice(0, 300) || '做成了'
    item.steps.push({ at: now, kind, text: item.result })
    item.lastStepAt = now; agenda.updatedAt = now
    return { item, finished: 'done' }
  }
  if (kind === 'dropped') {
    item.status = 'dropped'; item.closedAt = now
    item.result = text.slice(0, 300) || '先不做了'
    item.steps.push({ at: now, kind, text: item.result })
    item.lastStepAt = now; agenda.updatedAt = now
    return { item, finished: 'dropped' }
  }
  if (item.steps.length >= AGENDA_LIMITS.maxSteps) {
    // 走满了还没结论：放一放
    // 这一步本身要留档：真机 17:36 那条食欲素线索第 8 步查到 NPY/贪食那几篇（正题），
    // 下一次再跑时走进这里, 直接归档还不记这一步，closeWhy 写「想了很多步还没结果」——
    // 明明最后一步有结果。progress kind（research/thought）先说人话，别把它写成没结果。
    const progressed = kind === 'research' || kind === 'thought'
    if (text) item.steps.push({ at: now, kind, text: text.slice(0, 400) })
    item.lastStepAt = now
    item.status = 'archived'; item.closedAt = now
    item.closeWhy = progressed ? `走了 ${item.steps.length} 步，先放一放` : '想了很多步还没结果，先放一放'
    // 也算「刚放下」：以前走满步数归档不写 stuckAt，parkedRecently 的 6 小时防重复抓不到，
    // 真机 8 条走满 8 步的线索就轮流重开（20:46 → 10:31 → 15:32 → 08:01 …）。
    if (!item.stuckAt) item.stuckAt = now
    agenda.updatedAt = now
    return { item, finished: 'archived' }
  }
  if (!text) return null
  item.steps.push({ at: now, kind, text: text.slice(0, 400) })
  item.lastStepAt = now
  item.stuck = 0
  agenda.updatedAt = now
  return { item, finished: null }
}

/** 这一步没进展：stuck+1，三次就记一笔「卡住了」。 */
export function markStuck(agenda, id, why = '', now = Date.now()) {
  const item = (agenda?.items ?? []).find((a) => a.id === id)
  if (!item || item.status !== 'open') return null
  item.stuck = (Number(item.stuck) || 0) + 1
  if (!Array.isArray(item.steps)) item.steps = []
  item.steps.push({ at: now, kind: 'stuck', text: String(why || '这一步没进展').slice(0, 200) })
  if (item.stuck >= 3) { item.stuckAt = now }
  agenda.updatedAt = now
  return item
}

/**
 * 把一条线索放一放：不删、不装成做完了，只是不再接着追。
 * 真机那条「睡眠剥夺后食欲素神经元…」从 10:43 起每 15 分钟搜同一句、步数从 1 涨到 6，
 * 一直开在那儿接着转；走满 maxSteps 才归档，太晚了。
 */
export function parkAgenda(agenda, id, why = '', now = Date.now()) {
  const item = (agenda?.items ?? []).find((a) => a.id === id)
  if (!item || item.status !== 'open') return null
  item.status = 'archived'
  item.closedAt = now
  item.closeWhy = String(why || '先放一放').slice(0, 160)
  if (!item.stuckAt) item.stuckAt = now
  agenda.updatedAt = now
  return item
}

/**
 * 两个问题是不是同一个意思：去掉「弄明白：」和标点后，按二字组算 Dice 重合度（0~1）。
 * 真机 15:17 刚放下的那条和前一秒放下的标题只差几个字（「的动物实验」→「是什么关系」），
 * 光比对整句相等就漏了——换种说法照样绕回来。实测这两条 0.69，不相干的问题 ≤0.06。
 */
export function titleSimilarity(a, b) {
  const bigrams = (s) => {
    const t = String(s ?? '').replace(/^弄明白[:：]/, '').replace(/[\s，。？！、：；,.?!:;（）()「」“”"'`]/g, '')
    const out = new Set()
    for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2))
    return out
  }
  const A = bigrams(a); const B = bigrams(b)
  if (A.size === 0 || B.size === 0) return 0
  let n = 0
  for (const x of A) if (B.has(x)) n++
  return (2 * n) / (A.size + B.size)
}

/**
 * 这条线索最后一次「因为没进展被放下」是什么时候（0 = 不是那种放下，或者还开着）。
 * 0.37.41 之前归档的老数据只有 closedAt + closeWhy，没有 stuckAt —— 真机 8 条里有 6 条是这样。
 * 升级后光认 stuckAt 的话，这几条在 6 小时防重开里等于不存在。
 */
export function parkedAtOf(a) {
  if (!a || a.status !== 'archived') return 0
  const stuck = nowOf(a.stuckAt)
  if (stuck > 0) return stuck
  const why = String(a.closeWhy || '')
  const at = nowOf(a.closedAt)
  // 「同时开的线索太多」不算没进展；「放了 N 小时没动」是自然过期，也不算。
  if (at > 0 && /还没结果|没查到东西|想了很多步/.test(why)) return at
  return 0
}

/** 这个问题（或换个说法的同一个问题）是不是刚被「放一放」过（最近 hours 小时内因没进展归档）。 */
export function parkedRecently(agenda, title, now = Date.now(), hours = 6) {
  const t = String(title ?? '').trim()
  if (!t) return false
  return (agenda?.items ?? []).some((a) => {
    const at = parkedAtOf(a)
    return at > 0 && now - at < hours * 3600 * 1000
      && (a.title === t || titleSimilarity(a.title, t) >= 0.4)
  })
}

/** 太久没动的自动归档（纯函数，返回归档了几条）。 */
export function archiveStale(agenda, now = Date.now(), staleHours = AGENDA_LIMITS.staleHours) {
  let n = 0
  for (const a of agenda?.items ?? []) {
    if (a.status === 'open' && now - nowOf(a.lastStepAt) > staleHours * 3600 * 1000) {
      a.status = 'archived'; a.closedAt = now; a.closeWhy = `放了 ${Math.round((now - nowOf(a.lastStepAt)) / 3600000)} 小时没动`
      n++
    }
  }
  if (n > 0 && agenda) agenda.updatedAt = now
  return n
}

/** 给提示词看的当前线索摘要（开着的 + 最近完成的）。 */
export function renderAgenda(agenda, limit = 2) {
  const open = openAgendas(agenda).slice(0, limit)
  if (open.length === 0) return ''
  const lines = open.map((a) => {
    // stuck 也算一步：真机 15:17 那条线索第一步就 stuck=1，提示词里却写「还没动」。
    const last = (a.steps ?? []).filter((s) => s.kind === 'thought' || s.kind === 'research' || s.kind === 'stuck').slice(-1)[0]
    return `你手边在做的项目：「${a.title}」${a.why ? '（' + a.why + '）' : ''}${last ? '；上一步：' + String(last.text).slice(0, 120) : '；还没动'}`
  })
  return lines.join('\n')
}

/** 设置页用：每条线索的摘要。 */
export function agendaView(agenda) {
  if (!agenda) return []
  return (agenda.items ?? []).map((a) => ({
    id: a.id, title: a.title, why: a.why, status: a.status, openedAt: a.openedAt, lastStepAt: a.lastStepAt,
    result: a.result || '', stuck: Number(a.stuck) || 0,
    // 为什么放下的要能让设置页显示出来：之前 view 只带了 status，closeWhy 在来源里却到不了界面。
    closeWhy: a.closeWhy || '', closedAt: Number(a.closedAt) || 0,
    steps: (a.steps ?? []).map((s) => ({ at: s.at, kind: s.kind, text: s.text })),
  }))
}

/**
 * 会不会让自主线索越界？——一步只做「想一想 / 查一下」，不做外部写操作。
 * 这个白名单是兜底：自主线程永远不能发消息、不能动网页、不能改文件。
 */
export const AGENDA_ALLOWED_KINDS = ['thought', 'research', 'question', 'note', 'stuck']

export function isAgendaActionAllowed(kind) {
  return AGENDA_ALLOWED_KINDS.includes(String(kind))
}
