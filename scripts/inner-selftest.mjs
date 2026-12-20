/**
 * 自主念头自测：念头 ≠ 对主人说的话。
 * 用户原话：「想说什么就说啊，有想法就去查啊，给主人发过来干嘛？」
 */
import { readFileSync } from 'node:fs'
import {
  INTENT_TEMPLATES, MIND_DRIVES, SPEAK_DRIVES, driveAction, isTemplateLine,
  buildMindSystem, buildMindPrompt, buildVoiceSystem, buildVoicePrompt, cleanVoice,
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
  check('import inner', src.includes("from './src/inner.js'"))
  check('没有 sendText(intent.text)', !/sendText\(intent\.text\)/.test(src))
  check('没有 followup 递念头', !/followup\([^)]*intent\.text/.test(src))
  check('有 thinkAboutIntent / speakToOwner / runIntent', /const thinkAboutIntent = async/.test(src) && /const speakToOwner = async/.test(src) && /const runIntent = async/.test(src))
  check('只发 cleanVoice 写出来的人话', /const message = cleanVoice\(raw\)/.test(src) && /adapter\.sendText\(message\)/.test(src))
  check('自己琢磨只留思维树+记忆（不外发）', /addMindNode\(`\[自己琢磨/.test(src) && /whale:musings/.test(src))
  check('念头不再写进长期记忆', /remember: false/.test(src) && /（阿栖auto:intent）/.test(src))
  check('/state 暴露 inner', /inner: stateStore\.value\.inner \?\? null/.test(src))
  check('提示词带上自己刚琢磨出来的想法', /你自己刚琢磨出来的/.test(src) && /inner\.kind === 'mind'/.test(src))
  const qqSrc = readFileSync(new URL('../src/qqchat.js', import.meta.url), 'utf8')
  check('qqchat 有共用 askModel', /export async function askModel/.test(qqSrc) && /askModel\(ctx\.llm/.test(src))
}

console.log('')
if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f); process.exit(1) }
console.log(`通过 ${pass}，失败 0`)
