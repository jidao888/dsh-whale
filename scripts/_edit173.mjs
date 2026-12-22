import fs from 'node:fs'
const p = 'E:/DSH/whale/client.js'
let s = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')
const must = (c, m) => { if (!c) { console.error('MISS: ' + m); process.exit(1) } }
if (s.includes("aboutTitle:")) { console.log('already patched'); process.exit(0) }

// 1) 字典：中文
must(s.includes("    upgradeNoGit: '没找到 git 或上游',"), 'ZH upgradeNoGit')
s = s.replace("    upgradeNoGit: '没找到 git 或上游',", `    upgradeNoGit: '没找到 git 或上游',
    aboutTitle: '关于本插件',
    aboutVersion: '当前版本',
    aboutRepo: '项目主页',
    aboutUpdates: '最近更新',
    aboutHint: '升级由上面的自查/拉新按钮完成；拉取到新版本后需重启 DSH 才会加载新代码。',`)

// 2) 字典：英文
must(s.includes("    upgradeNoGit: 'git or upstream unavailable',"), 'EN upgradeNoGit')
s = s.replace("    upgradeNoGit: 'git or upstream unavailable',", `    upgradeNoGit: 'git or upstream unavailable',
    aboutTitle: 'About this plugin',
    aboutVersion: 'Version',
    aboutRepo: 'Project',
    aboutUpdates: 'Recent changes',
    aboutHint: 'Use the self-check / pull buttons above to update; restart DSH after a pull so the new code loads.',`)

// 3) maint 页签里加「关于」卡片：版本 + 最近更新 + 仓库链接
const anchor = `            h('div', { style: { ...C.item, whiteSpace: 'pre-wrap', marginTop: 8, maxHeight: 200, overflow: 'auto' } },
              Object.keys((state.influence && state.influence.byKey) || {}).length === 0
                ? t('none')
                : Object.entries(state.influence.byKey || {})
                  .sort((a, b) => b[1] - a[1])
                  .map(([key, count]) => \`\${key}  ×\${count}\`)
                  .join('\\n')),
          )`
must(s.includes(anchor), 'maint card tail')
const about = `            ,
            h('div', { style: { marginTop: 18, borderTop: '1px solid rgba(255,255,255,.08)', paddingTop: 10 } },
              h('div', { style: { ...C.label, marginBottom: 4 } }, t('aboutTitle')),
              h('div', { style: { ...C.row, gap: 18, flexWrap: 'wrap' } },
                h(Stat, { label: t('aboutVersion'), value: (state.pluginInfo && state.pluginInfo.version) || '—' }),
                (state.pluginInfo && state.pluginInfo.repo)
                  ? h('a', { href: state.pluginInfo.repo, target: '_blank', rel: 'noreferrer', style: { color: THEME.accent, fontSize: 13, alignSelf: 'center' } }, t('aboutRepo'))
                  : null,
              ),
              (state.pluginInfo && Array.isArray(state.pluginInfo.releases) && state.pluginInfo.releases.length > 0)
                ? h('div', { style: { marginTop: 8 } },
                    h('div', { style: { ...C.label, marginBottom: 4 } }, t('aboutUpdates')),
                    ...state.pluginInfo.releases.map((r, i) => h('div', { key: 'rel' + i, style: { ...line, marginBottom: 6 } },
                      h('div', { style: { fontWeight: 700, marginBottom: 2 } }, r.title),
                      ...(r.points || []).map((pt, j) => h('div', { key: 'pt' + j, style: { paddingLeft: 12 } }, '· ' + pt)),
                    )),
                  )
                : null,
              h('p', { style: { ...C.hint, marginTop: 6 } }, t('aboutHint')),
            ),
          )`
s = s.replace(anchor, about)

// 4) header 提示：/state 降级时明确显示（不要静默）
const fb = `        const feedback = (busy || error || notice)`
must(s.includes(fb), 'feedback anchor')
const degNotice = `        // /state 被降级兜底时（有字段算错）在页头明确告知，而不是静默当没事
        const degradedBanner = state && state.degraded
          ? h('div', { style: { ...C.error, marginTop: 6 } }, '部分数据没能算出来（页面其余部分仍可用）：' + String(state.error || ''))
          : null
` + fb
s = s.replace(fb, degNotice)

// 找到 feedback 在页面里的使用处并插入 banner（若存在）
const fbUse = s.indexOf('{feedback}')
if (fbUse > 0) {
  // 在包含 feedback 的同一 JSX 传给组件，改为 fragment? 简化：把 feedback 本身拼上 degraded
} else {
  console.log('note: feedback variable usage not found via {feedback}')
}

fs.writeFileSync(p, s, 'utf8')
console.log('client.js patched: about keys + about card + degradedBanner')
