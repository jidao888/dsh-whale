/**
 * 类人脑记忆的「突触」规则：衰减、巩固、遗忘、联想。
 *
 * 之前记忆只是「平铺的倒排索引」：每条一样重，越老越不值钱一点点，永远不消失，
 * 也不会因为被想起而变牢。人脑不是这样：
 *
 *   - 突触强度（activation, `a`）：刚学的东西记得清楚，没用过的慢慢淡；
 *   - 唤起即巩固（`n` 次数 + `u` 最近想起时间）：想起来的次数越多越牢；
 *   - 巩固（`k='semantic'`）：被想起 ≥ consolidateAt 次，从「情节记忆」变成
 *     「语义记忆」—— 半衰期从 12 天拉到 60 天，不再是易忘的；
 *   - 遗忘（`z` 时间戳）：很淡且很久没想起的，标成 forgotten —— 不是删除，
 *     再遇到高度相关的东西还能被「重新唤起」；
 *   - 联想（`l` 关联 id 列表）：同时被想起的东西连在一起，想起一个会带动另一个。
 *
 * 全是确定性纯函数，可被自测直接驱动（给 now，不依赖真实时钟）。
 *
 * @module src/brain
 */

const DAY_MS = 86400000

/** 类人脑记忆的默认参数。时间单位：天。 */
export const BRAIN_DEFAULTS = {
  enabled: true,
  /** 情节记忆的半衰期（天） */
  halfLifeDays: 12,
  /** 巩固后的语义记忆半衰期（天） */
  semanticHalfLifeDays: 60,
  /** 低于这个激活值才算「淡忘」候选 */
  minActivation: 0.06,
  /** 被想起多少次后就巩固成语义记忆 */
  consolidateAt: 3,
  /** 每被想起一次，强度加多少 */
  reinforceBoost: 0.18,
  /** 至少这么久没想起且很淡，才真正标为遗忘（防止刚存的话立刻被忘） */
  forgetAfterDays: 40,
  /** 每个块最多记几个联想邻居 */
  linkLimit: 6,
}

/** 新记忆的起始强度：显式记下的 > 用户说的 > 做的事 > 助手的话。 */
export function initialStrength(role) {
  if (role === 'note' || role === 'learned') return 0.9
  if (role === 'user') return 0.62
  if (role === 'act') return 0.55
  return 0.42 // assistant
}

/** 把缺失的类人脑字段补上（老数据没有 a/n/u/k/z/l 也不影响）。 */
export function ensureBrainFields(chunk) {
  if (typeof chunk.a !== 'number') chunk.a = initialStrength(chunk.r)
  if (typeof chunk.n !== 'number') chunk.n = 0
  if (typeof chunk.u !== 'number') chunk.u = Number(chunk.t) || 0
  if (chunk.k === undefined) chunk.k = 'episode'
  if (!Array.isArray(chunk.l)) chunk.l = []
  return chunk
}

/** 该块的半衰期（天）：巩固过的语义记忆更慢。 */
export function halfLifeOf(chunk, opts = BRAIN_DEFAULTS) {
  return chunk.k === 'semantic'
    ? Number(opts.semanticHalfLifeDays) || BRAIN_DEFAULTS.semanticHalfLifeDays
    : Number(opts.halfLifeDays) || BRAIN_DEFAULTS.halfLifeDays
}

/**
 * 当前激活值：a * 0.5 ^ (距上次想起的时间 / 半衰期)。
 * 已遗忘的块返回 0。不会修改 chunk。
 */
export function activationOf(chunk, now, opts = BRAIN_DEFAULTS) {
  if (!chunk) return 0
  if (chunk.z) return 0
  const a = typeof chunk.a === 'number' ? chunk.a : initialStrength(chunk.r)
  const last = Number(chunk.u) || Number(chunk.t) || now
  const elapsed = Math.max(0, now - last)
  const halfLifeMs = halfLifeOf(chunk, opts) * DAY_MS
  // 指数封顶：理论上百年前的记忆会 underflow 成 0，那样就永远唤不回来了；
  // 留一点极小的正数，排序上仍然几乎看不见，但「好像有点印象」还能被 revive。
  const exponent = Math.min(600, elapsed / Math.max(1, halfLifeMs))
  const decayed = a * Math.pow(0.5, exponent)
  return Math.max(0, Math.min(1, decayed))
}

/**
 * 被想起 → 巩固一次。
 * n 次后变成语义记忆（k='semantic'），并刷新 a / u。
 * 返回是否刚刚升级为巩固记忆。
 */
export function reinforce(chunk, now, opts = BRAIN_DEFAULTS) {
  ensureBrainFields(chunk)
  const wasSemantic = chunk.k === 'semantic'
  // 先把衰减后的强度拿回来当底线：想起一次会让它回一点血
  const before = activationOf(chunk, now, opts)
  chunk.n = (Number(chunk.n) || 0) + 1
  chunk.u = now
  chunk.a = Math.max(0, Math.min(1, Math.max(before, chunk.a) + Number(opts.reinforceBoost ?? BRAIN_DEFAULTS.reinforceBoost)))
  if (!wasSemantic && chunk.n >= (Number(opts.consolidateAt) || BRAIN_DEFAULTS.consolidateAt)) {
    chunk.k = 'semantic'
    return true
  }
  return false
}

/**
 * 遗忘扫描（确定性）：很淡、很久没想起、且没被巩固的块 → 标记 z（不再被召回，但没删除）。
 * 返回 { forgotten, consolidated, total }，并直接改 chunks 的字段。
 */
export function sweep(chunks, now, opts = BRAIN_DEFAULTS) {
  const forgetAfterMs = (Number(opts.forgetAfterDays) || BRAIN_DEFAULTS.forgetAfterDays) * DAY_MS
  let forgotten = 0
  let consolidated = 0
  let alive = 0
  for (const chunk of chunks) {
    if (!chunk || typeof chunk !== 'object') continue
    ensureBrainFields(chunk)
    if (chunk.z) continue
    if (chunk.k === 'semantic') { consolidated += 1; alive += 1; continue }
    const act = activationOf(chunk, now, opts)
    const last = Number(chunk.u) || Number(chunk.t) || 0
    if (act < (Number(opts.minActivation) || BRAIN_DEFAULTS.minActivation) && now - last > forgetAfterMs) {
      chunk.z = now
      forgotten += 1
    } else {
      alive += 1
    }
  }
  return { forgotten, consolidated, alive, total: chunks.length }
}

/** 被遗忘的东西再次被高度相关地唤起：恢复为清醒记忆，强度打回 0.35。 */
export function revive(chunk, now) {
  if (!chunk || !chunk.z) return false
  chunk.z = 0
  chunk.a = 0.35
  chunk.u = now
  chunk.n = (Number(chunk.n) || 0) + 1
  return true
}

/** 联想：把两个块连起来（双向，去重，上限 linkLimit）。 */
export function linkChunks(a, b, opts = BRAIN_DEFAULTS) {
  if (!a || !b || a === b) return false
  ensureBrainFields(a); ensureBrainFields(b)
  if (a.i === b.i) return false
  const limit = Number(opts.linkLimit) || BRAIN_DEFAULTS.linkLimit
  let changed = false
  if (!a.l.includes(b.i)) {
    if (a.l.length >= limit) a.l.shift()
    a.l.push(b.i); changed = true
  }
  if (!b.l.includes(a.i)) {
    if (b.l.length >= limit) b.l.shift()
    b.l.push(a.i); changed = true
  }
  return changed
}

/** 大脑状态摘要（给设置页/工具看）。 */
export function brainStats(chunks, now = Date.now(), opts = BRAIN_DEFAULTS) {
  let semantic = 0
  let forgotten = 0
  let links = 0
  let activationSum = 0
  let alive = 0
  for (const chunk of chunks) {
    if (!chunk) continue
    if (chunk.z) forgotten += 1
    if (chunk.k === 'semantic') semantic += 1
    if (Array.isArray(chunk.l)) links += chunk.l.length
    if (!chunk.z) { activationSum += activationOf(chunk, now, opts); alive += 1 }
  }
  return {
    total: chunks.length,
    alive,
    semantic,
    forgotten,
    links: Math.round(links / 2),
    avgActivation: alive > 0 ? Math.round((activationSum / alive) * 1000) / 1000 : 0,
  }
}
