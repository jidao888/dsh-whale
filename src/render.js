/**
 * 视频渲染：把分镜脚本变成真正的 mp4。
 *
 * 只用 ffmpeg，不引入任何 Node 依赖。画面是纯色底 + 文字，够当"口播视频的骨架"：
 * 每段分镜一张卡，文字就是旁白提示，直接能看见。
 *
 * 两个坑在这里被处理掉了：
 *   1. drawtext 的参数转义极其难搞（冒号、逗号、引号、中文）；
 *      所以文字一律写进 .txt，用 textfile= 引用，路径用相对名（cwd 切到临时目录，
 *      避免 Windows 盘符里的冒号进到 filter 里）。
 *   2. filter 太长会撞命令行长度上限，所以用 -filter_complex_script 读文件。
 *
 * @module src/render.js
 */

import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

/** 本模块所在目录，用来定位同级的 vendor/。 */
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url))

/** Windows 上常见的中文字体，按可用性挑第一个。 */
const WINDOWS_FONTS = [
  'C:\\Windows\\Fonts\\msyh.ttc',
  'C:\\Windows\\Fonts\\msyhbd.ttc',
  'C:\\Windows\\Fonts\\simhei.ttf',
  'C:\\Windows\\Fonts\\simsun.ttc',
  'C:\\Windows\\Fonts\\arial.ttf',
]

/** Linux/macOS 常见字体，服务器上能直接用。 */
const POSIX_FONTS = [
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
  '/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc',
  '/System/Library/Fonts/PingFang.ttc',
  '/System/Library/Fonts/Supplemental/Arial.ttf',
]

/** 找一个能用的字体文件。找不到就返回 null，由调用方决定怎么报错。 */
export function findFont(explicit) {
  if (explicit) {
    return fs.existsSync(explicit) ? explicit : null
  }
  const candidates = process.platform === 'win32' ? WINDOWS_FONTS : POSIX_FONTS
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate
  }
  return null
}

/**
 * 找 ffmpeg 可执行文件。
 *
 * 顺序很重要：
 *   1. 用户显式配置的路径（设置页里填的）
 *   2. 环境变量 DSH_FFMPEG（服务器上没法点界面时用这个指路）
 *   3. 插件自带的 vendor/ffmpeg（发布包带上它，别人 clone 下来就能用）
 *   4. 系统 PATH 里的 ffmpeg（服务器上一般这条）
 * 都找不到返回 null，由调用方如实报错。
 */
export function resolveFfmpeg(explicit) {
  const exeName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  const candidates = []
  if (explicit) candidates.push({ path: String(explicit), source: 'configured' })
  const fromEnv = process.env.DSH_FFMPEG
  if (fromEnv) candidates.push({ path: String(fromEnv), source: 'env' })
  // vendor 目录与 src/ 同级
  candidates.push({ path: path.join(MODULE_DIR, '..', 'vendor', exeName), source: 'vendor' })
  candidates.push({ path: path.join(MODULE_DIR, '..', 'vendor', 'ffmpeg'), source: 'vendor' })
  for (const candidate of candidates) {
    try {
      if (candidate.path && fs.existsSync(candidate.path)) return candidate
    } catch { /* 忽略 */ }
  }
  return null
}

/**
 * 探测 ffmpeg 与 ffprobe。
 * @returns {Promise<{available: boolean, version?: string, path?: string, source?: string, ffprobe?: boolean, error?: string}>}
 */
export async function detectFfmpeg({ explicit } = {}) {
  const result = { available: false }
  const local = resolveFfmpeg(explicit)
  const bin = local?.path ?? 'ffmpeg'
  try {
    const { stdout } = await run(bin, ['-version'], { timeout: 6000, windowsHide: true })
    result.available = true
    result.version = String(stdout ?? '').split('\n')[0].trim()
    result.path = local?.path ?? 'ffmpeg (PATH)'
    result.source = local?.source ?? 'path'
  } catch (error) {
    result.error = String(error?.message ?? error)
    result.path = local?.path ?? 'ffmpeg (PATH)'
    return result
  }
  const probeBin = result.path === 'ffmpeg (PATH)'
    ? 'ffprobe'
    : path.join(path.dirname(result.path), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe')
  try {
    await run(probeBin, ['-version'], { timeout: 6000, windowsHide: true })
    result.ffprobe = true
  } catch {
    result.ffprobe = false
  }
  return result
}

/** 画幅 → 像素尺寸。 */
function sizeOf(aspect) {
  switch (String(aspect)) {
    case '1:1': return { w: 1080, h: 1080 }
    case '16:9': return { w: 1920, h: 1080 }
    case '4:5': return { w: 1080, h: 1350 }
    default: return { w: 1080, h: 1920 } // 9:16
  }
}

/**
 * 生成"每段一张卡"的 filter_complex 脚本。
 *
 * 返回的字符串会写进 filter.txt，由 `-filter_complex_script` 读取。
 * 文字通过 s<N>.txt / t<N>.txt 引用，不往 filter 里塞中文。
 */
function buildFilterScript(scenes, { w, h, fps, fontFile, titleFontSize, bodyFontSize, bgColor }) {
  const fontArg = String(fontFile).replace(/\\/g, '/').replace(/:/g, '\\:')
  const lines = []
  const labelOf = (index) => `v${index}`

  scenes.forEach((scene, index) => {
    const seconds = Number(scene.seconds) || 8
    lines.push(`color=c=${bgColor}:s=${w}x${h}:r=${fps}:d=${seconds}[bg${index}]`)

    // 标题（上方）+ 旁白提示（下方），都从文件读，避开转义地狱
    const filters = [
      `drawtext=fontfile='${fontArg}':textfile='t${index}.txt'` +
      `:fontcolor=0xF2F5F7:fontsize=${titleFontSize}` +
      `:x=(w-text_w)/2:y=h*0.38-text_h/2:line_spacing=18`,
      `drawtext=fontfile='${fontArg}':textfile='s${index}.txt'` +
      `:fontcolor=0x9FB0BD:fontsize=${bodyFontSize}` +
      `:x=(w-text_w)/2:y=h*0.38+text_h/2+70:line_spacing=14`,
      // 底部色条。drawbox 的 w/h 只吃常量，不认 w/h 变量，所以这里写死像素。
      `drawbox=x=0:y=${h - 12}:w=${w}:h=12:color=0x2F81F7@0.9:t=fill`,
    ]
    lines.push(`[bg${index}]${filters.join(',')}[${labelOf(index)}]`)
  })

  const inputs = scenes.map((_, index) => `[${labelOf(index)}]`).join('')
  lines.push(`${inputs}concat=n=${scenes.length}:v=1:a=0[out]`)
  return lines.join(';\n')
}

/** 把一行文字切成多行，避免超出画面（drawtext 不会自动折行）。 */
function wrapText(text, maxCharsPerLine) {
  const source = String(text ?? '').trim()
  if (source.length === 0) return ''
  const lines = []
  let rest = source
  while (rest.length > maxCharsPerLine) {
    lines.push(rest.slice(0, maxCharsPerLine))
    rest = rest.slice(maxCharsPerLine)
  }
  if (rest.length > 0) lines.push(rest)
  return lines.join('\n')
}

/**
 * 渲染一个纯文字分镜视频。
 *
 * @param {object} plan
 * @param {string} plan.topic 主题
 * @param {Array<{seconds: number, heading: string, narrationHint: string}>} plan.scenes
 * @param {string} plan.outPath 输出 mp4 绝对路径
 * @param {string} [plan.aspect]
 * @param {string} [plan.fontPath]
 * @param {object} [options]
 * @param {(line: string) => void} [options.log]
 * @returns {Promise<{ok: boolean, outPath?: string, bytes?: number, seconds?: number, error?: string, hint?: string, command?: string}>}
 */
export async function renderScenes(plan, { log } = {}) {
  const scenes = Array.isArray(plan?.scenes) ? plan.scenes : []
  if (scenes.length === 0) return { ok: false, error: '没有分镜，不能渲染' }

  const outPath = String(plan.outPath ?? '').trim()
  if (!outPath) return { ok: false, error: '缺少输出路径（outPath）' }

  // 显式指定了 ffmpegPath 就必须用它。找不到就报错，不许偷偷退回 PATH —
  // 否则用户在设置页填错了路径，看到的却是"成功"，下次换机器才发现不对。
  const explicitFfmpeg = String(plan.ffmpegPath ?? '').trim()
  if (explicitFfmpeg) {
    const exists = (() => { try { return fs.existsSync(explicitFfmpeg) } catch { return false } })()
    if (!exists) {
      return {
        ok: false,
        error: `指定的 ffmpeg 不存在：${explicitFfmpeg}`,
        hint: '检查设置里的 ffmpeg 路径，或清空它让插件自动查找（vendor/ffmpeg 或 PATH）',
      }
    }
  }

  const ffmpeg = await detectFfmpeg({ explicit: explicitFfmpeg || undefined })
  if (!ffmpeg.available) {
    return {
      ok: false,
      error: `找不到可用的 ffmpeg：${ffmpeg.error ?? '未知原因'}`,
      hint: 'Windows 可用 winget install Gyan.FFmpeg；Linux 用 apt install ffmpeg。也可以把 ffmpeg 放进插件 vendor/ 目录',
    }
  }

  const fontFile = findFont(plan.fontPath)
  if (!fontFile) {
    return {
      ok: false,
      error: '找不到可用的字体文件，drawtext 无法渲染中文',
      hint: '在设置里指定 fontPath，例如 C:\\Windows\\Fonts\\msyh.ttc',
    }
  }

  const { w, h } = sizeOf(plan.aspect)
  const fontSizeBase = Math.round(h / 26)
  const fps = 30
  const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'dsh-whale-render-'))

  try {
    // 1. 每段分镜的文字落成文件
    for (let index = 0; index < scenes.length; index += 1) {
      const scene = scenes[index]
      const heading = wrapText(scene.heading || plan.topic || '', Math.floor(w / (fontSizeBase * 1.05)))
      const body = wrapText(scene.narrationHint || '', Math.floor(w / (fontSizeBase * 0.62)))
      await fsp.writeFile(path.join(workDir, `t${index}.txt`), heading, 'utf8')
      await fsp.writeFile(path.join(workDir, `s${index}.txt`), body, 'utf8')
    }

    // 2. filter 脚本落成文件
    const filterScript = buildFilterScript(scenes, {
      w, h, fps, fontFile,
      titleFontSize: fontSizeBase * 2,
      bodyFontSize: fontSizeBase,
      bgColor: '0x0E1116',
    })
    await fsp.writeFile(path.join(workDir, 'filter.txt'), filterScript, 'utf8')

    // 3. 渲染
    const totalSeconds = scenes.reduce((sum, scene) => sum + (Number(scene.seconds) || 8), 0)
    const args = [
      '-y',
      '-filter_complex_script', 'filter.txt',
      '-map', '[out]',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '23',
      '-pix_fmt', 'yuv420p',
      '-r', String(fps),
      outPath,
    ]
    if (typeof log === 'function') log(`whale: 渲染中 ${outPath}（${totalSeconds}s）`)

    await new Promise((resolve, reject) => {
      const child = spawn(ffmpeg.path === 'ffmpeg (PATH)' ? 'ffmpeg' : ffmpeg.path, args, { cwd: workDir, windowsHide: true })
      let stderr = ''
      child.stderr.on('data', (chunk) => { stderr += String(chunk) })
      child.on('error', reject)
      child.on('close', (code) => {
        if (code === 0) resolve()
        else reject(new Error(`ffmpeg 退出码 ${code}：${stderr.slice(-600)}`))
      })
    })

    const stat = await fsp.stat(outPath)
    if (stat.size === 0) {
      return { ok: false, error: 'ffmpeg 说成功了，但输出文件是 0 字节' }
    }
    if (typeof log === 'function') log(`whale: 渲染完成 ${(stat.size / 1024 / 1024).toFixed(1)} MB`)
    return {
      ok: true,
      outPath,
      bytes: stat.size,
      seconds: totalSeconds,
      resolution: `${w}x${h}`,
      font: fontFile,
      command: `ffmpeg ${args.join(' ')}`,
    }
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error) }
  } finally {
    // 临时目录一定要清，里面是渲染中间产物
    try { await fsp.rm(workDir, { recursive: true, force: true }) } catch { /* 清理失败不影响结果 */ }
  }
}

/**
 * 把一段文字配成一张静态封面图（png）。
 * 发布视频时经常需要封面，这一步用 ffmpeg 单帧就能做。
 */
export async function renderCover({ title, outPath, aspect, fontPath, subtitle, ffmpegPath } = {}, { log } = {}) {
  const text = String(title ?? '').trim()
  if (!text) return { ok: false, error: '封面标题为空' }
  const target = String(outPath ?? '').trim()
  if (!target) return { ok: false, error: '缺少输出路径（outPath）' }

  // 同 renderScenes：显式指定的路径不存在就报错，不偷偷回退。
  const explicitFfmpeg = String(ffmpegPath ?? '').trim()
  if (explicitFfmpeg) {
    const exists = (() => { try { return fs.existsSync(explicitFfmpeg) } catch { return false } })()
    if (!exists) {
      return {
        ok: false,
        error: `指定的 ffmpeg 不存在：${explicitFfmpeg}`,
        hint: '检查设置里的 ffmpeg 路径，或清空它让插件自动查找',
      }
    }
  }

  const ffmpeg = await detectFfmpeg({ explicit: explicitFfmpeg || undefined })
  if (!ffmpeg.available) {
    return { ok: false, error: `找不到可用的 ffmpeg：${ffmpeg.error ?? '未知原因'}` }
  }

  const fontFile = findFont(fontPath)
  if (!fontFile) return { ok: false, error: '找不到可用字体', hint: '指定 fontPath' }

  const { w, h } = sizeOf(aspect)
  const fontSize = Math.round(w / 12)
  const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'dsh-whale-cover-'))
  try {
    await fsp.writeFile(path.join(workDir, 'title.txt'), wrapText(text, Math.floor(w / (fontSize * 1.02))), 'utf8')
    const fontArg = String(fontFile).replace(/\\/g, '/').replace(/:/g, '\\:')
    const filters = [
      `drawbox=x=0:y=0:w=${w}:h=${h}:color=0x0E1116:t=fill`,
      `drawtext=fontfile='${fontArg}':textfile='title.txt':fontcolor=0xF2F5F7:fontsize=${fontSize}` +
      `:x=(w-text_w)/2:y=(h-text_h)/2:line_spacing=24`,
    ]
    const sub = String(subtitle ?? '').trim()
    if (sub) {
      await fsp.writeFile(path.join(workDir, 'sub.txt'), wrapText(sub, Math.floor(w / (fontSize * 0.4))), 'utf8')
      filters.push(
        `drawtext=fontfile='${fontArg}':textfile='sub.txt':fontcolor=0x9FB0BD:fontsize=${Math.round(fontSize * 0.4)}` +
        `:x=(w-text_w)/2:y=(h-text_h)/2+${Math.round(fontSize * 1.4)}:line_spacing=12`,
      )
    }
    await fsp.writeFile(path.join(workDir, 'filter.txt'), filters.join(','), 'utf8')

    const args = ['-y', '-f', 'lavfi', '-i', `color=c=0x0E1116:s=${w}x${h}:d=1`,
      '-filter_complex_script', 'filter.txt', '-frames:v', '1', target]
    if (typeof log === 'function') log(`whale: 渲染封面 ${target}`)
    await new Promise((resolve, reject) => {
      const child = spawn(ffmpeg.path === 'ffmpeg (PATH)' ? 'ffmpeg' : ffmpeg.path, args, { cwd: workDir, windowsHide: true })
      let stderr = ''
      child.stderr.on('data', (chunk) => { stderr += String(chunk) })
      child.on('error', reject)
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}：${stderr.slice(-400)}`))))
    })
    const stat = await fsp.stat(target)
    return { ok: true, outPath: target, bytes: stat.size }
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error) }
  } finally {
    try { await fsp.rm(workDir, { recursive: true, force: true }) } catch { /* 同上 */ }
  }
}
