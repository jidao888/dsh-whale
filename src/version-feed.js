/**
 * 版本检查的远端源：不只看 GitHub raw（国内经常连不上/超时），多源回退。
 *
 * 顺序：jsDelivr（cdn / fastly / gcore 三个节点）→ GitHub raw。
 * 取的是仓库里 package.json 的 version。任一个成功就返回，记录用的是哪个源。
 * 全部失败才抛错，并把每个源的失败原因拼在错误里（给设置页显示）。
 *
 * 单独成模块是为了能被自测直接注入 fetch、不用真网络。
 */
export const VERSION_URLS = [
  { id: 'jsdelivr', label: 'jsDelivr CDN', url: 'https://cdn.jsdelivr.net/gh/jidao888/dsh-whale@main/package.json' },
  { id: 'jsdelivr-fastly', label: 'jsDelivr Fastly', url: 'https://fastly.jsdelivr.net/gh/jidao888/dsh-whale@main/package.json' },
  { id: 'jsdelivr-gcore', label: 'jsDelivr Gcore', url: 'https://gcore.jsdelivr.net/gh/jidao888/dsh-whale@main/package.json' },
  { id: 'github-raw', label: 'GitHub raw', url: 'https://raw.githubusercontent.com/jidao888/dsh-whale/main/package.json' },
]

/** 简单比较 x.y.z（比字符串比较可靠：0.9.0 < 0.10.0）；不合法返回 null。 */
export function compareVersions(a, b) {
  const pa = String(a || '').replace(/^v/, '').split('.').map((x) => parseInt(x, 10))
  const pb = String(b || '').replace(/^v/, '').split('.').map((x) => parseInt(x, 10))
  if (pa.some((x) => Number.isNaN(x)) || pb.some((x) => Number.isNaN(x))) return null
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d !== 0) return d > 0 ? 1 : -1
  }
  return 0
}

/**
 * 取远端最新版本号。返回 { ok, version, source, sourceLabel, tried[], error }，永不抛。
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number, urls?: typeof VERSION_URLS }} [opts]
 */
export async function fetchLatestVersion({ fetchImpl = fetch, timeoutMs = 8000, urls = VERSION_URLS } = {}) {
  const tried = []
  for (const item of urls) {
    try {
      const res = await fetchImpl(item.url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'cache-control': 'no-cache' } })
      if (!res.ok) { tried.push({ source: item.id, error: 'HTTP ' + res.status }); continue }
      const body = await res.json()
      const version = String(body?.version || '').trim()
      if (!version) { tried.push({ source: item.id, error: '没读到版本号' }); continue }
      return { ok: true, version, source: item.id, sourceLabel: item.label, tried }
    } catch (error) {
      tried.push({ source: item.id, error: String(error?.message || error).slice(0, 80) })
    }
  }
  return { ok: false, version: '', source: '', sourceLabel: '', tried, error: `检查更新失败（${tried.length} 个源都连不上：${tried.map((t) => t.source + ' ' + t.error).join('；').slice(0, 200)}）` }
}
