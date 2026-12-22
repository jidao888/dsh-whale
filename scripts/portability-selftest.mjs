/**
 * 「电脑与服务器均可运行」自测。
 *
 * 用断言把这条要求守住，而不是靠人肉看：
 *   - 宿主主逻辑（index.js 与 src 下除 browser/render 之外的模块）不许有平台分支
 *     —— 这些模块在 Linux 服务器上必须原样能跑；
 *   - 桌面相关模块（browser.js 找浏览器、render.js 找字体/ffmpeg）必须
 *     Windows / macOS / Linux 三路都有回退，不能只认 Windows；
 *   - package.json 不许写 os 字段把插件锁死在某一个系统。
 *
 * 这不是「跑通 Linux」的证明 —— 那需要真的在 Linux 上跑。它证明的是：
 * 代码里没有把服务器排除在外的硬编码。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// 用 fileURLToPath：仓库路径带中文/空格时 .pathname 是百分号编码的，直接喂给 readFileSync 会 ENOENT
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

console.log('=== 1. 宿主主逻辑不许有平台分支 ===')
// 这些模块是纯逻辑：记忆、情绪、生活状态、设置、存储、聊天、短视频
const portableModules = [
  'index.js',
  'src/memory.js',
  'src/persona.js',
  'src/life.js',
  'src/store.js',
  'src/chat.js',
  'src/shortvideo.js',
]
for (const rel of portableModules) {
  let text
  try { text = read(rel) } catch { check(`${rel} 可读`, false); continue }
  const bad = []
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i += 1) {
    // 只抓真正的平台判断，不抓注释
    const line = lines[i]
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue
    if (/process\.platform\s*===?\s*['"]win32['"]/.test(line)) bad.push(i + 1)
    if (/process\.platform\s*===?\s*['"]darwin['"]/.test(line)) bad.push(i + 1)
    // 硬编码盘符路径（不是注释里举例）也算
    if (/(['"])[A-Za-z]:\\\\[^'"]*\1/.test(line) && !/placeholder/.test(line)) bad.push(i + 1)
  }
  check(`${rel} 与平台无关`, bad.length === 0, bad.length ? `命中行 ${bad.join(',')}` : '')
}

console.log('')
console.log('=== 2. 桌面相关模块必须三平台回退 ===')

const browserText = read('src/browser.js')
check('browser.js 有 win32 分支', /process\.platform === 'win32'/.test(browserText))
check('browser.js 有 darwin 分支', /process\.platform === 'darwin'/.test(browserText))
check('browser.js 有 Linux 回退（/usr/bin）', /\/usr\/bin\//.test(browserText))
check('browser.js 会在 PATH 里找', /process\.env\.PATH/.test(browserText))
check('browser.js 支持 DSH_WHALE_CHROME 覆盖', /DSH_WHALE_CHROME/.test(browserText))
check('browser.js 找不到时返回 null 而不是瞎猜', /return null/.test(browserText))

const renderText = read('src/render.js')
check('render.js 有 Windows 字体表', /WINDOWS_FONTS/.test(renderText))
check('render.js 有 POSIX 字体表', /POSIX_FONTS/.test(renderText))
check('render.js 按平台选字体', /process\.platform === 'win32' \? WINDOWS_FONTS : POSIX_FONTS/.test(renderText))
check('render.js 支持 DSH_FFMPEG 环境变量', /DSH_FFMPEG/.test(renderText))
check('render.js 的 ffmpeg 可执行名按平台取', /process\.platform === 'win32' \? 'ffmpeg\.exe' : 'ffmpeg'/.test(renderText))

console.log('')
console.log('=== 3. package.json 不许锁死系统 ===')
const pkg = JSON.parse(read('package.json'))
check('没有 os 字段（或为空）', pkg.os === undefined || (Array.isArray(pkg.os) && pkg.os.length === 0), JSON.stringify(pkg.os))
check('engines.node 声明了', Boolean(pkg.engines && pkg.engines.node), JSON.stringify(pkg.engines))
check('main 指向 index.js', pkg.main === 'index.js')
check('exports 暴露 . 与 ./client', Boolean(pkg.exports['.']) && Boolean(pkg.exports['./client']))

console.log('')
console.log('=== 4. 服务器上靠环境变量指路的能力 ===')
for (const [label, file, env] of [
  ['浏览器路径', 'src/browser.js', 'DSH_WHALE_CHROME'],
  ['ffmpeg 路径', 'src/render.js', 'DSH_FFMPEG'],
]) {
  const text = read(file)
  check(`${label} 可用 ${env} 覆盖`, text.includes(env))
}
// 数据目录要能从环境变量解析（服务器上常常没有用户家目录的默认位置）
const storeText = read('src/store.js')
check('数据目录支持 DSH_HOME 或等价环境变量', /DSH_HOME|DSH_DATA|homedir/.test(storeText))

console.log('')
console.log('=== 5. 模块之间不许写死静态 import：改了被依赖的文件，重载插件用的还是旧模块 ===')
{
  // 背景：index.js 用 mtime 动态加载 src/ 入口；但 chat.js→browser.js/onebot.js、shortvideo.js→browser.js、
  // memory.js→brain.js 仍是 `import … from './x.js'`，ESM 按 URL 缓存 —— 只改被依赖文件再重载，用的还是旧版。
  // 走 forbid（只抓真代码，注释里的 import 示例不算）。
  const srcFiles = fs.readdirSync(path.join(ROOT, 'src')).filter((n) => n.endsWith('.js'))
  const bad = []
  for (const f of srcFiles) {
    const lines = read('src/' + f).split(/\r?\n/)
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i]
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue
      if (/^\s*(import|export)[\s\S]*\bfrom\s+['"]\.{1,2}\//.test(line)) bad.push(f + ':' + (i + 1))
      // 静态 import 的裸副作用写法：import './x.js'
      if (/^\s*import\s+['"]\.{1,2}\/[^'"]+['"]/.test(line)) bad.push(f + ':' + (i + 1))
    }
  }
  check('src/ 里没有静态相对 import（全部走带 mtime 的动态 import）', bad.length === 0, bad.join(', '))
  const sv = read('src/shortvideo.js')
  check('shortvideo.js 带 mtime 动态加载 browser.js 的 delay', sv.includes("await import(new URL('./browser.js' + srcQuery('./browser.js'), import.meta.url).href)") && sv.includes('const { delay } = '))
  const ch = read('src/chat.js')
  check('chat.js 带 mtime 动态加载 browser.js 的 delay', ch.includes("await import(new URL('./browser.js' + srcQuery('./browser.js'), import.meta.url).href)"))
  check('chat.js 带 mtime 动态加载 onebot.js 的 createOneBotAdapter', ch.includes("await import(new URL('./onebot.js' + srcQuery('./onebot.js'), import.meta.url).href)") && ch.includes('const { createOneBotAdapter } = '))
  const me = read('src/memory.js')
  check('memory.js 带 mtime 动态加载 brain.js 的那 9 个函数', me.includes("await import(new URL('./brain.js' + srcQuery('./brain.js'), import.meta.url).href)") && me.includes('BRAIN_DEFAULTS, ensureBrainFields') && me.includes('initialStrength,'))
  const idxText = read('index.js')
  check('index.js 的 loadSrc 也是拿 mtime 当查询串', idxText.includes("statSync(new URL('./src/' + file, import.meta.url)).mtimeMs") && idxText.includes("'?v='"))
  // 三处改过的文件里 srcQuery 只有一处定义（不重复、不冲突）
  for (const [label, text] of [['shortvideo.js', sv], ['chat.js', ch], ['memory.js', me]]) {
    check(label + ' 的 srcQuery 只定义一次', (text.match(/const srcQuery = /g) || []).length === 1)
  }
}

console.log('')
console.log('=== 6. 自测脚本不许写死开发机的绝对路径：别人 clone 到哪都能跑 ===')
{
  // 曾经有 3 个脚本把仓库根写成 E:/DSH/whale（text/settings 读 index.js、qq-login 看本机 NapCat）：
  // 在开发机上全绿，别人把仓库 clone 到别处一跑就 ENOENT。现在从脚本位置推仓库根。
  const scriptDir = path.join(ROOT, 'scripts')
  const scriptFiles = fs.readdirSync(scriptDir).filter((n) => n.endsWith('.mjs'))
  const bad = []
  for (const f of scriptFiles) {
    if (f === 'portability-selftest.mjs') continue // 本文件自己就写着这个词当检查条件
    const lines = read('scripts/' + f).split(/\r?\n/)
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i]
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue // 注释里提旧路径没关系
      const code = line.replace(/\s\/\/.*$/, '')
      // render-selftest 的假 /state 里有个 dataDir 只是显示用，不读盘；其余一律算硬编码
      if (f === 'render-selftest.mjs' && /^\s*dataDir:/.test(code)) continue
      if (/E:[\\/]DSH|C:[\\/]Users[\\/]/i.test(code)) bad.push(f + ':' + (i + 1) + '  ' + code.trim().slice(0, 80))
    }
  }
  check('scripts/ 里没有写死 E:/DSH 或 C:/Users 的自测代码', bad.length === 0, bad.join(' | '))
  for (const [f, noun] of [['text-selftest.mjs', 'ROOT'], ['settings-selftest.mjs', 'ROOT'], ['qq-login-selftest.mjs', 'repoRoot']]) {
    const t = read('scripts/' + f)
    check(`${f} 的仓库根从脚本位置推出来`, /fileURLToPath\(import\.meta\.url\)/.test(t) && t.includes(`const ${noun} = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')`))
  }
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
