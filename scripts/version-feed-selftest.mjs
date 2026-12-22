/**
 * 版本检查源自测：国内直连 GitHub raw 常超时，检查更新要能回退到 jsDelivr。
 * 注入假 fetch，不联网。
 */
import { VERSION_URLS, compareVersions, fetchLatestVersion } from '../src/version-feed.js'

let pass = 0, fail = 0
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; console.log(`  FAIL  ${label}  ${String(detail).slice(0, 240)}`) } }
const jsonRes = (obj, status = 200) => ({ ok: status < 400, status, json: async () => obj })

console.log('=== 1. 源列表 ===')
{
  check('至少有 3 个候选源', VERSION_URLS.length >= 3)
  check('第一顺位是 GitHub API（取到的是最新 main，没有 CDN 缓存）', VERSION_URLS[0].url.includes('api.github.com') && VERSION_URLS[0].api === true)
  check('jsDelivr 作为兜底（实测 1.5s 可达）', VERSION_URLS.some((x) => x.url.includes('cdn.jsdelivr.net')))
  check('保留 GitHub raw 作为兜底', VERSION_URLS.some((x) => x.url.includes('raw.githubusercontent.com')))
  check('全部取的是 package.json（版本号唯一来源）', VERSION_URLS.every((x) => x.url.includes('/package.json')))
}

console.log('')
console.log('=== 2. 第一源成功：一次请求搞定 ===')
{
  let calls = []
  // GitHub contents API 的返回：{ content: base64(package.json) }
  const apiBody = { content: Buffer.from(JSON.stringify({ version: '0.33.0' })).toString('base64'), encoding: 'base64' }
  const r = await fetchLatestVersion({ fetchImpl: async (url) => { calls.push(String(url)); return String(url).includes('api.github.com') ? jsonRes(apiBody) : jsonRes({ version: '0.33.0' }) } })
  check('拿到版本号（GitHub API 的 base64 解出来）', r.ok === true && r.version === '0.33.0')
  check('记录来源 source=github-api 给人看', r.source === 'github-api' && /GitHub API/.test(r.sourceLabel))
  check('只发了 1 次请求（不浪费）', calls.length === 1, calls.length)
}

console.log('')
console.log('=== 3. 模拟国内网络：raw 超时 / 前两个失败 → 自动回退 ===')
{
  let calls = []
  const fake = async (url) => {
    calls.push(String(url))
    if (url.includes('api.github.com') || url.includes('cdn.jsdelivr.net') || url.includes('fastly')) throw new Error('The operation was aborted due to timeout')
    if (url.includes('gcore.jsdelivr.net')) return jsonRes({ version: '0.33.1' })
    throw new Error('timeout')
  }
  const r = await fetchLatestVersion({ fetchImpl: fake })
  check('前两源失败仍拿到版本（回退到第三源）', r.ok === true && r.version === '0.33.1', JSON.stringify(r).slice(0, 200))
  check('来源是 gcore 节点', r.source === 'jsdelivr-gcore')
  check('失败记录在 tried 里（可诊断）', r.tried.length === 3 && r.tried.every((t) => t.error), JSON.stringify(r.tried).slice(0, 200))
  check('没去碰 raw（到 gcore 已经成功）', !calls.some((u) => u.includes('raw.githubusercontent.com')))
  check('先试了 GitHub API 再回退 jsDelivr', calls[0].includes('api.github.com') && calls[1].includes('cdn.jsdelivr.net'))
}

console.log('')
console.log('=== 4. 全部失败：如实报错、不假报「已是最新」 ===')
{
  const r = await fetchLatestVersion({ fetchImpl: async () => { throw new Error('fetch failed') } })
  check('ok=false', r.ok === false)
  check('错误里写清几个源都连不上', /5 个源都连不上/.test(r.error), r.error)
  check('错误里带每个源的名字', r.error.includes('github-api') && r.error.includes('jsdelivr') && r.error.includes('github-raw'))
  check('没有 version（调用方不会误判成「已最新」）', r.version === '')
  const r2 = await fetchLatestVersion({ fetchImpl: async () => jsonRes({ name: 'no-version' }) })
  check('200 但没版本号 → 视为失败', r2.ok === false && r2.version === '')
  const r3 = await fetchLatestVersion({ fetchImpl: async () => jsonRes({}, 404) })
  check('404 → 视为失败（不是去读空包）', r3.ok === false && /HTTP 404/.test(JSON.stringify(r3.tried)))
}

console.log('')
console.log('=== 5. 版本比较：0.9.0 < 0.10.0（字符串比较会错） ===')
{
  check('0.10.0 比 0.9.0 新', compareVersions('0.10.0', '0.9.0') === 1)
  check('0.32.1 与 0.32.1 相同', compareVersions('0.32.1', '0.32.1') === 0)
  check('0.32.1 比 0.32.10 旧', compareVersions('0.32.1', '0.32.10') === -1)
  check('带 v 前缀也能比', compareVersions('v1.2.3', '1.2.3') === 0)
  check('不合法版本号返回 null（不瞎比）', compareVersions('abc', '1.0.0') === null)
}

console.log('')
console.log('=== 6. 接线：index.js 的版本检查用多源、报错记来源 ===')
{
  const fs = await import('node:fs')
  const path = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
  const idx = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8')
  check('index.js import 了 fetchLatestVersion', (idx.includes("from './src/version-feed.js'") || idx.includes("loadSrc('version-feed.js')")))
  check('checkByVersion 不再自己 fetch raw 单个 URL', !idx.includes("const res = await fetch(url)") && idx.includes('await fetchLatestVersion()'))
  check('upstream 记录 source（设置页能说数据来自哪）', idx.includes('source: found.source'))
  check('新模块在 src 下随包发布', fs.existsSync(path.join(ROOT, 'src/version-feed.js')))
}

console.log('')
console.log(`通过 ${pass}，失败 ${fail}`)
process.exit(fail === 0 ? 0 : 1)
