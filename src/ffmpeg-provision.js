/**
 * ffmpeg 自动就位：新用户只装了插件、机器上没有 ffmpeg 时，做视频/做封面那一步
 * 自己去下载一份到数据目录（$DSH_HOME/whale/bin/），验过能跑再用。
 *
 * 原则：
 *   - 只有「本来就没有」才自动下；用户手动指了路径但指错了，交给调用方如实报错，不偷偷替换。
 *   - 先写 .part 临时文件，验过 `-version` 才改名成正式文件；半截文件不会留在那当成品。
 *   - 下载失败不抛异常，返回 { available:false, error }，由上层把原因说人话。
 *
 * @module src/ffmpeg-provision.js
 */
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

/** 下载源：npm 国内镜像优先，GitHub release 兜底。 */
const MIRROR = 'https://registry.npmmirror.com/-/binary/ffmpeg-static/b6.1.1'
const GITHUB = 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1'

/**
 * 当前平台对应的 ffmpeg 资产名（不含 .exe）。不认识的平台返回 null。
 */
export function ffmpegAssetName(platform = process.platform, arch = process.arch) {
  const map = {
    'win32-x64': 'ffmpeg-win32-x64',
    'win32-ia32': 'ffmpeg-win32-ia32',
    'win32-arm64': 'ffmpeg-win32-arm64',
    'linux-x64': 'ffmpeg-linux-x64',
    'linux-arm64': 'ffmpeg-linux-arm64',
    'darwin-x64': 'ffmpeg-darwin-x64',
    'darwin-arm64': 'ffmpeg-darwin-arm64',
  }
  return map[`${platform}-${arch}`] || null
}

/** 给下载用的 URL 列表（按尝试顺序）。 */
export function ffmpegDownloadUrls(platform = process.platform, arch = process.arch) {
  const asset = ffmpegAssetName(platform, arch)
  if (!asset) return []
  return [`${MIRROR}/${asset}`, `${GITHUB}/${asset}`]
}

/**
 * 确保数据目录里有一份能跑的 ffmpeg。
 *
 * @param {object} opts
 * @param {string} opts.dir      数据目录下的 bin 目录（$DSH_HOME/whale/bin）
 * @param {(msg:string)=>void} [opts.log]
 * @param {(url:string)=>Promise<Response>} [opts.fetchImpl] 测试可注入
 * @returns {Promise<{available:boolean, path?:string, source?:string, downloaded?:boolean, error?:string}>}
 */
export async function ensureFfmpeg({ dir, log = () => {}, fetchImpl, platform = process.platform, arch = process.arch } = {}) {
  const exeName = platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  if (!dir) return { available: false, error: '没有可用的数据目录' }
  const target = path.join(dir, exeName)

  const verify = async (file) => {
    try {
      await run(file, ['-version'], { timeout: 8000, windowsHide: true })
      return true
    } catch { return false }
  }

  // 已经有一份：验一下能用就直接用
  if (fs.existsSync(target) && await verify(target)) {
    return { available: true, path: target, source: 'data', downloaded: false }
  }

  const urls = ffmpegDownloadUrls(platform, arch)
  if (urls.length === 0) return { available: false, error: `这个平台（${platform}-${arch}）没有可自动下载的 ffmpeg` }

  const doFetch = fetchImpl ?? globalThis.fetch
  if (typeof doFetch !== 'function') return { available: false, error: '当前 Node 没有 fetch，下载不了 ffmpeg' }

  try { await fsp.mkdir(dir, { recursive: true }) } catch (error) {
    return { available: false, error: `建不了目录 ${dir}：${error?.message ?? error}` }
  }

  let lastError = ''
  for (const url of urls) {
    const part = `${target}.part-${process.pid}-${Date.now()}`
    try {
      log(`下载 ffmpeg：${url}`)
      const response = await doFetch(url)
      if (!response.ok) { lastError = `HTTP ${response.status}`; continue }
      if (!response.body) { lastError = '响应没有内容'; continue }
      await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(part))
      try { await fsp.chmod(part, 0o755) } catch {}
      if (!await verify(part)) { lastError = '下载的文件跑不起来（可能下到了错误页）'; continue }
      try { await fsp.rm(target, { force: true }) } catch {}
      await fsp.rename(part, target)
      log(`ffmpeg 已就位：${target}`)
      return { available: true, path: target, source: 'downloaded', downloaded: true }
    } catch (error) {
      lastError = String(error?.message ?? error)
    } finally {
      try { await fsp.rm(part, { force: true }) } catch {}
    }
  }
  return { available: false, error: `自动下载 ffmpeg 失败：${lastError || '未知原因'}` }
}
