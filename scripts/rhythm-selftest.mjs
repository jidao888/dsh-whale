/**
 * 生活节律自测：时段划分、安静时段、调子文本。
 */
import { readFileSync } from 'node:fs'
import { phaseOf, isQuietHour, phaseText, renderPhase, phases, canThinkNow } from '../src/rhythm.js'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

const at = (h, m = 0) => new Date(2026, 11, 19, h, m, 0).getTime()

console.log('=== 1. 时段划分 ===')
{
  check('03:00 → rest', phaseOf(at(3)).key === 'rest')
  check('06:00 → morning', phaseOf(at(6)).key === 'morning')
  check('08:59 → morning', phaseOf(at(8, 59)).key === 'morning')
  check('09:00 → day', phaseOf(at(9)).key === 'day')
  check('18:59 → day', phaseOf(at(18, 59)).key === 'day')
  check('19:00 → evening', phaseOf(at(19)).key === 'evening')
  check('22:59 → evening', phaseOf(at(22, 59)).key === 'evening')
  check('23:00 → night', phaseOf(at(23)).key === 'night')
  check('01:30 → night（跨午夜）', phaseOf(at(1, 30)).key === 'night')
  check('label 有中文名', phaseOf(at(10)).label === '白日')
}

console.log('')
console.log('=== 2. 安静时段 ===')
{
  check('深夜（23:00）安静', isQuietHour(at(23)) === true)
  check('凌晨 1:30 安静', isQuietHour(at(1, 30)) === true)
  check('凌晨 3:00 休息时段安静', isQuietHour(at(3)) === true)
  check('早上 7:00 不安静', isQuietHour(at(7)) === false)
  check('中午 12:00 不安静', isQuietHour(at(12)) === false)
  check('晚上 20:00 不安静', isQuietHour(at(20)) === false)
  check('canThinkNow 与安静时段相反', canThinkNow(at(23)) === false && canThinkNow(at(12)) === true)
}

console.log('')
console.log('=== 3. 调子文本 ===')
{
  check('answer 带调子', phaseText(at(10)).includes('白天'))
  check('深夜调子提休息', phaseText(at(23)).includes('休息'))
  check('所有 5 个时段都有文本', ['rest', 'morning', 'day', 'evening', 'night'].every((k) => {
    const map = { rest: 3, morning: 7, day: 12, evening: 20, night: 23 }
    return phaseText(at(map[k])).length > 0
  }))
  // 真机 12-24 06:04：life.asleep=true（02:56 睡回，07:00 才醒），可 phaseOf 过 06:00 就切 morning，
  // 提示词里「现在是早晨，刚醒不久」和「此刻：…正在睡…」同时出现。
  check('还睡着时 06:04 不说「刚醒不久」', !phaseText(at(6, 4), { asleep: true }).includes('刚醒不久'), phaseText(at(6, 4), { asleep: true }))
  check('还睡着时 06:04 明说是睡着的', phaseText(at(6, 4), { asleep: true }).includes('睡'), phaseText(at(6, 4), { asleep: true }))
  check('还睡着时每个时段都有文本、且都不说「刚醒」', ['rest', 'morning', 'day', 'evening', 'night'].every((k) => {
    const map = { rest: 3, morning: 7, day: 12, evening: 20, night: 23 }
    const t2 = phaseText(at(map[k]), { asleep: true })
    return t2.length > 0 && !t2.includes('刚醒不久')
  }))
  check('醒着时 06:04 照旧说「刚醒不久」', phaseText(at(6, 4), { asleep: false }).includes('刚醒不久'))
  check('不传 asleep 与旧调用一致（醒着）', phaseText(at(6, 4)) === phaseText(at(6, 4), { asleep: false }))
  check('还睡着时 10:00 不说「精神正好」', !phaseText(at(10), { asleep: true }).includes('精神正好'), phaseText(at(10), { asleep: true }))
  check('还睡着时 23:00 不说「该考虑休息了」', !phaseText(at(23), { asleep: true }).includes('该考虑休息了'), phaseText(at(23), { asleep: true }))
}

console.log('')
console.log('=== 4. 渲染 ===')
{
  const r = renderPhase(at(19, 49))
  check('渲染成「晚间（19:49）」', r === '晚间（19:49）', r)
  check('phases 有 5 个时段', phases().length === 5)
  check('phases 标了 quiet', phases().find((p) => p.key === 'night').quiet === true && phases().find((p) => p.key === 'day').quiet === false)
}

console.log('')
console.log('=== 5. index.js 接线检查 ===')
{
  const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  check('import rhythm', (src.includes("from './src/rhythm.js'") || src.includes("loadSrc('rhythm.js')")))
  check('有 rhythm 默认设置', /rhythm: \{ enabled: true \}/.test(src))
  check('提示词注册 whale/rhythm', /name: 'whale\/rhythm'[\s\S]{0,80}rhythmText\(\)/.test(src))
  check('rhythmText 把「是不是还睡着」传给 phaseText', /phaseText\(Date\.now\(\), \{ asleep \}\)/.test(src) && /stateStore\.value\.life\?\.asleep === true/.test(src))
  // 改过：安静时段不该把念头整个吞掉；念头照常生成，只拦「主动开口」那一步
  check('produceIntent 不再因安静时段返回 null', !/isQuietHour\(Date\.now\(\)\)\) return null/.test(src))
  check('安静时段在主动说话处拦截', /isQuietHour\(Date\.now\(\)\)\) return \{ ok: false, skipped: 'quiet-hour' \}/.test(src))
  check('主动说话只发模型写出来的人话（不是念头模板）', /const message = cleanVoice\(raw\)/.test(src) && /adapter\.sendText\(message(?:\s*,\s*ownerTarget)?\)/.test(src) && !/sendText\(intent\.text\)/.test(src))
  check('自主处理记录 lastAct 与 inner', /lastAct: stateStore\.value\.autonomy\.lastAct/.test(src) && /stateStore\.value\.inner = \{/.test(src))
  check('/state 返回 rhythm', /rhythm: \{ enabled: settings\(\)\.rhythm\?\.enabled !== false/.test(src))
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
