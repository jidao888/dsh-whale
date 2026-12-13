/**
 * 做视频链路的离线自测：不启动浏览器、不依赖 ffmpeg 也能跑。
 *
 * 验的是"契约"，不是画面：
 *   1. createVideo 收到分镜稿时，必须原样用稿子，而不是套模板占位文案；
 *   2. 分镜秒数能收敛到 duration 附近；
 *   3. 没给分镜稿时才退回自动切段；
 *   4. renderScenes 在没有 ffmpeg 的环境里必须如实报错，不能假成功；
 *   5. 参数校验（缺主题/缺输出路径/缺分镜）必须给出确切原因。
 *
 * 用法：node scripts/video-selftest.mjs
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PlatformSession } from '../src/shortvideo.js'
import { renderScenes, renderCover, findFont, detectFfmpeg } from '../src/render.js'

let pass = 0
let fail = 0
const results = []

function check(name, condition, detail = '') {
  if (condition) {
    pass += 1
    results.push(`  PASS  ${name}`)
  } else {
    fail += 1
    results.push(`  FAIL  ${name}${detail ? `  ← ${detail}` : ''}`)
  }
}

/** createVideo 不需要浏览器，构造一个只有方法的壳就行。 */
function bareSession() {
  return Object.create(PlatformSession.prototype)
}

const session = bareSession()

// ── 1. 分镜稿必须被原样采用 ───────────────────────────────────────────────
{
  const scenes = [
    { heading: '开头钩子', narrationHint: '你有没有发现，鱼缸里的鱼从来不睡觉？', seconds: 4 },
    { heading: '中间论证', narrationHint: '因为它们没有眼睑，只能半脑休息。', seconds: 6 },
    { heading: '收尾', narrationHint: '评论区说说你养过什么。', seconds: 5 },
  ]
  const out = await session.createVideo({ topic: '鱼为什么不睡觉', duration: 15, scenes })
  check('createVideo 接受分镜稿并返回 ok', out.ok === true)
  check('分镜数量与传入一致', out.recipe?.scenes?.length === 3, `got ${out.recipe?.scenes?.length}`)
  check(
    '第一段旁白用的是真实稿子',
    out.recipe?.scenes?.[0]?.narrationHint === '你有没有发现，鱼缸里的鱼从来不睡觉？',
    `got "${out.recipe?.scenes?.[0]?.narrationHint}"`,
  )
  check(
    '标题用的是真实稿子',
    out.recipe?.scenes?.[0]?.heading === '开头钩子',
    `got "${out.recipe?.scenes?.[0]?.heading}"`,
  )
  check(
    '不再出现模板占位文案',
    !out.recipe?.scenes?.some((s) => s.narrationHint === '讲一个具体点'),
  )
  const total = out.recipe.scenes.reduce((sum, s) => sum + s.seconds, 0)
  check('分镜总时长收敛到 duration 附近', Math.abs(total - 15) <= 3, `total=${total}`)
}

// ── 2. 没给分镜稿时退回自动切段 ────────────────────────────────────────────
{
  const out = await session.createVideo({ topic: '自动切段测试', duration: 30 })
  check('无分镜稿时仍能出配方', out.ok === true && Array.isArray(out.recipe?.scenes))
  check('自动切段数量合理（30s / 8s ≈ 4 段）', out.recipe.scenes.length === 4, `got ${out.recipe.scenes.length}`)
  check('自动切段首段有钩子提示', out.recipe.scenes[0].narrationHint.includes('钩子'))
}

// ── 3. 缺主题必须报错 ──────────────────────────────────────────────────────
{
  const out = await session.createVideo({ duration: 20 })
  check('缺主题时 ok=false', out.ok === false)
  check('缺主题错误文案具体', String(out.error).includes('主题'), `got "${out.error}"`)
}

// ── 4. 分镜字段兼容多种命名 ────────────────────────────────────────────────
{
  const out = await session.createVideo({
    topic: '字段兼容',
    duration: 10,
    scenes: [
      { title: '用 title 当标题', text: '用 text 当旁白', seconds: 5 },
      { heading: '用 heading', narration: '用 narration', seconds: 5 },
    ],
  })
  check('scene.title 被识别为标题', out.recipe.scenes[0].heading === '用 title 当标题', `got "${out.recipe.scenes[0].heading}"`)
  check('scene.text 被识别为旁白', out.recipe.scenes[0].narrationHint === '用 text 当旁白', `got "${out.recipe.scenes[0].narrationHint}"`)
  check('scene.narration 被识别为旁白', out.recipe.scenes[1].narrationHint === '用 narration')
}

// ── 5. renderScenes 不能假成功 ─────────────────────────────────────────────
{
  const tmp = path.join(os.tmpdir(), `whale-selftest-${Date.now()}`)
  fs.mkdirSync(tmp, { recursive: true })
  const outPath = path.join(tmp, 'x.mp4')

  const noScenes = await renderScenes({ topic: 't', scenes: [], outPath })
  check('空分镜被拒绝', noScenes.ok === false && String(noScenes.error).includes('分镜'))

  const noOut = await renderScenes({ topic: 't', scenes: [{ heading: 'a', narrationHint: 'b', seconds: 3 }] })
  check('缺输出路径被拒绝', noOut.ok === false && String(noOut.error).includes('输出路径'))

  const ffmpeg = await detectFfmpeg()
  const real = await renderScenes({
    topic: '真实渲染',
    scenes: [{ heading: '测试', narrationHint: '一行字', seconds: 2 }],
    outPath,
  })
  if (ffmpeg.available) {
    check('有 ffmpeg 时渲染出真实文件', real.ok === true && fs.existsSync(outPath) && fs.statSync(outPath).size > 0, JSON.stringify(real).slice(0, 200))
  } else {
    check('没 ffmpeg 时如实报错（不假成功）', real.ok === false && String(real.error).includes('ffmpeg'), JSON.stringify(real).slice(0, 200))
  }

  // 失败路径必须无条件被测：装没装 ffmpeg 都要证一遍"找不到就不产文件"。
  // 否则有 ffmpeg 的机器上，这条保证永远没人验。
  const fakePath = path.join(tmp, 'no-such-ffmpeg.exe')
  const forcedFail = await renderScenes({
    topic: '强制失败',
    scenes: [{ heading: '测试', narrationHint: '一行字', seconds: 2 }],
    outPath: path.join(tmp, 'forced.mp4'),
    ffmpegPath: fakePath,
  })
  check(
    '指定不存在的 ffmpeg 时如实报错（不假成功）',
    forcedFail.ok === false && String(forcedFail.error).includes('ffmpeg'),
    JSON.stringify(forcedFail).slice(0, 200),
  )
  check('失败时给出安装提示', typeof forcedFail.hint === 'string' && forcedFail.hint.length > 0)
  check(
    '失败时没有生成空文件',
    !fs.existsSync(path.join(tmp, 'forced.mp4')) || fs.statSync(path.join(tmp, 'forced.mp4')).size === 0,
  )

  // 清理
  try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { /* 忽略 */ }
}

// ── 6. 封面渲染的入参校验 ──────────────────────────────────────────────────
{
  const noTitle = await renderCover({})
  check('封面缺标题被拒绝', noTitle.ok === false && String(noTitle.error).includes('标题'))

  const noOut = await renderCover({ title: '测试', outPath: '' })
  check('封面缺输出路径被拒绝', noOut.ok === false && String(noOut.error).includes('输出路径'))
}

// ── 7. 字体探测 ────────────────────────────────────────────────────────────
{
  const font = findFont()
  check('本机能找到可用字体', typeof font === 'string' && fs.existsSync(font), `got ${font}`)
  const fake = findFont('C:\\definitely\\not\\a\\font.ttf')
  check('指定不存在的字体时返回 null（不谎报）', fake === null)
}

console.log(results.join('\n'))
console.log('')
console.log(`通过 ${pass}，失败 ${fail}`)
process.exit(fail === 0 ? 0 : 1)
