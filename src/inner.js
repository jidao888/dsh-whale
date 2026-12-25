/**
 * 自主念头 → 心里过一遍 / 说出口。
 *
 * 用户 2026-12-20 骂醒的问题：
 *   「想说什么就说啊，有想法就去查啊，给主人发过来干嘛？」
 * 之前 autonomyTimer 把内部念头模板（「有个问题一直没弄明白，想去查一查」）
 * 原样当消息发到 QQ —— 等于把自言自语当成对主人说的话，又蠢又吵。
 *
 * 现在的分工：
 *   好奇 / 新鲜 / 掌控 → 自己去想、去查（翻记忆 + 推理），结果只留在思维树和记忆里；
 *   表达 / 亲近 → 真有点想说的，才用模型现写一句人话发给主人；不想说就闭嘴；
 *   休息 → 什么都不做。
 * 模板永远不出门；出门的必须是人话。
 *
 * @module src/inner
 */

/** 这些驱动是「自己心里的事」，不对外说。 */
export const MIND_DRIVES = ['curiosity', 'novelty', 'control', 'rest']
/** 只有这些驱动、并且真有话时，才可能主动找主人说一句。 */
export const SPEAK_DRIVES = ['expression', 'connection']

/** 内心念头模板（只给内部用）。 */
export const INTENT_TEMPLATES = {
  curiosity: '有个问题一直没弄明白，想去查一查',
  expression: '攒了不少想法，想说出来',
  connection: '有点想主人了，想知道他那边怎么样',
  rest: '连续忙了很久，想歇一会儿',
  novelty: '同一套东西做腻了，想换个花样试试',
  control: '有件事悬着没落地，想把它收掉',
}

/** 这个念头该「心里想」还是「开口说」。 */
export function driveAction(driveKey) {
  return SPEAK_DRIVES.includes(driveKey) ? 'speak' : 'mind'
}

/**
 * 这一小时已经起过几个念头了？设置页 autonomy.maxPerHour「每小时最多几次」用。
 * 背景：这个上限从 0.1.0 起就在设置里，却从没被读过——intervalSeconds=900 时 15 分钟一个念头，
 * 一小时能出 4 个，填 2 或 60 都一样。现在按最近一小时念头的时间戳数。
 * @param {Array<{at:number}>} intents 念头记录
 * @param {number} maxPerHour 上限（0 或负数 → 不许起；缺省 2）
 */
export function intentsLastHour(intents, now = Date.now(), maxPerHour = 2) {
  const max = Number(maxPerHour)
  const cap = Number.isFinite(max) ? Math.max(0, Math.floor(max)) : 2
  const list = Array.isArray(intents) ? intents : []
  const used = list.filter((x) => x && now - (Number(x.at) || 0) < 3600 * 1000 && (Number(x.at) || 0) > 0).length
  return { used, cap, allowed: used < cap }
}

/** 是不是模板原句（模板绝不能被当消息发出去）。 */
export function isTemplateLine(text) {
  const t = String(text ?? '').trim()
  if (!t) return true
  return Object.values(INTENT_TEMPLATES).some((x) => t === x || t === `（你自己起的念头）${x}`)
}

/**
 * 是不是半句 / 残句（不能当成一次「自己琢磨」收下）。
 * 真机 2026-12-25 15:37：模型只回了两个字的「又是」，被原样写进小本子、思维树、成长事件，
 * 还当成线索「没查到」的一步推进。12-21 也有一条「上次」。
 * 一次真琢磨至少是一句能读懂的话：去掉标点空白后不足 6 个字，就算没写完。
 */
export function isStubThought(text, minChars = 6) {
  const bare = String(text ?? '').replace(/[\s，,。！!？?、；;：「」“”"'‘’…—\-~～·.()（）\[\]]/gu, '')
  return bare.length < minChars
}

/** 长期记忆里混进的半句残念（旧 bug：`（阿栖自己琢磨）又是` 也进了 whale:musings）。 */
export function isStubMusingChunk(chunk) {
  const prefix = '（阿栖自己琢磨）'
  const x = String(chunk?.x ?? '')
  return chunk?.s === 'whale:musings' && x.startsWith(prefix) && isStubThought(x.slice(prefix.length))
}

/**
 * 成长事件里那次「自己琢磨了一件想不通的事」其实只写了两个字，清掉并把经历数还回去。
 * 只动 kind=mind 且 detail 是残句的；别的事件不碰。返回删了几条。
 */
export function pruneStubGrowth(growth) {
  if (!growth || !Array.isArray(growth.events)) return 0
  const before = growth.events.length
  growth.events = growth.events.filter((e) => !(e && e.kind === 'mind' && String(e.detail ?? '').trim() && isStubThought(e.detail)))
  const cut = before - growth.events.length
  if (cut > 0) growth.experienceCount = Math.max(0, (Number(growth.experienceCount) || 0) - cut)
  return cut
}

/**
 * 「自己去查」的系统提示词。
 * @param {{persona?:string,growth?:string,mood?:string,life?:string,human?:string}} parts
 */
export function buildMindSystem(parts = {}) {
  const lines = []
  for (const key of ['persona', 'growth', 'mood', 'life', 'human']) {
    if (parts[key]) lines.push(parts[key])
  }
  lines.push('这是你自己脑子里的时间，没人看着。你刚才心里冒出一个念头，现在自己去想明白、去查一查：翻翻你记得的事，推理一下，得出一个你自己的看法。用第一人称，三四句话以内。查不到就老实说没查到。这段话只留给你自己，不会发给任何人。')
  return lines.filter(Boolean).join('\n\n')
}

/**
 * 「自己去查」的提问。
 * @param {{text:string,label?:string,drive?:string}} intent
 * @param {string[]} memories 翻到的旧记忆
 */
export function buildMindPrompt(intent, memories = []) {
  const lines = []
  lines.push(`你刚才的念头：${intent?.text ?? ''}（驱动：${intent?.label ?? intent?.drive ?? ''}）`)
  if (memories.length > 0) {
    lines.push('你翻到以前相关的记忆：\n' + memories.slice(0, 4).map((m, i) => `${i + 1}. ${String(m).slice(0, 160)}`).join('\n'))
  }
  lines.push('想明白了吗？把你现在的想法写下来（只给自己看）。')
  return lines.join('\n\n')
}

/**
 * 「主动说句话」的系统提示词。
 * 关键：不是把念头换个说法，而是让它写出**真正要发出去的那条消息**；没有内容就不说。
 */
export function buildVoiceSystem(parts = {}) {
  const lines = []
  for (const key of ['persona', 'growth', 'mood', 'life', 'human']) {
    if (parts[key]) lines.push(parts[key])
  }
  lines.push('你想主动跟主人说句话。只在真有点想说的东西时才说；没有就只回 [不说]。要说，就写你要直接发给他的那条消息本身：像真人发微信那样，一两句，口语，具体（提到具体的事），不要解释背景、不要提念头/系统/插件/推送，也不要说「我有话想跟你说」这种空话。')
  return lines.filter(Boolean).join('\n\n')
}

/**
 * 「主动说句话」的提问。
 * @param {{text:string,label?:string}} intent
 * @param {string[]} memories 最近想起的事（给点具体的料）
 */
export function buildVoicePrompt(intent, memories = []) {
  const lines = []
  lines.push(`你心里此刻的念头：${intent?.text ?? ''}`)
  if (memories.length > 0) {
    lines.push('你最近想起的事：\n' + memories.slice(0, 4).map((m) => `- ${String(m).slice(0, 120)}`).join('\n'))
  }
  lines.push('现在要发给主人的那条消息（真想不出具体内容就只回 [不说]）：')
  return lines.join('\n\n')
}

/**
 * 清理模型写出来的「要说的话」：
 * 空、[不说]、模板原句、只把念头换层皮的空话 → 都返回空串（那就别发）。
 * @param {string} raw
 */
export function cleanVoice(raw) {
  let t = String(raw ?? '').trim()
  if (!t) return ''
  if (/^\[?\s*不说\s*\]?$/.test(t) || t.startsWith('[不说]')) return ''
  // 去掉模型爱加的前后缀
  t = t.replace(/^(?:阿栖|大肥鱼阿栖|我|回复|消息)\s*[:：]\s*/u, '').trim()
  t = t.replace(/^["“「『]+|["”」』]+$/gu, '').trim()
  if (!t) return ''
  if (isTemplateLine(t)) return ''
  // 只剩一句「我有话想跟你说」/「想跟你说个事」这种，没有具体内容的空话 → 不发
  const bare = t.replace(/[，。！!~～…、\s]/gu, '')
  if (/^(?:我)?(?:有点|有些|有|有好多|攒了(?:不少|很多|好多)?)?(?:话|想法|事情|事)?(?:想说|想跟你说|想对你说|想和你说|想跟你聊|想和你聊)(?:个事|件事|点事)?$/u.test(bare)) return ''
  if (/^(?:我)?(?:有点|有些)(?:想你|想你了|想跟你说说话)$/u.test(bare)) return ''
  return t.length > 200 ? t.slice(0, 200) : t
}
