import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LocalClient, STORAGE_KEY } from '../src/services/local.ts'
test('local writes persist across client instances; rejected changes leave storage untouched', () => {
  const values = new Map<string, unknown>(),
    storage = {
      get: (k: string) => values.get(k),
      set: (k: string, v: unknown) => values.set(k, JSON.parse(JSON.stringify(v))),
    }
  const first = new LocalClient(storage)
  first.run('space.rename', { name: '可持久化的家' })
  const next = new LocalClient(storage)
  assert.equal(next.snapshot().spaces[0].name, '可持久化的家')
  next.switchActor('local-yuan')
  assert.throws(() => next.run('space.rename', { name: '不应成功' }), /管理员权限/)
  assert.equal(new LocalClient(storage).snapshot().spaces[0].name, '可持久化的家')
  values.set(STORAGE_KEY, { schema: 99 })
  assert.throws(() => new LocalClient(storage), /先备份/)
  assert.deepEqual(values.get(STORAGE_KEY), { schema: 99 })
})
test('brand storage migration preserves recipes, members and the original backup', () => {
  const data = new Map<string, unknown>(),
    storage = {
      get: (key: string) => data.get(key),
      set: (key: string, value: unknown) => data.set(key, JSON.parse(JSON.stringify(value))),
    }
  const client = new LocalClient(storage)
  client.run('space.rename', { name: '改名前的家' })
  const old = client.snapshot()
  data.set('shike.session.v1', old)
  data.delete(STORAGE_KEY)
  data.set('shike.city', '成都')
  const migrated = new LocalClient(storage)
  assert.deepEqual(migrated.snapshot(), old)
  assert.deepEqual(data.get(STORAGE_KEY), old)
  assert.deepEqual(data.get('shike.session.v1'), old)
  assert.equal(data.get('meiwei-yuni.city'), '成都')
})
