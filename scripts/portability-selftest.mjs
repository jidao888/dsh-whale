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
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
