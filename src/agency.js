/**
 * 自主的小日子：她自己做过的事、想过的事、以及因此变成的样子。
 *
 * 用户 2026-12-20 晚：「还是太假，自主性也完全没有，升级进化成长学习这些更没有」
 * 查出两处假：
 *   1. life 的 困倦/饿 从来没人驱动（goSleep/wakeUp 从没被调用）→ 一整天 10/10，
 *      模型只好编「我这边空着肚子，馋一馋我也行」。现在：夜里睡、睡够 8 小时醒；
 *      主人跟她说话 = 被喂了一口，饿会掉。
 *   2. 「自主」= 定时器到点逼她说一句；想过的东西不落任何痕迹。
 *      现在：想过的事进小本子（notebook），而且每一件真实经历都按事记账，
 *      成长印记（growth.traits）只从真实事件里涨，并留下 events 记录「因为什么变了」。
 *
 * @module src/agency
 */

/**
 * 两句文本的二字组 Jaccard 相似度（0..1）。跟 rummage.similarity 同一套算法，
 * 但不能静态 import（src 模块必须走 loadSrc 的带 mtime 动态加载，portability 自测会拦）。
 */
export function textSimilarity(a, b) {
  const grams = (s) => {
    const t = String(s ?? '').replace(/\s+/g, '').toLowerCase()
    const out = new Set()
    for (let i = 0; i + 2 <= t.length; i += 1) out.add(t.slice(i, i + 2))
    if (t.length === 1) out.add(t)
    return out
  }
  const A = grams(a); const B = grams(b)
  if (A.size === 0 || B.size === 0) return 0
  let inter = 0
  for (const g of A) if (B.has(g)) inter += 1
  return inter / (A.size + B.size - inter)
}

/** 小本子最多留多少条 */
export const NOTEBOOK_LIMIT = 40

/** 往小本子里放一条（纯函数，返回新数组）。 */
export function appendNotebook(notebook, entry, limit = NOTEBOOK_LIMIT) {
  const list = Array.isArray(notebook) ? notebook.slice() : []
  const text = String(entry?.text ?? '').trim()
  if (!text) return list
  list.push({ at: Number(entry.at) || Date.now(), kind: String(entry.kind ?? 'thought'), drive: entry.drive ? String(entry.drive) : undefined, text: text.slice(0, 400) })
  if (list.length > limit) list.splice(0, list.length - limit)
  return list
}

/**
 * 哪些真实事件会让哪种印记长一点。
 * 不是关键词匹配：是她确实做了这件事（想了 / 回了 / 主动说了）。
 */
export const EVENT_GROWTH = {
  mind: { key: 'curiosity', label: '好奇', why: '自己琢磨了一件想不通的事' },
  speak: { key: 'expression', label: '表达', why: '主动说了一句心里话' },
  reply: { key: 'connection', label: '亲近', why: '认真回了主人一句' },
}

/**
 * 按事记账：成长印记只由真实发生的事推动，边际递减，并写进 growth.events 可追溯。
 * @returns {{key:string,label:string,before:number,after:number}|null}
 */
export function growByEvent(growth, kind, detail = '', now = Date.now()) {
  const spec = EVENT_GROWTH[kind]
  if (!spec || !growth || typeof growth !== 'object') return null
  if (!growth.traits) growth.traits = {}
  const before = Math.max(0, Math.min(1, Number(growth.traits[spec.key]) || 0))
  // 边际递减：越接近 1 涨得越少（别再一次事件就顶满变 100%）
  const room = Math.max(0, 1 - before)
  const after = Math.min(1, before + 0.02 * (0.2 + 0.8 * Math.sqrt(room)))
  growth.traits[spec.key] = Math.round(after * 1000) / 1000
  // 2026-12-21：好奇已经 100%，之后 22 条事件全是 1→1 —— 成长成了摆设。
  // 这一项满了就把这次经历「溢出」到同类能力的下一项，并记进事件（spill）。
  // 2026-12-27：只溢出到两个候选都满了以后又全线 1→1（好奇/掌控/新鲜都到顶）。
  // 每条链再往后接一个说得通的去向：琢磨多了会生出更想要弄明白的念头（欲），
  // 说出心里话/回了主人会让亲近再挪一点。到顶是有限的，真的都满了才停。
  const SPILL = { mind: ['control', 'novelty', 'desire'], speak: ['novelty', 'control', 'connection'], reply: ['expression', 'control', 'joy'] }
  const SPILL_LABELS = { curiosity: '好奇', novelty: '新鲜', expression: '表达', connection: '亲近', rest: '休息', control: '掌控', desire: '欲', joy: '喜' }
  let spill = null
  if (after - before < 0.002) {
    for (const key of SPILL[kind] ?? []) {
      const b = Math.max(0, Math.min(1, Number(growth.traits[key]) || 0))
      if (1 - b < 0.02) continue
      const a = Math.min(1, b + 0.02 * (0.2 + 0.8 * Math.sqrt(1 - b)))
      growth.traits[key] = Math.round(a * 1000) / 1000
      spill = { key, label: SPILL_LABELS[key] || key, before: Math.round(b * 1000) / 1000, after: growth.traits[key] }
      break
    }
  }
  growth.experienceCount = (Number(growth.experienceCount) || 0) + 1
  growth.lastAt = now
  if (!Array.isArray(growth.events)) growth.events = []
  const rec = { at: now, kind, key: spec.key, label: spec.label, before: Math.round(before * 1000) / 1000, after: growth.traits[spec.key], why: spec.why, detail: String(detail).replace(/\s+/g, ' ').slice(0, 60), ...(spill ? { spill } : {}) }
  growth.events.push(rec)
  if (growth.events.length > 60) growth.events.splice(0, growth.events.length - 60)
  return rec
}

/** 最近让她变了一点的事（给 /state 和设置页）。 */
export function growthEvents(growth, limit = 6) {
  const list = Array.isArray(growth?.events) ? growth.events : []
  return list.slice(-Math.max(1, limit))
}

/** 自己想过的事 → 小本子条目。 */
export function thoughtEntry(intent, text, now = Date.now()) {
  return { at: now, kind: 'thought', drive: intent?.drive ? String(intent.drive) : '', text: String(text ?? '').trim() }
}

/** 自己主动说出去的话 → 小本子条目。 */
export function saidEntry(message, now = Date.now()) {
  return { at: now, kind: 'said', text: String(message ?? '').trim() }
}

/** 最近 hours 小时内自己主动对主人说过的话（只有 kind=said，只认真发出去的）。 */
export function recentSaid(notebook, now = Date.now(), hours = 6) {
  const since = now - hours * 3600 * 1000
  return (Array.isArray(notebook) ? notebook : [])
    .filter((n) => n && n.kind === 'said' && (Number(n.at) || 0) > since && String(n.text ?? '').trim())
    .map((n) => ({ at: Number(n.at) || 0, text: String(n.text).trim() }))
}

/**
 * 这句话是不是刚跟主人说过一遍（或换个写法说了同一句）。
 * 2026-12-23 真机：13:30:41 和 16:02:39 两条主动 QQ 消息相似度 0.838——
 * 「上次那两篇动物实验原文我还没去翻……现在一起？」把「要不」改成了「」，其余照抄。两条都是实话，
 * 但同一件事两小时内问两遍就是复读。0.7 以上、6 小时内算重复。
 *
 * 短句只比整句相等：`晚安` / `晚安呀`、`早点睡` / `早点睡吧`、`你说得对` / `你说得对呀` 的
 * 二字组相似度都在 0.5–0.75——轻轻加个语气词就超 0.7，会把正常的寒暄误拦。相似度只在两句
 * 都不少于 minChars 字时才用（真机那两条都说五十多字）。
 */
export function repeatSaid(notebook, message, now = Date.now(), { hours = 6, threshold = 0.7, minChars = 20 } = {}) {
  const text = String(message ?? '').trim()
  if (!text) return null
  const bare = (s) => String(s ?? '').replace(/\s+/g, '')
  for (const s of recentSaid(notebook, now, hours)) {
    if (s.text === text) return s
    const shorter = Math.min(bare(s.text).length, bare(text).length)
    if (shorter < minChars) continue
    if (textSimilarity(s.text, text) >= threshold) return s
  }
  return null
}

/**
 * 小日子：她真的会困、会睡、会醒、会饿、被主人说话就等于被喂了一口。
 * 之前 life 只是「数字一直涨到 10」，从没人睡也从不吃 —— 于是模型只能演「空着肚子」。
 *
 * 规则（确定性，可自测）：
 *   - 每分钟由维护节拍调一次：清醒 → 困倦/饿 涨（涨速由 life.js tickLife 定）；
 *   - 到点（默认 23:00 后）或困到 9.5+ → 睡；睡着 8 小时或到起床点（7:00 后且睡够 1 小时）→ 醒；
 *   - 睡饱醒来（8 小时自然醒 / 到点醒）后，到下一个起床点之前不会被「到点该睡」再按回被窝
 *     （真机 02:54 睡满 8h 醒、02:56 又被「还没到 7:00」按回去睡了 —— 自然醒等于白醒）；
 *   - 睡醒时「吃了早饭」：饿回落到 2（建模的日常，不是真的吃了）；
 *   - 被主人说话 → 饿减 1.5（被喂了一口）。
 *
 * @param {object} life life.js 的状态
 * @param {number} now
 * @param {{bedMinutes?:number, wakeMinutes?:number, tick?:Function, sleep?:Function, wake?:Function}} opts
 */
export function careTick(life, now = Date.now(), opts = {}) {
  const bed = Number(opts.bedMinutes) >= 0 ? Number(opts.bedMinutes) : 23 * 60
  const wakeMin = Number(opts.wakeMinutes) >= 0 ? Number(opts.wakeMinutes) : 7 * 60
  const tick = opts.tick
  const goSleep = opts.sleep
  const wakeUp = opts.wake
  let next = { ...(life && typeof life === 'object' ? life : {}) }
  if (next.sleepiness === undefined) return { ...next, careEvents: [] }
  const d = new Date(now)
  const minutes = d.getHours() * 60 + d.getMinutes()
  const events = []
  // 归属这一天：醒来后 lastAt 可能比 now 小，别让 tick 一口气补 10 小时
  const safeTick = (state, to) => (tick ? tick(state, to) : state)

  if (next.asleep) {
    const sleptMs = Math.max(0, now - (Number(next.sleepSince) || now))
    next = safeTick(next, now)
    // 只在「睡过夜」时按起床点叫醒：睡觉时间必须在今天起床点之前（不然晚上 19:37 的午睡会被 20:46 的『已过 7 点』叫醒）
    const wakeAt = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(wakeMin / 60), wakeMin % 60, 0, 0).getTime()
    const sleptThroughNight = (Number(next.sleepSince) || now) < wakeAt && now >= wakeAt
    const wokeByTime = sleptThroughNight && sleptMs >= 60 * 60 * 1000
    const wokeFull = sleptMs >= 8 * 3600 * 1000
    if (wokeByTime || wokeFull) {
      next = wakeUp ? wakeUp(next, now) : { ...next, asleep: false, sleepSince: 0, wokeAt: now }
      // 记一笔「这一觉是她自己睡饱/到点醒的」——主人半夜叫她醒来不算（那种情况她说完还可以再睡）。
      next.wokeSelfAt = now
      // 醒来吃了点东西（建模的日常，不是真吃）
      next.hunger = Math.min(Number(next.hunger) || 0, 2)
      events.push(wokeByTime ? 'woke-morning' : 'woke-full')
    }
  } else {
    // 离线很久没人调 tick 时别一口气跳到 10：按最多 2 小时算
    const last = Number(next.lastAt) || now
    const target = last + 2 * 3600 * 1000 < now ? last + 2 * 3600 * 1000 : now
    next = safeTick(next, target)
    const pastBed = minutes >= bed || minutes < wakeMin
    // 今晚这一觉是自己睡够醒的（比如 02:54 睡满 8h 自然醒）→ 别在同一个夜里又被「到点该睡」按回被窝。
    // 睡眠窗口从最近一次上床点算起：凌晨时是昨天那个 23:00，夜里过了点是今天这个 23:00。
    // 只认 wokeSelfAt（careTick 自己醒的），不认 wokeAt：主人半夜发消息叫醒 → 说完话照旧可以再睡。
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
    const bedAt = dayStart + bed * 60000
    const wakeAt = dayStart + wakeMin * 60000
    const windowStart = now < wakeAt ? bedAt - 24 * 3600 * 1000 : bedAt
    const wokeSelfAt = Number(next.wokeSelfAt) || 0
    const wokeThisNight = wokeSelfAt >= windowStart && wokeSelfAt <= now
    if ((pastBed && !wokeThisNight) || (Number(next.sleepiness) || 0) >= 9.5) {
      next = goSleep ? goSleep(next, now) : { ...next, asleep: true, sleepSince: now }
      events.push('slept')
    }
  }
  next.lastAt = now
  return { ...next, careEvents: events }
}

/** 主人说话了 → 喂了一口。 */
export function feedFromOwner(life, amount = 1.5) {
  const next = { ...(life && typeof life === 'object' ? life : {}) }
  next.hunger = Math.max(0, (Number(next.hunger) || 0) - Number(amount || 0))
  return next
}

/**
 * 主动开口的系统提示词（真人感的重点）：
 * 说得出具体的事才说；不许拿「饿/困」当话头演；不许主动编身体感觉。
 */
export function buildGroundedVoiceSystem(parts = {}) {
  const lines = []
  for (const key of ['persona', 'growth', 'mood', 'human']) {
    if (parts[key]) lines.push(parts[key])
  }
  lines.push('你想主动给主人发条消息。规矩：\n- 只能说上面这些真实的事（你们真聊过的、你自己真想过的）引出来的具体内容；说不出具体的就只回 [不说]。\n- 不要拿「饿 / 困 / 累」当话头，也不要编身体感觉（空着肚子、馋、冷……）—— 那些只是数字，不是真的，别演。\n- 没真做过的事不许说做过：没补过就说没补过、没办完就说没办完。「已经补进去了 / 我办了 / 我改好了」这类话，只有上面明确记着你真做成了才能说；只是想过、打算去、以前翻过视频，都不算。\n- 只写要直接发出去的那一条：一两句，口语，具体。不要解释背景，不提念头/系统/插件/推送，不说「我有话想跟你说」这种空话。')
  return lines.filter(Boolean).join('\n\n')
}

/**
 * 给模型看的一份「今天真办成的活」清单（只管 workTasks 里 status=done 且带结果的）。
 * 没做过什么就明说一条也没有——模型看不到这条就容易自己脑补「我补了几条记忆」。
 * @param {Array<{status?:string, report?:string, text?:string, finishedAt?:number}>} workTasks
 * @param {number} now
 */
export function workLedger(workTasks = [], now = Date.now()) {
  const since = new Date(now)
  since.setHours(0, 0, 0, 0)
  const done = (Array.isArray(workTasks) ? workTasks : [])
    .filter((t) => t && t.status === 'done' && String(t.report ?? '').trim() && Number(t.finishedAt || t.at || 0) >= since.getTime())
    .slice(-5)
  if (done.length === 0) return '今天到这会儿，你一件真办成的活也没有（没有补过什么、改过什么文件）；想过、说过、答应过都不算做过。别把它说成做过。'
  const rows = done.map((t) => {
    const at = new Date(Number(t.finishedAt || t.at) || now).toLocaleTimeString('zh-CN', { hour12: false })
    return `- ${at} ${String(t.report || '').replace(/\s+/g, ' ').slice(0, 100)}`
  })
  return '今天你真办成的事（只有这些能说「做过」）：\n' + rows.join('\n')
}

/**
 * 主动开口的提问：把「真发生过的事」摊在她面前（最近聊的 + 自己想的 + 记得的）。
 */
export function buildGroundedVoicePrompt({ intent, notes = [], recent = [], memories = [], ledger = '', said = [] }) {
  const lines = []
  lines.push(`你心里此刻的念头：${intent?.text ?? ''}（这只是由头，不是要发的话）`)
  // 真实干过的活（workTasks 里 status=done 的）单独列出来——不想过/说过不能算数。
  if (ledger) lines.push(ledger)
  // 最近几小时已经主动发给他的——同一件事别换种说法又说一遍（真机 13:30 / 16:02 两条几乎一样）。
  if (Array.isArray(said) && said.length > 0) {
    lines.push('最近几小时你已经主动发给他的（同一件事别再说第二遍，换个说法也不行；真没新东西就回 [不说]）：\n' + said.map((s) => `- ${String(s.text ?? '').replace(/\s+/g, ' ').slice(0, 100)}`).join('\n'))
  }
  if (recent.length > 0) {
    lines.push('你们最近聊的：\n' + recent.map((m) => `- ${m.role === 'user' ? '主人' : '你'}：${String(m.text ?? '').replace(/\s+/g, ' ').slice(0, 90)}`).join('\n'))
  }
  if (notes.length > 0) {
    lines.push('你自己最近想过的事：\n' + notes.map((n) => `- ${String(n.text ?? '').replace(/\s+/g, ' ').slice(0, 110)}`).join('\n'))
  }
  if (memories.length > 0) {
    lines.push('你想起的旧事：\n' + memories.map((m) => `- ${String(m).replace(/\s+/g, ' ').slice(0, 110)}`).join('\n'))
  }
  lines.push('现在只写要发给他的那条消息本身（要由上面某件真实的事引出来；没有就只回 [不说]）：')
  return lines.join('\n\n')
}
