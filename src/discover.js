/**
 * 联网模型发现与调用：不依赖用户本地已配置的 provider。
 *
 * 为什么需要它 —— 原来的补货逻辑走 `ctx.llm.listModels(provider)`，那只认识
 * 用户已经配好的 provider；用户什么都没配的时候，池子永远是空的。这个模块
 * 让插件自己去公网找免 key 的免费模型，并且自己发请求把回复拿回来。
 *
 * 设计约束：
 * - 只用 Node 内置 fetch，不引入依赖。
 * - 每个源都要能被"探测"证明可用；探测不通就不进池，绝不假装成功。
 * - 失败要带回真实的 HTTP 状态与错误体片段，方便用户在设置页看到原因。
 *
 * @module src/discover.js
 */

/** 默认超时：目录接口要快，推理接口要宽一点。 */
const CATALOG_TIMEOUT_MS = 20000
const CHAT_TIMEOUT_MS = 90000

/**
 * 内置免费源。
 *
 * 每一项描述"怎么列模型"和"怎么发请求"。
 * `models` 为静态列表时直接用，不必联网列目录（有些源的目录接口不带 tier 信息）。
 *
 * 2026-12-13 逐条实测（脚本 scripts/_probe-matrix.mjs）：
 *   可用   pollinations/openai、pollinations/openai-fast、llm7/gemma4:31b
 *   不可用 pollinations/openai-reasoning（404 模型不存在）
 *          pollinations/mistral、pollinations/llama（503 服务端限流）
 *          pollinations/qwen-coder（404）
 *          llm7/gpt-oss:20b（返回空内容）
 *          llm7/minimax-m2.7（429 免费额度耗尽）
 *          groq（403 需要 key）
 *
 * 所以静态列表里只放实测能用的。探测失败的条目会被标 dead 并踢出聊天框，
 * 不会出现"看起来有、实际不能用"的情况。
 *
 * 注意：免费源都有速率限制（pollinations 每 IP 约 45 秒一次，llm7 有 token 额度）。
 * 这正是要保留多个源、并在遇到 429/402 时换源的原因。
 */
export const FREE_SOURCES = [
  {
    id: 'pollinations',
    name: 'Pollinations',
    baseURL: 'https://text.pollinations.ai/openai',
    modelsURL: 'https://text.pollinations.ai/models',
    // 目录里只给匿名可用的条目；openai 与 openai-fast 实测都能回话
    staticModels: ['openai', 'openai-fast'],
    keyless: true,
    note: '匿名可用，免 API key；约每 IP 45 秒一次',
  },
  {
    id: 'llm7',
    name: 'LLM7',
    baseURL: 'https://api.llm7.io/v1/chat/completions',
    modelsURL: 'https://api.llm7.io/v1/models',
    // 目录有 90+ 条但多数要付费；gemma4:31b 实测免 key 可用
    staticModels: ['gemma4:31b'],
    keyless: true,
    note: '匿名可用，有免费 token 额度；目录里多数模型需要付费',
  },
  // ── 下面是「有免费额度但需要 key」的源 ──
  // 用户允许用免费额度：插件自己去这些源的公开目录里筛出免费模型，
  // key 由用户在设置页填（存 DSH 凭据或环境变量），插件不内置任何 key。
  {
    id: 'openrouter',
    name: 'OpenRouter',
    baseURL: 'https://openrouter.ai/api/v1/chat/completions',
    modelsURL: 'https://openrouter.ai/api/v1/models',
    keyEnv: 'OPENROUTER_API_KEY',
    extraHeaders: { 'HTTP-Referer': 'https://github.com/jidao888/dsh-whale', 'X-Title': 'dsh-whale' },
    keyless: false,
    // 只留「:free 结尾」或「定价为 0」的条目
    freeFilter: 'free-or-zero',
    note: '有每天免费额度（:free 模型），需要免费的 OpenRouter API Key',
  },
  {
    id: 'groq',
    name: 'Groq',
    baseURL: 'https://api.groq.com/openai/v1/chat/completions',
    modelsURL: 'https://api.groq.com/openai/v1/models',
    keyEnv: 'GROQ_API_KEY',
    keyless: false,
    freeFilter: 'all',
    note: '有免费额度（每日限额），需要免费的 Groq API Key',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    modelsURL: 'https://generativelanguage.googleapis.com/v1beta/openai/models',
    keyEnv: 'GEMINI_API_KEY',
    keyless: false,
    freeFilter: 'all',
    note: '有免费额度（每日限额），需要免费的 Gemini API Key',
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    baseURL: 'https://api.cerebras.ai/v1/chat/completions',
    modelsURL: 'https://api.cerebras.ai/v1/models',
    keyEnv: 'CEREBRAS_API_KEY',
    keyless: false,
    freeFilter: 'all',
    note: '有免费额度（每日限额），需要免费的 Cerebras API Key',
  },
]

/**
 * 运行时 key 表：由 index.js 从 DSH 凭据库解析后写进来。
 *
 * 为什么要这一层：DSH 的凭据存在 `ctx.credentials` 里（不在 process.env），
 * 而 discover.js 是纯函数模块，不该去依赖 DSH 的 ctx。index.js 负责把凭据
 * 取出来塞进这里；取不到就退回环境变量。key 不落盘、不进日志。
 */
const runtimeKeys = new Map()

/** 记下某个源此刻的 key（index.js 在解析凭据后调用）。 */
export function setSourceKey(sourceId, key) {
  const value = typeof key === 'string' ? key.trim() : ''
  if (value.length === 0) runtimeKeys.delete(sourceId)
  else runtimeKeys.set(sourceId, value)
}

/** 这个源有没有运行时 key。 */
export function hasRuntimeKey(sourceId) {
  return runtimeKeys.has(sourceId)
}

/** 从环境变量读某个源的 key。没配返回空串。 */
export function envKeyFor(source) {
  if (!source || !source.keyEnv) return ''
  const raw = process.env[source.keyEnv]
  return typeof raw === 'string' ? raw.trim() : ''
}

/**
 * 这个源此刻有没有可用的 key。
 * keyless 的源永远算有；需要 key 的源看环境变量。
 * 注意：DSH 凭据库里存的 key 由 index.js 在启动时写进环境变量（见 index.js 的 key bridge）。
 */
export function sourceHasKey(source) {
  if (!source) return false
  if (source.keyless === true) return true
  if (!source.keyEnv) return false
  return runtimeKeys.has(source.id) || envKeyFor(source).length > 0
}

/** 构建一次请求的 headers：带上鉴权与源自定义头。 */
export function headersFor(source, key) {
  const headers = { 'content-type': 'application/json' }
  if (source?.extraHeaders) Object.assign(headers, source.extraHeaders)
  const token = key || runtimeKeys.get(source?.id) || envKeyFor(source)
  if (token) headers.authorization = `Bearer ${token}`
  return headers
}

/** 把 AbortSignal.timeout 的异常翻译成人话。 */
function describeError(error) {
  if (!error) return '未知错误'
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return '请求超时'
  if (error.cause) {
    const code = error.cause.code || error.cause.message
    if (code) return `${error.message}（${code}）`
  }
  return error.message || String(error)
}

/**
 * 判定一个错误是不是"这类错误等一等就能恢复"。
 *
 * 用途：限流和额度耗尽不该把模型判死。把它们和"模型不存在/服务端崩了"
 * 区分开，池子才能对前者只做退避、对后者才真正踢掉。
 *
 * @param {string} message
 * @returns {'rate-limit' | 'quota' | 'timeout' | 'network' | 'not-found' | 'auth' | 'bad-request' | 'unavailable' | 'other'}
 */
export function classifyFailure(message) {
  const text = String(message ?? '').toLowerCase()
  if (/\b400\b|bad request|invalid model|invalid alias/.test(text)) return 'bad-request'
  if (/\b429\b|too many requests|rate.?limit|free limit/.test(text)) return 'rate-limit'
  if (/\b402\b|payment|allowance|quota|insufficient/.test(text)) return 'quota'
  if (/\b404\b|not found|no such model|model not/.test(text)) return 'not-found'
  if (/\b401\b|\b403\b|unauthor|forbidden|api.?key/.test(text)) return 'auth'
  if (/\b5\d\d\b|unavailable|overloaded/.test(text)) return 'unavailable'
  if (/timeout|timed out|aborted|请求超时/.test(text)) return 'timeout'
  if (/fetch failed|network|econnreset|econnrefused|enotfound|etimedout|epipe|socket/.test(text)) return 'network'
  return 'other'
}

/**
 * 这类失败是否应该保留模型（等一会儿可能好），而不是判死。
 *
 * 超时、断网、400 必须算在内 —— 它们跟限流一样是瞬时状态。
 * 曾经漏掉它们，结果一次网络抖动就把整个池子的候选全判死了。
 * 400 也算：上游可能临时改了模型别名（pollinations 就干过），过会儿又好了。
 */
export function isTransientFailure(message) {
  const kind = classifyFailure(message)
  return kind === 'rate-limit' || kind === 'quota' || kind === 'unavailable' ||
    kind === 'timeout' || kind === 'network' || kind === 'bad-request'
}

/**
 * GET 一个 JSON 目录。失败返回 {ok:false, error}，不抛。
 * @param {string} url
 * @param {number} [timeoutMs]
 * @param {Record<string,string>} [headers]
 */
export async function fetchJson(url, timeoutMs = CATALOG_TIMEOUT_MS, headers) {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      ...(headers ? { headers } : {}),
    })
    const text = await res.text()
    if (!res.ok) {
      return { ok: false, status: res.status, error: `HTTP ${res.status}：${text.slice(0, 160)}` }
    }
    try {
      return { ok: true, status: res.status, json: JSON.parse(text) }
    } catch {
      return { ok: false, status: res.status, error: `返回的不是 JSON：${text.slice(0, 120)}` }
    }
  } catch (error) {
    return { ok: false, status: 0, error: describeError(error) }
  }
}

/**
 * 列出某个源当前提供的模型。
 *
 * 优先用静态列表（避免目录接口把要付费的模型也列进来），
 * 源没有静态列表时才去拉目录。
 *
 * @param {object} source
 * @returns {Promise<{source: string, models: string[], error?: string}>}
 */
export async function listSourceModels(source) {
  if (Array.isArray(source.staticModels) && source.staticModels.length > 0) {
    return { source: source.id, models: [...source.staticModels] }
  }
  if (!source.modelsURL) {
    return { source: source.id, models: [], error: '这个源既没有静态列表也没有目录接口' }
  }
  // 需要 key 的源：没配 key 就直接说没配，不浪费一次请求。
  if (!sourceHasKey(source)) {
    return { source: source.id, models: [], error: `未配置 ${source.keyEnv}，这个免费额度源暂不可用` }
  }
  const got = await fetchJson(source.modelsURL, CATALOG_TIMEOUT_MS, headersFor(source))
  if (!got.ok) return { source: source.id, models: [], error: got.error }
  const list = Array.isArray(got.json?.data) ? got.json.data : Array.isArray(got.json) ? got.json : []
  const models = []
  for (const item of list) {
    const id = typeof item === 'string' ? item : String(item?.id ?? item?.name ?? '')
    if (id.length === 0) continue
    // 目录里标了付费/需要账号的就跳过，保证进池的都是免费可试的
    if (item && (item.usage_based_only === true || item.tier === 'pro')) continue
    // 源的免费筛选规则：OpenRouter 只取 :free 或零价；其他源目录本身只列免费可用模型
    if (source.freeFilter === 'free-or-zero' && item) {
      const pricing = item.pricing ?? {}
      const zero = (v) => v === '0' || v === 0 || v === '0.0' || v === '0.00'
      const isFree = String(id).endsWith(':free') ||
        (zero(pricing.prompt) && zero(pricing.completion) && zero(pricing.request ?? '0'))
      if (!isFree) continue
    }
    models.push(id)
  }
  return { source: source.id, models }
}

/**
 * 从多个源汇总候选模型。
 * @param {object[]} [sources]
 * @returns {Promise<{models: {source: string, model: string}[], errors: {source: string, error: string}[]}>}
 */
export async function discoverFreeModels(sources = FREE_SOURCES) {
  const models = []
  const errors = []
  const skipped = []
  for (const source of sources) {
    // 需要 key 的源没配 key：跳过，但要说出来原因，不能悄悄当它不存在。
    if (!sourceHasKey(source)) {
      skipped.push({ source: source.id, reason: `未配置 ${source.keyEnv ?? '凭据'}` })
      continue
    }
    const result = await listSourceModels(source)
    if (result.error) errors.push({ source: source.id, error: result.error })
    for (const model of result.models) models.push({ source: source.id, model })
  }
  return { models, errors, skipped }
}

/**
 * 把消息数组压成 OpenAI 兼容的请求体。
 * DSH 的 content 可能是字符串或内容块数组，这里统一成纯文本。
 */
function toWireMessages(messages) {
  const out = []
  for (const message of messages ?? []) {
    const role = message?.role
    if (role !== 'user' && role !== 'assistant' && role !== 'system' && role !== 'developer') continue
    const content = message.content
    let text = ''
    if (typeof content === 'string') {
      text = content
    } else if (Array.isArray(content)) {
      text = content
        .filter((block) => block && (block.type === 'text' || typeof block.text === 'string'))
        .map((block) => String(block.text ?? ''))
        .join('')
    }
    if (text.length === 0) continue
    out.push({ role: role === 'developer' ? 'system' : role, content: text })
  }
  return out
}

/**
 * 真正的联网推理：POST 到源端点，逐块交出文本。
 *
 * 这个函数只负责"拿文本"，把 DSH 的 StreamChunk 组装留给调用方，
 * 这样探测（只关心有没有字）和正式调用可以共用同一段网络代码。
 *
 * @param {object} params
 * @param {string} params.baseURL
 * @param {string} params.model
 * @param {object[]} params.messages
 * @param {string} [params.system]
 * @param {number} [params.maxTokens]
 * @param {number} [params.temperature]
 * @param {AbortSignal} [params.signal]
 * @param {boolean} [params.stream] 是否要求 SSE 流式
 * @yields {string} 文本增量
 */
export async function* streamSourceText({
  baseURL,
  source,
  model,
  messages,
  system,
  maxTokens,
  temperature,
  signal,
  stream = true,
}) {
  const wire = toWireMessages(messages)
  if (system) wire.unshift({ role: 'system', content: String(system) })

  const body = { model, messages: wire, stream }
  if (Number.isFinite(maxTokens)) body.max_tokens = Math.trunc(maxTokens)
  if (Number.isFinite(temperature)) body.temperature = temperature

  // 调用方的取消和外层超时要能合并，所以这里不直接用 AbortSignal.any 之外的超时
  const timeout = AbortSignal.timeout(CHAT_TIMEOUT_MS)
  const merged = signal ? AbortSignal.any([signal, timeout]) : timeout

  let res
  try {
    res = await fetch(baseURL, {
      method: 'POST',
      headers: headersFor(source),
      body: JSON.stringify(body),
      signal: merged,
    })
  } catch (error) {
    throw new Error(describeError(error))
  }

  if (!res.ok) {
    let detail = ''
    try {
      detail = (await res.text()).slice(0, 200)
    } catch { /* 读不到就算了 */ }
    throw new Error(`HTTP ${res.status}${detail ? `：${detail}` : ''}`)
  }

  if (!stream) {
    const text = await res.text()
    let json
    try {
      json = JSON.parse(text)
    } catch {
      throw new Error(`返回的不是 JSON：${text.slice(0, 120)}`)
    }
    const content = json?.choices?.[0]?.message?.content
    if (typeof content === 'string' && content.length > 0) {
      yield content
      return
    }
    throw new Error('回复里没有文本内容')
  }

  // SSE：逐行读 data: {...}
  if (!res.body) throw new Error('响应没有可读的 body')
  const decoder = new TextDecoder()
  let buffer = ''
  let sawText = false

  const reader = res.body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (line.length === 0 || !line.startsWith('data:')) continue
        const payload = line.slice(5).trim()
        if (payload === '[DONE]') continue
        let chunk
        try {
          chunk = JSON.parse(payload)
        } catch {
          continue
        }
        const delta = chunk?.choices?.[0]?.delta?.content
        if (typeof delta === 'string' && delta.length > 0) {
          sawText = true
          yield delta
        }
      }
    }
  } finally {
    try { await reader.cancel() } catch { /* 已经结束 */ }
  }

  if (!sawText) throw new Error('流里没有收到任何文本')
}

/**
 * 探测一个源上的一个模型是否真的能用。
 * 只发一句极短的请求，收到任何文本就算通过。
 *
 * @returns {Promise<{ok: boolean, text?: string, error?: string, ms: number}>}
 */
export async function probeSourceModel({ source, model, signal }) {
  const started = Date.now()
  try {
    let text = ''
    for await (const piece of streamSourceText({
      baseURL: source.baseURL,
      source,
      model,
      messages: [{ role: 'user', content: 'ping' }],
      maxTokens: 16,
      stream: false,
      signal,
    })) {
      text += piece
      if (text.length > 0) break
    }
    return { ok: text.length > 0, text: text.slice(0, 40), ms: Date.now() - started }
  } catch (error) {
    return { ok: false, error: describeError(error), ms: Date.now() - started }
  }
}

/**
 * 按 id 取源。
 * @param {string} id
 */
export function sourceById(id) {
  return FREE_SOURCES.find((source) => source.id === id) ?? null
}

/**
 * 非流式调用：一次拿完整文本。
 *
 * 用途：有些上游在 stream:true 下会拒绝（400），换非流式却能正常回。
 * 这时用同一个模型退回非流式，不换模型、也不算它失败。
 *
 * @returns {Promise<string>} 完整文本
 */
async function nonStreamText({ baseURL, source, model, messages, system, maxTokens, temperature, signal }) {
  let text = ''
  for await (const piece of streamSourceText({
    baseURL,
    source,
    model,
    messages,
    system,
    maxTokens,
    temperature,
    signal,
    stream: false,
  })) {
    text += piece
  }
  return text
}

/**
 * 把候选列表按"可能成功"的顺序排一下。
 *
 * 排在前面的优先级更高：
 *   1. 上次成功的最近时间（最近能用的更可能还能用）
 *   2. 失败次数少的
 * 这是纯排序，不改数组本身。
 *
 * @param {{source: string, model: string, lastOkAt?: number, fails?: number}[]} candidates
 */
export function rankCandidates(candidates) {
  return [...candidates].sort((a, b) => {
    const okDiff = (Number(b.lastOkAt) || 0) - (Number(a.lastOkAt) || 0)
    if (okDiff !== 0) return okDiff
    return (Number(a.fails) || 0) - (Number(b.fails) || 0)
  })
}

/**
 * 依次尝试多个候选，直到某个真的吐出文本。
 *
 * 这是"当前模型不可用就自动轮换"在联网层的实现：候选按顺序试，
 * 限流/额度这类可恢复错误只记为一次失败并继续下一个，不抛给用户。
 *
 * 注意：只在"还没吐过字"时才会换下一个候选 —— 已经输出的内容不能重来，
 * 否则用户会看到重复文本。
 *
 * @param {object} params
 * @param {{source: string, model: string}[]} params.candidates 已排好序的候选
 * @param {object[]} params.messages
 * @param {string} [params.system]
 * @param {number} [params.maxTokens]
 * @param {number} [params.temperature]
 * @param {AbortSignal} [params.signal]
 * @param {number} [params.maxAttempts] 最多试几个候选
 * @param {{source: string, model: string}} [params.preferred] 用户当前选中的模型：放在最前先试
 * @yields {{type: 'start', source: string, model: string} | {type: 'text', text: string} | {type: 'fail', source: string, model: string, error: string, transient: boolean}}
 */
export async function* runWithFailover({
  candidates,
  messages,
  system,
  maxTokens,
  temperature,
  signal,
  maxAttempts = 3,
  preferred,
}) {
  const ranked = rankCandidates(candidates)
  // 用户选了什么就先试什么 —— 不能因为他上次成功的是别的，就悄悄跳过他的选择。
  // 只有它真的失败，才轮到排后面的候选。
  if (preferred && preferred.model) {
    const at = ranked.findIndex((c) => c.model === preferred.model &&
      (!preferred.source || c.source === preferred.source))
    if (at > 0) {
      const [hit] = ranked.splice(at, 1)
      ranked.unshift(hit)
    }
  }
  const attempts = ranked.slice(0, Math.max(1, maxAttempts))
  if (attempts.length === 0) throw new Error('没有可用的候选模型')

  const errors = []
  for (const candidate of attempts) {
    const source = sourceById(candidate.source)
    if (!source) {
      errors.push({ source: candidate.source, model: candidate.model, error: '未知的免费源' })
      continue
    }
    let yieldedText = false
    try {
      // 流式被上游拒（有些模型名在 stream:true 下报 400，非流式却正常），
      // 且还没吐过字时，用同一个模型退回非流式再试一次 —— 不换模型，也不算它失败。
      const streamed = streamSourceText({
        baseURL: source.baseURL,
        source,
        model: candidate.model,
        messages,
        system,
        maxTokens,
        temperature,
        signal,
      })
      try {
        for await (const piece of streamed) {
          if (!yieldedText) {
            yieldedText = true
            yield { type: 'start', source: source.id, model: candidate.model }
          }
          yield { type: 'text', text: piece }
        }
      } catch (streamError) {
        if (yieldedText) throw streamError
        // 只有「流式被上游拒（400）」才值得退回非流式。
        // 429/402 是限流/额度，重试同一个模型毫无意义，还会多打一次上游。
        if (classifyFailure(describeError(streamError)) !== 'bad-request') throw streamError
        const fallback = await nonStreamText({
          baseURL: source.baseURL,
          source,
          model: candidate.model,
          messages,
          system,
          maxTokens,
          temperature,
          signal,
        })
        if (fallback.length > 0) {
          yield { type: 'start', source: source.id, model: candidate.model }
          yieldedText = true
          yield { type: 'text', text: fallback }
          return
        }
        throw streamError
      }
      if (yieldedText) return
      // 什么都没吐出来，当作失败但可以换下一个
      const error = '没有收到任何文本'
      errors.push({ source: source.id, model: candidate.model, error })
      yield { type: 'fail', source: source.id, model: candidate.model, error, transient: false }
    } catch (error) {
      const message = describeError(error)
      errors.push({ source: source.id, model: candidate.model, error: message })
      yield {
        type: 'fail',
        source: source.id,
        model: candidate.model,
        error: message,
        transient: isTransientFailure(message),
      }
      // 已经吐过字的流中断，不能换候选重来，直接把错误抛出去
      if (yieldedText) throw new Error(`输出中断：${message}`)
    }
  }

  const detail = errors.map((e) => `${e.source}/${e.model}: ${e.error}`).join('；')
  throw new Error(`所有候选都失败了（${attempts.length} 个）：${detail}`)
}
