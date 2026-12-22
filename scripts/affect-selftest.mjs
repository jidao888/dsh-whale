/**
 * 三层情感自测：对方情绪（共情评估）+ 牵挂账本。
 */
import { readFileSync } from 'node:fs'
import {
  assessEmotion, empathyHint, createConcerns, addConcern, extractConcern, settleConcerns,
  pendingConcerns, renderConcerns, OTHER_LABELS,
} from '../src/affect.js'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

const DAY = 86400000
const NOW = new Date('2026-12-19T20:00:00+08:00').getTime()

console.log('=== 1. 共情评估：能读出对方的情绪 ===')
{
  check('「太难过了」→ sad', assessEmotion('我今天太难过了，好想哭').key === 'sad')
  check('「好紧张」→ anxious', assessEmotion('明天面试我好紧张，怎么办').key === 'anxious')
  check('「气死了」→ angry', assessEmotion('气死了，这也太过分').key === 'angry')
  check('「好累」→ tired', assessEmotion('熬夜到好累，困了').key === 'tired')
  check('「谢谢」→ thanks', assessEmotion('谢谢你，麻烦你了').key === 'thanks')
  check('「太好了」→ happy', assessEmotion('太好了，终于成功了').key === 'happy')
  check('普通陈述 → neutral', assessEmotion('把文件存一下').key === 'neutral')
  check('空串 → neutral', assessEmotion('').key === 'neutral')
  const a = assessEmotion('我真的好难过，好想哭，好委屈')
  check('强度随命中词增加', a.intensity > 0.35 && a.intensity <= 1, String(a.intensity))
  check('有 label 中文名', a.label === '低落', a.label)
  check('OTHER_LABELS 覆盖全部标签', Object.keys(OTHER_LABELS).length >= 7)
}

console.log('')
console.log('=== 2. 共情提示：不同情绪给不同回话建议 ===')
{
  check('sad 提示先接住情绪', empathyHint(assessEmotion('好难过')).includes('接住情绪'))
  check('anxious 提示先安抚', empathyHint(assessEmotion('好焦虑')).includes('安抚'))
  check('angry 提示先别辩解', empathyHint(assessEmotion('气死')).includes('别辩解'))
  check('tired 提示短一点说', empathyHint(assessEmotion('好累')).includes('短一点'))
  check('happy 提示跟着高兴', empathyHint(assessEmotion('太好了')).includes('高兴'))
  check('neutral 不给提示', empathyHint(assessEmotion('存档')) === '')
}

console.log('')
console.log('=== 3. 牵挂账本：识别未了的事 ===')
{
  const c = extractConcern('我明天要去面试了，有点紧张', NOW)
  check('提到要去面试 → 牵挂', Boolean(c) && c.kind === 'promise')
  check('「下次一定给你看」→ 牵挂', Boolean(extractConcern('下次一定给你看那个东西', NOW)))
  check('「还没做完」→ 牵挂', Boolean(extractConcern('那个功能还没做完', NOW)))
  check('普通短句不算牵挂', extractConcern('嗯', NOW) === null)
  check('太长的不算牵挂', extractConcern('很长'.repeat(80), NOW) === null)
  check('普通陈述不算牵挂', extractConcern('今天天气挺好的', NOW) === null)
}

console.log('')
console.log('=== 4. 账本：增删查与去重 ===')
{
  const c = createConcerns(NOW)
  check('新建是空的', c.items.length === 0)
  const added = addConcern(c, { text: '明天要去面试', at: NOW, kind: 'promise' })
  check('addConcern 返回 true', added === true && c.items.length === 1)
  const again = addConcern(c, { text: '明天要去面试', at: NOW + 1000, kind: 'promise' })
  check('同一件事不重复记', again === false && c.items.length === 1)
  check('pendingConcerns 认为今天提的不算久', pendingConcerns(c, NOW + 1000, { staleDays: 1 }).length === 0)
  check('2 天后它就挂在心上', pendingConcerns(c, NOW + 2 * DAY, { staleDays: 1 }).length === 1)
}

console.log('')
console.log('=== 5. 了结：说做完了就关掉牵挂 ===')
{
  const c = createConcerns(NOW)
  addConcern(c, { text: '那个面试还没准备', at: NOW, kind: 'promise' })
  check('说做完了 → 关掉', settleConcerns(c, '面试做完了，搞定了', NOW + 1000) === 1)
  check('关掉的牵挂不再是 pending', pendingConcerns(c, NOW + 2 * DAY).length === 0)
  addConcern(c, { text: '明天要去体检', at: NOW + 3 * DAY, kind: 'promise' })
  check('只说「好的」不会关掉', settleConcerns(c, '好的', NOW + 3 * DAY) === 0)
}

console.log('')
console.log('=== 6. 渲染牵挂提示 ===')
{
  const c = createConcerns(NOW)
  addConcern(c, { text: '明天要去面试', at: NOW - 2 * DAY, kind: 'promise' })
  const text = renderConcerns(c, NOW)
  check('渲染出「你还牵挂着的」', text.includes('你还牵挂着的'))
  check('带上「2 天前」', text.includes('2 天前'), text)
  check('空账本不输出', renderConcerns(createConcerns(NOW), NOW) === '')
}

console.log('')
console.log('=== 7. index.js 接线检查 ===')
{
  const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  check('import affect', (src.includes("from './src/affect.js'") || src.includes("loadSrc('affect.js')")))
  check('用户消息进来时 assessEmotion', /assessEmotion\(text\)/.test(src))
  check('维护牵挂：settleConcerns + addConcern', /settleConcerns\(stateStore\.value\.concerns/.test(src) && /addConcern\(stateStore\.value\.concerns/.test(src))
  check('提示词注册 whale/affect', /name: 'whale\/affect'[\s\S]{0,80}affectText\(\)/.test(src))
  check('默认设置 affect.enabled', /affect: \{ enabled: true \}/.test(src))
  check('/state 返回 affect + concerns', /affect: \{/.test(src) && /concerns: \{/.test(src))
  check('对方情绪 10 分钟过期', /other\.at\) \|\| 0\) < 10 \* 60 \* 1000/.test(src))
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
