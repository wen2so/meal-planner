import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const require = createRequire(import.meta.url)
const { createWeather } = require('../server/weather.js')
const { createServer } = require('../server/index.js')

type Failure = { code: string; message: string }
const failed = (error: Failure, code: string, pattern: RegExp) =>
  error.code === code && pattern.test(error.message)

function stubFetch(calls: string[]) {
  return async (url: string) => {
    const target = String(url)
    calls.push(target)
    if (target.includes('/v1/search')) {
      const name = decodeURIComponent(new URL(target).searchParams.get('name') || '')
      return {
        ok: true,
        json: async () =>
          name === '杭州'
            ? { results: [{ name: '杭州', latitude: 30.27, longitude: 120.15 }] }
            : { results: [] },
      }
    }
    return { ok: true, json: async () => ({ current: { temperature_2m: 21.5, weather_code: 3 } }) }
  }
}

test('weather relay answers by coordinates and caches the same point', async () => {
  const calls: string[] = [],
    weather = createWeather(stubFetch(calls), { now: () => 1000 })
  const first = await weather.lookup({ latitude: '30.27', longitude: '120.15' })
  assert.deepEqual(first, { temperature: 21.5, code: 3, latitude: 30.27, longitude: 120.15 })
  assert.deepEqual(await weather.lookup({ latitude: 30.27, longitude: 120.15 }), first)
  assert.equal(calls.length, 1)
  assert.match(calls[0], /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?/)
})

test('weather relay resolves a selected province and city and reports unknown ones', async () => {
  const calls: string[] = [],
    weather = createWeather(stubFetch(calls), { now: () => 1000 })
  const found = await weather.lookup({ city: '杭州', province: '浙江省' })
  assert.deepEqual(
    { latitude: found.latitude, longitude: found.longitude },
    {
      latitude: 30.27,
      longitude: 120.15,
    }
  )
  assert.match(decodeURIComponent(calls[0]), /name=杭州&/)
  await assert.rejects(
    () => weather.lookup({ city: '不存在的地方' }),
    (error: Failure) => failed(error, 'NOT_FOUND', /没有找到这个城市/)
  )
})

test('weather relay tries the stripped city name when the original name has no result', async () => {
  const calls: string[] = []
  const namingFetch = async (url: string) => {
    const target = String(url)
    calls.push(target)
    if (target.includes('/v1/search')) {
      const name = decodeURIComponent(new URL(target).searchParams.get('name') || '')
      return {
        ok: true,
        json: async () =>
          name === '温州'
            ? { results: [{ name: '温州', latitude: 28.0, longitude: 120.7, admin1: '浙江' }] }
            : { results: [] },
      }
    }
    return { ok: true, json: async () => ({ current: { temperature_2m: 21.5, weather_code: 3 } }) }
  }
  const weather = createWeather(namingFetch, { now: () => 1000 })
  const found = await weather.lookup({ city: '温州市', province: '浙江省' })
  assert.deepEqual(
    { latitude: found.latitude, longitude: found.longitude },
    { latitude: 28, longitude: 120.7 }
  )
  const names = calls
    .filter((call) => call.includes('/v1/search'))
    .map((call) => decodeURIComponent(new URL(call).searchParams.get('name') || ''))
  assert.deepEqual(names, ['温州市', '温州'])
})

test('weather relay rejects empty input and upstream failures instead of guessing', async () => {
  const empty = createWeather(stubFetch([]), { now: () => 1000 })
  await assert.rejects(
    () => empty.lookup({}),
    (error: Failure) => failed(error, 'INVALID', /请提供当前位置或城市/)
  )
  const unavailable = createWeather(async () => ({ ok: false, json: async () => null }), {
    now: () => 1000,
  })
  await assert.rejects(
    () => unavailable.lookup({ latitude: 30.27, longitude: 120.15 }),
    (error: Failure) => failed(error, 'SERVER_ERROR', /天气服务暂时不可用/)
  )
  const rejected = createWeather(
    async () => {
      throw new Error('offline')
    },
    { now: () => 1000 }
  )
  await assert.rejects(
    () => rejected.lookup({ latitude: 30.27, longitude: 120.15 }),
    (error: Failure) => failed(error, 'SERVER_ERROR', /天气服务暂时不可用/)
  )
})

test('weather relay limits upstream calls for distinct points', async () => {
  const calls: string[] = [],
    weather = createWeather(stubFetch(calls), { now: () => 1000, upstreamLimit: 1 })
  await weather.lookup({ latitude: 30.27, longitude: 120.15 })
  await assert.rejects(
    () => weather.lookup({ latitude: 39.9, longitude: 116.41 }),
    (error: Failure) => failed(error, 'QUOTA', /天气查询有点频繁/)
  )
  assert.equal(calls.length, 1)
})

test('server answers the weather relay over HTTP and maps bad input to client errors', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'meiwei-weather-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const calls: string[] = []
  const { server, weather } = createServer({
    env: {
      WECHAT_APP_ID: 'wx' + '0'.repeat(16),
      WECHAT_APP_SECRET: 'unit-test-secret',
      SESSION_SECRET: 's'.repeat(32),
      DATA_DIR: dir,
      STORAGE_DIR: join(dir, 'storage'),
    },
    fetcher: stubFetch(calls),
  })
  assert.ok(weather)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('server did not bind')
  const base = 'http://127.0.0.1:' + address.port
  const byPoint = (await (
    await fetch(base + '/weather?latitude=30.27&longitude=120.15')
  ).json()) as {
    ok: boolean
    weather: { temperature: number; code: number }
  }
  assert.equal(byPoint.ok, true)
  assert.deepEqual(byPoint.weather, {
    temperature: 21.5,
    code: 3,
    latitude: 30.27,
    longitude: 120.15,
  })
  const byCity = (await (
    await fetch(
      base +
        '/weather?city=' +
        encodeURIComponent('杭州') +
        '&province=' +
        encodeURIComponent('浙江省')
    )
  ).json()) as { weather: { latitude: number } }
  assert.equal(byCity.weather.latitude, 30.27)
  const empty = await fetch(base + '/weather')
  assert.equal(empty.status, 400)
  const missing = await fetch(base + '/weather?city=' + encodeURIComponent('不存在的地方'))
  assert.equal(missing.status, 404)
  const missingBody = (await missing.json()) as { error: { code: string } }
  assert.equal(missingBody.error.code, 'NOT_FOUND')
})

test('weather relay stops trying name candidates once the geocode budget is spent', async () => {
  let clock = 1000
  const calls: string[] = []
  const weather = createWeather(
    async (url: string) => {
      calls.push(String(url))
      clock += 5000
      return { ok: true, json: async () => ({ results: [] }) }
    },
    { now: () => clock, geocodeBudget: 8000 }
  )
  await assert.rejects(
    () => weather.lookup({ city: '阿坝藏族羌族自治州', province: '四川省' }),
    (error: Failure) => failed(error, 'NOT_FOUND', /没有找到这个城市/)
  )
  assert.equal(calls.length, 2)
})

test('weather relay retries a transient upstream forecast failure once', async () => {
  let forecastCalls = 0
  const weather = createWeather(
    async (url: string) => {
      if (String(url).includes('/v1/forecast')) {
        forecastCalls += 1
        if (forecastCalls === 1) return { ok: false, json: async () => null }
      }
      return { ok: true, json: async () => ({ current: { temperature_2m: 12, weather_code: 1 } }) }
    },
    { now: () => 1000 }
  )
  const result = await weather.lookup({ latitude: 30.27, longitude: 120.15 })
  assert.equal(result.temperature, 12)
  assert.equal(forecastCalls, 2)
})

test('weather relay keeps trying name candidates when one upstream call fails', async () => {
  const weather = createWeather(
    async (url: string) => {
      const target = String(url)
      if (target.includes('/v1/search')) {
        const name = decodeURIComponent(new URL(target).searchParams.get('name') || '')
        if (name === '杭州市') throw new Error('rate limited')
        return {
          ok: true,
          json: async () => ({ results: [{ name: '杭州', latitude: 30.27, longitude: 120.15 }] }),
        }
      }
      return { ok: true, json: async () => ({ current: { temperature_2m: 9, weather_code: 2 } }) }
    },
    { now: () => 1000 }
  )
  const result = await weather.lookup({ city: '杭州市', province: '浙江省' })
  assert.equal(result.temperature, 9)
  assert.equal(result.latitude, 30.27)
})
