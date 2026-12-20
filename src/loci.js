/**
 * 第 18 层「洛希进化记录」（星幻Annie）：
 * 「在引力中成长，在变化中保持完整」—— 记录自己的行为策略与认知如何演化。
 * 像 ADR + 版本历史 + 实验笔记。用来把人设/成长/规则的变化记成可回看的条目：
 *   记录 → 观察 → 试用 → 再验证 → 落地
 *
 * 我们做轻量版：一条条目 { id, at, kind, from, to, why, status, observed, tested, result }，
 * status 五态：recorded→observed→testing→verified→landed（或 rejected）。
 * 纯函数 + 状态存 state.loci。
 *
 * @module src/loci
 */

export const LOCI_STAGES = ['recorded', 'observed', 'testing', 'verified', 'landed', 'rejected']
export const LOCI_STAGE_LABELS = { recorded: '记下了', observed: '看到了', testing: '试着用', verified: '再验证过', landed: '落地了', rejected: '放下了' }

export function createLoci(now = Date.now()) {
  return { items: [], updatedAt: now }
}

/** 记一条变化（策略/认知/人设）。返回那条；空内容不记。 */
export function recordLoci(state, entry, now = Date.now()) {
  if (!state || typeof state !== 'object') state = createLoci(now)
  if (!Array.isArray(state.items)) state.items = []
  const text = String(entry?.text ?? entry?.to ?? '').trim()
  if (text.length < 4) return null
  const item = {
    id: `l${now.toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    at: now,
    kind: String(entry?.kind ?? 'insight').slice(0, 20),
    from: String(entry?.from ?? '').slice(0, 80),
    text: text.slice(0, 200),
    why: String(entry?.why ?? '').slice(0, 200),
    status: 'recorded',
    observed: '',
    tested: '',
    result: '',
    updatedAt: now,
  }
  state.items.push(item)
  if (state.items.length > 60) state.items.splice(0, state.items.length - 60)
  state.updatedAt = now
  return item
}

/** 推进一条的状态（只允许向前，或 rejected）。 */
export function advanceLoci(state, id, status, note = '', now = Date.now()) {
  const item = (state?.items ?? []).find((x) => x.id === id)
  if (!item) return null
  const to = String(status ?? '')
  if (!LOCI_STAGES.includes(to)) return null
  if (to === 'rejected') { item.status = 'rejected'; item.result = String(note ?? '').slice(0, 200); item.updatedAt = now; state.updatedAt = now; return item }
  const cur = LOCI_STAGES.indexOf(item.status)
  const next = LOCI_STAGES.indexOf(to)
  if (cur >= 0 && next >= 0 && next < cur) return null
  item.status = to
  if (to === 'observed') item.observed = String(note ?? '').slice(0, 200)
  else if (to === 'testing') item.tested = String(note ?? '').slice(0, 200)
  else if (to === 'verified' || to === 'landed') item.result = String(note ?? '').slice(0, 200)
  item.updatedAt = now
  state.updatedAt = now
  return item
}

/** 目前还在过程中的条目。 */
export function activeLoci(state) {
  return (state?.items ?? []).filter((x) => x.status !== 'landed' && x.status !== 'rejected')
}

/** 渲染成给模型看的短段。 */
export function renderLoci(state, now = Date.now()) {
  const active = activeLoci(state).slice(-3)
  if (active.length === 0) return ''
  const lines = active.map((x) => `- ${LOCI_STAGE_LABELS[x.status] || x.status}：${x.text}`)
  return `你最近在悄悄变的（洛希记录）：\n${lines.join('\n')}`
}

/** 摘要。 */
export function lociSummary(state) {
  const items = state?.items ?? []
  const by = {}
  for (const x of items) by[x.status] = (by[x.status] || 0) + 1
  return { total: items.length, active: activeLoci(state).length, by }
}
