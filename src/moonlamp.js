/**
 * 第 18 层附属「月亮灯」（星幻Annie 18 层记忆架构）：
 * 每天凌晨扫一遍「还没做完的事」，攒成一句提醒。
 *
 * 上游：每天凌晨 2 点检查所有未完成事项。
 * 我们这里：只读地汇总三类未了——
 *   - 牵挂账本里还挂着的（src/affect.js concerns）
 *   - 到点该回看的项目阶段（src/projects.js dueForReview）
 *   - 还没说出口的含羞草种子 / 攒着的话
 * 产出 { at, items: [{ kind, text }] }；不写记忆、不改状态（调用方只存一份结果）。
 *
 * @module src/moonlamp
 */

/** 汇一次灯下的事。 */
export function moonlamp({ concerns, projects, mimosa, contact, now = Date.now() } = {}) {
  const items = []
  for (const c of concerns?.items ?? []) {
    if (!c.done) items.push({ kind: 'concern', text: String(c.text ?? '').slice(0, 80) })
  }
  for (const p of projects?.items ?? []) {
    if (p.status === 'active' && Number(p.reviewAt) > 0 && p.reviewAt <= now) {
      items.push({ kind: 'review', text: `${p.title}（到点该回看了）` })
    }
  }
  for (const s of mimosa?.seeds ?? []) {
    if (!s.done) items.push({ kind: 'seed', text: String(s.text ?? '').slice(0, 80) })
  }
  for (const e of contact?.expressions ?? []) {
    if (!e.said) items.push({ kind: 'expression', text: String(e.text ?? '').slice(0, 80) })
  }
  return { at: now, items: items.slice(0, 8), total: items.length }
}

/** 渲染成一句话（没有就不输出）。 */
export function renderMoonlamp(lamp) {
  const items = lamp?.items ?? []
  if (items.length === 0) return ''
  const label = { concern: '牵挂', review: '该回看', seed: '含羞草', expression: '想说没说的' }
  const parts = items.slice(0, 5).map((x) => `${label[x.kind] || x.kind}：${x.text}`)
  return `月亮灯照过一遍，还有 ${lamp.total} 件没落地：${parts.join('；')}`
}

/** 摘要。 */
export function moonlampSummary(lamp) {
  return { at: lamp?.at ?? 0, total: lamp?.total ?? 0 }
}
