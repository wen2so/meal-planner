const fs = require('node:fs/promises')
const path = require('node:path')
const crypto = require('node:crypto')

const EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp'])
const FILE_ID = /^spaces\/[\w-]+\/[\w-]+\/[\w.-]+\.(?:jpg|jpeg|png|webp)$/i

function createStorage(directory) {
  const root = path.join(directory, 'uploads')
  function filePath(fileId) {
    if (!FILE_ID.test(String(fileId || ''))) throw new Error('图片文件标识不合法')
    return path.join(root, ...fileId.split('/'))
  }
  async function save(spaceId, actorId, buffer, extension) {
    const ext = String(extension || '').toLowerCase()
    if (!EXTENSIONS.has(ext)) throw new Error('只支持 JPEG、PNG 和 WebP 图片')
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error('图片内容为空')
    if (buffer.length > 6 * 1024 * 1024) throw new Error('图片不能超过 6MB')
    const fileId =
      'spaces/' +
      spaceId +
      '/' +
      actorId +
      '/' +
      Date.now().toString(36) +
      '-' +
      crypto.randomBytes(5).toString('hex') +
      '.' +
      ext
    const target = filePath(fileId)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, buffer)
    return fileId
  }
  async function read(fileId) {
    return fs.readFile(filePath(fileId))
  }
  function url(fileId, base) {
    if (!FILE_ID.test(String(fileId || ''))) return ''
    return String(base || '').replace(/\/$/, '') + '/uploads/' + fileId
  }
  return { save, read, url, FILE_ID }
}

module.exports = { createStorage, EXTENSIONS, FILE_ID }
