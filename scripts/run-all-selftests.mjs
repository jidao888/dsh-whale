/**
 * 跑全部自测并汇总。
 *
 * 为什么要有这个：前几轮改完后只跑了「自己觉得相关的几套」，
 * 漏掉了 discover-selftest —— 结果一个真实回归（新增需要 key 的源后
 * 「每个源都能列出模型」的旧断言失败）过了好几轮才被发现。
 *
 * 用法：node scripts/run-all-selftests.mjs
 * 退出码 0 = 全部通过（含显式 SKIP 的外部限流项）；非 0 = 有失败项。
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
// 顺序：纯模块 → 集成 → 真联网（最后跑，避免限流互相影响）
const order = [
  'eighteen-selftest.mjs',
  'projects-selftest.mjs',
  'rhythm-selftest.mjs',
  'affect-selftest.mjs',
  'memory-layers-selftest.mjs',
  'brain-selftest.mjs',
  'evolve-selftest.mjs',
  'growth-selftest.mjs',
  'health-selftest.mjs',
  'life-selftest.mjs',
  'render-selftest.mjs',
  'ui-contract-selftest.mjs',
  'input-selftest.mjs',
  'settings-selftest.mjs',
  'settings-sections-selftest.mjs',
  'autonomy-labels-selftest.mjs',
  'more-enum-labels-selftest.mjs',
  'settings-read-selftest.mjs',
  'portability-selftest.mjs',
  'learn-selftest.mjs',
  'stimulus-selftest.mjs',
  'influence-selftest.mjs',
  'security-selftest.mjs',
  'agenda-selftest.mjs',
  'credible-selftest.mjs',
  'reliability-selftest.mjs',
  'agency-selftest.mjs',
  'research-selftest.mjs',
  'upgrade-selftest.mjs',
  'state-route-selftest.mjs',
  'fresh-install-selftest.mjs',
  'ffmpeg-provision-selftest.mjs',
  'upgrade-source-selftest.mjs',
  'qq-login-selftest.mjs',
  'version-feed-selftest.mjs',
  'self-update-selftest.mjs',
  'commit-selftest.mjs',
  'work-promise-selftest.mjs',
  'work-promise-e2e-selftest.mjs',
  'qq-claim-guard-e2e-selftest.mjs',
  'speak-repeat-e2e-selftest.mjs',
  'speak-stash-e2e-selftest.mjs',
  'chat-unsupported-e2e-selftest.mjs',
  'work-history-catchup-e2e-selftest.mjs',
  'browse-report-e2e-selftest.mjs',
  'research-turn-e2e-selftest.mjs',
  'inner-selftest.mjs',
  'human-selftest.mjs',
  'qqchat-selftest.mjs',
  'inbox-selftest.mjs',
  'onebot-selftest.mjs',
  'chat-selftest.mjs',
  'sv-selftest.mjs',
  'video-selftest.mjs',
  'text-selftest.mjs',
]

const present = new Set(fs.readdirSync(dir).filter((n) => n.endsWith('-selftest.mjs') || n === 'net-e2e.mjs'))
const missing = order.filter((n) => !present.has(n))
if (missing.length > 0) console.log('注意：清单里有但不存在：' + missing.join(', '))
const extras = [...present].filter((n) => !order.includes(n))
if (extras.length > 0) console.log('注意：存在但没在清单里：' + extras.join(', '))

let failed = 0
for (const name of order) {
  if (!present.has(name)) continue
  const r = spawnSync(process.execPath, [path.join(dir, name)], { encoding: 'utf8', timeout: 300000 })
  const out = (r.stdout ?? '') + (r.stderr ?? '')
  const lastLine = out.trim().split(/\r?\n/).filter(Boolean).pop() ?? ''
  const exit = r.status ?? 1
  const mark = exit === 0 ? 'OK  ' : 'FAIL'
  if (exit !== 0) failed += 1
  console.log(`${mark} ${name.padEnd(28)} exit=${exit}  ${lastLine.slice(0, 90)}`)
  // 失败时把失败行打出来，方便定位
  if (exit !== 0) {
    for (const line of out.split(/\r?\n/)) {
      if (/FAIL|失败|!!!/i.test(line)) console.log('     ' + line.trim().slice(0, 180))
    }
  }
}

console.log('')
if (failed > 0) {
  console.log(`全套自测：${failed} 个脚本失败`)
  process.exit(1)
}
console.log(`全套自测：${order.filter((n) => present.has(n)).length} 个脚本全部通过`)
