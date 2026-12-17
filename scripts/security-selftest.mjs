/**
 * 安全与鉴权自测。
 *
 * 目标里没直接写「安全」，但插件暴露了 /dsh-whale/* 的 HTTP 接口，
 * 其中 /state 有设置、/diag 有 provider 列表 —— 这些不该被未授权的
 * 外部请求读到。
 *
 * 事实（2026-12-18 实测）：
 *   - curl http://127.0.0.1:63804/dsh-whale/state  → HTTP 401
 *   - curl http://127.0.0.1:63804/dsh-whale/diag   → HTTP 401
 *   - DSH 的 dsh-host-webserver 里 authPolicy() 默认 "required"：
 *       authPolicy(auth, request) { return typeof auth === "function" ? auth(request) : auth ?? "required" }
 *     所以插件注册的 prefix route 不传 auth 就自动要求认证。
 *
 * 这份自测守住：插件注册路由时**没有**主动传 auth:'optional'（那会把接口暴露给所有人）。
 */
import fs from 'node:fs'

let pass = 0
let fail = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond) { pass += 1; console.log(`  PASS  ${label}`) }
  else { fail += 1; failures.push(label); console.log(`  FAIL  ${label}${detail ? '  — ' + detail : ''}`) }
}

const src = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8')

console.log('=== 1. 路由注册不许降低鉴权 ===')
{
  const m = src.match(/ctx\.webServer\.register\(\{[\s\S]*?\n\s*\}\), 'whale: http route'\)/)
  const block = m ? m[0] : ''
  check('找到 webServer.register 调用', block.length > 0)
  check('注册时没有传 auth: \'optional\'', !/auth:\s*['"]optional['"]/.test(block), block.slice(0, 120))
  check('注册时没有传 auth: \'none\'', !/auth:\s*['"]none['"]/.test(block))
  check('注册的 kind 是 prefix', /kind:\s*'prefix'/.test(block))
  check('注册的 path 是 /dsh-whale', /path:\s*ROUTE_SEGMENT/.test(block) || /path:\s*'\/dsh-whale'/.test(block))
}

console.log('')
console.log('=== 2. 端点不返回敏感密钥 ===')
{
  // /state 里的 poolKeys 只报配没配，不回传 key；检查返回结构里没有 raw key 字段
  check('poolKeys 只有 configured 字段（不回传 key）', /configured:\s*sourceHasKey/.test(src))
  check('没有把 apiKey 原文塞进返回值', !/apiKey:\s*source\./.test(src))
  // 凭据解析只放内存 Map，不落盘
  check('运行时 key 表是内存 Map（不落盘）', /const runtimeKeys = new Map\(\)/.test(fs.readFileSync(new URL('../src/discover.js', import.meta.url), 'utf8')))
}

console.log('')
console.log('=== 3. 危险动作有开关保护 ===')
{
  // 短视频/聊天里的写操作默认关闭，需用户在设置里打开
  for (const flag of ['shortvideo.commentReply', 'shortvideo.dmEnabled', 'shortvideo.publishEnabled', 'chat.allowVoice']) {
    check(`有开关检查 ${flag}`, src.includes(flag))
  }
}

console.log('')
if (fail > 0) {
  console.log(`失败 ${fail} 项：`)
  for (const f of failures) console.log('  - ' + f)
  process.exit(1)
}
console.log(`通过 ${pass}，失败 0`)
