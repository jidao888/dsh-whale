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
 * 「我把活干了」——补进去了 / 改好了 / 动过手了 / 备忘录翻了一遍。
 * 2026-12-23 08:55 真机上的一句假话：「备忘录我翻了一遍，挑出四条……已经补进去了」——
 * 旧的 claimsPastAction 把它当成了「翻过视频」，又因为 11 小时前确实刷过一次抖音就放行了。
 * 干活和刷视频不是一种记录，得分开认。
 */
const WORK_VERB = '补|改|修|做|办|弄|整理|写|删|加|配|调|测|跑|建|拆|装|搭|干'
const WORK_DONE_RE = new RegExp(
  // 「补进去了 / 改出来了」要有「了」才算完成；光说「我这就补进去」是打算，不是做完。
  '(?:' + WORK_VERB + ')了(?:进去|出来)|' +
  '(?:' + WORK_VERB + ')(?:完|好|上)了|' +
  '已经(?:' + WORK_VERB + ')|动过手|' +
  '(?:备忘|笔记|记录|文件|代码|长期记忆)(?:我|都|也)?[^，。！？]{0,4}(?:翻|看|读|补)了|' +
  // 2026-12-23 10:58:47 QQ 里又冒出一句「我动手补了几条记忆」——这次是「动手 + 动词 + 了」和「动词 + 了 + 数量」，
  // 上面几条都没认出，于是又放出去了。这两种说法也很像人话，得单独认。
  '动手(?:' + WORK_VERB + ')了|' +
  // 「补了几条记忆」：动词 + 了 + 数量 + 宾语（宾语得是记忆/备忘这类东西，不然「写了一段话」「做了个决定」会被误伤）
  '(?:补|改|修|整理|写|删)(?:了)?(?:几|一|两|三|四|五|六|七|八|九|十|些|不少|很多|\\d+)(?:条|个|段|篇|份|块|处|件|项)(?:记忆|备忘|笔记|记录|东西|内容|条目|摘要)',
)
const WORK_NOT_DONE_RE = /(?:还没|尚未|还没有|没有|没真|没|未)(?:去|真)?(?:补|改|修|做|办|弄|写|动)/
/** 句尾接着「回来/告诉你/给你看/再…」的是答应去做，不是已做完。 */
const PROMISE_TAIL_RE = /(?:完|好)(?:了|后)?[^。！？\n]{0,16}(?:回来|再|告诉|给你|拿给|发你|说给你|汇报|回你)/

function workClaim(text) {
  const t = String(text ?? '')
  // 一句一句判：一句是真承诺「做完了回来给你看」不影响另一句「已经补进去了」的判。
  // 保留句末标点：带问号的是在问，不是在说自己干过（「你说我补了几条记忆？」）。
  const sentences = t.split(/(?<=[。！!？?\n])/).map((s) => s.trim()).filter(Boolean)
  for (const s of sentences) {
    if (/[？?]\s*$/.test(s)) continue
    if (/(是不是|有没有|难道|吗\s*$)/.test(s)) continue
    if (WORK_NOT_DONE_RE.test(s)) continue
    const m = WORK_DONE_RE.exec(s)
    if (!m) continue
    const after = s.slice(m.index, m.index + m[0].length + 20)
    if (PROMISE_TAIL_RE.test(after)) continue
    return true
  }
  return false
}

/**
 * 一句「已经做过」的话，有没有对得上号的记录。
 * 「补进去了」得看做事记录（workTasks 里 done 的），「刚翻过」得看浏览记录（browseTasks 里 done 的）。
 * 两者不能互相顶账——2026-12-23 08:55 的假话就是拿前一晚翻视频的记录顶了「动过手」。
 */
export function claimBackedBy(kind, { browseDone = 0, workDone = 0 } = {}) {
  if (kind === 'work') return Number(workDone) > 0
  if (kind === 'browse') return Number(browseDone) > 0
  return true
}

/**
 * 这句「已经做过了」说的是哪一种。
 * @returns {{ kind: 'work'|'browse' } | null}
 */
export function classifyPastClaim(text) {
  const t = String(text ?? '')
  if (!t) return null
  // 先认「活干完了」：补进去了/动过手了 —— 这种得拿做事记录对，不能拿刷视频的记录顶。
  if (workClaim(t)) return { kind: 'work' }
  // 「刚才/刚刚/刚」+ 浏览动作 + 「了/一圈」（中间允许平台名、几条）
  if (/(刚才|刚刚|刚|今天|白天|晚上)[^，。！？]{0,12}(翻|刷|逛|看|找|学)了/.test(t)) return { kind: 'browse' }
  if (/(翻|刷|逛|看|找)了(一圈|一遍|半天|好一会儿|好久)/.test(t)) return { kind: 'browse' }
  if (/(刚才|刚刚|刚|已经|今天|白天|晚上)[^，。！？]{0,8}(去了|去过)/.test(t)) return { kind: 'browse' }
  if (/我(已经)?去过了([，。！!]|$)/.test(t)) return { kind: 'browse' }
  if (/(已经|已经真)(去)?(翻|刷|看|逛)过/.test(t)) return { kind: 'browse' }
  return null
}

/**
 * 旧消息里那些「没真做过的声称」不能原样再喂给模型。
 * 10:58 那句「我动手补了几条记忆」就是接着 08:55 那条已经发出去的假话说的：
 * 历史里躺着它自己说过的「已经补进去了」，模型当成了事实。喂回去之前得把这种句子抹掉。
 */
export function scrubFalseClaims(text, ev = {}) {
  const t = String(text ?? '')
  if (!t) return t
  const claim = classifyPastClaim(t)
  if (!claim) return t
  if (claimBackedBy(claim.kind, ev)) return t
  return '（这句当时只是嘴上说，没真做过，不算数）'
}

/**
 * 说话里有没有「已经去过了 / 刚翻过 / 已经把活干了」这种已完成的动作声称。
 * 用来在发言验真里拦「根本没干、却说得像干过」。
 */
export function claimsPastAction(text) {
  return classifyPastClaim(text) !== null
}
