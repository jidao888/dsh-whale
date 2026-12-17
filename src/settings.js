/**
 * 设置合并：把「界面发来的一小段」叠到完整设置上，不丢同层其他字段。
 *
 * 为什么单独成模块：设置页每次只发改动的那一支（例如 `{ memory: { recallLimit: 7 } }`），
 * 如果合并写错，同层的 enabled / maxChars 就会被冲掉 —— 用户会看到「改一项、别的项归零」。
 * 这条路径必须能被自测直接驱动，所以从这里导出而不是藏在 index.js 里。
 *
 * 规则：
 *   - 以 base（默认值或当前设置）为骨架，patch 里有值的覆盖上去；
 *   - 两边都是普通对象就递归，避免整支被替换；
 *   - 数组、null、原始值直接采用 patch（数组不做元素级合并）；
 *   - patch 里 base 没有的键保留（向前兼容未来加的字段）。
 *
 * @module src/settings.js
 */

/** 递归合并默认值/当前值，避免旧状态文件缺字段。 */
export function withDefaults(base, patch) {
  if (patch === null || patch === undefined) return base
  if (typeof base !== 'object' || base === null || Array.isArray(base)) return patch
  if (typeof patch !== 'object' || Array.isArray(patch)) return patch
  const out = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    out[key] = key in base ? withDefaults(base[key], value) : value
  }
  return out
}

/**
 * 列出对象里所有「叶子字段」的点路径，用于核对设置面板是否覆盖了全部可配置项。
 * 数组与原始值都算叶子。
 * @param {object} obj
 * @param {string} [prefix]
 * @returns {string[]}
 */
export function leafPaths(obj, prefix = '') {
  const out = []
  for (const [key, value] of Object.entries(obj ?? {})) {
    const path = prefix ? `${prefix}.${key}` : key
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      out.push(...leafPaths(value, path))
    } else {
      out.push(path)
    }
  }
  return out
}
