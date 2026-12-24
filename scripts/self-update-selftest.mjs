/**
 * 「直接在插件里升级」自测。
 *
 * 背景：从插件面板/命令行装的插件没有 .git，以前只能比出版本落后、让用户回去重装。
 * 现在 src/self-update.js 会：下载新版本归档 → 解包 → 校验 → 备份当前代码 → 写新文件（失败回滚）。
 * 这里用自己写的 tar 打包小样测每个环节，不依赖系统 tar、不联网。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { parseTar, extractTarGz, validateNewVersion, applyFiles, listInstalledFiles, downloadNewVersion, compareSemver, TARBALL_URLS, downloadNewVersionListing, gitBlobSha } from '../src/self-update.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
let pass = 0, fail = 0
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; console.log(`  FAIL  ${label}  ${String(detail).slice(0, 260)}`) } }

/** 手工打一个 tar（ustar，含一个长文件名 'L' 条目，验证解包器能处理）。 */
function makeTar(files, topDir = 'dsh-whale-abc123/') {
  const blocks = []
  const add = (name, data) => {
    const header = Buffer.alloc(512)
    header.write(name.slice(0, 100), 0, 'utf8')
    header.write('0000644\0', 100, 'ascii')
    header.write('0000000\0', 124, 'ascii')
    header.write((data.length).toString(8).padStart(11, '0') + '\0', 124, 'ascii')
    header.write('00000000000\0', 136, 'ascii')
    header.write('        ', 148, 'ascii')
    header.write('0', 156, 'ascii')
    header.write('ustar\0', 257, 'ascii')
    header.write('00', 263, 'ascii')
    blocks.push(header, data)
    const pad = (512 - (data.length % 512)) % 512
    if (pad) blocks.push(Buffer.alloc(pad))
  }
  const LONG = 'src/very-long-file-name-that-is-longer-than-one-hundred-characters-zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz.js'
  for (const [rel, content] of Object.entries(files)) {
    const data = Buffer.from(content)
    const full = topDir + rel
    if (full.length > 100) {
      const long = Buffer.from(full + '\0')
      const header = Buffer.alloc(512)
      header.write('././@LongLink', 0, 'ascii')
      header.write('0000000\0', 124, 'ascii')
      header.write((long.length).toString(8).padStart(11, '0') + '\0', 124, 'ascii')
      header.write('L', 156, 'ascii')
      header.write('ustar\0', 257, 'ascii')
      blocks.push(header, long, Buffer.alloc((512 - (long.length % 512)) % 512))
      add(full.slice(0, 99) + '\0', data)
    } else add(full, data)
  }
  blocks.push(Buffer.alloc(1024))
  return Buffer.concat(blocks)
}
const gz = (files) => zlib.gzipSync(makeTar(files))

const goodFiles = {
  'package.json': JSON.stringify({ name: 'dsh-whale', version: '0.34.0' }),
  'index.js': 'export const v = 34\n',
  'client.js': 'export const c = 34\n',
  'cordis.patch.yml': '[]\n',
  'src/a.js': 'export const a = 1\n',
}
goodFiles['src/very-long-file-name-that-is-longer-than-one-hundred-characters-zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz.js'] = 'export const long = 1\n'

console.log('=== 1. 解包（自己解 gzip+tar，不依赖系统 tar） ===')
{
  const f = extractTarGz(gz(goodFiles))
  check('解出 6 个文件', f.size === 6, f.size)
  check('去掉顶层目录前缀', f.has('package.json') && f.has('index.js') && ![...f.keys()].some((k) => k.startsWith('dsh-whale-abc123')))
  check('文件内容逐字节一致', f.get('package.json').toString() === goodFiles['package.json'])
  check('能解 GNU 长文件名（>100 字符）', [...f.keys()].some((k) => k.startsWith('src/very-long') && k.endsWith('.js')))
  const evil = extractTarGz(gz({ '../evil.txt': 'x', 'ok.txt': 'y' }))
  check('拒绝 .. 路径穿越', ![...evil.keys()].some((k) => k.includes('..')))
}

console.log('')
console.log('=== 2. 校验新版本（不合格就不敢换） ===')
{
  const ok = validateNewVersion(filesOf(goodFiles), '0.33.0')
  check('完整 + 版本更新 → 通过，版本 0.34.0', ok.ok === true && ok.version === '0.34.0', JSON.stringify(ok))
  check('版本不比当前新 → 拒绝', validateNewVersion(filesOf(goodFiles), '0.34.0').ok === false)
  check('版本号更旧 → 拒绝', validateNewVersion(filesOf(goodFiles), '0.40.0').ok === false)
  const noIndex = filesOf(goodFiles); noIndex.delete('index.js')
  check('缺 index.js → 拒绝', validateNewVersion(noIndex, '0.33.0').ok === false && /index\.js/.test(validateNewVersion(noIndex, '0.33.0').error))
  const noSrc = filesOf(goodFiles); noSrc.delete('src/a.js'); noSrc.delete('src/very-long-file-name-that-is-longer-than-one-hundred-characters-zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz.js')
  check('缺 src → 拒绝', validateNewVersion(noSrc, '0.33.0').ok === false && /src/.test(validateNewVersion(noSrc, '0.33.0').error))
  const badJson = filesOf(goodFiles); badJson.set('package.json', Buffer.from('{not json'))
  check('package.json 坏了 → 拒绝', validateNewVersion(badJson, '0.33.0').ok === false)
  check('semver 比较：0.9.0 < 0.10.0', compareSemver('0.9.0', '0.10.0') === -1)
}
function filesOf(obj) { const m = new Map(); for (const [k, v] of Object.entries(obj)) m.set(k, Buffer.from(v)); return m }

console.log('')
console.log('=== 3. 备份 + 覆盖 + 不动用户数据 ===')
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-su-'))
  const dir = path.join(tmp, 'plugin'); const backupRoot = path.join(tmp, 'data', 'upgrade-backup')
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version: '0.33.0' }))
  fs.writeFileSync(path.join(dir, 'index.js'), 'old index')
  fs.writeFileSync(path.join(dir, 'client.js'), 'old client')
  fs.writeFileSync(path.join(dir, 'src', 'a.js'), 'old a')
  fs.writeFileSync(path.join(dir, 'state.json'), '{"keep":true}')      // 用户数据：不能动、不该备份进代码备份也行但不影响
  fs.writeFileSync(path.join(dir, 'memory.json'), '{"m":1}')
  const res = applyFiles({ filesDir: dir, newFiles: filesOf(goodFiles), backupRoot })
  check('applyFiles 成功', res.ok === true && res.changed.length === 6, JSON.stringify(res).slice(0, 200))
  check('新 package.json 已换上（0.34.0）', JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version === '0.34.0')
  check('index.js / src/a.js 是新内容', fs.readFileSync(path.join(dir, 'index.js'), 'utf8') === 'export const v = 34\n' && fs.readFileSync(path.join(dir, 'src', 'a.js'), 'utf8') === 'export const a = 1\n')
  check('新增文件也写上（src/very-long…js）', fs.existsSync(path.join(dir, 'src', 'very-long-file-name-that-is-longer-than-one-hundred-characters-zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz.js')))
  check('用户 state.json 原样没动', fs.readFileSync(path.join(dir, 'state.json'), 'utf8') === '{"keep":true}')
  check('备份目录里有旧 index.js（可恢复）', fs.existsSync(path.join(res.backupDir, 'index.js')) && fs.readFileSync(path.join(res.backupDir, 'index.js'), 'utf8') === 'old index')
  const leftovers = listInstalledFiles(dir).filter((x) => x.endsWith('.whale-new'))
  check('没有残留临时文件', leftovers.length === 0, leftovers.join(','))
  // 再 apply 一次（同版本）也不炸
  const res2 = applyFiles({ filesDir: dir, newFiles: filesOf(goodFiles), backupRoot })
  check('重复 apply 幂等（成功）', res2.ok === true)
  fs.rmSync(tmp, { recursive: true, force: true })
}

console.log('')
console.log('=== 4. 下载：多源回退；不是 gzip / 404 都识别 ===')
{
  const good = gz(goodFiles)
  const fake = async (url) => { if (String(url).includes('cdn.jsdelivr.net')) throw new Error('timeout'); return { ok: true, status: 200, arrayBuffer: async () => good.buffer.slice(good.byteOffset, good.byteOffset + good.byteLength) } }
  const r = await downloadNewVersion({ fetchImpl: fake, urls: TARBALL_URLS })
  check('第一源失败 → 用第二源拿到归档', r.ok === true && r.source === 'jsdelivr-fastly', r.source)
  check('文件解出来了', r.files.size === 6)
  const html = Buffer.from('<html>not gzip</html>')
  const r2 = await downloadNewVersion({ fetchImpl: async () => ({ ok: true, status: 200, arrayBuffer: async () => html }), urls: TARBALL_URLS })
  check('返回 HTML 而不是 gzip → 当失败处理', r2.ok === false && /不是 gzip/.test(r2.error), r2.error.slice(0, 120))
  const r3 = await downloadNewVersion({ fetchImpl: async () => ({ ok: false, status: 404 }), urls: TARBALL_URLS.slice(0, 1) })
  check('404 → 失败并写明 HTTP 404', r3.ok === false && /HTTP 404/.test(r3.error))
  check('恰好 4 个下载源（3 CDN + codeload）', TARBALL_URLS.length === 4 && TARBALL_URLS.some((x) => x.url.includes('codeload.github.com')))
}

console.log('')
console.log('=== 5. 接线：/upgrades/pull 对非 git 安装会真升级；界面显示结果 ===')
{
  const idx = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8')
  const client = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
  check('index import 了 self-update 的下载/校验/写入', idx.includes('downloadNewVersion') && idx.includes('downloadNewVersionListing') && idx.includes('validateNewVersion') && idx.includes('applyFiles'))
  check('升级先走增量下载（清单），失败才下整包', idx.includes('downloadNewVersionListing({ filesDir: pluginDir })') && /if \(!dl\.ok\) \{[\s\S]{0,200}downloadNewVersion\(\{\}\)/.test(idx))
  check('非 git 安装走 doUpgrade:true', idx.includes('checkByVersion({ doUpgrade: true })'))
  check('升级结果里有 upgraded/from/to/reloadNeeded/backupDir', ['upgraded: true', 'reloadNeeded: true', 'backupDir: res.backupDir'].every((x) => idx.includes(x)))
  check('提示里说清「要重载/重启才生效」', idx.includes('重新加载插件或重启 DSH 才生效'))
  check('备份放用户数据目录（不写安装目录之外）', idx.includes("path.join(dataDir, 'upgrade-backup')"))
  check('客户端显示 lastPull 的 note', client.includes("上次升级结果："))
  check('按钮文案是「升级到新版本」不是「拉新版本」', client.includes("upgradePull: '升级到新版本'"))
  check('新模块在 src 下随包发布', fs.existsSync(path.join(ROOT, 'src/self-update.js')))
}

console.log('')
console.log('=== 6. 增量下载按内容（git blob sha）比，不只比大小；下载到的内容也要对得上 sha ===')
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-listing-'))
  const fdir = path.join(tmp, 'plugin')
  fs.mkdirSync(path.join(fdir, 'src'), { recursive: true })
  // 本地 a.js 和远端一样大、但内容不同（改了几个字）—— 只比大小会漏下这个文件
  fs.writeFileSync(path.join(fdir, 'src', 'a.js'), 'export const a = "old"\n')
  fs.writeFileSync(path.join(fdir, 'src', 'same.js'), 'export const s = 1\n')
  fs.writeFileSync(path.join(fdir, 'index.js'), 'export const v = 1\n')
  const remoteA = 'export const a = "new"\n'
  const remoteSame = 'export const s = 1\n'
  const remoteIndex = 'export const v = 2\n'
  check('测试数据：本地/远端 a.js 字节数相同、内容不同', Buffer.byteLength(remoteA) === fs.statSync(path.join(fdir, 'src', 'a.js')).size && remoteA !== fs.readFileSync(path.join(fdir, 'src', 'a.js'), 'utf8'))
  check('gitBlobSha 和 git hash-object 一致（hello world\\n）', gitBlobSha(Buffer.from('hello world\n')) === '3b18e512dba79e4c8300dd08aeb37f8e728b8dad', gitBlobSha(Buffer.from('hello world\n')))
  const sha = 'commit-sha-1'
  const contents = { 'index.js': remoteIndex, 'src/a.js': remoteA, 'src/same.js': remoteSame, 'src/new.js': 'new' }
  // fetchGithubTree 要求文件树至少 10 条（防止拿到不完整的树）；补几个远端独有的小文件凑数
  for (let i = 1; i <= 8; i++) contents[`src/extra${i}.js`] = `export const e${i} = ${i}\n`
  const blobs = Object.entries(contents).map(([p, c]) => ({ path: p, size: Buffer.byteLength(c), sha: gitBlobSha(Buffer.from(c)) }))
  const json = (obj) => ({ ok: true, status: 200, json: async () => obj })
  const fake = async (url) => {
    const u = String(url)
    if (u.endsWith('/commits/main')) return json({ sha })
    if (u.includes('/git/trees/')) return json({ sha, truncated: false, tree: blobs.map((b) => ({ ...b, type: 'blob' })) })
    if (u.includes('cdn.jsdelivr.net/gh/jidao888/dsh-whale@' + sha + '/')) {
      const rel = decodeURIComponent(u.split('@' + sha + '/')[1] || '')
      if (contents[rel] !== undefined) { const buf = Buffer.from(contents[rel]); return { ok: true, status: 200, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) } }
      return { ok: false, status: 404 }
    }
    return { ok: false, status: 404 }
  }
  const r = await downloadNewVersionListing({ filesDir: fdir, fetchImpl: fake })
  check('增量下载成功', r.ok === true, r.error)
  check('同大小但内容变了的 src/a.js 会被重新下载（新版内容）', r.files.get('src/a.js')?.toString() === remoteA)
  check('内容没变的 src/same.js 不重下（跳过）', !r.files.has('src/same.js') && r.skipped >= 1, JSON.stringify({ skipped: r.skipped, keys: [...r.files.keys()] }))
  check('always 里的 index.js 照旧重下', r.files.get('index.js')?.toString() === remoteIndex)
  check('新文件 src/new.js 会下', r.files.get('src/new.js')?.toString() === 'new')
  // 下回来的内容对不上 sha（CDN 串版本 / 半截）→ 当失败，不写盘
  const badFake = async (url) => {
    const u = String(url)
    if (u.includes('@' + sha + '/src/a.js')) { const buf = Buffer.from('export const a = "BAD"\n'); return { ok: true, status: 200, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) } }
    return fake(url)
  }
  const r2 = await downloadNewVersionListing({ filesDir: fdir, fetchImpl: badFake })
  check('下载内容 sha 对不上 → 不当成成功（如实失败）', r2.ok === false && !r2.files.has('src/a.js'), JSON.stringify({ ok: r2.ok, error: r2.error }))
  fs.rmSync(tmp, { recursive: true, force: true })
}

console.log('')
console.log(`通过 ${pass}，失败 ${fail}`)
process.exit(fail === 0 ? 0 : 1)
