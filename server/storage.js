const fs = require('node:fs/promises')
const path = require('node:path')
const crypto = require('node:crypto')

const EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp'])
const FILE_ID = /^spaces\/[\w-]+\/[\w-]+\/[\w.-]+\.(?:jpg|jpeg|png|webp)$/i
const MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}
function assertExtension(extension, buffer) {
  const ext = String(extension || '').toLowerCase()
  if (!EXTENSIONS.has(ext)) throw new Error('只支持 JPEG、PNG 和 WebP 图片')
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error('图片内容为空')
  if (buffer.length > 6 * 1024 * 1024) throw new Error('图片不能超过 6MB')
  return ext
}
function newFileId(spaceId, actorId, ext) {
  return (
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
  )
}

function createLocalStorage(directory) {
  const root = path.join(directory, 'uploads')
  function filePath(fileId) {
    if (!FILE_ID.test(String(fileId || ''))) throw new Error('图片文件标识不合法')
    return path.join(root, ...fileId.split('/'))
  }
  async function walk(dir, prefix, out) {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch((error) => {
      if (error.code === 'ENOENT') return []
      throw error
    })
    for (const entry of entries) {
      const relative = prefix ? prefix + '/' + entry.name : entry.name
      if (entry.isDirectory()) {
        await walk(path.join(dir, entry.name), relative, out)
        continue
      }
      if (!FILE_ID.test(relative)) continue
      const stat = await fs.stat(path.join(dir, entry.name))
      out.push({ fileId: relative, lastModified: stat.mtime.toISOString() })
    }
    return out
  }
  return {
    driver: 'local',
    async save(spaceId, actorId, buffer, extension) {
      const ext = assertExtension(extension, buffer),
        fileId = newFileId(spaceId, actorId, ext),
        target = filePath(fileId)
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.writeFile(target, buffer)
      return fileId
    },
    async read(fileId) {
      return fs.readFile(filePath(fileId))
    },
    url(fileId, base) {
      if (!FILE_ID.test(String(fileId || ''))) return ''
      return String(base || '').replace(/\/$/, '') + '/uploads/' + fileId
    },
    async list() {
      return walk(root, '', [])
    },
    async remove(fileId) {
      await fs.unlink(filePath(fileId)).catch((error) => {
        if (error.code !== 'ENOENT') throw error
      })
    },
  }
}

function createOssStorage(options) {
  const required = ['region', 'bucket', 'accessKeyId', 'accessKeySecret']
  for (const key of required)
    if (!options[key])
      throw new Error(
        `使用阿里云 OSS 需要配置 OSS_${key.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase()}`
      )
  // 只在真正使用 OSS 时加载依赖，本地模式不需要安装 ali-oss。
  const OSS = require('ali-oss'),
    client = new OSS({
      region: options.region,
      bucket: options.bucket,
      accessKeyId: options.accessKeyId,
      accessKeySecret: options.accessKeySecret,
      endpoint: options.endpoint || undefined,
      secure: true,
    }),
    prefix = String(options.prefix || '')
      .replace(/^\/+/, '')
      .replace(/\/?$/, '/')
      .replace(/^\/$/, ''),
    publicBase = String(options.publicBaseUrl || '').replace(/\/$/, ''),
    expires = Math.min(Math.max(Number(options.expires) || 3600, 60), 86400)
  function key(fileId) {
    if (!FILE_ID.test(String(fileId || ''))) throw new Error('图片文件标识不合法')
    return prefix + fileId
  }
  return {
    driver: 'oss',
    async save(spaceId, actorId, buffer, extension) {
      const ext = assertExtension(extension, buffer),
        fileId = newFileId(spaceId, actorId, ext)
      await client.put(key(fileId), buffer, {
        headers: { 'Content-Type': MIME[ext] },
      })
      return fileId
    },
    async read(fileId) {
      const result = await client.get(key(fileId))
      return result.content
    },
    url(fileId, base) {
      if (!FILE_ID.test(String(fileId || ''))) return ''
      if (publicBase) return publicBase + '/' + key(fileId)
      // 私有 Bucket：返回短期签名 URL；客户端会在后续同步时自动刷新。
      return client.signatureUrl(key(fileId), { expires })
    },
    async list() {
      const out = []
      let marker
      do {
        const result = await client.list({
          prefix: prefix + 'spaces/',
          'max-keys': 1000,
          marker,
        })
        for (const object of result.objects || []) {
          if (object.name.endsWith('/')) continue
          const fileId = object.name.slice(prefix.length)
          if (FILE_ID.test(fileId)) out.push({ fileId, lastModified: object.lastModified })
        }
        marker = result.isTruncated
          ? result.nextMarker || result.objects?.[result.objects.length - 1]?.name
          : undefined
      } while (marker)
      return out
    },
    async remove(fileId) {
      await client.delete(key(fileId))
    },
  }
}

function createStorage(options = {}) {
  const settings = typeof options === 'string' ? { directory: options } : options
  if ((settings.driver || 'local') === 'oss') return createOssStorage(settings.oss || {})
  if (!settings.directory) throw new Error('本地图片存储需要 STORAGE_DIR')
  return createLocalStorage(settings.directory)
}

module.exports = { createStorage, EXTENSIONS, FILE_ID }
