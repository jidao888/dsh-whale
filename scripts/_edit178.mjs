import fs from 'node:fs'
const p = 'E:/DSH/whale/index.js'
let s = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')
const must = (c, m) => { if (!c) { console.error('MISS: ' + m); process.exit(1) } }
if (s.includes('ensureFfmpeg')) { console.log('already patched'); process.exit(0) }

// import
must(s.includes("import { detectFfmpeg, renderScenes, renderCover, findFont } from './src/render.js'"), 'render import')
s = s.replace("import { detectFfmpeg, renderScenes, renderCover, findFont } from './src/render.js'", "import { detectFfmpeg, renderScenes, renderCover, findFont } from './src/render.js'\nimport { ensureFfmpeg } from './src/ffmpeg-provision.js'")

// probeFfmpeg: 在本机没有时自动下载（只下一次，失败也记住错，不反复打网）
const oldProbe = `  let ffmpegProbe = null
  const probeFfmpeg = async ({ force = false } = {}) => {
    if (!force && ffmpegProbe !== null) return ffmpegProbe
    ffmpegProbe = await detectFfmpeg()
    return ffmpegProbe
  }`
must(s.includes(oldProbe), 'probeFfmpeg block')
const newProbe = `  let ffmpegProbe = null
  let ffmpegEnsurePromise = null
  /** 本机没有 ffmpeg 时自动下载到数据目录（只尝试一次，并发调用共用一次下载）。 */
  const ensureFfmpegOnce = () => {
    if (ffmpegEnsurePromise === null) {
      ffmpegEnsurePromise = ensureFfmpeg({ dir: path.join(dataDir, 'bin'), log }).then((r) => {
        if (r.available && r.path) {
          if (!process.env.DSH_FFMPEG) process.env.DSH_FFMPEG = r.path
          ffmpegProbe = null
        }
        return r
      }).catch((error) => ({ available: false, error: String(error?.message ?? error) }))
    }
    return ffmpegEnsurePromise
  }
  const probeFfmpeg = async ({ force = false } = {}) => {
    if (!force && ffmpegProbe !== null) return ffmpegProbe
    let probe = await detectFfmpeg()
    if (!probe.available) {
      const got = await ensureFfmpegOnce()
      if (got.available) probe = await detectFfmpeg()
      else probe = { ...probe, error: \`\${probe.error ?? ''}；\${got.error ?? ''}\`.replace(/^；/, '') }
    }
    ffmpegProbe = probe
    return ffmpegProbe
  }`
s = s.replace(oldProbe, newProbe)

fs.writeFileSync(p, s, 'utf8')
console.log('index.js: ffmpeg auto-provision wired')
