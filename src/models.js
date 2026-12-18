/**
 * 免费模型池：只存"插件自己从公网找到的免费模型"。
 *
 * 边界（重要，涉及用户隐私与账号安全）：
 *
 * 池里的每一条都必须来自插件自己的联网发现（见 ./discover.js）。**绝不**收录
 * 用户在本地 DSH 里已经配置的 provider —— 那些模型走的是用户自己的账号、
 * 订阅和付费额度。把本地模型塞进池里，等于让插件替用户在别人的机器上花他的钱，
 * 一旦这个插件被分享出去，就成了拿用户账号做公共 API。
 *
 * 所以：
 * - 写入只认 `source`（网络免费源 id），不认任意 provider 字符串；
 * - 调用只走插件自己的 HTTP 客户端，不经过 ctx.llm 本地 provider；
 * - 老版本留下的本地条目在上线时清除（见 index.js 的迁移）。
 *
 * 另一个边界：模型"断了重连、失败重启 DSH"属于部署方的进程守护，不是本模块的事。
 * 本模块只管候选池本身 —— 哪些免费模型可用、谁刚失败、下一个用谁。
 *
 * @module src/models.js
 */

const DEFAULT_MAX_FAILS = 3
const DEFAULT_MIN_AVAILABLE = 2

/**
 * 判死之后多久复活。
 *
 * 为什么必须复活：公网免 key 的免费源就那么几个候选，全判死就一个都不剩 ——
 * 而它们的"死"往往只是上游改了个模型别名、或者限流窗口还没过。
 * 删掉等于永久放弃，和用户要的「永远有可用模型」直接冲突。
 * 所以这里只把它从候选里摘出去一段时间，到点自己回来重新被探测。
 */
const REVIVE_AFTER_MS = 10 * 60 * 1000
/** 死了多久才算真死透（只有彻底没人再关心的条目才会被 prune 清掉）。 */
const FORGET_DEAD_AFTER_MS = 24 * 60 * 60 * 1000

/**
 * 可恢复失败的冷却时长（毫秒）。
 *
 * 限流/超时不是"这个模型坏了"，只是"现在别急着再打它"。
 * 退避短一点：pollinations 的窗口是 45 秒一次，所以从 15 秒起、封顶 90 秒。
 */
function cooldownMsFor(fails) {
  const step = Math.max(0, Math.min(3, Number(fails) || 0) - 1)
  return Math.min(90 * 1000, 15 * 1000 * 2 ** step)
}

/**
 * 从错误文本里读「多久之后才能再用」。
 *
 * 真实例子（llm7 2026-12-18）：`HTTP 429 … Your free token allowance has been
 * reached. Please retry in 18501 seconds.` —— 额度要 5 小时才回来。
 * 旧逻辑只给 90 秒冷却 → 冷却一过又去探 → 又 429 → 池里 status 还是 ok →
 * 「选模型」处一直挂着一个永远打不通的模型（用户反馈「几个模型用不了」）。
 *
 * 返回毫秒数；读不出来返回 0（照旧走短退避）。
 */
function retryAfterMsFromError(text) {
  const s = String(text ?? '')
  // 「retry in 18501 seconds」 / 「retry after 44s」 / 「retry in 5 minutes」
  const seconds = s.match(/retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|s\b)/i)
  if (seconds) return Math.round(Number(seconds[1]) * 1000)
  const minutes = s.match(/retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(?:minutes?|mins?)/i)
  if (minutes) return Math.round(Number(minutes[1]) * 60 * 1000)
  const hours = s.match(/retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)/i)
  if (hours) return Math.round(Number(hours[1]) * 3600 * 1000)
  // 「X 秒后重试」中文
  const zh = s.match(/(\d+(?:\.\d+)?)\s*秒后/)
  if (zh) return Math.round(Number(zh[1]) * 1000)
  return 0
}

/** 额度类失败给的冷却上限（避免坏数据把模型永久锁死）。 */
const QUOTA_COOLDOWN_CAP_MS = 24 * 3600 * 1000

/** 一条池记录。`source` 是网络免费源 id，不再是任意 provider。 */
function makeEntry(source, model, kind) {
  return {
    source: String(source ?? ''),
    model: String(model ?? ''),
    kind: kind === 'paid' ? 'paid' : 'free',
    status: 'unknown',
    fails: 0,
    lastOkAt: 0,
    lastFailAt: 0,
    lastProbeAt: 0,
    cooldownUntil: 0,
    note: '',
  }
}

export class ModelPool {
  /**
   * @param {import('./store.js').JsonStore} store
   * @param {{maxFails?: number, minAvailable?: number, log?: (m: string) => void, isValidSource?: (id: string) => boolean}} [options]
   */
  constructor(store, { maxFails = DEFAULT_MAX_FAILS, minAvailable = DEFAULT_MIN_AVAILABLE, log, isValidSource } = {}) {
    this.store = store
    this.maxFails = maxFails
    this.minAvailable = minAvailable
    this.log = log ?? (() => {})
    // 只接受白名单里的网络源。没给就默认"任何 source 都不合法"，
    // 免得调用方忘了传校验函数就把脏数据放进来。
    this.isValidSource = isValidSource ?? (() => false)
    if (!store.value.pool || !Array.isArray(store.value.pool.entries)) {
      store.value.pool = { entries: [], updatedAt: 0 }
    }
  }

  get entries() {
    return this.store.value.pool.entries
  }

  /**
   * 清掉所有不是网络免费源的条目。
   *
   * 用途：老版本把本地 provider 的模型收进了池：那些模型的请求会打到用户自己的
   * 账号上。升级后必须先清干净，再让用户看到"池子里只有公网免费模型"。
   *
   * @returns {{removed: number, providers: string[]}} 被清掉的条数与来源名
   */
  purgeNonNetwork() {
    const before = this.entries.length
    const dropped = new Set()
    const kept = []
    for (const entry of this.entries) {
      const source = String(entry.source ?? entry.provider ?? '')
      if (this.isValidSource(source)) {
        kept.push(entry)
      } else {
        dropped.add(source || '(空)')
      }
    }
    if (kept.length === before) return { removed: 0, providers: [] }
    this.store.value.pool.entries = kept
    this.store.value.pool.updatedAt = Date.now()
    this.store.schedule()
    const providers = [...dropped]
    this.log(`whale: 清除 ${before - kept.length} 个非网络来源的模型（${providers.join(', ')}）`)
    return { removed: before - kept.length, providers }
  }

  /** 用 源 -> 模型列表 的发现结果合并进池；已有条目不丢历史。 */
  mergeDiscovered(bySource) {
    let added = 0
    let rejected = 0
    for (const [source, models] of Object.entries(bySource)) {
      if (!this.isValidSource(source)) {
        rejected += 1
        continue
      }
      for (const model of models) {
        const id = typeof model === 'string' ? model : String(model?.id ?? model?.model ?? model?.name ?? '')
        if (id.length === 0) continue
        const existing = this.entries.find((entry) => entry.source === source && entry.model === id)
        if (existing) continue
        this.entries.push(makeEntry(source, id, 'free'))
        added += 1
      }
    }
    if (rejected > 0) {
      this.log(`whale: 拒绝 ${rejected} 个非网络来源的发现结果`)
    }
    if (added > 0) {
      this.store.value.pool.updatedAt = Date.now()
      this.store.schedule()
      this.log(`whale: 模型池新增 ${added} 个候选`)
    }
    return added
  }

  /** 手动加一条（只允许网络源）。 */
  add(source, model, kind = 'free') {
    const id = String(model ?? '').trim()
    const key = String(source ?? '').trim()
    if (!this.isValidSource(key) || id.length === 0) return false
    if (this.entries.some((entry) => entry.source === key && entry.model === id)) return false
    this.entries.push(makeEntry(key, id, kind))
    this.store.value.pool.updatedAt = Date.now()
    this.store.schedule()
    return true
  }

  remove(source, model) {
    const before = this.entries.length
    this.store.value.pool.entries = this.entries.filter(
      (entry) => !(entry.source === source && entry.model === model),
    )
    const removed = before - this.store.value.pool.entries.length
    if (removed > 0) {
      this.store.value.pool.updatedAt = Date.now()
      this.store.schedule()
    }
    return removed > 0
  }

  /**
   * 记录一次探测结果。
   * 注意这里不再需要 llm 参数：探测走网络，由调用方完成。
   * @param {{source: string, model: string}} target
   * @param {{ok: boolean, error?: string, transient?: boolean}} result
   */
  recordProbe({ source, model }, result) {
    const entry = this.entries.find((e) => e.source === source && e.model === model)
    if (!entry) return { ok: false, reason: '池里没有这条记录' }
    entry.lastProbeAt = Date.now()
    if (result.ok) {
      entry.status = 'ok'
      entry.fails = 0
      entry.lastOkAt = Date.now()
      entry.cooldownUntil = 0
      entry.note = ''
      this.store.schedule()
      return { ok: true }
    }
    const msg = String(result.error ?? '未知错误')
    entry.fails = (Number(entry.fails) || 0) + 1
    entry.lastFailAt = Date.now()
    entry.note = msg.slice(0, 200)
    if (result.transient) {
      // 限流/超时/额度：这个模型本身没坏，只是现在打不动。
      // 若它曾经成功过（lastOkAt>0），就仍是可用的 —— 否则一次 429 就把聊天框
      // 的下拉清空，和"永远有可用模型可选"直接冲突。只加冷却，让候选排序先跳开它。
      // 没成功过的保持 unknown，别谎称它可用。
      if ((Number(entry.lastOkAt) || 0) > 0) entry.status = 'ok'
      // 额度恢复要等很久（实测 llm7 retry in 18501 seconds ≈ 5 小时）——
      // 冷却跟着它走，别 90 秒后就去再撞一次 429。
      const retryMs = retryAfterMsFromError(msg)
      entry.cooldownUntil = Date.now() + (retryMs > 0
        ? Math.min(QUOTA_COOLDOWN_CAP_MS, Math.max(cooldownMsFor(entry.fails), retryMs))
        : cooldownMsFor(entry.fails))
    } else {
      // 确定性失败（模型不存在、鉴权失败）：立刻退出 ok，累计到阈值判死。
      entry.status = 'unknown'
      entry.cooldownUntil = 0
      if (entry.fails >= this.maxFails) entry.status = 'dead'
    }
    this.store.schedule()
    return { ok: false, dead: entry.status === 'dead' }
  }

  /** 记录一次成功。 */
  markOk(source, model) {
    const entry = this.entries.find((item) => item.source === source && item.model === model)
    if (entry === undefined) return
    entry.status = 'ok'
    entry.fails = 0
    entry.lastOkAt = Date.now()
    entry.lastProbeAt = Date.now()
    entry.cooldownUntil = 0
    entry.note = ''
    this.store.schedule()
  }

  /**
   * 记录一次失败。
   *
   * 可恢复失败（限流/超时/额度）只加冷却、不撤可用状态、不累计到判死；
   * 确定性失败（404/鉴权）立刻退出 ok，累计到上限标 dead。
   *
   * @param {boolean} [transient] 可恢复失败
   * @returns {{dead: boolean, fails: number}}
   */
  markFail(source, model, note, transient = false) {
    const entry = this.entries.find((item) => item.source === source && item.model === model)
    if (entry === undefined) return { dead: false, fails: 0 }
    const now = Date.now()
    entry.fails = (Number(entry.fails) || 0) + 1
    entry.lastFailAt = now
    entry.lastProbeAt = now
    entry.note = String(note ?? '').slice(0, 200)
    if (transient) {
      // 同上：成功过的模型限流只加冷却，状态仍算可用。
      if ((Number(entry.lastOkAt) || 0) > 0) entry.status = 'ok'
      // 额度类失败：照错误里说的恢复时间冷却（别 90 秒后再撞出同样的 429）
      const retryMs = retryAfterMsFromError(entry.note)
      entry.cooldownUntil = now + (retryMs > 0
        ? Math.min(QUOTA_COOLDOWN_CAP_MS, Math.max(cooldownMsFor(entry.fails), retryMs))
        : cooldownMsFor(entry.fails))
    } else if (entry.fails >= this.maxFails) {
      entry.status = 'dead'
      entry.cooldownUntil = 0
    } else {
      entry.status = 'unknown'
      entry.cooldownUntil = 0
    }
    this.store.schedule()
    return { dead: entry.status === 'dead', fails: entry.fails }
  }

  /**
   * 让死掉的条目到期复活。
   *
   * 免费源本来就少，全判死就一个不剩。它们多半只是上游改别名或限流，
   * 过一会儿就好 —— 摘出去一段时间，到点回来重新被探测。
   *
   * @returns {number} 复活的条数
   */
  reviveExpired() {
    const now = Date.now()
    let revived = 0
    for (const entry of this.entries) {
      if (entry.status !== 'dead') continue
      if (now - (Number(entry.lastFailAt) || 0) < REVIVE_AFTER_MS) continue
      entry.status = 'unknown'
      entry.fails = 0
      entry.lastProbeAt = 0
      revived += 1
    }
    if (revived > 0) {
      this.store.value.pool.updatedAt = now
      this.store.schedule()
      this.log(`whale: ${revived} 个被判死的免费模型到期复活，重新探测`)
    }
    return revived
  }

  /**
   * 剔除真死透的条目。
   *
   * 曾经是「dead 就删」—— 结果 3 个免费候选被上游一次改名全判死删光，
   * 池子直接空了。现在 dead 只是"暂时摘除、到期复活"，这里只清掉
   * 死了很久（超过 FORGET_DEAD_AFTER_MS）的僵尸条目。
   */
  prune() {
    const now = Date.now()
    const before = this.entries.length
    this.store.value.pool.entries = this.entries.filter((entry) => {
      if (entry.status !== 'dead') return true
      return now - (Number(entry.lastFailAt) || 0) < FORGET_DEAD_AFTER_MS
    })
    const removed = before - this.store.value.pool.entries.length
    if (removed > 0) {
      this.store.value.pool.updatedAt = now
      this.store.schedule()
      this.log(`whale: 模型池清掉 ${removed} 个长期死亡的条目`)
    }
    return removed
  }

  /**
   * 可用候选：没被判死，正在冷却的排最后，然后优先 ok、其次最近成功的。
   *
   * 注意「正在冷却」不等于「不可用」—— 它仍在列表里，只是在有别的候选时
   * 先不去撞它。全部都在冷却时才轮到它们（见 nextAvailable）。
   */
  available() {
    // 每次取候选前先让到期复活的进来，否则死掉的永远回不来。
    this.reviveExpired()
    const now = Date.now()
    return this.entries
      .filter((entry) => entry.status !== 'dead')
      .sort((a, b) => {
        const aCooling = (Number(a.cooldownUntil) || 0) > now ? 1 : 0
        const bCooling = (Number(b.cooldownUntil) || 0) > now ? 1 : 0
        if (aCooling !== bCooling) return aCooling - bCooling
        if (a.status !== b.status) {
          const rank = (value) => (value === 'ok' ? 0 : value === 'unknown' ? 1 : 2)
          return rank(a.status) - rank(b.status)
        }
        return (Number(b.lastOkAt) || 0) - (Number(a.lastOkAt) || 0)
      })
  }

  /**
   * 所有候选都在冷却时，最早解冻的那一条还要等多久（毫秒）。
   * 没有候选在冷却就返回 0。
   */
  nextCooldownWaitMs() {
    const now = Date.now()
    let earliest = Infinity
    for (const entry of this.entries) {
      if (entry.status === 'dead') continue
      const until = Number(entry.cooldownUntil) || 0
      if (until > now && until < earliest) earliest = until
    }
    return earliest === Infinity ? 0 : earliest - now
  }

  /** 池子是否需要补充：非死亡候选少于下限。 */
  needsRefill() {
    return this.available().length < this.minAvailable
  }

  /**
   * 选下一个要用的模型：排除当前正在用的，取剩下里最好的一条。
   *
   * 不是"轮着来"：可用性优先。`available()` 已经把 ok 排在 unknown 前面，
   * 所以取第一个非当前项，就是"已知能用、且还没在用的"那个。
   *
   * @returns {null | {source: string, model: string, kind: string}}
   */
  next(current) {
    const pool = this.available()
    if (pool.length === 0) return null
    // 只按 model 认当前项：池对外是一个虚拟 provider（whale-pool），
    // 外面传进来的 current.provider 永远是它，拿它去和 entry.source 比会永远不等。
    const currentModel = current && current.model ? String(current.model) : ''
    const currentSource = current && current.source ? String(current.source) : ''
    const isCurrent = (entry) => {
      if (currentModel === '' || entry.model !== currentModel) return false
      // 调用方知道真实 source 时按 source+model 认；只知道虚拟 provider 时按 model 认。
      if (currentSource !== '' && currentSource !== 'whale-pool') {
        return entry.source === currentSource
      }
      return true
    }
    const pick = pool.find((entry) => !isCurrent(entry))
    if (!pick) return null
    return { source: pick.source, model: pick.model, kind: pick.kind }
  }

  stats() {
    const counts = { ok: 0, unknown: 0, dead: 0 }
    for (const entry of this.entries) {
      if (counts[entry.status] === undefined) counts.unknown += 1
      else counts[entry.status] += 1
    }
    const sources = new Set(this.entries.map((entry) => entry.source))
    return {
      total: this.entries.length,
      available: this.available().length,
      ok: counts.ok,
      unknown: counts.unknown,
      dead: counts.dead,
      sources: [...sources],
      needsRefill: this.needsRefill(),
      updatedAt: Number(this.store.value.pool.updatedAt) || 0,
    }
  }
}
