import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CityController, reverseCity, validCityPreference } from '../src/services/city-data.ts'
import type { CityPreference, CityRegion } from '../src/services/city-data.ts'

const point = { latitude: 30.27, longitude: 120.15 }
const hangzhou = { province: '浙江省', city: '杭州市' }
const shanghai = { province: '上海市', city: '上海市' }
function pending<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

test('automatic location is shared by pages and manual province-city selection wins over late results', async () => {
  const reverse = pending<CityRegion | null>()
  const written: CityPreference[] = []
  let located = 0
  const city = new CityController({
    read: () => null,
    write: (value) => written.push(value),
    locate: async (interactive) => {
      assert.equal(interactive, false)
      located++
      return point
    },
    reverse: async () => reverse.promise,
  })
  const first = city.ensure()
  assert.equal(city.ensure(), first)
  assert.equal(located, 1)
  city.select(shanghai)
  reverse.resolve(hangzhou)
  await first
  assert.equal(city.snapshot().selection?.city, '上海市')
  assert.equal(city.snapshot().selection?.location, undefined)
  assert.equal(written.length, 1)
  assert.equal(city.snapshot().loading, false)
  await city.ensure()
  assert.equal(located, 1)
})

test('denied location does not repeat automatically and a failed explicit retry preserves manual city', async () => {
  let located = 0
  const modes: boolean[] = []
  const city = new CityController({
    read: () => null,
    write: () => {},
    locate: async (interactive) => {
      located++
      modes.push(interactive)
      throw new Error('未开启定位')
    },
    reverse: async () => hangzhou,
  })
  await city.ensure()
  await city.ensure()
  assert.equal(located, 1)
  assert.equal(city.snapshot().ready, true)
  city.select(shanghai)
  await city.refresh(true)
  assert.equal(city.snapshot().selection?.city, '上海市')
  assert.deepEqual(modes, [false, true])
})

test('located city is cached, refreshes after expiry, and reverse lookup failure still permits weather from coordinates', async () => {
  let now = 100,
    located = 0
  const city = new CityController({
    read: () => ({ ...hangzhou, source: 'location', location: point, updatedAt: now }),
    write: () => {},
    now: () => now,
    locate: async () => {
      located++
      return point
    },
    reverse: async () => null,
  })
  await city.ensure()
  assert.equal(located, 0)
  now += 2 * 3600000
  await city.ensure()
  assert.equal(located, 1)
  assert.deepEqual(city.snapshot().selection?.location, point)
  assert.equal(city.snapshot().selection?.city, '')
  assert.ok(city.snapshot().error.includes('选择省市'))
  assert.equal(city.snapshot().ready, true)
})

test('reverse city uses prefecture instead of county, handles municipalities and rejects IP-only results', () => {
  assert.deepEqual(
    reverseCity({
      principalSubdivision: '浙江省',
      city: '余杭区',
      localityInfo: {
        administrative: [
          { name: '杭州市', adminLevel: 6 },
          { name: '余杭区', adminLevel: 8 },
        ],
      },
    }),
    hangzhou
  )
  assert.deepEqual(reverseCity({ principalSubdivision: '上海市', city: '浦东新区' }), shanghai)
  assert.equal(
    reverseCity({ lookupSource: 'ipGeolocation', ...hangzhou, principalSubdivision: '浙江省' }),
    null
  )
  assert.equal(reverseCity({ principalSubdivision: '浙江省', locality: '余杭区' }), null)
  assert.equal(validCityPreference({ ...hangzhou, source: 'manual', updatedAt: 1 }), true)
  assert.equal(
    validCityPreference({
      ...hangzhou,
      source: 'location',
      updatedAt: 1,
      location: { latitude: NaN, longitude: 1 },
    }),
    false
  )
})
