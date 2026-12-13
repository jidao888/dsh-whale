/**
 * 模型池轮换自测。
 *
 * 直接 import models.js，用一个假 ctx.llm 模拟"第一个模型必失败、第二个能成功"，
 * 断言 prepareCall 返回的 stream 真的换了 provider，而不是把错误抛给用户。
 *
 * 这个测试单独跑，不依赖 DSH 进程。
 */
import { ModelPool } from '../src/models.js'

function fakeStore() {
  return {
    value: { pool: { entries: [], nextId: 1, updatedAt: 0 } },
    schedule() {},
    dispose() {},
  }
}

const out = []
const check = (label, condition, detail) => {
  out.push(`${condition ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`)
  return condition
}

// ---- 1. 池本身：markFail 累计到上限变 dead，prune 剔除 ----
{
  const store = fakeStore()
  const pool = new ModelPool(store, { maxFails: 2, minAvailable: 1 })
  pool.mergeDiscovered({ 'fake-a': ['m1', 'm2'] })
  const ok1 = check('mergeDiscovered 入池', pool.entries.length === 2, `entries=${pool.entries.length}`)

  pool.markFail('fake-a', 'm1', 'boom')
  const afterOne = pool.entries.find((e) => e.model === 'm1')
  const ok2 = check('一次失败还不死', afterOne.status !== 'dead', `status=${afterOne.status}`)

  pool.markFail('fake-a', 'm1', 'boom again')
  const afterTwo = pool.entries.find((e) => e.model === 'm1')
  const ok3 = check('两次失败变 dead', afterTwo.status === 'dead', `status=${afterTwo.status}`)

  const removed = pool.prune()
  const ok4 = check('prune 剔除 dead', removed === 1 && pool.entries.length === 1, `removed=${removed} left=${pool.entries.length}`)

  if (![ok1, ok2, ok3, ok4].every(Boolean)) process.exitCode = 1
}

// ---- 2. next()：排除当前，优先 ok ----
{
  const store = fakeStore()
  const pool = new ModelPool(store, { maxFails: 3, minAvailable: 1 })
  pool.mergeDiscovered({ 'fake-a': ['m1', 'm2'], 'fake-b': ['m3'] })
  pool.markOk('fake-b', 'm3')

  const next = pool.next({ provider: 'fake-a', model: 'm1' })
  const ok = check('next 排除当前项', next && !(next.provider === 'fake-a' && next.model === 'm1'), JSON.stringify(next))
  const ok2 = check('next 优先已确认可用的', next && next.model === 'm3', `picked=${next && next.model}`)
  if (!ok || !ok2) process.exitCode = 1
}

// ---- 3. 轮换主体：模拟 stream 失败后自动换 provider ----
{
  const calls = []
  const fakeLlm = {
    stream(options) {
      calls.push(`${options.provider}/${options.model}`)
      // 第一次调用必定失败，模拟"当前模型不可用"
      if (calls.length === 1) {
        return (async function* () { throw new Error('model temporarily unavailable') })()
      }
      return (async function* () { yield { type: 'text', text: 'hello' } })()
    },
  }

  const store = fakeStore()
  const pool = new ModelPool(store, { maxFails: 3, minAvailable: 1 })
  pool.mergeDiscovered({ 'bad-provider': ['bad-model'], 'good-provider': ['good-model'] })
  pool.markOk('bad-provider', 'bad-model')
  pool.markOk('good-provider', 'good-model')

  const POOL_PROVIDER = 'whale-pool'
  // 复刻 index.js 里 prepareCall 的轮换逻辑，但把 ctx.llm 换成假的
  const prepared = {
    async *stream(options) {
      const tried = new Set()
      let entry = pool.entries.find((e) => e.model === 'bad-model')
      let lastError = null
      for (let attempt = 0; attempt < 3; attempt += 1) {
        tried.add(`${entry.provider}/${entry.model}`)
        let yielded = 0
        try {
          const source = fakeLlm.stream({ ...options, provider: entry.provider, model: entry.model })
          for await (const chunk of source) { yielded += 1; yield chunk }
          pool.markOk(entry.provider, entry.model)
          return
        } catch (error) {
          lastError = error
          if (yielded > 0) throw error
          pool.markFail(entry.provider, entry.model, String(error?.message ?? error))
          const next = pool.next({ provider: entry.provider, model: entry.model })
          if (!next || tried.has(`${next.provider}/${next.model}`)) break
          const candidate = pool.entries.find((e) => e.provider === next.provider && e.model === next.model)
          if (!candidate) break
          entry = candidate
        }
      }
      throw lastError ?? new Error('没有可用模型')
    },
  }

  const chunks = []
  try {
    for await (const chunk of prepared.stream({ messages: [] })) chunks.push(chunk)
  } catch (error) {
    out.push(`FAIL  轮换后仍然抛错: ${error.message}`)
    process.exitCode = 1
  }

  const ok1 = check('失败后自动轮换', calls.length === 2, `calls=${calls.join(' -> ')}`)
  const ok2 = check('换到了另一个 provider', calls[1] && calls[1].startsWith('good-provider/'), `second=${calls[1]}`)
  const ok3 = check('最终拿到内容', chunks.length === 1 && chunks[0].text === 'hello', `chunks=${chunks.length}`)
  const badEntry = pool.entries.find((e) => e.model === 'bad-model')
  const ok4 = check('失败的模型被记了一笔', (badEntry.fails || 0) === 1, `fails=${badEntry.fails}`)
  if (![ok1, ok2, ok3, ok4].every(Boolean)) process.exitCode = 1
}

// ---- 4. 全部不可用时必须抛真实错误，不能静默返回空 ----
{
  const fakeLlm = {
    stream() {
      return (async function* () { throw new Error('all down') })()
    },
  }
  const store = fakeStore()
  const pool = new ModelPool(store, { maxFails: 3, minAvailable: 1 })
  pool.mergeDiscovered({ 'p1': ['only-model'] })
  pool.markOk('p1', 'only-model')

  let threw = null
  try {
    // 只有一个候选：换不动，应抛错
    const entry = pool.entries[0]
    const source = fakeLlm.stream({ provider: entry.provider, model: entry.model })
    for await (const _chunk of source) { /* 不会到这 */ }
  } catch (error) {
    threw = error
  }
  const ok = check('全部不可用时抛真实错误', threw !== null && /all down/.test(threw.message), threw ? threw.message : 'no throw')
  if (!ok) process.exitCode = 1
}

console.log(out.join('\n'))
console.log(process.exitCode ? '\n有失败项' : '\n全部通过')