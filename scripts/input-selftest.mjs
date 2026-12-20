/**
 * 设置页输入框回归测试（TextField / NumberField）。
 *
 * 背景：用户报「主人 QQ 都输不上」。旧实现是受控 input + 每敲一个字就 saveSettings
 * （POST /settings → 成功后整页 load() 重渲染）；回包一到，props.value 还是旧的，
 * 输入框里打的字就被冲回去了。这里用最小 hooks 运行时模拟「打字 + 外部重渲染 +
 * 失焦/防抖提交」，证明草稿期间不会被旧值覆盖、且只提交一次。
 *
 * 不需要浏览器、不联网。源码直接从 client.js 抽取（测试的就是线上那份）。
 */
import fs from 'node:fs'

const src = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
function extract(name) {
  const start = src.indexOf(`    function ${name}(`)
  if (start < 0) throw new Error(`找不到 ${name}`)
  // 扫到同缩进的结束大括号
  const lines = src.slice(start).split('\n')
  let out = []
  for (const line of lines) {
    if (out.length > 0 && line.startsWith('    }')) { out.push(line); break }
    out.push(line)
  }
  return out.join('\n')
}
const textSrc = extract('TextField')
const numSrc = extract('NumberField')
const C = { input: {} }
const h = (type, props) => ({ type, props })
const React = { createElement: h }

let pass = 0, fail = 0
const ok = (name, cond, detail = '') => { if (cond) { pass++; console.log('PASS', name) } else { fail++; console.log('FAIL', name, detail) } }

/** 每个组件实例一份 hooks；重渲染时按顺序取回同一份 state 对象。 */
function makeRuntime(componentSrc) {
  const fn = new Function('React', 'h', 'C', `${componentSrc}; return ${componentSrc.match(/function (\w+)/)[1]}`)(React, h, C)
  return function mount(initialProps) {
    let props = initialProps
    let states = []
    let effects = []
    let cursor = 0
    let timers = []
    let lastEl = null
    const rerender = (nextProps) => {
      if (nextProps) props = { ...props, ...nextProps }
      cursor = 0
      effects = []
      const el = fn(props)
      lastEl = el
      const pending = effects
      effects = []
      for (const e of pending) {
        // 真实 React：先跑上一次 effect 的 cleanup，再跑新的
        if (typeof states[e.i].cleanup === 'function') { try { states[e.i].cleanup() } catch {} }
        const cleanup = e.fn()
        states[e.i].cleanup = typeof cleanup === 'function' ? cleanup : undefined
      }
      return el
    }
    const useState = (init) => {
      const i = cursor++
      if (!(i in states)) states[i] = { v: typeof init === 'function' ? init() : init }
      const s = states[i]
      return [s.v, (n) => { s.v = typeof n === 'function' ? n(s.v) : n }]
    }
    const useRef = (v) => {
      const i = 1000 + cursor++
      if (!(i in states)) states[i] = { current: v }
      return states[i]
    }
    const useEffect = (fn, deps) => {
      const i = 2000 + cursor++
      const prev = states[i]
      const changed = !prev || !deps || deps.length !== prev.deps.length || deps.some((d, k) => d !== prev.deps[k])
      states[i] = { deps, cleanup: prev ? prev.cleanup : undefined }
      if (changed) effects.push({ i, fn })
    }
    React.useState = useState
    React.useRef = useRef
    React.useEffect = useEffect
    // 计时器：同步收集，测试里手动 flush
    const realSetTimeout = globalThis.setTimeout
    const realClearTimeout = globalThis.clearTimeout
    globalThis.setTimeout = (fn, ms) => { const t = { fn, ms, cleared: false }; timers.push(t); return t }
    globalThis.clearTimeout = (t) => { if (t) t.cleared = true }
    const render = (nextProps) => {
      // 每次渲染都要把 setTimeout 换成可手动 flush 的桩（之前只在 mount 时换过一次，第二次渲染起就走真计时器了）
      globalThis.setTimeout = (fn, ms) => { const t = { fn, ms, cleared: false }; timers.push(t); return t }
      globalThis.clearTimeout = (t) => { if (t) t.cleared = true }
      try { return rerender(nextProps) } finally { globalThis.setTimeout = realSetTimeout; globalThis.clearTimeout = realClearTimeout }
    }
    render(initialProps)
    return {
      render,
      get el() { return lastEl },
      flushTimers() { const ts = timers; timers = []; for (const t of ts) if (!t.cleared) t.fn() },
      get timers() { return timers },
    }
  }
}

// ── 1. TextField：模拟用户在慢回包下输入 ──
{
  const mount = makeRuntime(textSrc)
  const commits = []
  const view = mount({ value: '', placeholder: '你的 QQ 号', onCommit: (v) => commits.push(v) })
  let el = view.el
  el.props.onFocus()                    // focused = true
  view.render({ value: '' })            // 聚焦期间外部 value 仍是旧值（父组件重渲染）
  for (const ch of '255295226'.split('')) {
    const prev = view.el.props.value
    const next = prev + ch
    view.el.props.onChange({ target: { value: next } })   // 逐字输入
    view.render({ value: '' })         // 父组件还在用旧 props 重渲染（回包还没到/刷新）
    ok(`输入「${ch}」后草稿不丢`, view.el.props.value === next, `got ${JSON.stringify(view.el.props.value)} want ${next}`)
  }
  ok('输入过程中一次都没有 saveSettings 提交', commits.length === 0, JSON.stringify(commits))
  // 失焦：提交一次完整的
  view.el.props.onBlur()
  ok('失焦提交一次完整 QQ 号', commits.length === 1 && commits[0] === '255295226', JSON.stringify(commits))
  // 提交后（异步）父组件 value 更新，草稿同步为新值
  view.render({ value: '255295226' })
  ok('保存后显示保存的值', view.el.props.value === '255295226')
  // 再失焦一次，值没变就不重复提交
  view.el.props.onBlur()
  ok('值没变不重复提交', commits.length === 1)
}

// ── 2. TextField：停手 700ms 自动存（打完字直接切页/关页也不丢） ──
{
  const mount = makeRuntime(textSrc)
  const commits = []
  const view = mount({ value: '', onCommit: (v) => commits.push(v) })
  view.el.props.onFocus()
  view.el.props.onChange({ target: { value: '2552' } })
  view.render({ value: '' })
  view.el.props.onChange({ target: { value: '255295226' } })
  view.render({ value: '' })
  ok('防抖前未提交', commits.length === 0)
  view.flushTimers()
  ok('停手 700ms 后自动提交最新草稿', commits.length === 1 && commits[0] === '255295226', JSON.stringify(commits))
}

// ── 3. TextField：输入中父组件 value 变化（别的设置刷新回来）不覆盖草稿；失焦后才听外部值 ──
{
  const mount = makeRuntime(textSrc)
  const view = mount({ value: 'old', onCommit: () => {} })
  view.el.props.onFocus()
  view.el.props.onChange({ target: { value: 'old-but-longer' } })
  view.render({ value: 'server-new-value' })
  ok('聚焦期间外部值不冲掉草稿', view.el.props.value === 'old-but-longer', view.el.props.value)
  view.el.props.onBlur()
  view.render({ value: 'old-but-longer' })
  ok('失焦后跟保存值一致', view.el.props.value === 'old-but-longer')
}

// ── 4. NumberField：逐字输入 900 不会被「9」时的 min 夹断 ──
{
  const mount = makeRuntime(numSrc)
  const changes = []
  const view = mount({ value: 1200, min: 200, step: 100, onChange: (v) => changes.push(v) })
  view.el.props.onFocus?.()
  view.el.props.onChange({ target: { value: '9' } })
  view.render({ value: 1200 })
  ok('输入第一位 9 仍显示 9（不是旧值 1200）', view.el.props.value === '9', JSON.stringify(view.el.props.value))
  view.el.props.onChange({ target: { value: '90' } })
  view.render({ value: 1200 })
  view.el.props.onChange({ target: { value: '900' } })
  view.render({ value: 1200 })
  ok('输入过程不提交（不会把 9 夹成 200 再去抖）', changes.length === 0, JSON.stringify(changes))
  view.el.props.onBlur()
  ok('失焦提交 900', changes.length === 1 && changes[0] === 900, JSON.stringify(changes))
  // 夹紧
  const v2 = mount({ value: 1200, min: 200, max: 65535, onChange: (v) => changes.push(v) })
  v2.el.props.onFocus?.()
  v2.el.props.onChange({ target: { value: '7' } })
  v2.render({ value: 1200 })
  v2.el.props.onBlur()
  ok('低于 min 的值失焦时被夹到 200', changes[changes.length - 1] === 200, JSON.stringify(changes))
}

// ── 5. 静态约束：不许再有「逐字 saveSettings」的文本/数字框；走 TextField/NumberField ──
{
  ok('client.js 不再有 h(\'input\') 直接 onChange saveSettings 的文本/数字框', !/h\('input', \{[\s\S]{0,400}?onChange: \(event\) => saveSettings/.test(src))
  ok('OneBot 四个字段走 TextField + onCommit', (src.match(/onCommit: \(v\) => saveSettings\(\{ chat: \{ onebot:/g) || []).length === 4)
  ok('ownerId 只留数字', /ownerId: v\.replace\(\/\\D\/g, ''\)/.test(src))
  ok('数字框走 NumberField', (src.match(/h\(NumberField, \{/g) || []).length >= 15)
}

console.log(`\n合计 ${pass} 通过，${fail} 失败`)
process.exit(fail === 0 ? 0 : 1)
