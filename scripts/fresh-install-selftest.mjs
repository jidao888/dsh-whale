/**
 * 新用户首次安装自测：没有任何数据文件、没有任何设置、没有 systemPrompt 记忆时，
 * 插件能不能自己起来、/state 能不能渲染、默认设置能不能用。
 *
 * 这一步查的是「只装插件就用」——不是从老用户已经跑了几天的数据目录里拷一份。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
let pass = 0, fail = 0
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; console.log(`  FAIL  ${label}  ${String(detail).slice(0, 300)}`) } }

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-fresh-'))
process.env.DSH_HOME = tmpHome

// 捕获 handler / 工具 / 提示词
let handler = null
const tools = []
const prompts = []
const disposers = []
const timers = []
const realSetInterval = globalThis.setInterval
const realSetTimeout = globalThis.setTimeout
globalThis.setInterval = (fn, ms) => { const t = realSetInterval(fn, Math.min(ms, 60)); t.unref?.(); timers.push(t); return t }
globalThis.setTimeout = (fn, ms) => { const t = realSetTimeout(fn, Math.min(ms, 5)); t.unref?.(); timers.push(t); return t }

const ctx = {
  logger: { info() {}, warn() {}, error() {}, debug() {} },
  effect(fn) { try { const d = fn(); if (typeof d === 'function') disposers.push(d) } catch (e) { console.log('effect 抛错：' + (e && e.message)) } },
  on() { return () => {} },
  tools: { register(spec) { tools.push(spec); return () => {} } },
  systemPrompt: { context(text) { prompts.push(text) } },
  sessionQuery: { async listSessions() { return [] }, async readSession() { return [] }, async listEvents() { return [] } },
  llm: { listProviders() { return [] }, async stream() { return '' } },
  get() { return undefined },
  agentDefaultModel: { currentSelection() { return { provider: 'x', model: 'y' } } },
  webServer: { register(spec) { handler = spec.handler; return () => {} } },
}

const mod = await import(pathToFileURL(path.join(ROOT, 'index.js')).href)
try {
  mod.apply(ctx, {})
  check('全新环境 apply() 不抛错并注册了 HTTP handler', typeof handler === 'function')
} catch (error) {
  check('全新环境 apply() 不抛错并注册了 HTTP handler', false, String(error && error.stack || error))
}

check('注册了 whale_* 工具', tools.length >= 10, `工具数 ${tools.length}`)
check('把「自己」注入 systemPrompt', prompts.length >= 1 || tools.some((t) => /systemPrompt|prompt/.test(String(t.name))), `prompts=${prompts.length}`)

const call = async (method, url, body) => {
  const listeners = {}
  const req = { method, url, headers: {}, on(ev, fn) { (listeners[ev] ||= []).push(fn); return req }, destroy() {} }
  const res = { status: 0, body: '', writableEnded: false }
  res.writeHead = (s) => { res.status = s }
  res.end = (chunk) => { res.writableEnded = true; res.body += chunk ? String(chunk) : '' }
  res.setHeader = () => {}
  const p = handler(req, res)
  queueMicrotask(() => {
    if (body !== undefined) { for (const f of listeners.data || []) f(Buffer.from(JSON.stringify(body))) }
    for (const f of listeners.end || []) f()
  })
  await Promise.race([p, new Promise((r) => setTimeout(r, 150))])
  let json = null
  try { json = JSON.parse(res.body) } catch {}
  return { status: res.status, json, raw: res.body }
}

console.log('')
console.log('=== 全新数据目录：只读接口 ===')
for (const r of ['/state', '/settings', '/emotion', '/health', '/mindtree', '/upgrades', '/memories', '/diag', '/about']) {
  try {
    const res = await call('GET', '/dsh-whale' + r)
    check(`GET ${r} 返回 200 且有 JSON`, res.status === 200 && res.json && typeof res.json === 'object', `status=${res.status} ${res.raw.slice(0, 100)}`)
  } catch (error) { check(`GET ${r}`, false, String(error)) }
}

try {
  const res = await call('GET', '/dsh-whale/state')
  const s = res.json || {}
  check('/state 非降级（全新状态自己组装成功）', s.ok === true && s.degraded !== true, s.error || '')
  check('/state 有 settings 与默认值', !!(s.settings && s.settings.shortvideo && typeof s.settings.shortvideo.makeEnabled === 'boolean' && s.settings.shortvideo.autoDownloadFfmpeg === true))
  check('/state 有 emotion/life/growth/autonomy', !!(s.emotion && s.life && s.growth && s.autonomy))
  check('/state 里 upgrades 不再是旧数据 cause 的 null 空洞', !s.autonomy?.agency?.upgrades || Array.isArray(s.autonomy.agency.upgrades.items || []))
} catch (error) { check('/state 全新状态', false, String(error)) }

console.log('')
console.log('=== 全新数据目录：写接口（本地、不联网）===')
try {
  const res = await call('POST', '/dsh-whale/settings', { shortvideo: { autoDownloadFfmpeg: false } })
  check('POST /settings 局部更新成功', res.status === 200 && res.json?.ok === true, res.raw.slice(0, 120))
  const st = await call('GET', '/dsh-whale/state')
  check('新设置立刻反映到 /state', st.json?.settings?.shortvideo?.autoDownloadFfmpeg === false, String(st.json?.settings?.shortvideo?.autoDownloadFfmpeg))
} catch (error) { check('POST /settings', false, String(error)) }

try {
  const res = await call('POST', '/dsh-whale/remember', { text: '全新环境测试：记住这一条' })
  check('POST /remember 成功', res.status === 200 && res.json?.ok !== false, res.raw.slice(0, 120))
} catch (error) { check('POST /remember', false, String(error)) }

try {
  const res = await call('POST', '/dsh-whale/think', { text: '全新环境测试：想一个念头' })
  check('POST /think 成功', res.status === 200 && res.json?.ok === true, res.raw.slice(0, 120))
} catch (error) { check('POST /think', false, String(error)) }

try {
  const res = await call('POST', '/dsh-whale/maintain', {})
  check('POST /maintain 成功', res.status === 200 && res.json?.ok === true, res.raw.slice(0, 120))
} catch (error) { check('POST /maintain', false, String(error)) }

// 之后 /state 仍然正常（全新环境里连续操作）
try {
  const res = await call('GET', '/dsh-whale/state')
  check('多次写入后 /state 仍正常', res.status === 200 && res.json?.ok === true && res.json?.degraded !== true, res.json?.error || '')
} catch (error) { check('写入后 /state', false, String(error)) }

// 跨日项目：阶段能起名，并且 /state 带出当前阶段（真机那个项目 5 天了三个阶段标题都是空串）
try {
  const tool = tools.find((x) => x.name === 'whale_project')
  check('拿到了 whale_project 工具', !!tool)
  if (tool) {
    const added = await tool.execute({ action: 'add', title: '全新环境测试项目', reason: '测阶段名', stages: ['第一步：摸清现状', '第二步：动手改', '第三步：真机验一遍'] })
    check('add 带三个阶段名 → 项目建好、阶段名存进去', added?.ok === true && added.project?.stages?.map((s) => s.title).join('|') === '第一步：摸清现状|第二步：动手改|第三步：真机验一遍', JSON.stringify(added?.project?.stages?.map((s) => s.title)))
    const pid = added.project?.id || ''
    const named = await tool.execute({ action: 'name', id: pid, stage: 2, stageTitle: '第二步：动手改（改准了）' })
    check('action=name 改阶段名成功', named?.ok === true && named.project?.stages?.[1]?.title === '第二步：动手改（改准了）')
    const badName = await tool.execute({ action: 'name', id: pid, stage: 2, stageTitle: '   ' })
    check('action=name 空名字被拒', badName?.ok === false && String(badName?.error || '').length > 0)
    const started = await tool.execute({ action: 'start', id: pid, stage: 1, stageTitle: '第一步：摸清现状（开始）' })
    check('start 同时改名 → 阶段 1 在做、名字已改', started?.ok === true && started.project?.stages?.[0]?.status === 'running' && started.project?.stages?.[0]?.title === '第一步：摸清现状（开始）')
    const st2 = await call('GET', '/dsh-whale/state')
    const it = (st2.json?.projects?.items || []).find((p) => p.id === pid) || {}
    check('/state 的项目有 currentStage（带名字与状态）', it.currentStage?.n === 1 && it.currentStage?.status === 'running' && String(it.currentStage?.title || '').includes('摸清现状'), JSON.stringify(it.currentStage))
    check('/state 的三个阶段名字都在', (it.stages || []).map((s) => s.title).join('|') === '第一步：摸清现状（开始）|第二步：动手改（改准了）|第三步：真机验一遍')
    const txt = JSON.stringify(tool.parameters || {})
    check('whale_project 的 schema 里有 stages 和 stageTitle', txt.includes('stageTitle') && txt.includes('"stages"'))
  }
} catch (error) { check('whale_project 阶段起名', false, String(error && error.stack || error)) }

// 数据目录里确实落了文件（说明新用户不用预先准备数据）
await new Promise((r) => realSetTimeout(r, 300))
try {
  const files = fs.readdirSync(path.join(tmpHome, 'whale'))
  console.log('  沙箱数据目录:', tmpHome, '->', fs.readdirSync(tmpHome))
  check('数据目录自动创建并写入 state.json', files.includes('state.json'), files.join(','))
} catch (error) { check('数据目录自动创建', false, String(error)) }

// 安装文档：别再把人引到 npm 上那个第三方同名的 dsh-whale 占位包
{
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8')
  check('README 不再让人 dsh plugin add dsh-whale（npm 同名是别人的占位包）', !/dsh plugin add dsh-whale/.test(readme))
  // 允许在「说明它不存在」的句子里出现；但不许再把它当命令推荐（顶格写成命令）
  check('README 不再把不存在的 dsh plugin enable 当命令推荐', !/^\s*dsh plugin enable\b/m.test(readme))
  check('README 明确说没有 dsh plugin enable 这个子命令', readme.includes('没有 `dsh plugin enable` 这个子命令'))
  check('README 给出 GitHub 仓库地址', readme.includes('github.com/jidao888/dsh-whale'))
  check('README 明确警告 npm 上的同名包是第三方的', /npm[^\n]*同名[^\n]*(第三|占位)/.test(readme) || /第三方占用/.test(readme))
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  check('package.json files 覆盖 src（新模块会被带上）', Array.isArray(pkg.files) && pkg.files.includes('src'))
  check('package.json 发布不带 vendor 二进制（ffmpeg 自动下载）', !pkg.files.some((f) => /vendor/.test(f)))
  check('README / CHANGELOG / package.json 这些文本文件里没有 NUL 坏字符', ['README.md', 'CHANGELOG.md', 'package.json'].every((f) => !fs.readFileSync(path.join(ROOT, f)).includes(0)))
  check('README 里没有本机私有路径 / 个人 QQ 号', !/E:[\\/]DSH/.test(readme) && !/255295226|1414188005/.test(readme))
  check('README 聊天一节讲的是 OneBot 11 + 设置页二维码，不是网页版', readme.includes('OneBot 11') && readme.includes('QQ 登录') && readme.includes('二维码') && !/网页版微信/.test(readme))
  check('README 有「升级」一节（新用户知道在哪更新）', /^## 升级$/m.test(readme) && readme.includes('升级到新版本') && readme.includes('升级完要重载插件或重启 DSH'))
  check('README 说明了自动升级和在哪关掉', readme.includes('每 6 小时查一次') && readme.includes('自动拉上游新版本'))
  check('README 给了没有 git 时的 tarball 兜底命令', readme.includes('codeload.github.com/jidao888/dsh-whale/tar.gz/refs/heads/main') && readme.includes('没有 git 也能装'))
  check('README 说明了 github: 地址需要本机 git', /github:[^\n]*pnpm 会?让?调用本机的 git/.test(readme))
  // 仓库克隆到含中文/空格的路径时，.pathname 是百分号编码的，readFileSync 会 ENOENT。禁止用 .pathname 拼路径。
  {
    const files = ['index.js', 'client.js', ...fs.readdirSync(path.join(ROOT, 'src')).filter((x) => x.endsWith('.js')).map((x) => 'src/' + x), ...fs.readdirSync(path.join(ROOT, 'scripts')).filter((x) => x.endsWith('.mjs')).map((x) => 'scripts/' + x)]
    const bad = []
    for (const rel of files) {
      const text = fs.readFileSync(path.join(ROOT, rel), 'utf8')
      if (/import\.meta\.url\)?\.pathname/.test(text) || /new URL\([^\n]*import\.meta\.url\)[^\n]*\)\.pathname/.test(text)) bad.push(rel)
    }
    check('脚本/源码不再拿 .pathname 当文件路径（中文路径会 ENOENT）', bad.length === 0, bad.join(', '))
    check('portability-selftest 用 fileURLToPath', fs.readFileSync(path.join(ROOT, 'scripts', 'portability-selftest.mjs'), 'utf8').includes('fileURLToPath(import.meta.url)'))
    check('upgrade-selftest 用 URL.href 动态 import', fs.readFileSync(path.join(ROOT, 'scripts', 'upgrade-selftest.mjs'), 'utf8').includes("new URL('../src/upgrade.js', import.meta.url).href"))
  }
}

// 给新用户看的四个地方（README、DETAIL、locale、package.json）别再提已经删掉的「模型池」
{
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8')
  const detail = fs.readFileSync(path.join(ROOT, 'docs', 'DETAIL.md'), 'utf8')
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  const zh = JSON.parse(fs.readFileSync(path.join(ROOT, 'locale', 'zh.json'), 'utf8'))
  const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'locale', 'en.json'), 'utf8'))
  const stale = [pkg.description, ...(pkg.keywords ?? []), zh.meta.description, en.meta.description, detail].join('\n')
  check('package.json / locale / DETAIL 不再把已删掉的模型池写成现有功能', !/模型池|免费模型候选池|model-pool|free-model candidate pool|模型轮流/.test(stale))
  check('README 不再把模型池写成现有功能', !/模型池|免费模型池|免费模型额度轮换/.test(readme))
  check('README 的页签数与实际一致（十个页签，且列出的名字对得上）', readme.includes('十个页签') && ['人格', '情绪', '记忆', '自主', '思维树', '短视频', '聊天', '学习', '维护', '全部设置'].every((n) => readme.includes(n)))
  check('README 工具表列全 11 个工具', ['whale_recall', 'whale_remember', 'whale_status', 'whale_mood', 'whale_think', 'whale_learn', 'whale_maintain', 'whale_sv', 'whale_chat', 'whale_project', 'whale_garden'].every((n) => readme.includes('`' + n + '`')))
  check('README 不再有重复的「### 9.」这类测试记录标题', !/^### \d+\./m.test(readme))
  check('README 从 525 行的测试日志缩成一份说明（< 260 行）', readme.split('\n').length < 260)
}

for (const t of timers) { try { clearInterval(t); clearTimeout(t) } catch {} }
for (const d of disposers.reverse()) { try { d() } catch {} }
try { fs.rmSync(tmpHome, { recursive: true, force: true }) } catch {}

console.log(`\n通过 ${pass}，失败 ${fail}`)
process.exit(fail === 0 ? 0 : 1)
