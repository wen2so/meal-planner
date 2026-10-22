const fs = require('node:fs/promises')
const path = require('node:path')
const crypto = require('node:crypto')

const SPACE_ID = /^[\w-]{1,80}$/
const copy = (value) => JSON.parse(JSON.stringify(value))
function serializeSpace(space) {
  const value = JSON.stringify(space)
  if (Buffer.byteLength(value, 'utf8') >= 900000) {
    const error = new Error('空间内容超过 900KB，请先导出备份并整理历史记录')
    error.code = 'CAPACITY'
    throw error
  }
  return value
}

/**
 * 单实例 JSON 文件存储。每个共享空间一个文件，写入使用临时文件 + rename，
 * 同一空间的修改通过进程内 Promise 队列串行化，等价于一次小型数据库事务。
 * 多实例部署时应替换为共享数据库或分布式锁。
 */
class FileStore {
  constructor(dir) {
    this.dir = dir
    this.locks = new Map()
  }
  file(id) {
    if (!SPACE_ID.test(String(id || ''))) throw new Error('空间 ID 不合法')
    return path.join(this.dir, id + '.json')
  }
  async read(id) {
    const raw = await fs.readFile(this.file(id), 'utf8').catch((error) => {
      if (error.code === 'ENOENT') throw new Error('共享空间不存在')
      throw error
    })
    const state = JSON.parse(raw)
    if (!state || state.id !== id || !Array.isArray(state.members))
      throw new Error('共享空间数据损坏')
    return state
  }
  async get(id) {
    return this.read(id)
  }
  async list(actorId) {
    return (await this.all()).filter((state) =>
      state.members.some((member) => member.id === actorId)
    )
  }
  async all({ strict = false } = {}) {
    await fs.mkdir(this.dir, { recursive: true })
    const files = await fs.readdir(this.dir),
      spaces = []
    for (const file of files) {
      if (!file.endsWith('.json')) continue
      try {
        const state = JSON.parse(await fs.readFile(path.join(this.dir, file), 'utf8'))
        if (!state?.id || file !== state.id + '.json' || !Array.isArray(state.members))
          throw new Error('空间结构不完整')
        if (
          strict &&
          (!Array.isArray(state.dishes) ||
            !Array.isArray(state.meals) ||
            !state.receipts ||
            typeof state.receipts !== 'object' ||
            state.meals.some((m) => !Array.isArray(m.dishes)))
        )
          throw new Error('图片引用结构不完整')
        spaces.push(state)
      } catch (error) {
        if (strict) throw new Error('严格扫描失败：' + file + '，请先恢复空间文件后再清理')
        // 单个损坏文件不应阻止其他空间加载；恢复入口在客户端展示原始本地数据。
      }
    }
    return spaces
  }
  async create(space) {
    return this.withMaintenance(() => this.createUnlocked(space))
  }
  async createUnlocked(space) {
    if (!space || !SPACE_ID.test(String(space.id || ''))) throw new Error('空间 ID 不合法')
    await fs.mkdir(this.dir, { recursive: true })
    const file = this.file(space.id)
    await fs.writeFile(file, serializeSpace(space), { flag: 'wx' }).catch((error) => {
      if (error.code === 'EEXIST') throw new Error('共享空间已存在')
      throw error
    })
  }
  async update(id, change) {
    return this.withMaintenance(() =>
      this.withLock(id, async () => {
        const state = await this.read(id),
          result = change(copy(state))
        if (!result?.space) throw new Error('共享空间更新失败')
        await this.write(id, result.space)
        return result
      })
    )
  }
  /** 短期文件闸门让独立清理进程与业务写入互斥；异常遗留闸门时停止维护，交由运维核对。 */
  async withMaintenance(run) {
    return this.withLock('__maintenance__', async () => {
      await fs.mkdir(this.dir, { recursive: true })
      const gate = path.join(this.dir, '.maintenance-lock')
      const until = Date.now() + 5000
      for (;;) {
        try {
          await fs.mkdir(gate)
          break
        } catch (error) {
          if (error.code !== 'EEXIST') throw error
          if (Date.now() >= until)
            throw new Error(
              '数据维护正在进行或上次维护未正常结束，请稍后重试并核对 .maintenance-lock'
            )
          await new Promise((resolve) => setTimeout(resolve, 25))
        }
      }
      try {
        return await run()
      } finally {
        await fs.rmdir(gate)
      }
    })
  }
  async write(id, state) {
    await fs.mkdir(this.dir, { recursive: true })
    const file = this.file(id),
      temporary = file + '.' + crypto.randomBytes(6).toString('hex') + '.tmp'
    await fs.writeFile(temporary, serializeSpace(state))
    await fs.rename(temporary, file)
  }
  async withLock(id, run) {
    const previous = this.locks.get(id) || Promise.resolve(),
      task = previous.then(run, run),
      tail = task.then(
        () => {},
        () => {}
      )
    this.locks.set(id, tail)
    try {
      return await task
    } finally {
      if (this.locks.get(id) === tail) this.locks.delete(id)
    }
  }
}

module.exports = { FileStore, SPACE_ID }
