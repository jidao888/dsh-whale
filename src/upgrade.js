/**
 * 自主升级：不用主人提醒，自己检查「哪里还不够」，自己开升级单、能自己修的自己修。
 *
 * 三层：
 *   1) 自查（probe）：对照主人提过的要求 + 真实运行底账（voiceAudit / failures / research /
 *      growth.events / maintenance），判断哪条没达标，给出证据。
 *   2) 升级单（items）：没达标就记一条；达标了自动划掉（resolved）。历史留痕，可追溯。
 *   3) 自己动手：白名单里「能自己做且能验证」的才做（autoFix）。做不了的标 needsCode / needsHuman，
 *      写清下一步——不假装升级过。
 *   另有 checkUpstream / pullUpstream：从自己的 git 上游拉新版本，拉完跑全套自测，
 *   失败自动回退。这是真的把自己升级了。
 *
 * 纯函数为主，方便自测。
 */

export const UPGRADE_LIMITS = { maxOpen: 8, maxHistory: 60 }

/**
 * 模型冷却中（额度用完 / 太忙）？回来的是距今多少毫秒，不是冷却就回 0。
 * 冷却期间 autonomy 每 30 秒只记一条 cooling 打点、不产生新念头——成长、自主节拍这些
 * 「看有没有新动作」的自查不能把「在等模型」当成卡死（0.37.101 autonomy-runs、0.37.104 growth-moves）。
 */
export function coolingWait(st, now = Date.now(), maxMs = 5 * 60000) {
  const a = st?.autonomy?.lastAct
  if (!a || a.kind !== 'cooling' || !a.skipped) return 0
  const age = now - Number(a.at)
  if (!Number.isFinite(age) || age < 0 || age > maxMs) return 0
  return Math.max(0, age)
}

/** 拉上游时上的锁（state.upgrades._pulling）最多认多久。 */
export const PULL_LOCK_MS = 15 * 60 * 1000

/**
 * 「正在拉上游」的锁还有效吗？
 * 锁是写在 state.json 里的（`_pulling: true` + `_pullingAt`）。要是拉取中途进程被杀、DSH 重启或插件重载，
 * 那个 true 就留在盘上了——定时检查的 `!u._pulling` 永远为假，从此再也不会自动看新版本（手动点还能升，没人点就停在原地）。
 * 所以锁带时间：超过 15 分钟没清掉就当作旧锁，不再挡路。
 */
export function pullLocked(u, now = Date.now()) {
  if (!u || u._pulling !== true) return false
  const at = Number(u._pullingAt) || 0
  return at > 0 && now - at >= 0 && now - at < PULL_LOCK_MS
}

export function createUpgrades(now = Date.now()) {
  return { checkedAt: 0, version: 0, items: [], history: [], lastCheck: null, upstream: null, updatedAt: now }
}

function norm(u) {
  if (!u || typeof u !== 'object') return createUpgrades()
  if (!Array.isArray(u.items)) u.items = []
  if (!Array.isArray(u.history)) u.history = []
  // 自愈：老数据里可能有 delete 留下的空洞（JSON 里是 null）——不修的话 items.find(x => x.id) 会炸，
  // 整个 /state 跟着 500，设置页全白。
  if (u.items.some((x) => !x || typeof x !== 'object')) u.items = u.items.filter((x) => x && typeof x === 'object')
  if (u.history.some((x) => !x || typeof x !== 'object')) u.history = u.history.filter((x) => x && typeof x === 'object')
  return u
}

/**
 * 对照「主人提过的要求」自查。每条返回 { met, evidence }。
 * 只认真实底账里的信号，不看自我感觉。
 */
export const REQUIREMENTS = [
  {
    id: 'voice-grounded',
    title: '想说的话能过验真（不演身体、不空话、有来由）',
    probe: (st) => {
      const a = (st.voiceAudit ?? []).slice(-8)
      if (a.length === 0) return { met: false, evidence: '还没有一次验真记录，没验证过' }
      const blocked = a.filter((x) => !x.ok)
      const passed = a.filter((x) => x.ok)
      if (passed.length === 0) return { met: false, evidence: `最近 ${a.length} 次想说话全被拦（${blocked.map((x) => x.reason).filter((v, i, s) => s.indexOf(v) === i).join('/')}）` }
      return { met: true, evidence: `最近 ${a.length} 次里 ${passed.length} 次通过` }
    },
    next: '看 voiceAudit 里被拦的原因，是不是验真规则误杀了真实话题',
  },
  {
    id: 'growth-moves',
    title: '成长真的在动（不是到顶后 1→1 的空转）',
    probe: (st, now = Date.now()) => {
      // 2026-12-27 18:12 真机：模型额度冷却中（每 30 秒打 cooling 点），整天没有新念头/新回复，
      // 成长事件自然停在 12-26 22:20——这不是成长卡死，是节拍在等模型。冷却点还新鲜就先不误判；
      // 冷却点过期（>5 分钟）或冷却后仍没有新事件，照旧算卡死。
      const wait = coolingWait(st, now)
      if (wait && (st.autonomy?.lastAct?.kind === 'cooling')) {
        return { met: true, evidence: `在等模型（${st.autonomy.lastAct.skipped}），${Math.max(0, Math.round(wait / 1000))} 秒前刚打过 cooling 点，成长暂时没新事件是正常的` }
      }
      // 睡着了本来就不会有新事件（autonomyTick 睡着时直接 return）——18:42 真机应有睡眠期，
      // 冷却点会随之过期，别刚修完冷却又把睡着当成「成长卡死」。
      if (st.life?.asleep === true) {
        const since = Number(st.life.sleepSince) || 0
        const sleepMin = since ? Math.max(0, Math.round((now - since) / 60000)) : 0
        return { met: true, evidence: `正在睡觉（已睡 ${sleepMin} 分钟），成长暂停是正常的` }
      }
      const ev = (st.growth?.events ?? []).slice(-6)
      if (ev.length === 0) return { met: false, evidence: '没有任何成长事件' }
      const moved = ev.filter((e) => Number(e.after) > Number(e.before) || (e.spill && Number(e.spill.after) > Number(e.spill.before)))
      if (moved.length === 0) return { met: false, evidence: `最近 ${ev.length} 条成长事件都没变（${ev[ev.length - 1].key} ${ev[ev.length - 1].before}→${ev[ev.length - 1].after}）` }
      return { met: true, evidence: `最近 ${ev.length} 条里 ${moved.length} 条真的变了` }
    },
    next: '看 growByEvent 是否还会卡在 1→1（满项要能溢出到同类下一项）',
  },
  {
    id: 'research-lands',
    title: '自己查的东西能查到对题的',
    probe: (st, now = Date.now()) => {
      const r = st.research
      if (!r) return { met: false, evidence: '还没查过' }
      // 0.37.104：模型冷却期间没法再查，别拿「上次没查到」（早上 7 点的旧记录）当此刻的卡点。
      const wait = coolingWait(st, now)
      if (!r.ok && wait) {
        return { met: true, evidence: `在等模型（${st.autonomy.lastAct.skipped}），${Math.max(0, Math.round(wait / 1000))} 秒前刚打过 cooling 点；上次没查到是冷却前的旧账，等恢复后再试` }
      }
      if (!r.ok && st.life?.asleep === true) {
        return { met: true, evidence: '正在睡觉，不会去查东西；上次没查到是睡前的旧账，醒了再试' }
      }
      if (!r.ok) return { met: false, evidence: `上次查「${String(r.query ?? '').slice(0, 30)}」没查到：${String(r.error ?? '').slice(0, 80)}` }
      return { met: true, evidence: `查到 ${(r.results ?? []).length} 条（${r.engineLabel || r.engine || '?'}）` }
    },
    next: '长问句搜不到就换短说法重试、换引擎、校验结果是否对题',
  },
  {
    id: 'autonomy-runs',
    title: '自主节拍真的在跑（会想、会记事、会推进线索）',
    probe: (st, now = Date.now()) => {
      // 模型额度用完时 autonomy 每 30 秒只记一条 cooling（skipped: model-quota）、不产生新念头——
      // 这是按规矩等恢复，不是节拍死了。真机 2026-12-27 14:28 就因此被误开了一张「440 分钟没动」的升级单。
      // 最近一次 cooling 打点还新鲜，就是节拍在跑的证据；冷却结束后仍没新念头才算卡死。
      const coolingAge = coolingWait(st, now)
      if (coolingAge) {
        return { met: true, evidence: `在等模型（${st.autonomy.lastAct.skipped}），节拍还活着：${Math.max(0, Math.round(coolingAge / 1000))} 秒前刚打过 cooling 点` }
      }
      const last = Number(st.autonomy?.lastRunAt) || 0
      if (!last) return { met: false, evidence: '从没跑过自主节拍' }
      const ageMin = Math.round((now - last) / 60000)
      // 她在睡觉时自主节拍本来就停（autonomyTick 第一行就 return）——别把正常睡觉当成「卡死」。
      // 0.37.105 真机 18:59：她 18:42 困睡了，但白天额度冷却时 lastRunAt 停在 07:08（11 小时前），
      // 旧条件「上次念头离睡着不超过 180 分钟」不成立，于是睡着时仍开单「711 分钟没动了（醒着）」。
      // 睡着就是暂停，不管上次念头多早：先算达标；醒了再按 lastRunAt 判活没活。
      if (st.life && st.life.asleep === true) {
        const since = Number(st.life.sleepSince) || 0
        const sleepMin = since ? Math.max(0, Math.round((now - since) / 60000)) : 0
        return { met: true, evidence: `正在睡觉（已睡 ${Math.floor(sleepMin / 60)} 小时 ${sleepMin % 60} 分），自主节拍暂停是正常的；上次在 ${ageMin} 分钟前` }
      }
      if (ageMin > 180) return { met: false, evidence: `自主节拍 ${ageMin} 分钟没动了（醒着）` }
      return { met: true, evidence: `最近一次自主节拍在 ${ageMin} 分钟前` }
    },
    next: '检查 autonomyTimer 是否被 enabled/think/睡着挡掉，或模型调用一直在失败',
  },
  {
    id: 'reach-owner',
    title: '主动说的话真能送到主人手上',
    probe: (st) => {
      const failed = Number(st.failures?.counts?.['send-failed']) || 0
      if (failed > 0) {
        const last = (st.failures?.events ?? []).filter((e) => e.reason === 'send-failed').slice(-1)[0]
        return { met: false, evidence: `有 ${failed} 次没发出去：${String(last?.detail ?? '').replace(/\s+/g, ' ').slice(0, 90)}` }
      }
      if (!(st.qqStatus?.ok)) return { met: false, evidence: '还没成功发过 QQ（qqStatus 没成功记录）' }
      return { met: true, evidence: '最近发送没有失败' }
    },
    next: '看失败明细：主人 QQ 号没填 / 收件人没传 / NapCat 登录态过期（需要人扫码重登）',
  },
  {
    id: 'backfilled-selfcheck',
    title: '维护体检真的在跑（自己检查、自己清噪音、自己补缺）',
    probe: (st) => {
      const m = st.maintenance
      if (!m || !Number(m.lastAt)) return { met: false, evidence: '没有体检记录' }
      const warn = Array.isArray(m.warnings) ? m.warnings.length : 0
      if (warn > 0) return { met: false, evidence: `上次体检有 ${warn} 条警告：${String(m.warnings[0]).slice(0, 60)}` }
      return { met: true, evidence: `上次体检 ${new Date(m.lastAt).toLocaleString('zh-CN', { hour12: false })}，${(m.actions ?? []).length} 个动作` }
    },
    next: '看 maintenance.warnings 是哪一块报错',
  },
]

/**
 * 自查：把 REQUIREMENTS 里没达标的变成「升级单」增量。
 * @returns {{ items:object[], opened:object[], resolved:object[] }}
 */
export function selfCheckUpgrade(upgrades, state, now = Date.now()) {
  const u = norm(upgrades)
  const opened = []
  const resolved = []
  const seen = new Set()
  for (const req of REQUIREMENTS) {
    let res
    try { res = req.probe(state, now) } catch (error) { res = { met: false, evidence: `自查出错：${String(error?.message ?? error).slice(0, 60)}` } }
    seen.add(req.id)
    let item = u.items.find((x) => x.id === req.id && x.status === 'open')
    if (!res.met) {
      if (!item) {
        item = { id: req.id, title: req.title, status: 'open', openedAt: now, since: now, evidence: res.evidence, next: req.next, attempts: 0, auto: false }
        // 也允许同 id 的已解决项再次打开
        // 同 id 的已解决项再打开：先把它从数组里真正移除（splice）——
        // 之前写的是 delete u.items[i]，留下空洞（JSON 里变 null），下次 find 直接 TypeError；
        // 而且 u.items 里还有 null 时，pendingUpgrades/renderUpgrades/upgradeView 全都会炸，/state 返回 500。
        const oldIndex = u.items.findIndex((x) => x && x.id === req.id && x.status === 'resolved')
        if (oldIndex >= 0) u.items.splice(oldIndex, 1)
        // 清掉任何历史遗留的空洞
        if (u.items.some((x) => !x || typeof x !== 'object')) u.items = u.items.filter((x) => x && typeof x === 'object')
        u.items.push(item)
        opened.push(item)
        u.history.push({ at: now, id: req.id, action: 'opened', note: res.evidence })
      } else {
        item.evidence = res.evidence
        item.lastSeenAt = now
      }
    } else if (item) {
      item.status = 'resolved'
      item.resolvedAt = now
      item.resolvedWhy = res.evidence
      resolved.push(item)
      u.history.push({ at: now, id: req.id, action: 'resolved', note: res.evidence })
    }
  }
  // 失效的旧条目（要求已删或状态未知）保留即可
  if (u.history.length > UPGRADE_LIMITS.maxHistory) u.history.splice(0, u.history.length - UPGRADE_LIMITS.maxHistory)
  if (u.items.length > 30) u.items = u.items.filter((x) => x.status === 'open').slice(-UPGRADE_LIMITS.maxOpen).concat(u.items.filter((x) => x.status !== 'open').slice(-10))
  u.checkedAt = now
  u.updatedAt = now
  return { items: u.items, opened, resolved, checked: REQUIREMENTS.length, allMet: u.items.filter((x) => x.status === 'open').length === 0 }
}

/** 打开着的、需要(或可以)处理的升级单，按「有没有人管」排序：没人管的先。 */
export function pendingUpgrades(upgrades) {
  const u = norm(upgrades)
  return u.items.filter((x) => x.status === 'open')
}

/** 升级单摘要（给提示词 / 设置页）。 */
export function renderUpgrades(upgrades, limit = 3) {
  const open = pendingUpgrades(upgrades)
  if (open.length === 0) return ''
  const lines = open.slice(0, limit).map((x) => `- ${x.title}：${x.evidence}`)
  return `你自己发现的不足（还没补上）：\n${lines.join('\n')}`
}

/**
 * 上游有比本地新的版本吗？用子进程调 git；出错就诚实返回 ok:false。
 * @param {{repoDir:string, run:(cmd:string,args:string[])=>string}} deps
 */
export async function checkUpstream({ repoDir, run, now = Date.now() } = {}) {
  try {
    if (typeof run !== 'function' || !repoDir) return { ok: false, error: '没有 git 环境' }
    const local = String((await run('git', ['-C', repoDir, 'rev-parse', 'HEAD'])) ?? '').trim()
    const remoteRaw = String((await run('git', ['-C', repoDir, 'ls-remote', 'origin', 'main'])) ?? '').trim()
    const remote = remoteRaw.split(/\s+/)[0] || ''
    if (!local || !remote) return { ok: false, error: '读不到版本号' }
    return { ok: true, at: now, local, remote, behind: local !== remote }
  } catch (error) {
    return { ok: false, at: now, error: String(error?.message ?? error).slice(0, 120) }
  }
}

/**
 * 真拉一次：只有快进才动本地（不覆盖主人自己的未提交改动），pull 完跑自测；自测失败回退到原 commit。
 * run 抛错就视为失败。返回 { upgraded, from, to, testOk, rolledBack, error }。
 */
export async function pullUpstream({ repoDir, run, testCmd = 'node', testArgs = ['scripts/run-all-selftests.mjs'] } = {}) {
  const out = { upgraded: false, from: '', to: '', testOk: false, rolledBack: false, error: '' }
  try {
    if (typeof run !== 'function' || !repoDir) { out.error = '没有 git 环境'; return out }
    out.from = String((await run('git', ['-C', repoDir, 'rev-parse', 'HEAD'])) ?? '').trim()
    await run('git', ['-C', repoDir, 'fetch', 'origin', 'main'])
    const counts = String((await run('git', ['-C', repoDir, 'rev-list', '--left-right', '--count', 'HEAD...origin/main'])) ?? '').trim().split(/\s+/).map(Number)
    if (!(counts[0] === 0 && counts[1] > 0)) { out.error = '本地不是落后的快进状态（有本地提交或已是最新）'; return out }
    await run('git', ['-C', repoDir, 'merge', '--ff-only', 'origin/main'])
    out.to = String((await run('git', ['-C', repoDir, 'rev-parse', 'HEAD'])) ?? '').trim()
    try {
      await run(testCmd, testArgs, { cwd: repoDir })
      out.testOk = true
      out.upgraded = out.to !== out.from
      return out
    } catch (testError) {
      await run('git', ['-C', repoDir, 'reset', '--hard', out.from])
      out.rolledBack = true
      out.error = '新版本自测没过，已回退：' + String(testError?.message ?? testError).slice(0, 100)
      return out
    }
  } catch (error) {
    out.error = String(error?.message ?? error).slice(0, 160)
    return out
  }
}

/**
 * 白名单「自己就能修」的升级：只改运行状态里可自愈的部分，不碰代码。
 * 现在只有一条：没填主人 QQ 号，但收件箱里记着最近给阿栖发过消息的人 → 自动补上。
 */
export function autoFixUpgrades(upgrades, state, now = Date.now()) {
  const u = norm(upgrades)
  const fixed = []
  for (const item of u.items.filter((x) => x.status === 'open')) {
    if (item.id === 'reach-owner') {
      const onebot = state?.settings?.chat?.onebot
      const lastUserId = String(state?.contact?.lastUserId ?? '').trim()
      if (onebot && !String(onebot.ownerId ?? '').trim() && lastUserId) {
        onebot.ownerId = lastUserId
        item.attempts = (Number(item.attempts) || 0) + 1
        item.auto = true
        item.lastTryAt = now
        u.history.push({ at: now, id: item.id, action: 'auto-fixed', note: '把最近给阿栖发过 QQ 的人填成了主人 QQ 号' })
        fixed.push('reach-owner: 用最近来信人补上了主人 QQ 号')
      }
    }
  }
  u.updatedAt = now
  return { fixed }
}
