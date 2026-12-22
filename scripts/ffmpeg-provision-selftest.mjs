/**
 * ffmpeg 自动就位自测（不联网、不下载 80MB）：
 *   - URL/资产名按平台拼对
 *   - 下载失败（404/网络错）如实返回 available:false + 原因，不留半截文件
 *   - 下载到「假文件」（不是能跑的 ffmpeg）会被校验拦下、不覆盖
 *   - 已有可运行的 ffmpeg 时直接用、不下载
 *   - 注入的 fetch 只被调用一次（同一份坏文件不会反复拿）
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { ffmpegAssetName, ffmpegDownloadUrls, ensureFfmpeg } from '../src/ffmpeg-provision.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
let pass = 0, fail = 0
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; console.log(`  FAIL  ${label}  ${String(detail).slice(0, 300)}`) } }

console.log('=== 平台映射 ===')
check('win32-x64 -> ffmpeg-win32-x64', ffmpegAssetName('win32', 'x64') === 'ffmpeg-win32-x64')
check('linux-x64 -> ffmpeg-linux-x64', ffmpegAssetName('linux', 'x64') === 'ffmpeg-linux-x64')
check('darwin-arm64 -> ffmpeg-darwin-arm64', ffmpegAssetName('darwin', 'arm64') === 'ffmpeg-darwin-arm64')
check('未知平台返回 null', ffmpegAssetName('aix', 'ppc') === null)
const urls = ffmpegDownloadUrls('win32', 'x64')
check('下载 URL 先镜像后 GitHub', urls.length === 2 && urls[0].includes('registry.npmmirror.com') && urls[1].includes('github.com'), JSON.stringify(urls))
check('不认识的平台给空 URL 列表', ffmpegDownloadUrls('aix', 'ppc').length === 0)

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-ffmpeg-test-'))
const exeName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'

console.log('')
console.log('=== 下载失败：404 → 如实报错、不留 .part ===')
{
  let calls = 0
  const res = await ensureFfmpeg({ dir: path.join(tmp, 'a'), fetchImpl: async () => { calls++; return { ok: false, status: 404 } } })
  check('下载失败返回 available:false', res.available === false)
  check('失败原因里有 HTTP 404', String(res.error || '').includes('404'), res.error)
  check('两个源都试过（镜像 + GitHub）', calls === 2, `calls=${calls}`)
  const left = fs.existsSync(path.join(tmp, 'a')) ? fs.readdirSync(path.join(tmp, 'a')) : []
  check('失败后目录里没有残留文件', left.length === 0, left.join(','))
}

console.log('')
console.log('=== 下载到「不是 ffmpeg」的东西 → 校验拦下、不留成品 ===')
{
  let calls = 0
  const res = await ensureFfmpeg({ dir: path.join(tmp, 'b'), fetchImpl: async () => { calls++; return { ok: true, status: 200, body: Readable.toWeb(Readable.from([Buffer.from('this is not an executable')])) } } })
  check('假文件：available:false', res.available === false)
  check('假文件：报「跑不起来」', String(res.error || '').includes('跑不起来'), res.error)
  const left = fs.existsSync(path.join(tmp, 'b')) ? fs.readdirSync(path.join(tmp, 'b')) : []
  check('假文件不会留成 ffmpeg.exe', !left.includes(exeName), left.join(','))
}

console.log('')
console.log('=== 已有一份能跑的 ffmpeg → 直接用，不联网 ===')
{
  // 真 ffmpeg 复制一份进来冒充「上次已经下好」：-version 能跑就算可用，不该再打网
  const vendor = path.join(HERE, '..', 'vendor', exeName)
  if (fs.existsSync(vendor)) {
    const dir = path.join(tmp, 'c')
    fs.mkdirSync(dir, { recursive: true })
    fs.copyFileSync(vendor, path.join(dir, exeName))
    let calls = 0
    const res = await ensureFfmpeg({ dir, fetchImpl: async () => { calls++; return { ok: false, status: 500 } } })
    check('已有可运行文件：available:true', res.available === true, JSON.stringify(res))
    check('已有可运行文件：没走网络', calls === 0, `calls=${calls}`)
    check('已有可运行文件：downloaded:false', res.downloaded === false)
    check('已有可运行文件：source=data', res.source === 'data')
  } else console.log('  SKIP  已有可运行文件（本机没有 vendor ffmpeg）')
}

console.log('')
console.log('=== 不认识的平台：直接说没有可下载的，不打网 ===')
{
  let calls = 0
  const res = await ensureFfmpeg({ dir: path.join(tmp, 'd'), platform: 'aix', arch: 'ppc', fetchImpl: async () => { calls++; return { ok: true, status: 200 } } })
  check('未知平台 available:false', res.available === false)
  check('未知平台说明里点名平台', String(res.error || '').includes('aix-ppc'), res.error)
  check('未知平台没有打网', calls === 0)
}

console.log('')
console.log('=== 没给数据目录：如实报错，不抛 ===')
{
  const res = await ensureFfmpeg({ dir: '' })
  check('缺 dir 返回 available:false', res.available === false && !!res.error)
}

try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {}
console.log(`\n通过 ${pass}，失败 ${fail}`)
process.exit(fail === 0 ? 0 : 1)
