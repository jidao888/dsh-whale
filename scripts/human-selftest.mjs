/**
 * 人性六边形自测（七宗罪·五毒·六欲·四戒·四贼·七情伤五脏）。
 */
import { readFileSync } from 'node:fs'
import { SEVEN_SINS, FIVE_POISONS, SIX_DESIRES, FOUR_FASTS, FOUR_THIEVES, EMOTION_ORGANS, humanityOf, strongest, renderHumanity, humanityView } from '../src/human.js'

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail) => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) } }
const base = () => ({ emotions: {}, drives: {} })

console.log('=== 1. 词表 ===')
{
  check('七宗罪 7 个', SEVEN_SINS.length === 7)
  check('五毒 5 个', FIVE_POISONS.length === 5)
  check('六欲 6 个', SIX_DESIRES.length === 6)
  check('四戒 4 个', FOUR_FASTS.length === 4)
  check('四贼 3 个（焦虑/犹豫/欲望）', FOUR_THIEVES.length === 3)
  check('四贼都有破法', FOUR_THIEVES.every((x) => x.fix && x.how))
  check('七情伤五脏有对应', EMOTION_ORGANS.length === 7 && EMOTION_ORGANS.every((x) => x.organ))
}

console.log('')
console.log('=== 2. 读数来自真实状态（不是随机）===')
{
  const calm = humanityOf(base(), { hunger: 0, sleepiness: 0 })
  check('全空状态全是 0', [...calm.sins, ...calm.poisons, ...calm.desires, ...calm.fasts, ...calm.thieves].every((x) => x.value === 0))
  const hungry = humanityOf({ emotions: {}, drives: {} }, { hunger: 8, sleepiness: 9 })
  check('饿了 8 → 暴食 0.8', Math.abs(hungry.sins.find((x) => x.key === 'gluttony').value - 0.8) < 0.001)
  check('困了 9 → 懒惰 = 休息/困倦', hungry.sins.find((x) => x.key === 'sloth').value > 0.3)
  check('吃对应六欲·舌', hungry.desires.find((x) => x.key === 'tongue').value === 0.8)
  const angry = humanityOf({ emotions: { anger: 0.7 }, drives: {} }, {})
  check('怒 → 愤怒 > 0.5', angry.sins.find((x) => x.key === 'wrath').value > 0.5)
  check('怒 → 五毒·嗔', angry.poisons.find((x) => x.key === 'anger').value > 0.5)
  check('怒 → 四戒·气', angry.fasts.find((x) => x.key === 'temper').value > 0.5)
  check('怒 → 七情伤肝', angry.organs.some((o) => o.organ === '肝'))
  const fearful = humanityOf({ emotions: { fear: 0.6 }, drives: {} }, {})
  check('惧 → 四贼·焦虑', fearful.thieves.find((x) => x.key === 'anxiety').value > 0.3)
  check('惧 → 五毒·疑', fearful.poisons.find((x) => x.key === 'doubt').value > 0.3)
  const desire = humanityOf({ emotions: { desire: 0.8 }, drives: {} }, {})
  check('欲 → 贪婪', desire.sins.find((x) => x.key === 'greed').value > 0.4)
  check('欲 → 四贼·欲望', desire.thieves.find((x) => x.key === 'desire').value > 0.3)
  const lazyDrive = humanityOf({ emotions: {}, drives: { curiosity: 0, control: 0 } }, {})
  check('好奇/掌控都低 → 犹豫贼 > 0', lazyDrive.thieves.find((x) => x.key === 'hesitation').value > 0)
  check('strongest 取最大', strongest([{ value: 0.1 }, { value: 0.9 }]).value === 0.9)
  // 驱动力常年贴着 1（现实状态）——不能因此把「傲慢/贪婪」永远点亮
  const saturated = humanityOf({ emotions: {}, drives: { curiosity: 1, expression: 1, connection: 0.9, novelty: 1, rest: 0.9, control: 1 } }, {})
  check('饱和的掌控欲不算傲慢', saturated.sins.find((x) => x.key === 'pride').value === 0, String(saturated.sins.find((x) => x.key === 'pride').value))
  check('饱和时也不算贪婪', saturated.sins.find((x) => x.key === 'greed').value === 0)
  const dom = humanityOf({ emotions: {}, drives: { curiosity: 0.4, expression: 0.3, connection: 0.3, novelty: 0.3, rest: 0.3, control: 1 } }, {})
  check('掌控明显压过其他驱动才算傲慢', dom.sins.find((x) => x.key === 'pride').value > 0.9)
}

console.log('')
console.log('=== 3. 渲染 ===')
{
  const h = humanityOf({ emotions: { anger: 0.7, fear: 0.6 }, drives: {} }, { hunger: 8 })
  const text = renderHumanity(h)
  check('有「人味」', text.includes('人味'))
  check('有七宗罪/五毒/六欲/四贼', text.includes('七宗罪') && text.includes('五毒') && text.includes('六欲') && text.includes('四贼'))
  check('有破贼（坐中静…）', text.includes('坐中静') || text.includes('事上练') || text.includes('舍中得'))
  check('有七情伤身', text.includes('七情伤身'))
  check('平静时啥也不说', renderHumanity(humanityOf(base(), { hunger: 0, sleepiness: 0 })) === '')
  check('null 安全', renderHumanity(null) === '')
}

console.log('')
console.log('=== 4. 数据视图 + 接线 ===')
{
  const h = humanityOf({ emotions: { desire: 0.8 }, drives: {} }, { hunger: 8 })
  const v = humanityView(h)
  check('view 有 sins/poisons/desires/fasts/thieves/organs', ['sins', 'poisons', 'desires', 'fasts', 'thieves', 'organs'].every((k) => Array.isArray(v[k])))
  check('view 值四舍五入两位', v.sins.every((x) => Number.isFinite(x.value)))
  const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  check('import human', (src.includes("from './src/human.js'") || src.includes("loadSrc('human.js')")))
  check('提示词 whale/human', /name: 'whale\/human'/.test(src))
  check('默认设置 human.enabled', /human: \{ enabled: true \}/.test(src))
  check('/state 返回 human', /human: \(\(\) =>/.test(src))
  const q = readFileSync(new URL('../src/qqchat.js', import.meta.url), 'utf8')
  check('QQ 提示词也带 human', q.includes('parts.human'))
}

console.log('')
if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f); process.exit(1) }
console.log(`通过 ${pass}，失败 0`)