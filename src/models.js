/**
 * 免费模型池：搜集、轮换、增补、剔除。
 *
 * 边界（重要）：模型"断了重连、失败重启 DSH"属于自愈层，由部署方的进程守护
 * 独立负责，不是每个用户都有。本模块只做候选池本身 —— 哪些模型可当后备、
 * 谁刚刚失败、下一个用谁。
 *
 * @module src/models.js
 */

const DEFAULT_MAX_FAILS = 3
const DEFAULT_MIN_AVAILABLE = 2

/** 一条池记录。 */
function makeEntry(provider, model, kind) {
  return {
    provider: String(provider ?? ''),
    model: String(model ?? ''),
    kind: kind === 'paid' ? 'paid' : 'free',
    status: 'unknown',
    fails: 0,
    lastOkAt: 0,
    lastFailAt: 0,
    lastProbeAt: 0,
    note: '',
  }
}

export class ModelPool {
  /**
   * @param {import('./store.js').JsonStore} store
   * @param {{maxFails?: number, minAvailable?: number, log?: (m: string) => void}} [options]
   */
  constructor(store, { maxFails = DEFAULT_MAX_FAILS, minAvailable = DEFAULT_MIN_AVAILABLE, log } = {}) {
    this.store = store
    this.maxFails = maxFails
    this.minAvailable = minAvailable
    this.log = log ?? (() => {})
    if (!store.value.pool || !Array.isArray(store.value.pool.entries)) {
      store.value.pool = { entries: [], updatedAt: 0 }
    }
  }

  get entries() {
    return this.store.value.pool.entries
  }

  /** 用 provider -> 模型列表 的发现结果合并进池；已有条目不丢历史。 */
  mergeDiscovered(byProvider) {
    let added = 0
    for (const [provider, models] of Object.entries(byProvider)) {
      for (const model of models) {
        const id = typeof model === 'string' ? model : String(model?.id ?? model?.model ?? model?.name ?? '')
        if (id.length === 0) continue
        const existing = this.entries.find((entry) => entry.provider === provider && entry.model === id)
        if (existing) continue
        this.entries.push(makeEntry(provider, id, 'free'))
        added += 1
      }
    }
    if (added > 0) {
      this.store.value.pool.updatedAt = Date.now()
      this.store.schedule()
      this.log(`whale: 模型池新增 ${added} 个候选`)
    }
    return added
  }

  /** 手动加一条。 */
  add(provider, model, kind = 'free') {
    const id = String(model ?? '')
    if (String(provider ?? '').length === 0 || id.length === 0) return false
    if (this.entries.some((entry) => entry.provider === provider && entry.model === id)) return false
    this.entries.push(makeEntry(provider, id, kind))
    this.store.value.pool.updatedAt = Date.now()
    this.store.schedule()
    return true
  }

  /** 手动删一条。 */
  remove(provider, model) {
    const before = this.entries.length
    this.store.value.pool.entries = this.entries.filter(
      (entry) => !(entry.provider === provider && entry.model === model),
    )
    const removed = before - this.store.value.pool.entries.length
    if (removed > 0) {
      this.store.value.pool.updatedAt = Date.now()
      this.store.schedule()
    }
    return removed
  }

  /**
   * 实际探测一条模型：向 LLM 服务发一个极简请求，看能否收到回复。
   * 失败就记 fails，达到上限标 dead。
   * @param {object} llm - ctx.llm，需要有 prepareCall/stream 能力
   * @returns {{ok: boolean, provider: string, model: string, error?: string}}
   */
  async probe(llm, { provider, model }) {
    const entry = this.entries.find((e) => e.provider === provider && e.model === model)
    if (!entry) return { ok: false, provider, model, error: '池里没有这条记录' }
    entry.lastProbeAt = Date.now()
    try {
      const prepared = await llm.prepareCall({ provider, model }, undefined)
      const stream = prepared.stream({
        provider,
        model,
        messages: [{ role: 'user', content: 'ping' }],
      })
      let gotAny = false
      for await (const chunk of stream) {
        gotAny = true
        if (chunk.type === 'finish') break
        if (chunk.type === 'error') break
        break
      }
      if (gotAny) {
        entry.status = 'ok'
        entry.fails = 0
        entry.lastOkAt = Date.now()
        entry.note = '可用'
        this.store.schedule()
        return { ok: true, provider, model }
      }
      throw new Error('空回复')
    } catch (error) {
      const msg = error && error.message ? String(error.message) : String(error)
      entry.fails = (Number(entry.fails) || 0) + 1
      entry.lastFailAt = Date.now()
      entry.note = msg.slice(0, 200)
      if (entry.fails >= this.maxFails) entry.status = 'dead'
      this.store.schedule()
      return { ok: false, provider, model, error: msg }
    }
  }

  /** 记录一次成功。 */
  markOk(provider, model) {
    const entry = this.entries.find((item) => item.provider === provider && item.model === model)
    if (entry === undefined) return
    entry.status = 'ok'
    entry.fails = 0
    entry.lastOkAt = Date.now()
    entry.lastProbeAt = Date.now()
    entry.note = ''
    this.store.schedule()
  }

  /**
   * 记录一次失败。达到上限标 dead，交由 prune 剔除。
   * @returns {{dead: boolean, fails: number}}
   */
  markFail(provider, model, note) {
    const entry = this.entries.find((item) => item.provider === provider && item.model === model)
    if (entry === undefined) return { dead: false, fails: 0 }
    entry.fails = (Number(entry.fails) || 0) + 1
    entry.lastFailAt = Date.now()
    entry.lastProbeAt = Date.now()
    entry.note = String(note ?? '').slice(0, 200)
    if (entry.fails >= this.maxFails) entry.status = 'dead'
    this.store.schedule()
    return { dead: entry.status === 'dead', fails: entry.fails }
  }

  /** 剔除已判定死亡的模型。 */
  prune() {
    const before = this.entries.length
    this.store.value.pool.entries = this.entries.filter((entry) => entry.status !== 'dead')
    const removed = before - this.store.value.pool.entries.length
    if (removed > 0) {
      this.store.value.pool.updatedAt = Date.now()
      this.store.schedule()
      this.log(`whale: 模型池剔除 ${removed} 个不可用模型`)
    }
    return removed
  }

  /** 可用候选：没被判死，优先没试过的，其次最近成功的。 */
  available() {
    return this.entries
      .filter((entry) => entry.status !== 'dead')
      .sort((a, b) => {
        if (a.status !== b.status) {
          const rank = (value) => (value === 'ok' ? 0 : value === 'unknown' ? 1 : 2)
          return rank(a.status) - rank(b.status)
        }
        return (Number(b.lastOkAt) || 0) - (Number(a.lastOkAt) || 0)
      })
  }

  /** 池子是否需要补充：非死亡候选少于下限。 */
  needsRefill() {
    return this.available().length < this.minAvailable
  }

  /**
   * 选下一个要用的模型：排除当前正在用的，取剩下里最好的一条。
   *
   * 注意这里不是"轮着来"：可用性优先。`available()` 已经把 ok 排在 unknown 前面，
   * 所以取第一个非当前项，就是"已知能用、且还没在用的"那个。
   * 轮着来会让当前模型刚失败时先跳到另一个没验证过的模型上，多做一次无用尝试。
   *
   * @returns {null | {provider: string, model: string, kind: string}}
   */
  next(current) {
    const pool = this.available()
    if (pool.length === 0) return null
    const isCurrent = (entry) =>
      Boolean(current && current.model) &&
      entry.provider === current.provider &&
      entry.model === current.model
    const pick = pool.find((entry) => !isCurrent(entry))
    if (!pick) return null
    return { provider: pick.provider, model: pick.model, kind: pick.kind }
  }

  stats() {
    const counts = { ok: 0, unknown: 0, dead: 0 }
    for (const entry of this.entries) {
      if (counts[entry.status] === undefined) counts.unknown += 1
      else counts[entry.status] += 1
    }
    return {
      total: this.entries.length,
      available: this.available().length,
      ok: counts.ok,
      unknown: counts.unknown,
      dead: counts.dead,
      needsRefill: this.needsRefill(),
      updatedAt: Number(this.store.value.pool.updatedAt) || 0,
    }
  }
}
