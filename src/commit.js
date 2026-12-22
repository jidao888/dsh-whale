/**
 * 「嘴上说要去干的事，得真去干」——从回复里认出承诺，变成一条要执行的任务。
 *
 * 背景：QQ 回复只调一次模型、没有工具也没有后续动作。她说了「我这就去翻抖音」「翻完回来汇报」，
 * 听着像真事，其实什么都没发生（2026-12-22 19:54 的聊天记录）。所以这里把这类话认出来，
 * 交给上层排一条真的浏览任务；干完之后由上层拿真实结果再回主人；干不成也如实说。
 *
 * 这里只做纯文本判断，不碰网络、不碰状态。
 */

const PLATFORM_WORDS = [
  [/抖音|douyin/i, 'douyin'],
  [/头条|toutiao/i, 'toutiao'],
  [/b站|bilibili|哔哩|B站/i, 'bilibili'],
]

/** 从一句话里认出平台（认不出就 null，由调用方用默认平台）。 */
export function promisePlatform(text) {
  const t = String(text ?? '')
  for (const [re, key] of PLATFORM_WORDS) if (re.test(t)) return key
  return null
}

/**
 * 是不是在承诺「这就去翻短视频」。
 * 要同时有第一人称「起行」的话（我这就去 / 我去翻 / 翻完回来）和翻/刷/逛这种动作。
 * 条件句（要是…就去）、否定句（不去了）、"你是让我去学"这种转述都不算。
 * @returns {{ platform: string|null, count: number, sentence: string } | null}
 */
export function detectBrowsePromise(text) {
  const raw = String(text ?? '')
  if (!raw.trim()) return null
  // 拆成句子再逐句判，避免跨句凑出来的假匹配
  const sentences = raw.split(/[。！!？?\n]+/).map((s) => s.trim()).filter(Boolean)
  let hit = null
  for (const s of sentences) {
    if (/(不去了|不翻了|不想去|不去看|没去|没翻|别去|先不)/.test(s)) continue
    if (/(要是|如果|哪天|改天|以后|下次).{0,12}(再|才)?去/.test(s)) continue
    // 第一人称起行：这就去 / 马上/现在去 / 我去翻 / 我去了啊 / 翻完回来
    const go = /(这就|马上|现在|立刻)(我)?去(翻|刷|看|逛|学|找)/.test(s)
      || /(我)?(这就|马上|现在|立刻)(去)?(翻|刷|看|逛)/.test(s)
      || /(现在|此刻|这就|马上)(是)?真去/.test(s)
      || /^我去了/.test(s)
      || (/(我)(先)?去(翻|刷|逛|看视频|看抖音|学)/.test(s) && !/(让|叫|要|你|他|她)我?去/.test(s.replace(/(我)(先)?去(翻|刷|逛|看视频|看抖音|学)/, '')) && !/(让我|叫你|要我去|要你|你去)/.test(s))
      || /(翻|刷|逛)完/.test(s) && /(回来|汇报|跟你说|告诉你|给你|拿点)/.test(s)
    if (!go) continue
    // 得有「翻/刷/逛/看」这类动作，或者点名了平台
    const platform = promisePlatform(s)
    const act = /(翻|刷|逛|看|学|找)/.test(s)
    if (!act && !platform) continue
    hit = { platform, sentence: s }
    break
  }
  if (!hit) return null
  const m = raw.match(/(\d+)\s*(条|个)/)
  const count = m ? Math.min(20, Math.max(1, Number(m[1]))) : 5
  return { platform: hit.platform, count, sentence: hit.sentence }
}

/**
 * 说话里有没有「已经去过了 / 刚翻过」这种已完成的动作声称。
 * 用来在发言验真里拦「根本没干、却说得像干过」。
 */
export function claimsPastAction(text) {
  const t = String(text ?? '')
  if (!t) return false
  // 「刚才/刚刚/刚」+ 浏览动作 + 「了/一圈」（中间允许平台名、几条）
  if (/(刚才|刚刚|刚|今天|白天|晚上)[^，。！？]{0,12}(翻|刷|逛|看|找|学)了/.test(t)) return true
  if (/(翻|刷|逛|看|找)了(一圈|一遍|半天|好一会儿|好久)/.test(t)) return true
  if (/(刚才|刚刚|刚|已经|今天|白天|晚上)[^，。！？]{0,8}(去了|去过)/.test(t)) return true
  if (/我(已经)?去过了([，。！!]|$)/.test(t)) return true
  if (/(已经|已经真)(去)?(翻|刷|看|逛)过/.test(t)) return true
  return false
}
