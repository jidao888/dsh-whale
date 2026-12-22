import fs from 'node:fs'
const p = 'E:/DSH/whale/client.js'
let s = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')
const must = (c, m) => { if (!c) { console.error('MISS: ' + m); process.exit(1) } }
if (s.includes('updateBanner')) { console.log('already patched'); process.exit(0) }

must(s.includes('    aboutHint: \'升级由上面的自查/拉新按钮完成；拉取到新版本后需重启 DSH 才会加载新代码。\','), 'zh anchor')
s = s.replace('    aboutHint: \'升级由上面的自查/拉新按钮完成；拉取到新版本后需重启 DSH 才会加载新代码。\',', `    aboutHint: '升级由上面的自查/拉新按钮完成；拉取到新版本后需重启 DSH 才会加载新代码。',
    updateAvail: '发现新版本',
    updateAvailGo: '去「自主」页更新',`)

must(s.includes("    aboutHint: 'Use the self-check / pull buttons above to update; restart DSH after a pull so the new code loads.',"), 'en anchor')
s = s.replace("    aboutHint: 'Use the self-check / pull buttons above to update; restart DSH after a pull so the new code loads.',", `    aboutHint: 'Use the self-check / pull buttons above to update; restart DSH after a pull so the new code loads.',
    updateAvail: 'Update available',
    updateAvailGo: 'Open the Self-upgrade tab',`)

// 定义：上游有新版时，每个页签顶部都提示（不用跑去自主页才发现）
const anchor = `        const feedback = (busy || error || notice)`
must(s.includes(anchor), 'feedback anchor')
s = s.replace(anchor, `        // 上游有新版：在任何页签顶部都提示一下，点一下直接跳去「自主」页更新
        const ups = (state.autonomy && state.autonomy.agency && state.autonomy.agency.upgrades) || {}
        const updateBanner = ups.upstream && ups.upstream.ok && ups.upstream.behind && tab !== 'auto'
          ? h('div', {
              style: {
                marginBottom: 10, padding: '8px 12px', borderRadius: 8, fontSize: 13, lineHeight: 1.5,
                border: '1px solid ' + neatLine(), color: THEME.ink, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
              },
            },
              h('span', {}, '↑ ' + t('updateAvail')),
              h('button', { type: 'button', style: C.button, onClick: () => setTab('auto') }, t('updateAvailGo')),
            )
          : null
` + anchor)

const retAnchor = `          tabBar,\n          feedback,\n          degradedBanner,\n          body,`
must(s.includes(retAnchor), 'render anchor')
s = s.replace(retAnchor, `          tabBar,\n          feedback,\n          degradedBanner,\n          updateBanner,\n          body,`)

fs.writeFileSync(p, s, 'utf8')
console.log('client.js: updateBanner added')
