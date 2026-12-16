/**
 * 免费额度源自测（不需要真 key，也不需要联网）。
 *
 * 覆盖：
 *   - keyless 源永远算有 key；需要 key 的源没配就不算
 *   - setSourceKey 写进运行时表后，sourceHasKey 变 true
 *   - headersFor 带上 Authorization: Bearer <key> 与源自定义头
 *   - listSourceModels：没 key 的源直接跳过并给出原因
 *   - discoverFreeModels：没 key 的源进 skipped，不算 errors
 *   - OpenRouter 的 freeFilter：只留 :free 或零价模型
 */
import {
  FREE_SOURCES,
  discoverFreeModels,
  envKeyFor,
  headersFor,
  listSourceModels,
  setSourceKey,
  sourceById,
  sourceHasKey,
} from '../src/discover.js'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

console.log('=== 1. 源清单 ===')
const pollinations = sourceById('pollinations')
const llm7 = sourceById('llm7')
const openrouter = sourceById('openrouter')
const groq = sourceById('groq')
const gemini = sourceById('gemini')
const cerebras = sourceById('cerebras')

check('pollinations 免 key', pollinations && pollinations.keyless === true)
check('llm7 免 key', llm7 && llm7.keyless === true)
check('openrouter 需要 key', openrouter && openrouter.keyless === false && openrouter.keyEnv === 'OPENROUTER_API_KEY')
check('groq 需要 key', groq && groq.keyEnv === 'GROQ_API_KEY')
check('gemini 需要 key', gemini && gemini.keyEnv === 'GEMINI_API_KEY')
check('cerebras 需要 key', cerebras && cerebras.keyEnv === 'CEREBRAS_API_KEY')
check('每个源都有 note 说明', FREE_SOURCES.every((s) => typeof s.note === 'string' && s.note.length > 0))

console.log('')
console.log('=== 2. 有没有 key 的判断 ===')
check('keyless 源恒有 key', sourceHasKey(pollinations) === true)
check('没配 key 的额度源算没有', sourceHasKey(cerebras) === false)
check('envKeyFor 对 keyless 返回空串', envKeyFor(pollinations) === '')

console.log('')
console.log('=== 3. 运行时 key：setSourceKey 之后生效 ===')
setSourceKey('groq', 'gsk-test-123')
check('写了 key 之后 sourceHasKey 变 true', sourceHasKey(groq) === true)
const h = headersFor(groq)
check('headers 带 Authorization Bearer', h.authorization === 'Bearer gsk-test-123', JSON.stringify(h))
setSourceKey('groq', '')
check('清掉 key 之后 sourceHasKey 变 false', sourceHasKey(groq) === false)

setSourceKey('openrouter', 'sk-or-test')
const hOr = headersFor(openrouter)
check('openrouter 带 Bearer', hOr.authorization === 'Bearer sk-or-test')
check('openrouter 带 HTTP-Referer', typeof hOr['HTTP-Referer'] === 'string' && hOr['HTTP-Referer'].length > 0)
setSourceKey('openrouter', '')

console.log('')
console.log('=== 4. 没 key 的源：listSourceModels 给原因，不发请求 ===')
const noKeyResult = await listSourceModels(cerebras)
check('没 key 返回 models 为空', Array.isArray(noKeyResult.models) && noKeyResult.models.length === 0)
check('没 key 带原因', /CEREBRAS_API_KEY/.test(noKeyResult.error || ''), noKeyResult.error)

console.log('')
console.log('=== 5. discoverFreeModels：没 key 进 skipped，不算 errors ===')
const found = await discoverFreeModels()
const skippedIds = (found.skipped || []).map((s) => s.source)
const errorIds = (found.errors || []).map((e) => e.source)
check('没有 key 的源进了 skipped', skippedIds.includes('cerebras'), JSON.stringify(skippedIds))
check('没 key 的源不算 errors', !errorIds.includes('cerebras'), JSON.stringify(errorIds))
check('keyless 源不在 skipped 里', !skippedIds.includes('pollinations') && !skippedIds.includes('llm7'))
console.log(`  skipped=${JSON.stringify(skippedIds)}  candidates=${found.models.length}`)

console.log('')
console.log('=== 6. OpenRouter freeFilter：只留免费模型（用假 fetch）===')
const originalFetch = globalThis.fetch
const fakeCatalog = {
  data: [
    { id: 'openai/gpt-4o', pricing: { prompt: '0.0025', completion: '0.01' } },
    { id: 'z-ai/glm-5:free', pricing: { prompt: '0', completion: '0' } },
    { id: 'google/gemma-4-31b-it:free', pricing: { prompt: '0', completion: '0', request: '0' } },
    { id: 'paid-request', pricing: { prompt: '0', completion: '0', request: '0.1' } },
  ],
}
globalThis.fetch = async () => new Response(JSON.stringify(fakeCatalog), {
  status: 200, headers: { 'content-type': 'application/json' },
})
setSourceKey('openrouter', 'sk-or-test')
try {
  const listed = await listSourceModels(openrouter)
  const ids = listed.models
  check('只列 :free 或真零价', ids.includes('z-ai/glm-5:free') && ids.includes('google/gemma-4-31b-it:free'), JSON.stringify(ids))
  check('付费模型被过滤掉', !ids.includes('openai/gpt-4o'), JSON.stringify(ids))
  check('按请求收费的被过滤掉', !ids.includes('paid-request'), JSON.stringify(ids))
} finally {
  globalThis.fetch = originalFetch
  setSourceKey('openrouter', '')
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
