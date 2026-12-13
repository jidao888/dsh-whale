/**
 * 插件自有持久化：一个 JSON 文件，临时文件 + rename 落盘，写入去抖。
 *
 * 为什么不复用宿主 storage 服务：与 dsh-our-free-model 的取舍一致 —— 插件自有
 * 文件在 profile 组合变化时行为一致；记忆块这类高基数数据也不该进配置文档。
 *
 * @module src/store.js
 */

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

/** 与宿主 home-paths 一致的解析：`$DSH_HOME` 优先，否则 `~/.dsh`。 */
export function resolveDshHome() {
  const fromEnv = process.env.DSH_HOME
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return fromEnv.trim()
  return path.join(os.homedir(), '.dsh')
}

export const DATA_DIR_NAME = 'whale'

/** 抖动时不落盘的写入合并窗口，毫秒。 */
const FLUSH_DEBOUNCE_MS = 400

export class JsonStore {
  /**
   * @param {string} file - 绝对路径
   * @param {object} initial - 文件不存在时使用的初值
   * @param {{log?: (message: string) => void}} [options] - 写入失败通道
   */
  constructor(file, initial, { log } = {}) {
    this.file = file
    this.value = initial
    this.dirty = false
    this.timer = undefined
    this.disposed = false
    this.log = log ?? (() => {})
    this.load()
  }

  load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8')
      const parsed = JSON.parse(raw)
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        this.value = { ...this.value, ...parsed }
      }
    } catch (error) {
      // 文件不存在是正常的；存在但毁坏不正常 —— 留副本，别让下一次 flush 把用户数据盖掉。
      if (error && error.code !== 'ENOENT') {
        try {
          if (fs.existsSync(this.file)) {
            fs.copyFileSync(this.file, `${this.file}.corrupt-${Date.now()}`)
          }
        } catch {}
        this.log(`whale: 状态文件无法解析，已留副本并重建（${String(error && error.message)}）`)
      }
    }
  }

  /** 标记脏并安排一次落盘；重复调用会在窗口内合并。 */
  schedule() {
    if (this.disposed) return
    this.dirty = true
    if (this.timer !== undefined) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.flush()
    }, FLUSH_DEBOUNCE_MS)
    if (this.timer && typeof this.timer.unref === 'function') this.timer.unref()
  }

  flush() {
    if (!this.dirty) return
    this.dirty = false
    const tmp = `${this.file}.tmp-${process.pid}`
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      fs.writeFileSync(tmp, JSON.stringify(this.value, null, 2), 'utf8')
      fs.renameSync(tmp, this.file)
    } catch (error) {
      this.dirty = true
      this.log(`whale: 状态写入失败（${String(error && error.message)}）`)
      try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp)
      } catch {}
    }
  }

  dispose() {
    if (this.disposed) return
    if (this.timer !== undefined) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    this.disposed = true
    this.flush()
  }
}