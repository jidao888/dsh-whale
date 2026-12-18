/**
 * 把模型池注册成 DSH 的一个 provider（whale-pool）。
 *
 * 这是「插件自主联网」真正对外的接口面：DSH 的聊天框选到 whale-pool 的模型后，
 * 请求会走这里的 prepareCall -> stream，由本模块**自己发 HTTP 请求**去公网免费源，
 * 完全不经由用户本地已配置的 provider / 账号。
 *
 * 抽取成独立模块的原因：只有这样才能写一个直接驱动生产代码的端到端自测
 * （scripts/net-e2e.mjs），而不是在测试里复刻一份逻辑。
 *
 * @module src/pool-adapter.js
 */

import { runWithFailover, sourceById } from './discover.js'

/** 池对外暴露的虚拟 provider id。 */
export const POOL_PROVIDER = 'whale-pool'

/**
 * @param {object} params
 * @param {import('./models.js').ModelPool} params.pool
 * @param {(msg: string) => void} [params.log]
 */
export function createPoolAdapter({ pool, log = () => {} }) {
  const describe = (entry) => {
    const name = sourceById(entry.source)?.name ?? entry.source
    return {
      provider: POOL_PROVIDER,
      id: entry.model,
      name: `${entry.model} （${name}）`,
      description: `公网免费模型，来源：${name}（不使用本地账号）`,
    }
  }

  return {
    providerInfo(_provider) {
      return { id: POOL_PROVIDER, name: '大肥鱼阿栖 · 公网免费模型' }
    },

    providerRetryPolicy() {
      // 重试由 runWithFailover 自己做（换候选），不再叠加 DSH 层的重试。
      return undefined
    },

    async listModels(_provider) {
      // 只暴露**现在真能用**的模型，保证聊天框里出现的都能用。
      // 之前只判 status==='ok' —— 但成功过的模型 transient 失败（限流/额度）后
      // status 仍保持 ok（为了不让一次 429 把下拉清空），于是它一直挂在列表里、
      // 实际调用必 429（用户反馈「模型池里的几个模型用不了」）。
      // 现在把「还在冷却里」的也排除掉；都冷却时退回全部 ok，别让列表空掉。
      const now = Date.now()
      const usable = pool.entries.filter((e) => e.status === 'ok' && !(Number(e.cooldownUntil) > now))
      if (usable.length > 0) return usable.map(describe)
      return pool.entries.filter((e) => e.status === 'ok').map(describe)
    },

    async resolveModel(_provider, model, _signal) {
      const entry = pool.entries.find((e) => e.model === model)
      if (!entry) throw new Error(`模型不在池中: ${model}`)
      return { ...describe(entry), context: { contextWindow: 4096 } }
    },

    async prepareCall(_provider, model, signal) {
      const first = pool.entries.find((e) => e.model === model)
      if (!first) throw new Error(`模型不在池中: ${model}`)

      return {
        model: describe(first),

        stream: async function* (options) {
          // 硬性边界：只走插件自己的网络请求，绝不回落到 ctx.llm 的本地 provider。
          // 候选按「最近成功优先」排序，前一个失败就换下一个；已经吐过字就不再换。
          const candidates = pool.available()
          if (candidates.length === 0) throw new Error('模型池里暂时没有可用模型')

          // StreamChunk 契约（dsh-llm 的 StreamChunk 联合类型）：
          //   { type:'block-start', index, blockType }
          //   { type:'text-delta',  index, text }
          //   { type:'block-end',   index, block:{type:'text', text} }
          //   { type:'finish',      reason:{kind:'stop'} }
          // index 必须带 —— 缺了组装器无法把 delta 归位。
          const INDEX = 0
          let started = false
          let full = ''
          let winner = null

          for await (const event of runWithFailover({
            candidates,
            messages: options?.messages,
            system: options?.system,
            maxTokens: options?.maxTokens,
            temperature: options?.temperature,
            signal: options?.signal ?? signal,
            maxAttempts: 3,
            // 用户选的那个先试；它不行才换下一个。
            preferred: first,
          })) {
            if (event.type === 'start') {
              winner = { source: event.source, model: event.model }
              log(`whale: 用 ${event.source}/${event.model} 回复`)
              continue
            }
            if (event.type === 'fail') {
              try {
                pool.markFail(event.source, event.model, event.error, event.transient)
              } catch { /* 记账失败不影响已经给出的回复 */ }
              log(`whale: ${event.source}/${event.model} 不可用（${event.error}），轮换`)
              continue
            }
            if (event.type === 'text') {
              if (!started) {
                started = true
                yield { type: 'block-start', index: INDEX, blockType: 'text' }
              }
              full += event.text
              yield { type: 'text-delta', index: INDEX, text: event.text }
            }
          }

          if (!started) throw new Error('所有可用模型都没能给出回复')

          if (winner) {
            try {
              pool.markOk(winner.source, winner.model)
            } catch { /* 记账失败不影响已经给出的回复 */ }
          }

          yield { type: 'block-end', index: INDEX, block: { type: 'text', text: full } }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
}
