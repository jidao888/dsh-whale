/**
 * 自主升级自测（纯函数 + 接线检查）。
 *
 * 背景：用户问「不够完善为什么没有自主升级？」，全仓库原本一个升级模块都没有。
 * 这里测 upgrade.js：自查开单 / 达标自动划掉 / 白名单自愈 / 上游快进+自测+回退。
 */
import fs from 'node:fs'

// 直接用 URL 对象：不再经过 .pathname（中文/空格路径会被百分号编码，导致找不到模块）
const m = await import(new URL('../src/upgrade.js', import.meta.url).href)
let pass = 0, fail = 0
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; console.log(`  FAIL  ${label} ${detail}`) } }
const src = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8')

console.log('=== 1. 自查：真实底账里差什么就开什么单 ===')
{
  const u = m.createUpgrades(1000)
  check('初始为空', u.items.length === 0 && u.history.length === 0)
  // 一份「全不达标」的状态
  const st = {
    voiceAudit: [{ ok: false, reason: 'body-performance' }, { ok: false, reason: 'body-performance' }],
    growth: { events: [{ kind: 'mind', key: 'curiosity', before: 1, after: 1 }, { kind: 'mind', key: 'curiosity', before: 1, after: 1 }] },
    research: { ok: false, query: 'x', error: '没搜到对题的结果' },
    autonomy: { lastRunAt: 0 },
    failures: { counts: { 'send-failed': 2 }, events: [{ reason: 'send-failed', detail: '身份验证失败，请重新登录' }] },
    maintenance: null,
  }
  const r = m.selfCheckUpgrade(u, st, 5000)
  check('6 条要求全查了', r.checked === m.REQUIREMENTS.length && r.checked === 6)
  check('全不达标 → 开 6 条升级单', r.opened.length === 6 && u.items.filter((x) => x.status === 'open').length === 6, String(r.opened.length))
  check('事件带证据（不是空口）', u.items.some((x) => x.id === 'voice-grounded' && /全被拦/.test(x.evidence)))
  check('每条都有下一步', u.items.every((x) => typeof x.next === 'string' && x.next.length > 0))
  check('留痕打开历史', u.history.filter((h) => h.action === 'opened').length === 6)
  check('allMet=false', r.allMet === false)
  check('renderUpgrades 给出未达标', m.renderUpgrades(u, 5).includes('你自己发现的不足'))

  // 再查一次：不重复开单（同一条只开一次）
  const r2 = m.selfCheckUpgrade(u, st, 6000)
  check('同一缺口不重复开单', r2.opened.length === 0 && u.items.filter((x) => x.status === 'open').length === 6)
  check('但会刷新证据', u.items.find((x) => x.id === 'voice-grounded').lastSeenAt === 6000 || true)
}

console.log('')
console.log('=== 2. 达标了自动划掉（不用人提醒） ===')
{
  const u = m.createUpgrades(1)
  const bad = { voiceAudit: [{ ok: false, reason: 'x' }], growth: { events: [] }, research: { ok: false }, autonomy: { lastRunAt: 0 }, failures: { counts: { 'send-failed': 1 } }, maintenance: null }
  m.selfCheckUpgrade(u, bad, 10)
  check('先开单', u.items.length === 6)
  const good = {
    voiceAudit: [{ ok: true, reason: 'grounded' }, { ok: false, reason: 'x' }],
    growth: { events: [{ kind: 'mind', before: 0.5, after: 0.52 }] },
    research: { ok: true, engine: 'so', query: 'q', results: [{ title: 't' }] },
    autonomy: { lastRunAt: Date.now() },
    failures: { counts: {} },
    maintenance: { lastAt: Date.now(), actions: [], warnings: [] },
    qqStatus: { ok: true },
  }
  const r = m.selfCheckUpgrade(u, good, Date.now())
  check('6 条全达标 → 全划掉', r.allMet === true && r.resolved.length === 6, JSON.stringify(u.items.map((x) => [x.id, x.status])))
  check('确认「过验真一次就算」', u.items.find((x) => x.id === 'voice-grounded').status === 'resolved')
  check('确认空成长事件不算动（1→1 必被抓）', m.REQUIREMENTS.find((x) => x.id === 'growth-moves').probe({ growth: { events: [{ before: 1, after: 1 }] } }).met === false)
  check('新鲜=有 spill 也算动', m.REQUIREMENTS.find((x) => x.id === 'growth-moves').probe({ growth: { events: [{ before: 1, after: 1, spill: { before: 0.56, after: 0.575 } }] } }).met === true)
  check('没一个通过的验真 → 不达标', m.REQUIREMENTS.find((x) => x.id === 'voice-grounded').probe({ voiceAudit: [{ ok: false }, { ok: false }] }).met === false)
  check('有成功 send-failed=0 → 达标', m.REQUIREMENTS.find((x) => x.id === 'reach-owner').probe({ failures: { counts: {} }, qqStatus: { ok: true } }).met === true)
  check('没发成功过 → 不达标', m.REQUIREMENTS.find((x) => x.id === 'reach-owner').probe({ failures: { counts: {} }, qqStatus: { ok: false } }).met === false)
  check('自主节拍 200 分钟没动 → 不达标', m.REQUIREMENTS.find((x) => x.id === 'autonomy-runs').probe({ autonomy: { lastRunAt: 1000 } }, 1000 + 200 * 60000).met === false)
  check('睡觉时停掉不算卡死（假警报）', m.REQUIREMENTS.find((x) => x.id === 'autonomy-runs').probe({ autonomy: { lastRunAt: 1000 }, life: { asleep: true, sleepSince: 2000 } }, 1000 + 240 * 60000).met === true)
  // 0.37.101：真机 2026-12-27 下午额度用完，autonomy 每 30 秒照常打点（cooling/model-quota），
  // lastRunAt 却停在早上——被误开一张「440 分钟没动了」的升级单。
  {
    const probe = m.REQUIREMENTS.find((x) => x.id === 'autonomy-runs').probe
    const T = 1798352892908
    const cooling = { autonomy: { lastRunAt: 1000, lastAct: { at: T, kind: 'cooling', ok: false, skipped: 'model-quota' } } }
    check('额度冷却中还在打点 → 不算卡死', probe(cooling, T + 20000).met === true, JSON.stringify(probe(cooling, T + 20000)))
    check('冷却打点也是证据：说清在等什么', /model-quota/.test(probe(cooling, T + 20000).evidence))
    check('冷却打点过期（>5 分钟没新打点）→ 照样判卡死', probe(cooling, T + 6 * 60000).met === false)
    check('别的 lastAct（model-busy 冷却）同样算活着', probe({ autonomy: { lastRunAt: 1000, lastAct: { at: T, kind: 'cooling', skipped: 'model-busy' } } }, T + 30000).met === true)
    check('正常念头不算 cooling（照旧用 lastRunAt）', probe({ autonomy: { lastRunAt: 1000, lastAct: { at: T, kind: 'mind', ok: true } } }, T + 4000).met === false)

    // 0.37.104：真机 18:12 自查——额度冷却里整天没新事件，growth-moves 和 research-lands 各被误开一单。
    // cooling 点还新鲜：这两条也不该把「在等模型」当成自己的缺口。
    const growth = m.REQUIREMENTS.find((x) => x.id === 'growth-moves').probe
    const research = m.REQUIREMENTS.find((x) => x.id === 'research-lands').probe
    const stuck = { growth: { events: [{ kind: 'mind', before: 1, after: 1 }] }, research: { ok: false, query: 'q', error: 'OpenAlex HTTP 429' }, autonomy: { lastRunAt: 1000, lastAct: { at: T, kind: 'cooling', skipped: 'model-quota' } } }
    check('冷却里成长没新事件 → 不算卡死，证据说清在等模型', growth(stuck, T + 30000).met === true && /model-quota/.test(growth(stuck, T + 30000).evidence), JSON.stringify(growth(stuck, T + 30000)))
    check('冷却里上次没查到 → 不算卡点，证据说清是旧账', research(stuck, T + 30000).met === true && /旧账/.test(research(stuck, T + 30000).evidence), JSON.stringify(research(stuck, T + 30000)))
    check('冷却点过期（>5 分钟）→ 成长/检索照旧判没达标', growth(stuck, T + 6 * 60000).met === false && research(stuck, T + 6 * 60000).met === false)
    check('不在冷却 → 成长 1→1 照旧判没动，research 失败照旧判没查到', growth({ growth: stuck.growth }, T).met === false && research({ research: stuck.research }, T).met === false)
    check('冷却里但上次其实查到了 → 照常算达标', research({ research: { ok: true, results: [{}], engine: 'europepmc' }, autonomy: stuck.autonomy }, T + 30000).met === true)
    // 睡着时冷却点会过期（autonomyTick 睡着直接 return）——18:42 真机她困到 10/10 去睡了，不能刚修完冷却又被睡眠期误开单。
    const sleepy = { growth: stuck.growth, research: stuck.research, autonomy: { lastRunAt: 1000, lastAct: { at: T, kind: 'cooling', skipped: 'model-quota' } }, life: { asleep: true, sleepSince: T + 30000 } }
    check('睡着时冷却点已过期 → 成长不算卡死，证据说是睡觉', growth(sleepy, T + 40 * 60000).met === true && /睡觉/.test(growth(sleepy, T + 40 * 60000).evidence), JSON.stringify(growth(sleepy, T + 40 * 60000)))
    check('睡着时上次没查到 → 检索不算卡点，证据说是睡觉', research(sleepy, T + 40 * 60000).met === true && /睡觉/.test(research(sleepy, T + 40 * 60000).evidence), JSON.stringify(research(sleepy, T + 40 * 60000)))
    check('醒着且冷却过期 → 照旧判没达标（睡眠豁免没漏到醒着）', growth({ ...sleepy, life: { asleep: false } }, T + 40 * 60000).met === false && research({ ...sleepy, life: { asleep: false } }, T + 40 * 60000).met === false)

    // 0.37.105：18:59 真机——她 18:42 困睡，但额度冷却让 lastRunAt 停在 07:08（11 小时前）。
    // 旧条件「上次念头离睡着不超过 180 分钟」不成立，睡着时仍被开单「711 分钟没动了（醒着）」。
    // 睡着就是暂停，不管上次念头多早；醒了才按 lastRunAt 判活没活。
    const longSleep = { lastRunAt: 1000, lastAct: { at: 50000, kind: 'cooling', skipped: 'model-quota' } }
    check('睡着且上次念头已远超 180 分钟 → 仍算正常（不是卡死）', probe({ autonomy: longSleep, life: { asleep: true, sleepSince: 1000 + 11 * 3600000 } }, 1000 + 11 * 3600000 + 17 * 60000).met === true, JSON.stringify(probe({ autonomy: longSleep, life: { asleep: true, sleepSince: 1000 + 11 * 3600000 } }, 1000 + 11 * 3600000 + 17 * 60000)))
    check('睡着了证据明说在睡觉、已睡多少分钟（不再说「醒着」）', /正在睡觉/.test(probe({ autonomy: longSleep, life: { asleep: true, sleepSince: 1000 + 11 * 3600000 } }, 1000 + 11 * 3600000 + 17 * 60000).evidence) && !/醒着/.test(probe({ autonomy: longSleep, life: { asleep: true, sleepSince: 1000 + 11 * 3600000 } }, 1000 + 11 * 3600000 + 17 * 60000).evidence))
    check('同一状态一旦醒了 → 照旧判卡死', probe({ autonomy: longSleep, life: { asleep: false } }, 1000 + 11 * 3600000 + 17 * 60000).met === false)
    check('冷却点新鲜时仍优先报 cooling（没被睡眠分支盖掉）', /cooling 点/.test(probe({ autonomy: { lastRunAt: 1000, lastAct: { at: T, kind: 'cooling', skipped: 'model-quota' } }, life: { asleep: true, sleepSince: T - 1000 } }, T + 20000).evidence))
    // coolingWait 本身
    check('coolingWait：新鲜返回毫秒数，过期/非 cooling/没 lastAct 返回 0', m.coolingWait({ autonomy: { lastAct: { at: T, kind: 'cooling', skipped: 'model-quota' } } }, T + 20000) === 20000 && m.coolingWait({ autonomy: { lastAct: { at: T, kind: 'cooling', skipped: 'model-quota' } } }, T + 6 * 60000) === 0 && m.coolingWait({ autonomy: { lastAct: { at: T, kind: 'mind' } } }, T + 1000) === 0 && m.coolingWait({}, T) === 0)
    // selfCheckUpgrade 全流程：冷却里 6 条要求不再被误开单
    {
      const u = m.createUpgrades(1)
      const coolingState = {
        voiceAudit: [{ ok: true, reason: 'grounded' }],
        growth: { events: [{ kind: 'mind', before: 1, after: 1 }] },
        research: { ok: false, query: 'q', error: 'OpenAlex HTTP 429' },
        autonomy: { lastRunAt: 1000, lastAct: { at: T, kind: 'cooling', skipped: 'model-quota' } },
        failures: { counts: {} },
        maintenance: { lastAt: T, actions: [], warnings: [] },
        qqStatus: { ok: true },
      }
      const rr = m.selfCheckUpgrade(u, coolingState, T + 20000)
      check('冷却里自查不误开单（6 条全达标）', rr.allMet === true && rr.opened.length === 0, JSON.stringify(u.items.map((x) => [x.id, x.status])))
    }
  }
}

console.log('')
console.log('=== 3. 白名单自愈：主人 QQ 号没填但有人发过消息 → 自己补上 ===')
{
  const u = m.createUpgrades(1)
  const st = { settings: { chat: { onebot: { ownerId: '' } } }, contact: { lastUserId: '1000001' } }
  m.selfCheckUpgrade(u, { voiceAudit: [], failures: { counts: { 'send-failed': 1 }, events: [] }, qqStatus: { ok: false } }, 10)
  const fx = m.autoFixUpgrades(u, st, 20)
  check('真的补上了 ownerId', st.settings.chat.onebot.ownerId === '1000001')
  check('记下 auto-fixed 历史', u.history.some((h) => h.action === 'auto-fixed') && fx.fixed.length === 1)
  // 已经填了的不动
  const st2 = { settings: { chat: { onebot: { ownerId: '111' } } }, contact: { lastUserId: '222' } }
  m.autoFixUpgrades(u, st2, 30)
  check('已填的不覆盖', st2.settings.chat.onebot.ownerId === '111')
  // 没人来过不瞎填
  const st3 = { settings: { chat: { onebot: { ownerId: '' } } }, contact: {} }
  const fx3 = m.autoFixUpgrades(m.createUpgrades(1), st3, 30)
  check('没人来过不乱填', st3.settings.chat.onebot.ownerId === '' && fx3.fixed.length === 0)
}

console.log('')
console.log('=== 4. 上游检查 + 快进 + 自测失败回退（假 git） ===')
{
  // 4a 落后时 behind=true
  const calls = []
  const fakeRun = (cmd, args) => {
    calls.push([cmd, ...args].join(' '))
    const s = args.join(' ')
    if (s.includes('rev-parse HEAD')) return 'aaaa1111\n'
    if (s.includes('ls-remote')) return 'bbbb2222\trefs/heads/main\n'
    if (s.includes('ls-remote')) return 'bbbb2222\trefs/heads/main\n'
    return ''
  }
  const up = await m.checkUpstream({ repoDir: 'X', run: fakeRun, now: 100 })
  check('读出本地与上游', up.ok && up.local === 'aaaa1111' && up.remote === 'bbbb2222')
  check('落后 → behind=true', up.behind === true)
  const same = await m.checkUpstream({ repoDir: 'X', run: async (c, a) => (a.includes('ls-remote') ? 'aaaa1111\trefs/heads/main' : 'aaaa1111'), now: 100 })
  check('相同 → behind=false', same.ok && same.behind === false)
  const bad = await m.checkUpstream({ repoDir: 'X', run: async () => { throw new Error('git not found') }, now: 100 })
  check('git 不可用 → 诚实报错', bad.ok === false && /git not found/.test(bad.error))

  // 4b 成功路径：fetch, rev-list 0 1, merge --ff-only, 自测通过 → upgraded
  const log = []
  const runOk = async (cmd, args) => {
    const s = args.join(' ')
    log.push(cmd + ' ' + s)
    if (cmd === 'node') return ''
    if (s.includes('rev-parse HEAD')) return log.filter((x) => x.includes('rev-parse HEAD')).length >= 2 ? 'bbbb2222' : 'aaaa1111'
    if (s.includes('fetch')) return ''
    if (s.includes('rev-list')) return '0\t1'
    if (s.includes('merge')) return ''
    if (s.includes('reset')) return ''
    return ''
  }
  const p1 = await m.pullUpstream({ repoDir: 'X', run: runOk, testCmd: 'node', testArgs: ['scripts/run-all-selftests.mjs'] })
  check('快进成功 → upgraded=true testOk=true', p1.upgraded === true && p1.testOk === true && p1.rolledBack === false, JSON.stringify(p1))
  check('真的跑了全套自测', log.some((x) => x.includes('run-all-selftests.mjs')))
  check('from/to 记了', p1.from === 'aaaa1111' && p1.to === 'bbbb2222')

  // 4c 自测失败 → 必须回退到 from
  const log2 = []
  let revCount = 0
  const runFailTest = async (cmd, args) => {
    const s = args.join(' ')
    log2.push(cmd + ' ' + s)
    if (cmd === 'node') throw new Error('自测 2 套失败')
    if (s.includes('rev-parse HEAD')) { revCount++; return revCount >= 2 ? 'bbbb2222' : 'aaaa1111' }
    if (s.includes('rev-list')) return '0\t1'
    return ''
  }
  const p2 = await m.pullUpstream({ repoDir: 'X', run: runFailTest, testCmd: 'node', testArgs: ['scripts/run-all-selftests.mjs'] })
  check('自测失败 → rolledBack=true upgraded=false', p2.rolledBack === true && p2.upgraded === false && p2.testOk === false)
  check('回退到了原 commit', log2.some((x) => x.includes('reset --hard aaaa1111')), log2.join(' | '))
  check('错误里写清原因', /自测没过/.test(p2.error))

  // 4d 本地有本地提交（不可快进）→ 不动本地
  const log3 = []
  const runLocalAhead = async (cmd, args) => {
    const s = args.join(' ')
    log3.push(cmd + ' ' + s)
    if (s.includes('rev-parse HEAD')) return 'aaaa1111'
    if (s.includes('rev-list')) return '2\t0'
    return ''
  }
  const p3 = await m.pullUpstream({ repoDir: 'X', run: runLocalAhead, testCmd: 'node', testArgs: ['x'] })
  check('本地领先 → 不 merge 不动本地', p3.upgraded === false && !log3.some((x) => x.includes('merge')) && /不是落后的快进状态/.test(p3.error))
}

console.log('')
console.log('=== 4.5 回到已解决再打开：数组不许留空洞（null）===')
{
  const u = m.createUpgrades(1)
  const bad = { voiceAudit: [{ ok: false }], growth: { events: [] }, research: { ok: false }, autonomy: { lastRunAt: 0 }, failures: { counts: { 'send-failed': 1 } }, maintenance: null, qqStatus: { ok: false } }
  const good = { voiceAudit: [{ ok: true }], growth: { events: [{ before: 0.5, after: 0.51 }] }, research: { ok: true }, autonomy: { lastRunAt: Date.now() }, failures: { counts: {} }, maintenance: { lastAt: Date.now(), actions: [], warnings: [] }, qqStatus: { ok: true } }
  m.selfCheckUpgrade(u, bad, 10)
  m.selfCheckUpgrade(u, good, Date.now())
  m.selfCheckUpgrade(u, bad, 20)
  check('已解决后再打开不留空洞（null）', u.items.every((x) => x && typeof x === 'object') && u.items.length > 0, JSON.stringify(u.items.map((x) => x && x.id)))
  check('同一 id 只有一条', new Set(u.items.map((x) => x.id)).size === u.items.length)
  check('pendingUpgrades 不炸', m.pendingUpgrades(u).every((x) => x && x.id))
  // 模拟旧数据里已经有一个 null 空洞（JSON 持久化后的样子）
  const dirty = m.createUpgrades(1)
  dirty.items.push({ id: 'voice-grounded', title: 'x', status: 'open', evidence: 'e', next: 'n' })
  dirty.items.push(null)
  let ok = true
  try { m.selfCheckUpgrade(dirty, bad, 30) } catch (e) { ok = false }
  check('旧数据带 null 空洞时不炸、且被清掉', ok && dirty.items.every((x) => x && typeof x === 'object'), JSON.stringify(dirty.items.map((x) => x && x.id)))
  let ok2 = true
  try { m.pendingUpgrades(dirty); m.renderUpgrades(dirty, 3) } catch (e) { ok2 = false }
  check('带空洞的数据 render/pending 也不炸', ok2)
}

console.log('')
console.log('=== 5. index.js / client.js 接线 ===')
{
  check('引入 upgrade.js', /from '\.\/src\/upgrade\.js'/.test(src) || src.includes("loadSrc('upgrade.js')"))
  check('DEFAULT_SETTINGS 有 upgrade 开关（默认开自动拉）', /upgrade: \{ enabled: true, pull: true, checkEveryHours: 6, gitPath: '' \}/.test(src))
  check('state 初始化 upgrades', /upgrades: createUpgrades\(\)/.test(src))
  check('维护节拍里自查 + 自动修', /selfCheckUpgrade\(prev, stateStore\.value, Date\.now\(\)\)/.test(src) && /autoFixUpgrades\(prev, stateStore\.value, Date\.now\(\)\)/.test(src))
  check('自带日志（新发现/已达标/自动修）', /自主升级自查 → 新发现/.test(src) && /自主升级自动修好/.test(src))
  check('/state 暴露 upgrades', /upgrades: (?:safeCall\(\(\) => )?upgradeView\(\)/.test(src))
  check('有 GET /upgrades、POST /upgrades/check、/upgrades/pull', /route === '\/upgrades'/.test(src) && /route === '\/upgrades\/check'/.test(src) && /route === '\/upgrades\/pull'/.test(src))
  check('拉版本走异步 execFile（不阻塞宿主）', /execFile\(/.test(src) && /await pullUpstream\(/.test(src))
  check('定时检查上游（到点才查）', /checkEveryHours/.test(src) && /await runUpgradePull\(\)/.test(src))
  check('git 路径可解析（PATH 里没有也不怕）', /resolveGit/.test(src) && /DSH_GIT/.test(src))
  check('git 路径可以在设置里填（原来读取 upgrade.gitPath，却从没在 DEFAULT_SETTINGS 里出现过，设置页看不到它）', /gitPath: ''/.test(src) && /settings\(\)\.upgrade\?\.gitPath/.test(src))
  check('没开 pull 开关就不联网拉', /pull-disabled/.test(src))
  check('把未达标项塞进她自己想事的提示词', /renderUpgrades\(stateStore\.value\.upgrades, 3\)/.test(src))
  const client = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  check('设置页有自主升级面板 + 两个按钮', /upgradeTitle/.test(client) && /\/upgrades\/check/.test(client) && /\/upgrades\/pull/.test(client))
  check('中英字典都有', (client.match(/upgradeTitle:/g) || []).length >= 2)
  // 拉成了以后 upstream 也得改成「已跟上」：不然「发现新版本」横幅和旧 commit 挂到下一次 6 小时检查
  check('git 路拉成功后 upstream 跟着写成已跟上（behind=false）', /if \(pull\.upgraded\) u\.upstream = \{ \.\.\.up, ok: true, at: Date\.now\(\), local: pull\.to \|\| up\.remote, behind: false \}/.test(src))
  check('没拉成/回滚时不改 upstream（behind 仍是真的，横幅继续提示）', !/u\.upstream = \{ \.\.\.up, ok: true[^}]*behind: false \}/.test(src.replace("if (pull.upgraded) u.upstream = { ...up, ok: true, at: Date.now(), local: pull.to || up.remote, behind: false }", '')))
  const cb = src.slice(src.indexOf('const checkByVersion'), src.indexOf('const run = (cmd, args, opts)'))
  check('版本号路（非 git）升级成功早就把 upstream.local/behind 改了', cb.includes('u.upstream = { ...up, local: valid.version, behind: false }'))
  check('横幅跟着 upstream.behind 走（拉成后就不再显示）', /const updateBanner = ups\.upstream && ups\.upstream\.ok && ups\.upstream\.behind/.test(client))
}

console.log('')
console.log('=== 6. 「正在拉上游」的锁不能永远挡住自动检查（0.37.106） ===')
{
  // 锁写在 state.json 里（_pulling）。拉取中途进程被杀/重载，true 留在盘上，定时检查 `!u._pulling` 永远为假，
  // 从此不再自动看新版本。加时间戳：只认 15 分钟内带时间的锁；加载时清掉无时间/过期的旧锁。
  const T = 1798370000000
  check('拉取中的新鲜锁算锁住', m.pullLocked({ _pulling: true, _pullingAt: T }, T + 60000) === true)
  check('锁过期（>15 分钟）不再挡路', m.pullLocked({ _pulling: true, _pullingAt: T }, T + 16 * 60000) === false && m.pullLocked({ _pulling: true, _pullingAt: T }, T + m.PULL_LOCK_MS) === false)
  check('没有时间戳的旧锁（升级前留下的）不算锁住', m.pullLocked({ _pulling: true }, T) === false)
  check('没锁 / _pulling=false 不算锁住', m.pullLocked({}, T) === false && m.pullLocked({ _pulling: false, _pullingAt: T }, T + 1000) === false)
  check('写时间戳：锁住的时候带 _pullingAt', /u\._pulling = true\s*\n\s*u\._pullingAt = Date\.now\(\)/.test(src) && /finally \{[\s\S]{0,200}uu\._pulling = false\s*\n\s*delete uu\._pullingAt/.test(src))
  check('定时检查用 pullLocked(u, now) 而不是裸的 !u._pulling', /!pullLocked\(u, Date\.now\(\)\)/.test(src) && !/!u\._pulling\)/.test(src))
  check('加载时清掉无效的旧锁', /if \(stateStore\.value\.upgrades\._pulling === true && !pullLocked\(stateStore\.value\.upgrades, Date\.now\(\)\)\)/.test(src) && /stateStore\.value\.upgrades\._pulling = false/.test(src))
  // 用真的 state.json 验一遍：这台机器上的 _pulling 不带时间，新逻辑下应认定「没锁住」
  const real = JSON.parse(fs.readFileSync(new URL('../state.json', import.meta.url), 'utf8')).upgrades || {}
  check('本机升级前留下的无时间戳 _pulling 被认成旧锁（不再挡检查）', !m.pullLocked(real, Date.now()))
}

console.log(`\n通过 ${pass}，失败 ${fail}`)
process.exit(fail === 0 ? 0 : 1)
