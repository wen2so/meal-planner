const path = require('node:path')
const { FileStore } = require('./store.js')
const { createStorage } = require('./storage.js')

function referencedPhotoIds(spaces) {
  const referenced = new Set()
  for (const space of spaces) {
    for (const dish of space.dishes || []) if (dish.photo) referenced.add(dish.photo)
    for (const meal of space.meals || [])
      for (const dish of [...(meal.dishes || []), ...(meal.candidates || [])])
        if (dish.photo) referenced.add(dish.photo)
    // AI 初稿在 receipts 中保留到任务过期；期间不能删掉对应图片。
    for (const receipt of Object.values(space.receipts || {}))
      for (const photo of [receipt?.draft?.photo, receipt?.photo]) if (photo) referenced.add(photo)
  }
  return referenced
}

async function cleanup({
  store,
  storage,
  retentionDays = 7,
  now = Date.now(),
  dryRun = false,
  log = console.log,
  assistant,
}) {
  const run = async () => {
    const spaces = await store.all({ strict: true }),
      referenced = referencedPhotoIds(spaces),
      cutoff = now - Math.max(1, retentionDays) * 86400000,
      files = await storage.list()
    if (assistant) for (const photo of await assistant.referencedPhotos()) referenced.add(photo)
    // 列举图片可能耗时，删除前再次严格扫描；期间所有 FileStore 写入由维护闸门隔离。
    for (const id of referencedPhotoIds(await store.all({ strict: true }))) referenced.add(id)
    let deleted = 0,
      kept = 0,
      recent = 0
    for (const file of files) {
      if (referenced.has(file.fileId)) {
        kept++
        continue
      }
      const modified = new Date(file.lastModified).getTime()
      if (!Number.isFinite(modified) || modified > cutoff) {
        recent++
        continue
      }
      if (dryRun) log('[dry-run] delete ' + file.fileId)
      else await storage.remove(file.fileId)
      deleted++
    }
    if (!dryRun && deleted)
      log(
        `已删除 ${deleted} 个未被引用的图片文件（保留 ${kept} 个引用文件，${recent} 个未到保留期）`
      )
    else if (dryRun)
      log(
        `扫描 ${files.length} 个文件：${deleted} 个可删除，${kept} 个被引用，${recent} 个未到保留期`
      )
    return { scanned: files.length, deleted, kept, recent }
  }
  return store.withMaintenance ? store.withMaintenance(run) : run()
}

if (require.main === module) {
  const env = process.env,
    dataDir = path.resolve(env.DATA_DIR || path.join(__dirname, 'data')),
    storageDir = path.resolve(env.STORAGE_DIR || path.join(dataDir, 'storage')),
    retentionDays = Number(env.CLEANUP_RETENTION_DAYS || 7),
    dryRun = process.argv.includes('--dry-run'),
    store = new FileStore(path.join(dataDir, 'spaces')),
    storage = createStorage({
      directory: storageDir,
      driver: env.STORAGE_DRIVER || 'local',
      oss: {
        region: env.OSS_REGION,
        bucket: env.OSS_BUCKET,
        accessKeyId: env.OSS_ACCESS_KEY_ID,
        accessKeySecret: env.OSS_ACCESS_KEY_SECRET,
        endpoint: env.OSS_ENDPOINT,
        prefix: env.OSS_PREFIX || 'meiwei-yuni/',
        publicBaseUrl: env.OSS_PUBLIC_BASE_URL,
        expires: env.OSS_URL_EXPIRES,
      },
    })
  const { createAssistant } = require('./assistant.js')
  const assistant = createAssistant(
    store,
    path.join(dataDir, 'assistant'),
    Object.assign(async () => {}, { available: false })
  )
  cleanup({ store, storage, retentionDays, dryRun, assistant }).catch((error) => {
    console.error('清理失败：' + error.message)
    process.exit(1)
  })
}

module.exports = { cleanup, referencedPhotoIds }
