/**
 * UI 契约自测：防止「设置页里一堆按钮点了没反应」再次发生。
 *
 * 教训（2026-12-21 晚）：
 *   1) 执行结果只在顶部 header 的 notice/error 显示，长页签底部点了按钮看不见 → 像没反应；
 *   2) 思维树只写不读（提示词里没有它）→ 像摆设；
 *   3) 没有测试去对「客户端调用的接口」和「服务端真有的处理」。
 * 这里逐条钉死。
 */
import fs from 'node:fs'

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8')
const client = read('../client.js')
const index = read('../index.js')
let pass = 0, fail = 0
const check = (label, cond, detail = '') => { if (cond) { pass++; console.log(`  PASS  ${label}`) } else { fail++; console.log(`  FAIL  ${label} ${detail}`) } }

console.log('=== 1. 客户端每个接口调用都有人接 ===')
{
  const calls = [...new Set([...client.matchAll(/call\('([^']+)'/g)].map((m) => m[1]))]
  // 服务端要么有精确 route，要么在 /sv/ 或 /chat/ 前缀分支里
  const routes = new Set([...index.matchAll(/route === '([^']+)'/g)].map((m) => m[1]))
  const prefix = (p) => p.startsWith('/sv/') || p.startsWith('/chat/')
  const svBlock = (() => { const i = index.indexOf("route.startsWith('/sv/') && method === 'POST'"); return i >= 0 ? index.slice(i, i + 20000) : '' })()
  const chatBlock = (() => { const i = index.indexOf("route.startsWith('/chat/') && method === 'POST'"); return i >= 0 ? index.slice(i, i + 12000) : '' })()
  const handled = (p) => {
    if (routes.has(p)) return true
    if (p.startsWith('/sv/')) return svBlock.includes(`action === '${p.slice(4)}'`)
    if (p.startsWith('/chat/')) return chatBlock.includes(`action === '${p.slice(6)}'`)
    return false
  }
  const missing = calls.filter((c) => !handled(c))
  check(`客户端 ${calls.length} 个接口全部有服务端处理`, missing.length === 0, missing.join(' | '))
  check('客户端能读升级视图 /upgrades', client.includes("call('/upgrades/check'") && client.includes("call('/upgrades/pull'"))
  check('服务端有 GET /upgrades 路由', /route === '\/upgrades'/.test(index))
}

console.log('')
console.log('=== 2. 每个按钮都有 onClick，点了必须有可见回执 ===')
{
  const buttons = [...client.matchAll(/h\('button', \{/g)]
  check('按钮数量 > 20', buttons.length > 20, String(buttons.length))
  // 逐个看：从 'h('button', {' 到对应 JSX 结束前 400 字内是否有 onClick
  const noClick = []
  for (const m of buttons) {
    const seg = client.slice(m.index, m.index + 500)
    if (!/onClick:/.test(seg)) noClick.push(client.slice(0, m.index).split('\n').length)
  }
  check('没有无 onClick 的死按钮', noClick.length === 0, noClick.join(','))
  // run(): 默认有回执（无 message 时也会显示「已执行」）
  const ri = client.indexOf('const run = async (fn, message) => {')
  const runSrc = ri >= 0 ? client.slice(ri, ri + 900) : ''
  check('run() 不传 message 也有回执', /t\('actionDone'\)/.test(runSrc))
  check('执行中显示「执行中…」', /busy \? t\('actionWorking'\)/.test(client))
  check('回执条钉在页签下（sticky），不在只有顶部 header 看得到', /const feedback =/.test(client) && /position: 'sticky'/.test(client) && /tabBar,\s*\n\s*feedback,/.test(client))
  check('错误回执也钉在同一处', /error \? t\('error'\) \+ ': ' \+ error : notice/.test(client))
}

console.log('')
console.log('=== 3. 思维树：真树（父子/深度），不是一列手写清单 ===')
{
  check('/think 接受 parent', /parent: body\?\.parent \?\? null/.test(index))
  check('addMindNode 接受 parent 与 source', /const addMindNode = \(text, \{ parent = null, kind = 'thought', source = '' \} = \{\}\)/.test(index))
  check('父节点不存在会被置空（不悬空）', /if \(node\.parent && !nodes\.some\(\(n\) => n\.id === node\.parent\)\) node\.parent = null/.test(index))
  check('她自己琢磨写的节点接上一条自己琢磨的（长成一枝）', /const prior = \[\.\.\.stateStore\.value\.mindTree\.nodes\]\.reverse\(\)\.find\(\(n\) => n\.source === 'self'/.test(index) && /parent: prior \? prior\.id : null, source: 'self'/.test(index))
  check('/mindtree 返回 depth', /depth: depthOf\(n\)/.test(index))
  check('client 有「接在这条后面想」按钮 + mindParent 状态', /mindParentBtn/.test(client) && /const \[mindParent, setMindParent\] = React\.useState\(null\)/.test(client))
  check('client 传 parent 给 /think', /JSON\.stringify\(\{ text: mindText, parent: mindParent \}\)/.test(client))
  check('client 按 depth 缩进画树', /const d = depthOf\(node\)/.test(client) && /marginLeft: Math\.min\(d, 8\) \* 14/.test(client))
}

console.log('')
console.log('=== 4. 思维树真的被用上（喂进提示词，不只是摆设） ===')
{
  check('有 renderMindTree 读取思维树', /const renderMindTree = \(limit = 4\) =>/.test(index))
  const mi = index.indexOf('renderMindTree(4)')
  check('自己琢磨的提示词里带上思维树', mi >= 0 && index.slice(mi - 60, mi + 60).includes('prompt'))
  const qi = index.indexOf('renderMindTree(3)')
  check('QQ 聊天的上下文里也带上思维树', qi >= 0 && index.slice(qi - 60, qi + 60).includes('qqExtra'))
  // renderMindTree 真的读 mindTree.nodes，且拼接内容
  const ri = index.indexOf('const renderMindTree = (limit = 4) => {')
  const body = ri >= 0 ? index.slice(ri, ri + 700) : ''
  check('renderMindTree 读 mindTree.nodes 并限制条数', /stateStore\.value\.mindTree\?\.nodes/.test(body) && /slice\(-limit\)/.test(body))
}

console.log('')
console.log('=== 5. 其它已知摆设的兜底 ===')
{
  // 连线状态：chat actions 与 sv actions 客户端在用、服务端都要认
  const clientChat = [...new Set([...client.matchAll(/call\(`\/chat\/\$\{action\}`/g)].map(() => 1))]
  check('chat 动作来自 actions 数组且有 server 分支', clientChat.length > 0 && /action === 'send'/.test(index) && /action === 'reply'/.test(index))
  // 姓名/字段：升级按钮的文案两种语言都有
  check('新加字典项中文英文都有（数一下）', (client.match(/actionDone:/g) || []).length >= 2 && (client.match(/mindParentBtn:/g) || []).length >= 2)
}

console.log(`\n通过 ${pass}，失败 ${fail}`)
process.exit(fail === 0 ? 0 : 1)
