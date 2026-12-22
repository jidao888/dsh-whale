import fs from 'node:fs'
const p = 'E:/DSH/whale/index.js'
let s = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')
const must = (c, m) => { if (!c) { console.error('MISS: ' + m); process.exit(1) } }

if (s.includes('const pluginInfo = ')) { console.log('already patched'); process.exit(0) }

// 1) helpers: 插件版本 / 最近更新 / 仓库链接（只读 package.json 与 CHANGELOG.md 前几节）
const gv = '  /** 自主升级摘要（/state 和设置页用）。 */'
must(s.includes(gv), 'upgradeView anchor')
s = s.replace(gv, `  /** 插件自己的信息：版本、仓库链接、最近几条更新说明（设置页「关于」用）。 */
  const pluginInfo = () => {
    const dir = path.dirname(fileURLToPath(import.meta.url))
    let version = ''
    let repo = ''
    let homepage = ''
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
      version = String(pkg.version || '')
      repo = String(pkg.repository?.url || '').replace(/^git\\+/, '').replace(/\\.git$/, '')
      homepage = String(pkg.homepage || '')
    } catch {}
    let releases = []
    try {
      const raw = fs.readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8')
      // 只取「有编号的版本节」最近 3 条；每节取前 3 条要点
      const blocks = raw.split(/^## /m).slice(1)
      for (const b of blocks) {
        const first = b.split('\\n', 1)[0].trim()
        if (!/^\\[\\d/.test(first)) continue
        const lines = b.split('\\n').slice(1).map((l) => l.trim()).filter((l) => l.startsWith('- ')).slice(0, 3).map((l) => l.slice(2).replace(/\\*\\*/g, '').slice(0, 120))
        releases.push({ title: first, points: lines })
        if (releases.length >= 3) break
      }
    } catch {}
    return { version, repo, homepage, releases }
  }

` + gv)

// 2) /state 加 pluginInfo
const stAnchor = '        dataDir,\n      })\n      return\n      } catch (error) {'
must(s.includes(stAnchor), 'state tail anchor')
s = s.replace(stAnchor, '        dataDir,\n        pluginInfo: safeCall(() => pluginInfo(), null),\n      })\n      return\n      } catch (error) {')
// degraded 分支也带上
const degAnchor = '          dataDir,\n        })\n        return\n      }\n    }\n\n    if (method === \'GET\' && route === \'/diag\') {'
must(s.includes(degAnchor), 'degraded anchor')
s = s.replace(degAnchor, '          dataDir,\n          pluginInfo: safeCall(() => pluginInfo(), null),\n        })\n        return\n      }\n    }\n\n    if (method === \'GET\' && route === \'/diag\') {')

// 3) 单独的 /about 路由（也方便别处用）
const aboutAnchor = "    if (method === 'GET' && route === '/upgrades') {"
must(s.includes(aboutAnchor), 'upgrades route anchor')
s = s.replace(aboutAnchor, `    if (method === 'GET' && route === '/about') {
      sendJson(res, 200, { ok: true, ...pluginInfo() })
      return
    }

` + aboutAnchor)

fs.writeFileSync(p, s, 'utf8')
console.log('index.js: pluginInfo + /about added')
