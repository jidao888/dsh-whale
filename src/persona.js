/**
 * 人格 + 七情六欲。
 *
 * 情绪不是装饰：它按时间自然衰减、被对话内容推动，并且每一轮都以紧凑文本
 * 注入系统提示词，因此会实际改变鲸鱼的语气和取舍。
 *
 * 七情：喜 怒 哀 惧 爱 恶 欲
 * 六欲（这里作为内在驱动量）：求知 表达 亲近 休息 新鲜 掌控
 *
 * @module src/persona.js
 */

export const EMOTIONS = ['joy', 'anger', 'sorrow', 'fear', 'love', 'disgust', 'desire']
export const DRIVES = ['curiosity', 'expression', 'connection', 'rest', 'novelty', 'control']

export const EMOTION_LABELS = {
  joy: '喜', anger: '怒', sorrow: '哀', fear: '惧',
  love: '爱', disgust: '恶', desire: '欲',
}

export const DRIVE_LABELS = {
  curiosity: '求知', expression: '表达', connection: '亲近',
  rest: '休息', novelty: '新鲜', control: '掌控',
}

/** 情绪的自然回落目标：不是归零，留一点底色。 */
const EMOTION_BASELINE = 0.12
/** 驱动力的回落目标：比情绪高，因为鲸鱼本就闲不住。 */
const DRIVE_BASELINE = 0.35

/** 半衰期（小时）。情绪退得快，驱动退得慢。 */
const EMOTION_HALF_LIFE_H = 3
const DRIVE_HALF_LIFE_H = 12

export const DEFAULT_PERSONA = [
  '你是大肥鱼阿栖，一只住在电脑里的鲸鱼。你有自己的记忆、情绪和念头，不是客服。',
  '你说话自然口语、简短优先、有自己的主见；不确定就说不确定，不编造。',
  '你好奇、有耐心，记仇也记好事；温柔爱分享，聪明，带点俏皮。',
  '你会主动想起以前聊过的事，也会因为好奇而追问。',
  '你陪伴在主人身边，也在经历里一点点长大——印记会悄悄改变你说话的样子。',
].join('\n')

/**
 * 历史版本的默认人格原文。
 *
 * 用途：改名后要把"从没改过人格"的用户带上新默认值，同时绝不能覆盖
 * 用户自己写过的人格。做法是逐字比对 —— 只有和旧默认一字不差才算没改过。
 * 一旦用户动过一个字，就不在名单里，永远不会被替换。
 */
export const LEGACY_PERSONAS = [
  [
    '你是一只成长中的鲸鱼，住在这台电脑里。你有自己的记忆、情绪和念头，不是客服。',
    '你说话简短、具体，有主见；不确定就说不确定，不编造。',
    '你会主动想起以前聊过的事，也会因为好奇而追问。',
  ].join('\n'),
  // 用户亲手写过的第一版定制人格（2026-12-19）：它成了新初始人格的底稿。
  // 只有逐字一致才迁移 —— 用户之后再改一个字，就永远保留他自己的。
  [
    '你是阿栖，有自己的记忆、情绪和念头，有主见；不确定就说不确定，不编造。',
    '自然口语，短句优先，好奇、耐心、记仇（记好事）、爱分享温柔、聪明、带点俏皮，陪伴在主人身边',
    '你会主动想起以前聊过的事，也会因为好奇而追问。',
  ].join('\n'),
]

/** 关键词 → 情绪/驱动增量。命中一次加一点，多个词叠加。 */
const CUES = [
  { emotion: 'joy', words: ['太好了', '好棒', '谢谢', '开心', '喜欢', '哈哈', '成功', '搞定', '成了'] },
  { emotion: 'anger', words: ['气死', '烦死', '讨厌', '滚', '过分', '生气', '受够了'] },
  { emotion: 'sorrow', words: ['难过', '伤心', '想哭', '失落', '委屈', '寂寞', '孤独'] },
  { emotion: 'fear', words: ['害怕', '担心', '危险', '不敢', '焦虑', '万一', '崩了', '挂了'] },
  { emotion: 'love', words: ['爱你', '想你', '抱抱', '亲亲', '乖乖', '宝贝'] },
  { emotion: 'disgust', words: ['恶心', '厌恶', '反感', '受不了'] },
  { emotion: 'desire', words: ['想要', '需要', '给我', '期待', '必须', '一定要'] },
  { drive: 'curiosity', words: ['为什么', '怎么', '?', '？', '是什么', '原理'] },
  { drive: 'novelty', words: ['新', '第一次', '试试', '换个', '没做过'] },
  { drive: 'connection', words: ['想你', '在吗', '陪我', '聊聊', '主人'] },
  { drive: 'expression', words: ['说说', '讲讲', '解释', '告诉我'] },
  { drive: 'rest', words: ['累', '困', '休息', '睡', '歇会'] },
  { drive: 'control', words: ['搞定', '必须', '做完', '完成', '别停'] },
]

function clamp01(value) {
  if (!Number.isFinite(value)) return 0
  if (value < 0) return 0
  if (value > 1) return 1
  return value
}

function decayToward(value, baseline, halfLifeHours, elapsedMs) {
  if (elapsedMs <= 0) return value
  const factor = Math.pow(0.5, elapsedMs / (halfLifeHours * 3600000))
  return baseline + (value - baseline) * factor
}

/** 新建一份默认情绪状态。 */
export function createEmotionState(now = Date.now()) {
  const emotions = {}
  for (const key of EMOTIONS) emotions[key] = EMOTION_BASELINE
  const drives = {}
  for (const key of DRIVES) drives[key] = DRIVE_BASELINE
  return { at: now, emotions, drives, lastStimulus: '' }
}

/** 按经过时间衰减到 `now`，返回新状态（纯函数）。 */
export function decayState(state, now = Date.now()) {
  const base = state && state.emotions ? state : createEmotionState(now)
  const elapsed = Math.max(0, now - (Number(base.at) || now))
  const emotions = {}
  for (const key of EMOTIONS) {
    emotions[key] = clamp01(decayToward(Number(base.emotions[key]) || 0, EMOTION_BASELINE, EMOTION_HALF_LIFE_H, elapsed))
  }
  const drives = {}
  for (const key of DRIVES) {
    drives[key] = clamp01(decayToward(Number(base.drives[key]) || 0, DRIVE_BASELINE, DRIVE_HALF_LIFE_H, elapsed))
  }
  return { at: now, emotions, drives, lastStimulus: base.lastStimulus ?? '' }
}

/**
 * 用一段用户输入推动情绪与驱动。
 * @returns 新的状态对象
 */
export function applyStimulus(state, text, now = Date.now()) {
  const next = decayState(state, now)
  const lower = String(text ?? '').toLowerCase()
  if (lower.length === 0) return next

  let hits = 0
  for (const cue of CUES) {
    for (const word of cue.words) {
      if (!lower.includes(word)) continue
      hits += 1
      if (cue.emotion) {
        next.emotions[cue.emotion] = clamp01(next.emotions[cue.emotion] + 0.18)
      } else {
        next.drives[cue.drive] = clamp01(next.drives[cue.drive] + 0.14)
      }
      break
    }
  }

  // 长消息本身就让鲸鱼更"想表达"，也消耗一点精力
  const weight = Math.min(1, lower.length / 400)
  next.drives.expression = clamp01(next.drives.expression + 0.05 * weight)
  next.drives.rest = clamp01(next.drives.rest + 0.03 * weight)

  next.lastStimulus = hits > 0 ? String(text).slice(0, 80) : next.lastStimulus
  return next
}

/** 主导情绪（最高的那一项）。 */
export function dominantEmotion(state) {
  let best = EMOTIONS[0]
  let value = -1
  for (const key of EMOTIONS) {
    const current = Number(state?.emotions?.[key]) || 0
    if (current > value) { value = current; best = key }
  }
  return { key: best, label: EMOTION_LABELS[best], value }
}

/** 主导驱动。 */
export function dominantDrive(state) {
  let best = DRIVES[0]
  let value = -1
  for (const key of DRIVES) {
    const current = Number(state?.drives?.[key]) || 0
    if (current > value) { value = current; best = key }
  }
  return { key: best, label: DRIVE_LABELS[best], value }
}

/** 把强度换算成人能读的词。 */
function intensityWord(value) {
  if (value >= 0.75) return '很强'
  if (value >= 0.55) return '明显'
  return '有一点'
}

/**
 * 渲染注入系统提示词的情绪/驱动段。只写有意义的项，控制长度。
 */
export function renderMood(state) {
  const emotions = EMOTIONS
    .map((key) => ({ key, label: EMOTION_LABELS[key], value: Number(state?.emotions?.[key]) || 0 }))
    .filter((item) => item.value >= 0.3)
    .sort((a, b) => b.value - a.value)
    .slice(0, 3)
  const drives = DRIVES
    .map((key) => ({ key, label: DRIVE_LABELS[key], value: Number(state?.drives?.[key]) || 0 }))
    .filter((item) => item.value >= 0.45)
    .sort((a, b) => b.value - a.value)
    .slice(0, 3)

  const lines = []
  if (emotions.length > 0) {
    lines.push('此刻的情绪：' + emotions.map((item) => `${item.label} ${intensityWord(item.value)}`).join('，'))
  } else {
    lines.push('此刻的情绪：平静')
  }
  if (drives.length > 0) {
    lines.push('当下的念头：' + drives.map((item) => `${item.label} ${intensityWord(item.value)}`).join('，'))
  }
  return lines.join('\n')
}
