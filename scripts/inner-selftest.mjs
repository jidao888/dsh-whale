/**
 * 自主念头自测：念头 ≠ 对主人说的话。
 * 用户原话：「想说什么就说啊，有想法就去查啊，给主人发过来干嘛？」
 */
import { readFileSync } from 'node:fs'
import {
  INTENT_TEMPLATES, MIND_DRIVES, SPEAK_DRIVES, driveAction, isTemplateLine, isStubThought, isStubMusingChunk, pruneStubGrowth,
  buildMindSystem, buildMindPrompt, buildVoiceSystem, buildVoicePrompt, cleanVoice, intentsLastHour,
} from '../src/inner.js'

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail) => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) } }
const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')

console.log('=== 1. 哪些念头该自己消化，哪些才可能说话 ===')
{
  check('六种驱动都有模板', Object.keys(INTENT_TEMPLATES).length === 6)
  check('好奇/新鲜/掌控/休息 = 心里的事', ['curiosity', 'novelty', 'control', 'rest'].every((d) => driveAction(d) === 'mind'))
  check('表达/亲近 = 才可能开口', ['expression', 'connection'].every((d) => driveAction(d) === 'speak'))
  check('MIND_DRIVES/SPEAK_DRIVES 覆盖六种', MIND_DRIVES.length + SPEAK_DRIVES.length === 6)
  check('模板原句被认出来', isTemplateLine('有个问题一直没弄明白，想去查一查'))
  check('带前缀的模板也认得出', isTemplateLine('（你自己起的念头）有个问题一直没弄明白，想去查一查'))
  check('人话不是模板', !isTemplateLine('我今天翻到上次那个 QQ 的事了，想了想觉得应该回你一句'))
  check('空串算没话', isTemplateLine('') && isTemplateLine('   '))
}

console.log('')
console.log('=== 2. 「自己去查」的提示词 ===')
{
  const sys = buildMindSystem({ persona: '你是阿栖', mood: '喜' })
  check('带人格和情绪', sys.includes('你是阿栖') && sys.includes('喜'))
  check('明确是只给自己看的', sys.includes('只留给你自己') || sys.includes('不会发给任何人'))
  check('题目含念头', buildMindPrompt({ text: '有个问题一直没弄明白，想去查一查', label: '好奇' }, ['以前的事']).includes('想去查一查'))
  check('带上了翻到的记忆', buildMindPrompt({ text: 'x' }, ['上次聊到哪了']).includes('上次聊到哪了'))
  check('没记忆也能问', buildMindPrompt({ text: 'x' }, []).includes('想明白了吗'))
}

console.log('')
console.log('=== 2b. 半句残念不算一次自己琢磨（真机「又是」「上次」） ===')
{
  check('两个字的「又是」是残句', isStubThought('又是'))
  check('「上次」是残句', isStubThought('上次'))
  check('带标点也挡得住：「嗯。」', isStubThought('嗯。'))
  check('一句真话不算残句', !isStubThought('还是老毛病——笼统搜没用，得死盯 orexin 这几个词，直接去翻英文原文。'))
  check('短但读完的话也放过（12 字）', !isStubThought('这回摸到门道了，明天再翻原文'))
  check('index 用 isStubThought 挡在写小本子之前', /if \(isStubThought\(text\)\) \{ noteFail\('think', FAIL\.EMPTY, `想完了只吐出半句/.test(src) && /return \{ ok: false, skipped: 'stub-thought' \}/.test(src))
  // 0.37.74：0.37.71 只清了三处，长期记忆（两条）和成长经历数（一条）还留着残念
  check('长期记忆里的 `（阿栖自己琢磨）又是` 认得出来', isStubMusingChunk({ s: 'whale:musings', x: '（阿栖自己琢磨）又是' }) && isStubMusingChunk({ s: 'whale:musings', x: '（阿栖自己琢磨）上次' }))
  check('长期记忆里的正常琢磨不误伤', !isStubMusingChunk({ s: 'whale:musings', x: '（阿栖自己琢磨）这回总算搜对了——食欲素激活确实在 NPY 升高和暴食之前。' }) && !isStubMusingChunk({ s: 'qq-1', x: '（阿栖自己琢磨）又是' }) && !isStubMusingChunk(null))
  const g0 = { experienceCount: 147, events: [{ kind: 'mind', detail: '又是' }, { kind: 'mind', detail: '这回总算搜对了——食欲素激活确实在 NPY 升高和暴食之前。' }, { kind: 'speak', detail: '好' }, { kind: 'mind', detail: '上次' }] }
  const cut = pruneStubGrowth(g0)
  check('成长里两条半句经历被清掉', cut === 2 && g0.events.length === 2, `${cut}/${g0.events.length}`)
  check('经历数还回去（147→145）', g0.experienceCount === 145, String(g0.experienceCount))
  check('正常琢磨和「说」的事件不碰（「好」是 speak 的 detail）', g0.events.some((e) => e.kind === 'mind' && e.detail.includes('食欲素')) && g0.events.some((e) => e.kind === 'speak'))
  check('空/没有 events 不炸', pruneStubGrowth(null) === 0 && pruneStubGrowth({ experienceCount: 3 }) === 0)
  check('index 启动时清长期记忆残念与成长残念', /memory\.prune\(isStubMusingChunk\)/.test(src) && /pruneStubGrowth\(stateStore\.value\.growth\)/.test(src) && /from '\.\/src\/inner\.js'/.test(src) || /loadSrc\('inner\.js'\)/.test(src))
  // 残句必须在写进 notebook / mindTree / growth / stepAgenda 之前 return
  const stubAt = src.indexOf("skipped: 'stub-thought'")
  check('残句在 appendNotebook 之前 return（不进小本子）', stubAt > 0 && stubAt < src.indexOf('appendNotebook(stateStore.value.notebook, thoughtEntry(intent, text))'))
  check('残句在 addMindNode 之前 return（不进思维树）', stubAt > 0 && stubAt < src.indexOf('addMindNode(`[自己琢磨·${intent.drive}] ${text}`'))
  check('启动时清残留的半句（notebook/mindTree/agenda）', src.includes('清掉半句残念') && /n\.kind === 'thought' && String\(n\.text \?\? ''\)\.trim\(\) && isStubThought\(n\.text\)/.test(src) && /n\.source === 'self' && n\.kind === 'thought'/.test(src) && /it\.steps\.filter\(\(s\) => !\(s && String\(s\.text \?\? ''\)\.trim\(\) && isStubThought\(s\.text\)\)\)/.test(src))
}

console.log('')
console.log('=== 3. 「主动开口」的提示词与清洗 ===')
{
  const sys = buildVoiceSystem({ persona: '你是阿栖' })
  check('写的是要发出去的消息本身', sys.includes('直接发给他的那条消息'))
  check('可以不说', sys.includes('[不说]'))
  check('[不说] → 不发', cleanVoice('[不说]') === '' && cleanVoice(' [不说] ') === '')
  check('模板原句绝不能出门', cleanVoice('有个问题一直没弄明白，想去查一查') === '')
  check('空话不发：我有话想跟你说', cleanVoice('我有话想跟你说') === '' && cleanVoice('我有点想跟你说个事') === '')
  check('模型加的前缀去掉', cleanVoice('阿栖：今天翻到一个好玩的，想给你看看') === '今天翻到一个好玩的，想给你看看')
  check('包裹的引号去掉', cleanVoice('“今天真累，先睡了”') === '今天真累，先睡了')
  check('具体的人话照发', cleanVoice('刚想到上次你说的那个问题，我翻了翻，发现是这么回事。') === '刚想到上次你说的那个问题，我翻了翻，发现是这么回事。')
  check('太长截到 200', cleanVoice('说'.repeat(400)).length === 200)
  check('prompt 里有念头', buildVoicePrompt({ text: '攒了不少想法，想说出来' }, ['昨天的事']).includes('攒了不少想法'))
}

console.log('')
console.log('=== 4. index.js 接线：没有任何地方把模板当消息发出去 ===')
{
  check('import inner', (src.includes("from './src/inner.js'") || src.includes("loadSrc('inner.js')")))
  check('没有 sendText(intent.text)', !/sendText\(intent\.text\)/.test(src))
  check('没有 followup 递念头', !/followup\([^)]*intent\.text/.test(src))
  check('有 thinkAboutIntent / speakToOwner / runIntent', /const thinkAboutIntent = async/.test(src) && /const speakToOwner = async/.test(src) && /const runIntent = async/.test(src))
  check('只发 cleanVoice 写出来的人话', /const message = cleanVoice\(raw\)/.test(src) && /adapter\.sendText\(message(?:\s*,\s*ownerTarget)?\)/.test(src))
  check('自己琢磨只留思维树+记忆（不外发）', /addMindNode\(`\[自己琢磨/.test(src) && /whale:musings/.test(src))
  check('念头不再写进长期记忆', /remember: false/.test(src) && /（阿栖auto:intent）/.test(src))
  check('/state 暴露 inner', /inner: stateStore\.value\.inner \?\? null/.test(src))
  check('提示词带上自己琢磨出来的想法（小本子）', /你自己之前琢磨出来的/.test(src) && /notebook/.test(src))
  const qqSrc = readFileSync(new URL('../src/qqchat.js', import.meta.url), 'utf8')
  check('qqchat 有共用 askModel', /export async function askModel/.test(qqSrc) && /askModel\(ctx\.llm/.test(src))
}

console.log('')
console.log('=== 5. 假模型走一遍流程：好奇只记事，空话不外发 ===')
{
  // 直接用导出的纯函数 + 一个假 llm，模拟 index.js 里的两条路
  async function fakeLlm(reply) {
    return { async *stream() { yield { type: 'text-delta', text: reply }; yield { type: 'finish', reason: { kind: 'stop' } } } }
  }
  async function ask(reply) {
    let out = ''
    for await (const c of (await fakeLlm(reply)).stream()) if (c.type === 'text-delta') out += c.text
    return out
  }
  const sent = []
  const send = (m) => { sent.push(m) }
  // 好奇 → mind：只产出想法，不调用 send
  const curiosity = INTENT_TEMPLATES.curiosity
  const y = driveAction('curiosity')
  check('好奇驱动走 mind', y === 'mind')
  const thought = await ask('我在想上次那个 QQ 的毛病，大概是消息没有进对地方。')
  if (thought) check('想法有内容但不是发给主人的', !sent.includes(thought))
  // 表达 → speak：模型只写出空话 → cleanVoice 过滤 → 不发
  const emptyTalk = cleanVoice(await ask('我有话想跟你说'))
  if (emptyTalk) send(emptyTalk)
  check('空话没发出去', sent.length === 0)
  // 表达 → speak：模型写出具体人话 → 发
  const realTalk = cleanVoice(await ask('刚翻到上次你说那个 QQ 的事，我想到个改法，回头试试。'))
  if (realTalk) send(realTalk)
  check('具体的话发出去了', sent.length === 1 && sent[0].includes('QQ'))
  check('好奇的念头本身没进 sent', !sent.some((m) => m === curiosity))
}

console.log('')
console.log('=== 4. 每小时最多几次（autonomy.maxPerHour） ===')
{
  const T0 = new Date(2026, 11, 23, 21, 0, 0).getTime()
  const at = (min) => T0 + min * 60000
  // 这一项从 0.1.0 起就在设置里、设置页也有输入框，却从没被 index.js 读过：
  // intervalSeconds=900 时 15 分钟一个念头，一小时能出 4 个，填 2 还是 60 都一样。
  const none = intentsLastHour([], at(0), 2)
  check('这一小时还没念头：可以起', none.used === 0 && none.cap === 2 && none.allowed === true)
  const one = intentsLastHour([{ at: at(-10) }], at(0), 2)
  check('一小时内 1 个、上限 2：还能再起 1 个', one.used === 1 && one.allowed === true)
  const two = intentsLastHour([{ at: at(-40) }, { at: at(-10) }], at(0), 2)
  check('一小时内已 2 个、上限 2：不许再起', two.used === 2 && two.cap === 2 && two.allowed === false)
  const old = intentsLastHour([{ at: at(-130) }, { at: at(-65) }, { at: at(-10) }], at(0), 2)
  check('超过一小时的旧念头不算数（只数窗口内的）', old.used === 1 && old.allowed === true)
  const more = intentsLastHour([{ at: at(-50) }, { at: at(-40) }, { at: at(-30) }, { at: at(-10) }], at(0), 2)
  check('上限 2 时 4 个全在一小时内：照样拦住', more.allowed === false && more.used === 4)
  check('上限改成 5：4 个没超，能起', intentsLastHour([{ at: at(-50) }, { at: at(-40) }, { at: at(-30) }, { at: at(-10) }], at(0), 5).allowed === true)
  check('上限 0：一个也不让起', intentsLastHour([], at(0), 0).allowed === false && intentsLastHour([], at(0), 0).cap === 0)
  check('上限填了怪值：按默认 2 算', intentsLastHour([{ at: at(-5) }, { at: at(-1) }], at(0), 'abc').cap === 2 && intentsLastHour([{ at: at(-5) }, { at: at(-1) }], at(0), 'abc').allowed === false)
  check('没有 intents / 有脏条目也不炸', intentsLastHour(null, at(0), 2).allowed === true && intentsLastHour([null, { at: 0 }, { at: at(-5) }], at(0), 2).used === 1)
  check('index：produceIntent 收 manual 参数，非手动才查上限', /const produceIntent = \(\{ manual = false \} = \{\}\) =>/.test(src) && /if \(!manual\) \{\s*\n\s*const budget = intentsLastHour\(stateStore\.value\.autonomy\.intents, Date\.now\(\), s\.autonomy\.maxPerHour\)\s*\n\s*if \(!budget\.allowed\) return null/.test(src))
  check('index：/autonomy 手动按钮传 manual: true', /const intent = produceIntent\(\{ manual: true \}\)/.test(src))
  check('index：定时节拍那处仍是 produceIntent()（不加 manual）', /const intent = produceIntent\(\)\n\s*if \(intent === null\) return/.test(src))
}

if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f); process.exit(1) }
console.log(`通过 ${pass}，失败 0`)
