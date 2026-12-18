/**
 * 生命状态自测：困倦、睡觉、饿 —— 参照用户给的人物卡
 * （AstrBot「初初 · 人物卡」：困倦 7/10 · 正在睡 · 07:00 / 7 分以上不跑活动）。
 *
 * 状态是「时间算出来的」：给定 now 和上一份状态，结果确定。
 */
import {
  createLifeState, tickLife, goSleep, wakeUp, renderLife, isPastBedtime, sleepReport,
  DEFAULT_BED_MINUTES,
} from '../src/life.js'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

console.log('=== 1. 清醒时困倦随时间上涨 ===')
{
  const t0 = new Date('2026-12-18T09:00:00+08:00').getTime()
  const s0 = createLifeState(t0)
  const s1 = tickLife(s0, t0 + 2 * 3600000)   // 2 小时后
  check('2 小时后困倦更高', s1.sleepiness > s0.sleepiness, `${s0.sleepiness} → ${s1.sleepiness}`)
  check('2 小时后更饿', s1.hunger > s0.hunger, `${s0.hunger} → ${s1.hunger}`)
  const s2 = tickLife(s1, t0 + 8 * 3600000)   // 再 6 小时
  check('困倦不超过 10', s2.sleepiness <= 10)
  // 越过 6 才进入加速区：拿一份已经 6 的 state 往前 2 小时，比从 2 出发升得快
  const hot = { ...s0, sleepiness: 6 }
  const hot2 = tickLife(hot, t0 + 2 * 3600000)
  check('≥6 之后涨得更快（1.1/h vs 0.6/h）', hot2.sleepiness - hot.sleepiness > s1.sleepiness - s0.sleepiness)
}

console.log('')
console.log('=== 2. 睡觉是回血，醒来记 wokeAt ===')
{
  const t0 = new Date('2026-12-18T23:30:00+08:00').getTime()
  let s = tickLife(createLifeState(t0), t0)
  s = goSleep(s, t0)
  check('goSleep 后 asleep=true', s.asleep === true)
  check('goSleep 后 sleepSince=now', s.sleepSince === t0)
  const after4 = tickLife(s, t0 + 4 * 3600000)
  check('睡 4 小时困倦下降', after4.sleepiness < s.sleepiness, `${s.sleepiness} → ${after4.sleepiness}`)
  const after8 = tickLife(s, t0 + 8 * 3600000)
  check('睡 8 小时困倦降到 1', Math.abs(after8.sleepiness - 1) < 0.01, String(after8.sleepiness))
  const w = wakeUp(after8, t0 + 8 * 3600000)
  check('wakeUp 后 asleep=false', w.asleep === false)
  check('wakeUp 后 wokeAt 记下了', w.wokeAt === t0 + 8 * 3600000)
}

console.log('')
console.log('=== 3. renderLife：人物卡里的「当前状态」 ===')
{
  const t0 = new Date('2026-12-18T22:00:00+08:00').getTime()
  const s = { ...createLifeState(t0), sleepiness: 7, asleep: true, sleepSince: t0 - 90 * 60000, hunger: 8 }
  const text = renderLife(s, t0)
  check('含「困倦 7/10」', text.includes('困倦 7/10'), text)
  check('含「正在睡」', text.includes('正在睡'), text)
  check('含时间 22:00', text.includes('22:00'), text)
  check('含「很饿」', text.includes('很饿'), text)
  check('含「已睡 1 小时 30 分」', text.includes('已睡 1 小时 30 分'), text)
  const awake = renderLife({ ...createLifeState(t0), sleepiness: 2 }, t0)
  check('清醒时写「醒着」', awake.includes('醒着'), awake)
  check('不饿时不写「很饿」', !awake.includes('很饿'), awake)
}

console.log('')
console.log('=== 4. 到点该睡了 ===')
{
  const late = new Date('2026-12-18T23:30:00+08:00').getTime()
  const early = new Date('2026-12-18T10:00:00+08:00').getTime()
  check('23:30 已过睡觉点（默认 23:00）', isPastBedtime(late, DEFAULT_BED_MINUTES) === true)
  check('10:00 没到睡觉点', isPastBedtime(early, DEFAULT_BED_MINUTES) === false)
}

console.log('')
console.log('=== 5. sleepReport：起晚了/起早了 ===')
{
  const sleepAt = new Date('2026-12-18T23:00:00+08:00').getTime()
  const wakeLate = new Date('2026-12-19T10:00:00+08:00').getTime()   // 默认 7:00 起，10 点 = 晚 3h
  const rep = sleepReport(sleepAt, wakeLate)
  check('10 点起 → late 3h', rep && rep.kind === 'late' && Math.abs(rep.hours - 3) < 0.01, JSON.stringify(rep))
  const wakeEarly = new Date('2026-12-19T05:00:00+08:00').getTime()
  const rep2 = sleepReport(sleepAt, wakeEarly)
  check('5 点起 → early 2h', rep2 && rep2.kind === 'early' && Math.abs(rep2.hours - 2) < 0.01, JSON.stringify(rep2))
  const wakeOnTime = new Date('2026-12-19T07:00:00+08:00').getTime()
  check('按点起（7:00）→ null', sleepReport(sleepAt, wakeOnTime) === null)
}

console.log('')
console.log('=== 6. 不 mutate 旧 state（每次返回新对象）===')
{
  const t0 = Date.now()
  const s = createLifeState(t0)
  const before = JSON.stringify(s)
  const next = tickLife(s, t0 + 3600000)
  check('tickLife 不改原对象', JSON.stringify(s) === before)
  check('tickLife 返回新对象', next !== s)
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
