import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSpace } from '../src/domain/index.ts'
const require = createRequire(import.meta.url)
const { FileStore } = require('../server/store.js')
const { cleanup } = require('../server/cleanup.js')

test('corrupt or incomplete space data aborts image cleanup before deletion', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'meal-maintenance-'))
  try {
    const store = new FileStore(dir)
    await store.create(createSpace('valid', '家', 'owner', '我'))
    let removed = 0
    const storage = {
      list: async () => [{ fileId: 'old', lastModified: '2000-01-01' }],
      remove: async () => removed++,
    }
    await writeFile(join(dir, 'broken.json'), '{')
    await assert.rejects(() => cleanup({ store, storage, log: () => {} }), /严格扫描失败/)
    await writeFile(join(dir, 'broken.json'), JSON.stringify({ id: 'broken', members: [] }))
    await assert.rejects(
      () => cleanup({ store, storage, dryRun: true, log: () => {} }),
      /严格扫描失败/
    )
    assert.equal(removed, 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('maintenance rechecks references and serializes independent store writers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'meal-maintenance-'))
  try {
    const a = new FileStore(dir),
      b = new FileStore(dir)
    await a.create(createSpace('valid', '家', 'owner', '我'))
    let release!: () => void, entered!: () => void
    const enteredPromise = new Promise<void>((resolve) => {
      entered = resolve
    })
    const held = a.withMaintenance(async () => {
      entered()
      await new Promise<void>((resolve) => {
        release = resolve
      })
    })
    await enteredPromise
    const write = b.update('valid', (s: any) => {
      s.name = '新家'
      return { space: s }
    })
    assert.equal((await b.get('valid')).name, '家')
    release()
    await held
    await write
    assert.equal((await b.get('valid')).name, '新家')
    const s = await a.get('valid')
    const photo = 'old'
    let removed = false
    await cleanup({
      store: { all: async () => [s] },
      storage: {
        list: async () => {
          s.receipts.running = { photo }
          return [{ fileId: photo, lastModified: '2000-01-01' }]
        },
        remove: async () => {
          removed = true
        },
      },
      log: () => {},
    })
    assert.equal(removed, false)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
