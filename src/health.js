/**
 * 自我维护：能发现自己身上的毛病，并真的把它修好。
 *
 * 以前 selfCheck 只做了「裁剪 / 修补」，大多是无事可做的例行；这里的思路不同：
 * 每个检查项都是一个**真实出过 / 可能出**的毛病，且都有确定性的修复动作与证据。
 *
 * 检查项（都通过返回值说明发现了什么、修了什么）：
 *   1. settings   —— 缺字段 / 字段类型不对 → 用 withDefaults 补回来（并报告差异字段）
 *   2. state      —— 缺失或畸形的核心状态（emotion/life/growth/mindTree/autonomy）→ 修复
 *   3. brain      —— 老记忆缺类人脑字段 / 非法值 → 补齐、归一
 *   4. dangling   —— 联想邻居指向不存在的块 → 清理悬空引用
 *   5. noise      —— 记忆里的学习噪音 / 系统注入 → 清掉（需要传入探测函数）
 *   6. stale      —— 连续失败的「近亲」残留（pool 已删除，旧字段留下的死数据）→ 清掉
 *   7. oversize   —— 记忆块数 / 思维树节点数超上限 → 裁剪最旧的
 *   8. guard      —— 确保用户写的人格文本不会被误改（只读校验，不动内容）
 *
 * 这些函数全是纯的：给定一个 value 和可选的 detector，返回 { fixed, actions, notes }。
 * 不依赖真实时钟，不写磁盘 —— 由 index.js 的 selfCheck 把它们串起来并落盘。
 *
 * @module src/health
 */

const EMOTION_KEYS = ['joy', 'anger', 'sorrow', 'fear', 'love', 'disgust', 'desire']
const DRIVE_KEYS = ['curiosity', 'expression', 'connection', 'rest', 'novelty', 'control']
const MAX_MIND_DEFAULT = 2000

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/**
 * 按「样板」（默认设置）的类型纠正 settings 里的类型错误。
 * 只处理样板里是对象/数组的字段：值不是同类型 → 用样板的克隆值替换。
 * 样板里是标量的字段交给 withDefaults 的缺省逻辑，这里不动（用户可能故意写别的字符串）。
 * 返回被纠正的字段路径数组。
 */
function fixTypes(target, sample, path = '', out = []) {
  if (!isObject(target) || !isObject(sample)) return out
  for (const [key, expected] of Object.entries(sample)) {
    if (!(key in target)) continue
    const actual = target[key]
    const full = path ? `${path}.${key}` : key
    if (isObject(expected)) {
      if (!isObject(actual)) {
        target[key] = JSON.parse(JSON.stringify(expected))
        out.push(full)
      } else {
        fixTypes(actual, expected, full, out)
      }
    } else if (Array.isArray(expected)) {
      if (!Array.isArray(actual)) {
        target[key] = JSON.parse(JSON.stringify(expected))
        out.push(full)
      }
    } else if (typeof expected === 'boolean' && typeof actual !== 'boolean') {
      target[key] = expected
      out.push(full)
    } else if (typeof expected === 'number' && (typeof actual !== 'number' || !Number.isFinite(actual))) {
      target[key] = expected
      out.push(full)
    }
  }
  return out
}

/**
 * 检查并修复「状态对象」（state.json 的 value）里的畸形。
 * 只补/归一，绝不动用户写的人格文本。
 *
 * @param {object} state
 * @param {{defaults: (obj:any, patch?:any) => any, reference?: object, createEmotion: () => any, createLife: () => any, createGrowth: () => any, now?: number}} d
 *   reference 是「默认设置的样板」（DEFAULT_SETTINGS），用于按类型纠正类型错的字段
 * @returns {{actions: string[], notes: string[], details: string[]}}
 */
export function healState(state, d) {
  const actions = []
  const notes = []
  const details = []

  if (!state || typeof state !== 'object') {
    return { actions: ['state-replaced'], notes: ['state 不是对象，整体重建'], details: [] }
  }

  // settings：缺字段 / 类型不对
  if (typeof d.defaults === 'function') {
    const beforeKeys = new Set(isObject(state.settings) ? Object.keys(state.settings) : [])
    const before = JSON.stringify(state.settings ?? null)
    const fixed = d.defaults(state.settings ?? {})
    const after = JSON.stringify(fixed)
    if (before !== after) {
      state.settings = fixed
      actions.push('settings-repaired')
      // 报告到底缺了哪些字段（在替换成默认值之前对比）
      for (const k of Object.keys(fixed)) {
        if (!beforeKeys.has(k)) details.push(`缺设置字段: ${k}`)
      }
    }
    // 类型不对的字段（withDefaults 对「类型错」不纠正）：按默认值的类型修
    if (isObject(d.reference)) {
      const repairedTypes = fixTypes(state.settings, d.reference)
      if (repairedTypes.length > 0) {
        actions.push('settings-type-repaired')
        for (const key of repairedTypes) details.push(`设置类型不对已修正: ${key}`)
      }
    }
  }

  // 核心状态对象
  if (!isObject(state.emotion) || !isObject(state.emotion.emotions) || !isObject(state.emotion.drives)) {
    state.emotion = typeof d.createEmotion === 'function' ? d.createEmotion() : state.emotion
    actions.push('emotion-repaired')
    notes.push('emotion 形状坏了，重建')
  }
  if (!isObject(state.life)) {
    state.life = typeof d.createLife === 'function' ? d.createLife() : state.life
    actions.push('life-repaired')
    notes.push('life 缺失，重建')
  }
  if (!isObject(state.growth) || !isObject(state.growth.traits)) {
    state.growth = typeof d.createGrowth === 'function' ? d.createGrowth() : state.growth
    actions.push('growth-repaired')
    notes.push('growth 缺失，重建')
  }
  if (!isObject(state.mindTree) || !Array.isArray(state.mindTree.nodes)) {
    state.mindTree = { nodes: [] }
    actions.push('mindtree-repaired')
    notes.push('mindTree 形状坏了，重建')
  }
  if (!isObject(state.autonomy) || !Array.isArray(state.autonomy.intents)) {
    state.autonomy = { lastRunAt: 0, runs: [], intents: [] }
    actions.push('autonomy-repaired')
    notes.push('autonomy 形状坏了，重建')
  }

  // 废弃的 pool 数据残留（模型池功能已取消）
  if (state.pool !== undefined) {
    delete state.pool
    actions.push('pool-state-removed')
    notes.push('清掉废弃的 pool 状态')
  }
  if (isObject(state.settings) && state.settings.pool !== undefined) {
    delete state.settings.pool
    if (!actions.includes('pool-state-removed')) actions.push('pool-state-removed')
    notes.push('清掉设置里废弃的 pool 配置')
  }

  // emotion 数值合法性：越界/NaN 拉回
  const emo = state.emotion?.emotions
  const drv = state.emotion?.drives
  let badValues = 0
  for (const k of EMOTION_KEYS) if (emo && (!Number.isFinite(Number(emo[k])) || emo[k] < 0 || emo[k] > 1)) { emo[k] = 0.12; badValues += 1 }
  for (const k of DRIVE_KEYS) if (drv && (!Number.isFinite(Number(drv[k])) || drv[k] < 0 || drv[k] > 1)) { drv[k] = 0.35; badValues += 1 }
  if (badValues > 0) {
    actions.push(`emotion-values-fixed:${badValues}`)
    details.push(`情绪/驱动越界值 ${badValues} 个`)
  }

  // life 数值合法性
  if (isObject(state.life)) {
    if (state.life.sleepiness < 0 || state.life.sleepiness > 10 || !Number.isFinite(Number(state.life.sleepiness))) {
      state.life.sleepiness = 2; actions.push('life-clamped')
    }
    if (state.life.hunger < 0 || state.life.hunger > 10 || !Number.isFinite(Number(state.life.hunger))) {
      state.life.hunger = 2; actions.push('life-clamped')
    }
    if (typeof state.life.asleep !== 'boolean') { state.life.asleep = false; actions.push('life-clamped') }
  }

  return { actions, notes, details }
}

/**
 * 修复记忆块里的类人脑字段畸形：
 *   - a/n/u/k/l/z 缺或非法 → 补默认
 *   - 联想 l 里有不存在的 id / 自引用 → 清掉
 *   - k 不是 episode/semantic → 归 episode
 * 返回 { fixed, actions }。
 */
export function healChunks(chunks) {
  if (!Array.isArray(chunks)) return { fixed: 0, actions: [] }
  const ids = new Set()
  for (const c of chunks) if (isObject(c) && c.i !== undefined) ids.add(c.i)
  let fixed = 0
  const actions = []
  let dangling = 0
  for (const c of chunks) {
    if (!isObject(c)) continue
    let touched = false
    if (typeof c.a !== 'number' || c.a < 0 || c.a > 1 || !Number.isFinite(c.a)) { c.a = 0.5; touched = true }
    if (typeof c.n !== 'number' || c.n < 0) { c.n = 0; touched = true }
    if (typeof c.u !== 'number' || c.u < 0) { c.u = Number(c.t) || 0; touched = true }
    if (c.k !== 'episode' && c.k !== 'semantic') { c.k = 'episode'; touched = true }
    if (typeof c.z !== 'number' || c.z < 0) { c.z = 0; touched = true }
    if (!Array.isArray(c.l)) { c.l = []; touched = true }
    else {
      const cleaned = c.l.filter((id) => id !== c.i && ids.has(id))
      if (cleaned.length !== c.l.length) { dangling += c.l.length - cleaned.length; c.l = cleaned; touched = true }
    }
    if (touched) fixed += 1
  }
  if (dangling > 0) actions.push(`dangling-links-removed:${dangling}`)
  if (fixed > 0) actions.push(`chunks-healed:${fixed}`)
  return { fixed, actions }
}

/**
 * 清理记忆噪音：传入 detector(chunk) ⇒ boolean；返回删掉的条数。
 * 只是 count（真正的 prune 由 MemoryIndex 做，因为它要重建索引）。
 * @returns {{noise:number, injected:number}}
 */
export function countNoise(chunks, { isLearnedNoise, isSystemInjected } = {}) {
  let noise = 0
  let injected = 0
  if (!Array.isArray(chunks)) return { noise, injected }
  for (const c of chunks) {
    if (!isObject(c)) continue
    if (typeof isLearnedNoise === 'function' && isLearnedNoise(c)) { noise += 1; continue }
    if (typeof isSystemInjected === 'function' && c.r === 'user' && isSystemInjected(String(c.x ?? ''))) injected += 1
  }
  return { noise, injected }
}

/** 超限裁剪：返回被裁掉的条数。直接改数组。 */
export function trimList(list, max) {
  if (!Array.isArray(list) || list.length <= max) return 0
  const drop = list.length - max
  list.splice(0, drop)
  return drop
}

/** 算一份「健康分数」（0–100）：有警告扣分、有可修动作按数量扣一点。 */
export function healthScore(report) {
  if (!report) return 0
  const warnings = Array.isArray(report.warnings) ? report.warnings.length : 0
  const actions = Array.isArray(report.actions) ? report.actions.length : 0
  let score = 100 - warnings * 20
  // 自动修好了说明曾经有点毛病：轻度扣分但不致命
  score -= Math.min(30, actions * 3)
  return Math.max(0, Math.min(100, Math.round(score)))
}

export const HEALTH_CONSTANTS = { MAX_MIND_DEFAULT, EMOTION_KEYS, DRIVE_KEYS }
