import fs from 'node:fs'
const must = (c, m) => { if (!c) { console.error('MISS: ' + m); process.exit(1) } }

// 1) 默认设置：shortvideo.autoDownloadFfmpeg 默认开（保持只装插件就能用）
{
  const p = 'E:/DSH/whale/index.js'
  let s = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')
  if (!s.includes("autoDownloadFfmpeg")) {
    must(s.includes('    makeEnabled: true,\n'), 'shortvideo default anchor')
    s = s.replace('    makeEnabled: true,\n', '    makeEnabled: true,\n    // 本机没有 ffmpeg 时，首次做视频/封面自动下载一份到数据目录（约 80MB，需联网；不想下就关掉）\n    autoDownloadFfmpeg: true,\n')
    // probeFfmpeg: 尊重开关
    must(s.includes('    if (!probe.available) {\n      const got = await ensureFfmpegOnce()'), 'ensure call anchor')
    s = s.replace('    if (!probe.available) {\n      const got = await ensureFfmpegOnce()', '    if (!probe.available && settings().shortvideo.autoDownloadFfmpeg !== false) {\n      const got = await ensureFfmpegOnce()')
    fs.writeFileSync(p, s, 'utf8')
    console.log('index.js: autoDownloadFfmpeg setting added')
  } else console.log('index.js already has autoDownloadFfmpeg')
}

// 2) 客户端：给全部设置页加中文标签
{
  const p = 'E:/DSH/whale/client.js'
  let s = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')
  if (!s.includes("'shortvideo.autoDownloadFfmpeg'")) {
    // 找一个已有 shortvideo 标签行
    const m = s.match(/^\s*'shortvideo\.[\w.]+':.*$/m)
    must(Boolean(m), 'existing shortvideo label')
    const line = m[0]
    s = s.replace(line, line + "\n  'shortvideo.autoDownloadFfmpeg': '没有 ffmpeg 时自动下载（约 80MB）',")
    fs.writeFileSync(p, s, 'utf8')
    console.log('client.js: label added')
  } else console.log('client.js already has label')
}
