/**
 * 插件自己升级自己：没有 .git（插件面板/命令行从仓库装的）时的「直接升级」。
 *
 * 为什么要有：之前这种安装方式只能检查出版本落后，然后让用户回插件面板重装。
 * 用户要的是「用户可以直接在插件升级」——所以现在真去下载新版本、校验、替换代码文件。
 *
 * 做法（保守，不碰用户数据）：
 *   1. 下载新版本 tarball（jsDelivr 的 GitHub 归档：https://cdn.jsdelivr.net/gh/jidao888/dsh-whale@main/）
 *      ——不用系统 tar 命令（Windows 自带 bsdtar 不可靠），自己解 gzip + tar（只支持常规文件，够用）
 *   2. 校验：新版本 package.json 解析得了、version 比当前新、关键文件都在（index.js/client.js/src/…）
 *   3. 备份当前代码目录到 <data>/upgrade-backup/<时间戳>/（只在数据目录里，不动安装位置之外的任何东西）
 *   4. 写新文件：先收集完整列表 → 逐个写临时文件再 rename；写失败就用备份回滚
 *   5. 不删用户自己的东西（data 目录不在这里），只覆盖插件包内文件；新版本多出来的文件会写上，旧版本名下有而新版没有的也不删（无害）
 *
 * 验证：只做「结构+版本」校验，不在这里跑全套自测（跑完再替换要处理跨平台、耗时长）。
 *       升级完成后的新代码要等 DSH 重载/重启插件才会真正生效——会在结果里明确告诉用户。
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'

/** git 的 blob 哈希：sha1("blob " + 字节数 + "\0" + 内容)。GitHub 文件树里给的就是这个 sha。 */
export function gitBlobSha(buf) {
  return crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex')
}

/** 从 tar buffer 里列出条目（POSIX ustar + GNU 长文件名 'L' 前缀）。返回 [{ name, type, size, offset }]，异常时抛错。 */
export function parseTar(buf) {
  const out = []
  let off = 0
  let longName = ''
  while (off + 512 <= buf.length) {
    const header = buf.subarray(off, off + 512)
    if (header.every((b) => b === 0)) break
    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '')
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '')
    let name = prefix ? prefix + '/' + rawName : rawName
    const sizeField = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim()
    const size = sizeField ? parseInt(sizeField, 8) : 0
    if (!Number.isFinite(size) || size < 0) throw new Error('tar 头损坏')
    const typeFlag = String.fromCharCode(header[156] || 48)
    const dataStart = off + 512
    if (typeFlag === 'L') { longName = buf.subarray(dataStart, dataStart + size).toString('utf8').replace(/\0.*$/, ''); off = dataStart + Math.ceil(size / 512) * 512; continue }
    if (typeFlag === 'x' || typeFlag === 'g') { off = dataStart + Math.ceil(size / 512) * 512; continue }
    if (longName) { name = longName; longName = '' }
    out.push({ name, type: typeFlag === '0' || typeFlag === '\0' || typeFlag === '48' ? 'file' : typeFlag === '5' ? 'dir' : 'other', size, offset: dataStart })
    off = dataStart + Math.ceil(size / 512) * 512
  }
  return out
}

/** 解 gzip → 列 tar → 去掉最顶层的 `<repo>-<ref>/` 前缀。返回 Map<相对路径, Buffer>（只含文件）。 */
export function extractTarGz(gzBuffer) {
  const tar = zlib.gunzipSync(gzBuffer)
  const entries = parseTar(tar)
  const files = new Map()
  // 顶层目录名从第一个文件条目推（GitHub 归档是 dsh-whale-<sha>/）
  let top = ''
  for (const e of entries) { if (e.type === 'file' && e.name.includes('/')) { top = e.name.split('/')[0] + '/'; break } }
  for (const e of entries) {
    if (e.type !== 'file') continue
    let name = e.name
    if (top && name.startsWith(top)) name = name.slice(top.length)
    name = name.replace(/^\.?\//, '')
    if (!name || name.startsWith('..') || name.includes('/../') || path.isAbsolute(name) || name.includes(':')) continue
    files.set(name, tar.subarray(e.offset, e.offset + e.size))
  }
  return files
}

/** 新版本文件够不够（入口、客户端、src、manifest 都在才敢换）。 */
export function validateNewVersion(files, currentVersion = '', { partial = false } = {}) {
  const need = ['index.js', 'client.js', 'package.json', 'cordis.patch.yml'].concat(partial ? [] : ['src'])
  for (const n of need) {
    if (n === 'src') { if (![...files.keys()].some((k) => k.startsWith('src/') && k.endsWith('.js'))) return { ok: false, error: '新版本里缺 src/' } }
    else if (!files.has(n)) return { ok: false, error: `新版本里缺 ${n}` }
  }
  let pkg
  try { pkg = JSON.parse(files.get('package.json').toString('utf8')) } catch { return { ok: false, error: '新版本 package.json 不是合法 JSON' } }
  const version = String(pkg?.version || '')
  if (!version) return { ok: false, error: '新版本没有版本号' }
  const cmp = compareSemver(version, currentVersion)
  if (cmp !== null && currentVersion && cmp <= 0) return { ok: false, error: `新版本 ${version} 不比当前 ${currentVersion} 新，不覆盖` }
  return { ok: true, version, files: files.size }
}

/** 简单 x.y.z 比较；不合法返回 null。 */
export function compareSemver(a, b) {
  const pa = String(a || '').replace(/^v/, '').split('.').map((x) => parseInt(x, 10))
  const pb = String(b || '').replace(/^v/, '').split('.').map((x) => parseInt(x, 10))
  if (!pa.length || !pb.length || pa.some(Number.isNaN) || pb.some(Number.isNaN)) return null
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0 ? 1 : -1 }
  return 0
}

/** 列出已安装的代码文件（相对路径）：只动包内文件，跳过 .git 与 node_modules。 */
export function listInstalledFiles(dir, { skip = ['.git', 'node_modules', 'state.json', 'memory.json'] } = {}) {
  const out = []
  const walk = (rel) => {
    const abs = path.join(dir, rel)
    let ents = []
    try { ents = fs.readdirSync(abs, { withFileTypes: true }) } catch { return }
    for (const e of ents) {
      const r = rel ? rel + '/' + e.name : e.name
      if (skip.includes(e.name)) continue
      if (e.isDirectory()) walk(r)
      else if (e.isFile()) out.push(r)
    }
  }
  walk('')
  return out
}

/**
 * 把新版本文件写进代码目录（带备份与回滚）。返回 { ok, changed:[], backupDir, error }。
 * 只写 newFiles 里有的 + 当前目录里已有且不在新版本里的文件不动。
 */
export function applyFiles({ filesDir, newFiles, backupRoot }) {
  const changed = []
  const oldList = listInstalledFiles(filesDir)
  let backupDir = ''
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    backupDir = path.join(backupRoot, stamp)
    for (const rel of oldList) {
      const dst = path.join(backupDir, rel)
      fs.mkdirSync(path.dirname(dst), { recursive: true })
      fs.copyFileSync(path.join(filesDir, rel), dst)
    }
  } catch (error) { return { ok: false, changed, backupDir: '', error: '备份当前版本失败：' + String(error?.message || error) } }
  try {
    for (const [rel, buf] of newFiles) {
      if (rel === 'state.json' || rel === 'memory.json' || rel.startsWith('.git/')) continue
      const abs = path.join(filesDir, rel)
      fs.mkdirSync(path.dirname(abs), { recursive: true })
      const tmp = abs + '.whale-new'
      fs.writeFileSync(tmp, buf)
      fs.renameSync(tmp, abs)
      changed.push(rel)
    }
    return { ok: true, changed, backupDir, error: '' }
  } catch (error) {
    // 回滚：把备份里的旧文件写回去
    let rolledBack = false
    try {
      for (const rel of oldList) {
        const src = path.join(backupDir, rel)
        if (fs.existsSync(src)) fs.copyFileSync(src, path.join(filesDir, rel))
      }
      rolledBack = true
    } catch {}
    return { ok: false, changed, backupDir, error: `写新版本失败：${String(error?.message || error)}${rolledBack ? '（已用备份回滚）' : '（回滚也失败，请手动恢复备份目录）'}`, rolledBack }
  }
}

/** tarball 地址候选（多源，与版本检查一致）。 */
export const TARBALL_URLS = [
  { id: 'jsdelivr', url: 'https://cdn.jsdelivr.net/gh/jidao888/dsh-whale@main/' },
  { id: 'jsdelivr-fastly', url: 'https://fastly.jsdelivr.net/gh/jidao888/dsh-whale@main/' },
  { id: 'jsdelivr-gcore', url: 'https://gcore.jsdelivr.net/gh/jidao888/dsh-whale@main/' },
  { id: 'codeload', url: 'https://codeload.github.com/jidao888/dsh-whale/tar.gz/refs/heads/main' },
]

/** 下载归档并取出文件（多源回退）。返回 { ok, files(Map), source, error }，永不抛。 */
export async function downloadNewVersion({ fetchImpl = fetch, timeoutMs = 60000, urls = TARBALL_URLS } = {}) {
  const errors = []
  for (const item of urls) {
    try {
      const res = await fetchImpl(item.url, { signal: AbortSignal.timeout(timeoutMs) })
      if (!res.ok) { errors.push(`${item.id}: HTTP ${res.status}`); continue }
      const buf = Buffer.from(await res.arrayBuffer())
      if (!buf.length || buf[0] !== 0x1f || buf[1] !== 0x8b) { errors.push(`${item.id}: 不是 gzip 数据`); continue }
      const files = extractTarGz(buf)
      if (files.size < 5 || !files.has('package.json') || !files.has('index.js')) { errors.push(`${item.id}: 归档不完整（${files.size} 个文件）`); continue }
      return { ok: true, files, source: item.id, error: '' }
    } catch (error) { errors.push(`${item.id}: ${String(error?.message || error).slice(0, 80)}`) }
  }
  return { ok: false, files: new Map(), source: '', error: `下载新版本失败：${errors.join('；').slice(0, 240)}` }
}


/**
 * 「自升级」的下载：先问 GitHub API 要 main 的提交 sha 和整棵文件树（带每个文件的大小），
 * 只下本地没有或大小不一致的文件，每个文件走 jsDelivr 的 @sha 地址（固定到同一次提交，不会半新半旧）。
 *
 * 为什么不用整包：实测 codeload tar.gz 8MB 要 63~313 秒、还会被 undici 掐断；jsDelivr 单文件 ~1.5 秒，
 * 版本升级通常只改十几个文件。为什么要固定 sha：jsDelivr 的 @main 有缓存，清单和文件可能不同步。
 *
 * 返回 { ok, files(Map<相对路径, Buffer>), source, skipped, total, sha, error }。
 */
export const GITHUB_API = 'https://api.github.com/repos/jidao888/dsh-whale'
const GH_HEADERS = { 'user-agent': 'dsh-whale-updater', accept: 'application/vnd.github+json' }

export async function fetchGithubTree({ fetchImpl = fetch, timeoutMs = 20000, sha = '' } = {}) {
  const get = async (url) => {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs), headers: GH_HEADERS })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    return res.json()
  }
  let commit = sha
  if (!commit) { const c = await get(GITHUB_API + '/commits/main'); commit = String(c?.sha || ''); if (!commit) throw new Error('没拿到提交 sha') }
  const tree = await get(GITHUB_API + '/git/trees/' + commit + '?recursive=1')
  const blobs = (Array.isArray(tree?.tree) ? tree.tree : []).filter((x) => x.type === 'blob').map((x) => ({ path: String(x.path || ''), size: Number(x.size) || 0, sha: String(x.sha || '') })).filter((x) => x.path)
  if (blobs.length < 10) throw new Error('文件树条数太少（' + blobs.length + '）')
  return { sha: commit, truncated: !!tree.truncated, blobs }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) { const i = next++; if (i >= items.length) return; out[i] = await fn(items[i], i) }
  })
  await Promise.all(workers)
  return out
}

export async function downloadNewVersionListing({ filesDir, fetchImpl = fetch, concurrency = 6, timeoutMs = 25000 } = {}) {
  let sha = ''
  try {
    const { sha: s, blobs } = await fetchGithubTree({ fetchImpl, timeoutMs })
    sha = s
    const always = new Set(['package.json', 'index.js', 'client.js', 'cordis.patch.yml'])
    const skip = (p) => !p || p.endsWith('/') || p.startsWith('.git/') || p === 'state.json' || p === 'memory.json' || p.includes('/node_modules/')
    const need = []
    for (const f of blobs) {
      if (skip(f.path)) continue
      // 以前只比文件大小：改几个字但字节数没变的文件会被当成「没变」跳过——
      // 升级完还是旧代码，版本号却已经是新的。现在按 git blob sha 比内容；sha 缺失的退回按大小比。
      let localOk = false
      try {
        const local = fs.readFileSync(path.join(filesDir, f.path))
        localOk = f.sha ? gitBlobSha(local) === f.sha : local.length === f.size
      } catch { localOk = false }
      if (always.has(f.path) || !localOk) need.push(f)
    }
    const base = 'https://cdn.jsdelivr.net/gh/jidao888/dsh-whale@' + sha + '/'
    const pick = (f, buf) => (buf && (!f.sha || gitBlobSha(buf) === f.sha) ? buf : null)
    const fetchOne = async (f) => {
      const rel = f.path
      const encoded = rel.split('/').map(encodeURIComponent).join('/')
      try {
        const res = await fetchImpl(base + encoded, { signal: AbortSignal.timeout(timeoutMs) })
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer())
          if (buf.length > 0) {
            // 下载到的内容要对得上文件树的 sha（CDN 缓存串版本、半截文件都拦下，再去 contents API 试一次）
            if (pick(f, buf)) return buf
          }
        }
      } catch {}
      // 备用：GitHub contents API（base64）
      try {
        const res = await fetchImpl(GITHUB_API + '/contents/' + encoded + '?ref=' + sha, { signal: AbortSignal.timeout(timeoutMs), headers: GH_HEADERS })
        if (res.ok) { const j = await res.json(); if (j && j.content) return pick(f, Buffer.from(String(j.content).replace(/\s+/g, ''), 'base64')) }
      } catch {}
      return null
    }
    const results = await mapLimit(need, concurrency, async (f) => {
      const buf = await fetchOne(f)
      return { rel: f.path, buf }
    })
    const files = new Map()
    const failed = []
    for (const r of results) { if (r.buf) files.set(r.rel, r.buf); else failed.push(r.rel) }
    if (failed.length) return { ok: false, files, source: 'github-api+jsdelivr', skipped: blobs.length - need.length, total: blobs.length, sha, error: '下载文件失败（' + failed.length + ' 个）：' + failed.slice(0, 3).join('、') }
    return { ok: true, files, source: 'github-api+jsdelivr', skipped: blobs.length - need.length, total: blobs.length, sha, error: '' }
  } catch (error) {
    return { ok: false, files: new Map(), source: 'github-api+jsdelivr', skipped: 0, total: 0, sha, error: '读不到 GitHub 文件树：' + String(error?.message || error).slice(0, 160) }
  }
}
