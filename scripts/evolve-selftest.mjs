/**
 * 人格漂移自测：经历 → 口吻/脾性的渐变，但不改动用户写的人格原文。
 */
import { rollDrift, driftWord, personaWithDrift } from '../src/evolve.js'
import { DEFAULT_PERSONA, LEGACY_PERSONAS } from '../src/persona.js'
import { readFileSync } from 'node:fs'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

console.log('=== 1. 印记不够深就不出现漂移 ===')
{
  const none = rollDrift({ traits: {} })
  check('没有印记 → 没有漂移', none.lines.length === 0)
  const weak = rollDrift({ traits: { curiosity: 0.1 } })
  check('印记 0.1 < 0.18 → 还没有漂移', weak.lines.length === 0)
  check('driftWord(0.1) 空', driftWord(0.1) === '')
  check('driftWord(0.3) = 有一点了', driftWord(0.3) === '有一点了')
  check('driftWord(0.5) = 渐渐', driftWord(0.5) === '渐渐')
  check('driftWord(0.8) = 明显', driftWord(0.8) === '明显')
}

console.log('')
console.log('=== 2. 印记越深，漂移越明显；最多 3 条 ===')
{
  const g = { traits: { curiosity: 0.5, connection: 0.3, novelty: 0.2, control: 0.19 } }
  const r = rollDrift(g)
  check('出现漂移句子', r.lines.length >= 1 && r.lines.length <= 3, JSON.stringify(r.lines))
  check('按印记从深到浅排', /好奇/.test(r.lines[0]))
  check('reason 里带「你比从前更好奇」', r.lines[0].includes('更好奇'), r.lines[0])
  check('tone 记录出现的倾向与强度', r.tone.curiosity === 0.5)
  const deep = rollDrift({ traits: { curiosity: 0.85 } })
  check('深印记也是同一条模板（强度由 tone 提现）', deep.lines[0].includes('更好奇'))
}

console.log('')
console.log('=== 3. personaWithDrift：原文一个字不动，只追加 ===')
{
  const base = '你是我亲手写的人格。\n说话简短。'
  const growth = { traits: { curiosity: 0.6, connection: 0.4 } }
  const out = personaWithDrift(base, growth)
  check('返回 text 包含原文', out.text.startsWith(base))
  check('drifted=true', out.drifted === true)
  check('追加了「这些年的经历悄悄改了你」', out.text.includes('这些年的经历悄悄改了你'))
  check('原文未被改写（逐字比对）', out.text.slice(0, base.length) === base)
  check('lines 与 text 中的条数一致', out.lines.every((l) => out.text.includes(l)))
  // 关闭成长 → 原样
  const off = personaWithDrift(base, growth, { enabled: false })
  check('关闭成长 → 只有原文', off.drifted === false && off.text === base)
  // 没有印记 → 原样
  const none = personaWithDrift(base, { traits: {} })
  check('没有印记 → 只有原文', none.drifted === false && none.text === base)
}

console.log('')
console.log('=== 4. 漂移有上限：最多 3 条，不会「变一个人」 ===')
{
  const many = { traits: { curiosity: 0.9, novelty: 0.9, expression: 0.9, connection: 0.9, control: 0.9, rest: 0.9, joy: 0.9, sorrow: 0.9, love: 0.9, desire: 0.9 } }
  const r = rollDrift(many)
  check('最多 3 条漂移', r.lines.length === 3, String(r.lines.length))
  const out = personaWithDrift('原文', many)
  check('追加文本不超过原文 + 一小段', out.text.length < '原文'.length + 400, String(out.text.length))
}

console.log('')
console.log('=== 5. 初始人格与迁移 ===')
{
  check('DEFAULT_PERSONA 含「自然口语、简短优先」', DEFAULT_PERSONA.includes('自然口语') && DEFAULT_PERSONA.includes('简短优先'))
  check('DEFAULT_PERSONA 含「好奇、有耐心」', DEFAULT_PERSONA.includes('好奇') && DEFAULT_PERSONA.includes('耐心'))
  check('DEFAULT_PERSONA 含「记仇也记好事」', DEFAULT_PERSONA.includes('记仇') && DEFAULT_PERSONA.includes('记好事'))
  check('DEFAULT_PERSONA 含「温柔」「俏皮」', DEFAULT_PERSONA.includes('温柔') && DEFAULT_PERSONA.includes('俏皮'))
  check('DEFAULT_PERSONA 含「陪伴在主人身边」', DEFAULT_PERSONA.includes('陪伴在主人身边'))
  check('DEFAULT_PERSONA 含「在经历里一点点长大」', DEFAULT_PERSONA.includes('经历'))
  check('仍包含旧的「大肥鱼阿栖」「不确定就说不确定」', DEFAULT_PERSONA.includes('大肥鱼阿栖') && DEFAULT_PERSONA.includes('不确定就说不确定'))
  const userEdited = LEGACY_PERSONAS[1]
  check('用户改过的那版在迁移名单里（逐字）', userEdited.includes('你是阿栖，有自己的记忆') && userEdited.includes('记仇（记好事）') && userEdited.includes('陪伴在主人身边'))
  check('新初始人格已不同于用户改过的版本', DEFAULT_PERSONA !== userEdited)

  // index.js 的 personaText 用 personaWithDrift + 成长可关
  const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  check('index.js 引入 evolve', (src.includes("from './src/evolve.js'") || src.includes("loadSrc('evolve.js')")))
  check('personaText 用 personaWithDrift', /personaWithDrift\(String\(s\.persona/.test(src))
  check('growth 开关能关掉漂移', /enabled: s\.growth\?\.enabled !== false/.test(src))
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
