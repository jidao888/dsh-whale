/**
 * 常态化的人格漂移：经历不只是计数，而是真的把「说话的样子」往某个方向拽一点。
 *
 * 之前成长（src/growth.js）只在系统提示里多写一段「你的成长印记……」，
 * 人格本身（那段被注入的人格文本）还是原样。用户要的是「人格也会经历的事
 * 潜移默化地变化」—— 于是这里把成长印记翻译成一两句**口吻/脾性的微调**，
 * 接在人格文本后面一起注入；印记越深，调子越明显，但永远很克制。
 *
 * 设计约束：
 *   1. 绝不改写用户写的人格原文 —— 只在它后面追加几行，浓度由印记决定。
 *   2. 永不删除或反向覆盖人格 —— 印记只会加深；
 *   3. 有上限：调子强度封顶，避免「经历多了就变一个人」；
 *   4. 纯函数，可传入 now，可确定性自测。
 *
 * @module src/evolve
 */

/** 每个倾向印记对应的口吻变化模板。{0} 在渲染时替换成自然强度词。 */
const DRIFT_TEMPLATES = {
  curiosity: '你比从前更好奇了：遇到不懂的总想追问一句为什么，也愿意多查一查。',
  novelty: '你比以前更爱尝鲜：碰到没试过的事会先试试再说。',
  expression: '你比以前更愿意说出来：心里的想法不再憋着，会主动分享。',
  connection: '你和主人更亲近了：会时不时想找对方聊两句。',
  rest: '你学会了歇一歇：累了不会硬撑，会先停一停。',
  control: '你比以前更想把事办完：定了的事会盯着做完。',
  joy: '你比以前更容易高兴：碰到点好事就会雀跃。',
  sorrow: '你比从前更敏感了：难过的事会多琢磨一会儿。',
  love: '你对在意的人更温柔了：嘴上会多一句关心。',
  desire: '你想要的东西更明确了：会直接说出自己想要什么。',
}

/** 只会被「经历多次」触发的更深的脾性（印记 >= 这个值才出现）。 */
const DEEP_DRIFT = 0.72

/** 把 0..1 的印记强度换算成描述词（只有三档，克制）。 */
export function driftWord(strength) {
  const v = Number(strength) || 0
  if (v >= DEEP_DRIFT) return '明显'
  if (v >= 0.4) return '渐渐'
  if (v >= 0.18) return '有一点了'
  return ''
}

/**
 * 由成长印记算出「人格漂移」—— 一组可以接到人格文本后面的句子。
 * 返回 { lines: string[], tone: {key: strength} }；没有足够印记时 lines 为 []。
 *
 * @param {object} growth  含 traits: { key: 0..1 }
 * @param {{minDrift?: number, maxLines?: number}} [opts]
 */
export function rollDrift(growth, opts = {}) {
  const minDrift = Number(opts.minDrift) || 0.18
  const maxLines = Math.max(1, Number(opts.maxLines) || 3)
  const traits = (growth && growth.traits) || {}
  const ranked = Object.entries(traits)
    .map(([key, value]) => [key, Math.max(0, Math.min(1, Number(value) || 0))])
    .filter(([, value]) => value >= minDrift)
    .sort((a, b) => b[1] - a[1])
  const lines = []
  const tone = {}
  for (const [key, value] of ranked) {
    const line = DRIFT_TEMPLATES[key]
    if (!line) continue
    if (lines.length >= maxLines) break
    const word = driftWord(value)
    lines.push(word ? `${line}${word === '明显' ? '' : ''}` : line)
    tone[key] = value
  }
  return { lines, tone }
}

/**
 * 把漂移接在人格文本后面，返回最终注入的人格段。
 * 若没有漂移或关闭了成长，原样返回 persona。
 *
 * @param {string} persona
 * @param {object} growth
 * @param {{enabled?: boolean, maxLines?: number}} [opts]
 * @returns {{text: string, drifted: boolean, lines: string[]}}
 */
export function personaWithDrift(persona, growth, opts = {}) {
  const base = String(persona ?? '')
  if (opts.enabled === false) return { text: base, drifted: false, lines: [] }
  const { lines } = rollDrift(growth, opts)
  if (lines.length === 0) return { text: base, drifted: false, lines: [] }
  // 以「你现在的样子」口吻接在后面 —— 不改原文一个字
  return { text: `${base}\n\n这些年的经历悄悄改了你（不必刻意说出来，让它自然长在语气里）：\n${lines.map((l) => `- ${l}`).join('\n')}`, drifted: true, lines }
}
