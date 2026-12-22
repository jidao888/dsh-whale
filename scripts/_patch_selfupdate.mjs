import fs from 'node:fs'

// ---------- index.js ----------
{
  const p = 'E:/DSH/whale/index.js'
  let s = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')
  if (s.includes('downloadNewVersion')) { console.log('index already patched'); }
  else {
    const imp = "import { fetchLatestVersion } from './src/version-feed.js'\n"
    if (!s.includes(imp)) { console.error('MISS version-feed import'); process.exit(1) }
    s = s.replace(imp, imp + "import { downloadNewVersion, validateNewVersion, applyFiles } from './src/self-update.js'\n")

    const anchor = `    /** 不是 git 安装（在插件面板填仓库地址装的、或别人打包给你的）：只能比版本号，不能 git pull。 */
    const checkByVersion = async () => {
      const local = JSON.parse(fs.readFileSync(path.join(pluginDir, 'package.json'), 'utf8')).version || ''
      // 多源：jsDelivr 三个节点 → GitHub raw（国内 raw 常超时）
      const found = await fetchLatestVersion()
      if (!found.ok) throw new Error(found.error || '检查更新失败')
      const remote = found.version
      const up = { ok: !!(local && remote), at: Date.now(), mode: 'version', local, remote, behind: !!remote && remote !== local, source: found.source, sourceLabel: found.sourceLabel }
      u.upstream = up
      if (up.behind) {
        u.lastPull = {
          at: Date.now(), upgraded: false,
          note: \`有新版本 \${remote}（当前 \${local}）。这一份不是 git 安装，没法自动覆盖：请在 DSH 插件面板里更新/重装 https://github.com/jidao888/dsh-whale，然后重启 DSH 加载新代码。\`,
        }
      } else {
        u.lastPull = { at: Date.now(), upgraded: false, note: '已经是最新（' + local + '）' }
      }
      stateStore.value.upgrades = u
      stateStore.schedule()
      return up
    }`
    if (!s.includes(anchor)) { console.error('MISS checkByVersion anchor'); process.exit(1) }
    const repl = `    /**
     * 不是 git 安装（在插件面板填仓库地址装的、或别人打包给你的）：
     *   - 只检查：比版本号（多源）
     *   - 要升级（doUpgrade）：下载新版本归档 → 校验 → 备份 → 换上 → 记下来（新代码要重载/重启才生效）
     */
    const checkByVersion = async ({ doUpgrade = false } = {}) => {
      const local = JSON.parse(fs.readFileSync(path.join(pluginDir, 'package.json'), 'utf8')).version || ''
      // 多源：jsDelivr 三个节点 → GitHub raw（国内 raw 常超时）
      const found = await fetchLatestVersion()
      if (!found.ok) throw new Error(found.error || '检查更新失败')
      const remote = found.version
      const up = { ok: !!(local && remote), at: Date.now(), mode: 'version', local, remote, behind: !!remote && remote !== local, source: found.source, sourceLabel: found.sourceLabel }
      u.upstream = up
      if (!up.behind) {
        u.lastPull = { at: Date.now(), upgraded: false, to: local, note: '已经是最新（' + local + '）' }
      } else if (!doUpgrade) {
        u.lastPull = { at: Date.now(), upgraded: false, to: local, note: \`有新版本 \${remote}（当前 \${local}）。点「升级到新版本」就能直接装。\` }
      } else {
        // 真升级：下载 → 校验 → 备份 → 写
        const dl = await downloadNewVersion({})
        if (!dl.ok) {
          u.lastPull = { at: Date.now(), upgraded: false, to: local, error: dl.error, note: dl.error }
        } else {
          const valid = validateNewVersion(dl.files, local)
          if (!valid.ok) {
            u.lastPull = { at: Date.now(), upgraded: false, to: local, error: valid.error, note: valid.error }
          } else {
            const res = applyFiles({ filesDir: pluginDir, newFiles: dl.files, backupRoot: path.join(dataDir, 'upgrade-backup') })
            if (res.ok) {
              u.lastPull = {
                at: Date.now(), upgraded: true, from: local, to: valid.version, files: res.changed.length,
                backupDir: res.backupDir, reloadNeeded: true,
                note: \`已从 \${local} 升级到 \${valid.version}（下了 \${dl.files.size} 个文件、换了 \${res.changed.length} 个）。新代码要重新加载插件或重启 DSH 才生效；旧文件备份在 \${res.backupDir}。\`,
              }
              u.upstream = { ...up, local: valid.version, behind: false }
              log(\`whale: 自升级 \${local} → \${valid.version}，换文件 \${res.changed.length} 个\`)
            } else {
              u.lastPull = { at: Date.now(), upgraded: false, to: local, error: res.error, note: res.error }
            }
          }
        }
      }
      stateStore.value.upgrades = u
      stateStore.schedule()
      return up
    }`
    s = s.replace(anchor, repl)

    const p2 = "      const isGit = fs.existsSync(path.join(pluginDir, '.git'))\n      if (!isGit) return await checkByVersion()"
    if (!s.includes(p2)) { console.error('MISS non-git branch'); process.exit(1) }
    s = s.replace(p2, "      const isGit = fs.existsSync(path.join(pluginDir, '.git'))\n      if (!isGit) return await checkByVersion({ doUpgrade: true })")
    fs.writeFileSync(p, s, 'utf8')
    console.log('index.js: self-upgrade for non-git installs wired')
  }
}

// ---------- client.js: show lastPull note + relabel button ----------
{
  const p = 'E:/DSH/whale/client.js'
  let s = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')
  if (s.includes('up.lastPull')) { console.log('client already shows lastPull'); }
  else {
    const a = "                    upstream && !upstream.ok ? h('div', { style: line }, t('upgradeNoGit') + '：' + (upstream.error || '')) : null,"
    if (!s.includes(a)) { console.error('MISS upstream line'); process.exit(1) }
    s = s.replace(a, a + "\n                    (up.lastPull && up.lastPull.note) ? h('div', { style: { ...C.label, marginTop: 6, whiteSpace: 'pre-wrap' } }, '上次升级结果：' + String(up.lastPull.note)) : null,")
    const zh = "      upgradePull: '拉新版本（跑自测，失败回退）',"
    if (s.includes(zh)) s = s.replace(zh, "      upgradePull: '升级到新版本',")
    const en = "      upgradePull: 'Pull new version (runs tests, rolls back on fail)',"
    if (s.includes(en)) s = s.replace(en, "      upgradePull: 'Upgrade to new version',")
    fs.writeFileSync(p, s, 'utf8')
    console.log('client.js: lastPull note shown; button relabeled')
  }
}
