/**
 * 18 层记忆架构落地自测：碰一碰 / 含羞草 / 星云地图 / 梦境 / 洛希记录。
 */
import { readFileSync } from 'node:fs'
import { similarity, dedupeHits, rummage, renderRummage } from '../src/rummage.js'
import { ATLAS_LEVELS, themes, atlasOf, renderAtlas, dream, renderDream, createMimosa, plantSeed, touchSeeds, renderMimosa, pickSeed, mimosaSummary } from '../src/mindgarden.js'
import { moonlamp, renderMoonlamp, moonlampSummary } from '../src/moonlamp.js'
import { createLoci, recordLoci, advanceLoci, activeLoci, renderLoci, lociSummary } from '../src/loci.js'

let pass = 0, fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

const DAY = 86400000
const NOW = new Date('2026-12-20T09:00:00+08:00').getTime()
const mk = (x, t, extra = {}) => ({ x, t, r: 'user', ...extra })

console.log('=== 1. 碰一碰：去重 + 最多 3 条备选 ===')
{
  const hits = [
    mk('我最喜欢吃红烧肉', NOW - DAY, { id: 1 }),
    mk('我最喜欢吃红烧肉！', NOW - 2 * DAY, { id: 2 }),
    mk('昨天去公园散步了', NOW - 3 * DAY, { id: 3 }),
    mk('项目要交的文档还没写完', NOW - 4 * DAY, { id: 4 }),
    mk('今天天气有点冷', NOW - 5 * DAY, { id: 5 }),
  ]
  check('相似文本相似度高', similarity('我最喜欢吃红烧肉', '我最喜欢吃红烧肉！') > 0.7)
  check('不相似文本相似度低', similarity('我最喜欢吃红烧肉', '昨天去公园散步了') < 0.3)
  check('dedupeHits 去掉重复', dedupeHits(hits).length === 4)
  const r = rummage(hits, { limit: 3 })
  check('最多 3 条备选', r.candidates.length === 3, String(r.candidates.length))
  check('第一条标最贴近', r.candidates[0].why === '最贴近这次的话')
  check('备选列表里没有重复的红烧肉', r.candidates.filter((c) => c.text.includes('红烧肉')).length === 1)
  check('dropped 记录了去重数', r.dropped === 1, String(r.dropped))
  check('renderRummage 有一行', renderRummage(r).includes('碰一碰'))
  check('空命中无渲染', renderRummage(rummage([])) === '')
}

console.log('')
console.log('=== 2. 含羞草：种下 → 碰响 → 摘掉 ===')
{
  const m = createMimosa(NOW)
  const s = plantSeed(m, '也许可以做一个记忆星图', { now: NOW })
  check('种下成功', Boolean(s) && m.seeds.length === 1)
  check('太短不种', plantSeed(m, '嗯', { now: NOW }) === null)
  check('同样的不重复种', plantSeed(m, '也许可以做一个记忆星图', { now: NOW }) === null)
  const hit = touchSeeds(m, '我在想记忆星图怎么画', NOW + 1000)
  check('提到关键词就碰响', hit.length === 1 && hit[0].touched === 1)
  check('无关的话不碰响', touchSeeds(m, '今天吃什么', NOW + 2000).length === 0)
  check('renderMimosa 有「含羞草」', renderMimosa(m, { now: NOW + 3000 }).includes('含羞草'))
  check('mimosaSummary touched=1', mimosaSummary(m, NOW + 3000).touched === 1 && mimosaSummary(m, NOW + 3000).pending === 1)
  check('pickSeed 摘掉', pickSeed(m, s.id, NOW + 4000) === true && m.seeds[0].done === true)
  check('摘掉后不再渲染', renderMimosa(m, { now: NOW + 5000 }) === '')
  check('摘掉后 pending=0', mimosaSummary(m, NOW + 5000).pending === 0)
}

console.log('')
console.log('=== 3. 星云地图：多分辨率 mipmap ===')
{
  check('5 个分辨率层', ATLAS_LEVELS.length === 5)
  const chunks = [
    mk('今天聊了记忆星图的画法，记忆星图很有意思', NOW - 1000),
    mk('记忆星图要分层，分层才好看', NOW - 3000),
    mk('《钓鱼》今天钓了一条大鱼', NOW - 10 * DAY),
    mk('钓鱼真的快乐，钓鱼让我放松', NOW - 11 * DAY),
    mk('去年去了北京', NOW - 200 * DAY),
  ]
  const a = atlasOf(chunks, NOW)
  const lv = Object.fromEntries(a.levels.map((x) => [x.key, x]))
  check('今日 count=2', lv.day.count === 2, String(lv.day.count))
  check('一周内只有最近 2 条', lv.week.count === 2, String(lv.week.count))
  check('一年含去年那条 = 5', lv.year.count === 5, String(lv.year.count))
  check('今日主题词含记忆', lv.day.words.some((w) => w.includes('记忆')), JSON.stringify(lv.day.words))
  check('越远字越少（year.words ≤ day.words）', lv.year.words.length <= lv.day.words.length)
  check('renderAtlas 有「星云地图」', renderAtlas(a).includes('星云地图'))
  check('空数据渲染为空', renderAtlas(atlasOf([], NOW)) === '')
  check('themes 过滤停用词', themes([mk('什么什么什么', NOW), mk('什么什么什么', NOW)], 5).every((t) => t.word !== '什么'))
}

console.log('')
console.log('=== 4. 梦境：只读离线反思 ===')
{
  const chunks = [mk('我觉得记忆要分层才记得住', NOW - 2 * DAY), mk('我想起来昨天那个想法还没做', NOW - DAY), mk('我觉得记忆要分层才记得住', NOW - 3 * DAY), mk('无关的话', NOW - 400 * DAY)]
  const before = JSON.stringify(chunks)
  const d = dream(chunks, { now: NOW, days: 3 })
  check('read 只数最近 3 天', d.read === 3, String(d.read))
  check('有主题词', Array.isArray(d.themes) && d.themes.length > 0)
  check('有片段', d.fragments.length >= 2)
  check('renderDream 有「离线」', renderDream(d).includes('离线'))
  check('dream 是纯函数：chunks 没被改', JSON.stringify(chunks) === before)
  check('没有最近记忆就不做梦', dream([mk('旧的', NOW - 100 * DAY)], { now: NOW, days: 3 }).read === 0)
  check('renderDream 空读返回空', renderDream(dream([], { now: NOW })) === '')
}

console.log('')
console.log('=== 5. 洛希记录：记录→观察→试用→再验证→落地 ===')
{
  const l = createLoci(NOW)
  const item = recordLoci(l, { text: '变得更愿意主动分享', kind: 'trait', why: '用户说喜欢我说的', from: '表达 8%' }, NOW)
  check('记下一条', Boolean(item) && l.items.length === 1 && item.status === 'recorded')
  check('太短不记', recordLoci(l, { text: '嗯' }, NOW) === null)
  check('观察到', advanceLoci(l, item.id, 'observed', '她确实多说了两句', NOW + 1000)?.status === 'observed')
  check('试用', advanceLoci(l, item.id, 'testing', '试着不憋着', NOW + 2000)?.status === 'testing')
  check('再验证', advanceLoci(l, item.id, 'verified', '对上了', NOW + 3000)?.status === 'verified')
  check('落地', advanceLoci(l, item.id, 'landed', '成了习惯', NOW + 4000)?.status === 'landed')
  check('不能倒退', advanceLoci(l, item.id, 'recorded', '', NOW + 5000) === null)
  check('非法状态拒绝', advanceLoci(l, item.id, 'wat', '', NOW + 5000) === null)
  check('落地后不算 active', activeLoci(l).length === 0)
  check('可以放下去 rejected', (() => { const x = recordLoci(l, { text: '另一个尝试', kind: 'strategy' }, NOW + 6000); return advanceLoci(l, x.id, 'rejected', '不合适', NOW + 7000)?.status === 'rejected' })())
  check('renderLoci 有「洛希」', (() => { recordLoci(l, { text: '又试一件事', kind: 'insight' }, NOW + 8000); return renderLoci(l, NOW + 9000).includes('洛希') })())
  check('lociSummary 有 total', lociSummary(l).total === 3, JSON.stringify(lociSummary(l)))
}

console.log('')
console.log('=== 5b. 月亮灯：汇总未落地的事 ===')
{
  const lamp = moonlamp({
    concerns: { items: [{ text: '面试还没准备', done: false }, { text: '已经做完了', done: true }] },
    projects: { items: [{ title: '研究记忆分层', status: 'active', reviewAt: NOW - 1000 }, { title: '不活跃', status: 'paused', reviewAt: NOW - 1000 }] },
    mimosa: { seeds: [{ text: '想做一个星图', done: false }, { text: '做完了', done: true }] },
    contact: { expressions: [{ text: '想告诉你一件事', said: false }] },
    now: NOW,
  })
  check('汇总出牵挂', lamp.items.some((x) => x.kind === 'concern'))
  check('只收未完成的牵挂', !lamp.items.some((x) => x.text === '已经做完了'))
  check('到点回看的项目被收进来', lamp.items.some((x) => x.kind === 'review'))
  check('暂停的项目不算', !lamp.items.some((x) => x.text.includes('不活跃')))
  check('含羞草种子', lamp.items.some((x) => x.kind === 'seed'))
  check('没说出口的话', lamp.items.some((x) => x.kind === 'expression'))
  check('renderMoonlamp 说月亮灯', renderMoonlamp(lamp).includes('月亮灯'))
  check('总数 total', lamp.total === 4, String(lamp.total))
  check('空 → 不渲染', renderMoonlamp(moonlamp({ now: NOW })) === '')
  check('summary 有 at', moonlampSummary(lamp).at === NOW)
}

console.log('')
console.log('=== 6. index.js 接线 ===')
{
  const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  check('import rummage/mindgarden/loci', (src.includes("from './src/rummage.js'") || src.includes("loadSrc('rummage.js')")) && (src.includes("from './src/mindgarden.js'") || src.includes("loadSrc('mindgarden.js')")) && (src.includes("from './src/loci.js'") || src.includes("loadSrc('loci.js')")))
  check('whale_garden 工具已注册', src.includes("name: 'whale_garden'"))
  check('提示词 whale/garden', /name: 'whale\/garden'/.test(src))
  check('用户消息里碰含羞草 touchSeeds', /touchSeeds\(stateStore\.value\.mimosa, text/.test(src))
  check('默认设置 eighteen', /eighteen: \{ enabled: true, rummage: true, dream: true, atlas: true \}/.test(src))
  check('/state 返回 eighteen', /eighteen: \{/.test(src) && /mimosa: mimosaSummary\(/.test(src))
  check('维护节拍里做只读的梦', /stateStore\.value\.dreamLast = dream\(memory\.chunks/.test(src))
  check('碰一碰用 reinforceHits:false（不强化）', /reinforceHits: false/.test(src))
  // 0.37.124：工具绕过了开关——总开关关了还能种种子/做梦/看星云/记洛希；dream/atlas 子开关也一样。
  check('whale_garden 看十八层总开关', /const garden = s\.eighteen \?\? \{\}[\s\S]{0,200}?if \(garden\.enabled === false\) return \{ ok: false, error:/.test(src))
  check('whale_garden 的 dream 看 eighteen.dream', /if \(action === 'dream'\) \{\n\s*if \(garden\.dream === false\) return \{ ok: false, error:/.test(src))
  check('whale_garden 的 atlas 看 eighteen.atlas', /if \(action === 'atlas'\) \{\n\s*if \(garden\.atlas === false\) return \{ ok: false, error:/.test(src))
  check('whale_garden 先过总开关再建 mimosa/loci', /if \(garden\.enabled === false\) return[\s\S]{0,160}?const mimosa = stateStore\.value\.mimosa/.test(src))
}

console.log('')
if (fail > 0) { console.log(`失败 ${fail} 项：`); for (const f of failures) console.log('  - ' + f); process.exit(1) }
console.log(`通过 ${pass}，失败 0`)
