const { DomainError } = require('./lib/index.js')
const { cityNameCandidates, pickGeocode } = require('./lib/geocode.js')

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'
const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const REQUEST_TIMEOUT = 6000
/** 逐候选解析城市的总预算，避免上游慢时超过客户端等待时间。 */
const GEOCODE_BUDGET = 8000
const CACHE_MS = 10 * 60 * 1000
const CACHE_LIMIT = 200
const UPSTREAM_WINDOW = 60 * 1000
const UPSTREAM_LIMIT = 120

function coordinate(value, limit) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null
}

/**
 * 天气中转：真机不允许直接请求境外接口，改由自建服务按坐标或省市查询 Open-Meteo。
 * 坐标只用于本次查询，不写入存储，也不与用户身份关联。
 */
function createWeather(fetcher = fetch, options = {}) {
  const now = options.now || Date.now,
    cacheMs = options.cacheMs ?? CACHE_MS,
    upstreamWindow = options.upstreamWindow ?? UPSTREAM_WINDOW,
    upstreamLimit = options.upstreamLimit ?? UPSTREAM_LIMIT,
    geocodeBudget = options.geocodeBudget ?? GEOCODE_BUDGET,
    results = new Map(),
    pending = new Map()
  let window = { start: 0, count: 0 }

  function upstreamAllowed() {
    const at = now()
    if (at - window.start >= upstreamWindow) window = { start: at, count: 0 }
    window.count += 1
    return window.count <= upstreamLimit
  }

  async function getJson(url) {
    const response = await fetcher(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT) }).catch(
      () => {
        throw new DomainError('SERVER_ERROR', '天气服务暂时不可用，请稍后再试')
      }
    )
    if (!response.ok) throw new DomainError('SERVER_ERROR', '天气服务暂时不可用，请稍后再试')
    const data = await response.json().catch(() => null)
    if (!data || typeof data !== 'object')
      throw new DomainError('SERVER_ERROR', '天气服务暂时不可用，请稍后再试')
    return data
  }

  async function resolve({ latitude, longitude, city, province }) {
    const point = { latitude: coordinate(latitude, 90), longitude: coordinate(longitude, 180) }
    if (point.latitude !== null && point.longitude !== null) return point
    const name = String(city || '').trim(),
      region = String(province || '').trim()
    if (!name) throw new DomainError('INVALID', '请提供当前位置或城市')
    // 地名库对中文名的收录不统一（「杭州,浙江省」查不到、「苏州」能查到），逐个候选尝试。
    // 单个候选偶发失败时继续试下一个，全部候选都失败才按上游故障处理。
    const started = now()
    let upstreamFailed = false
    for (const candidate of cityNameCandidates(name)) {
      if (now() - started >= geocodeBudget) break
      let data
      try {
        data = await getJson(
          `${GEOCODING_URL}?name=${encodeURIComponent(candidate)}&countryCode=CN&count=5&language=zh&format=json`
        )
      } catch {
        upstreamFailed = true
        continue
      }
      const found = pickGeocode(data.results, region)
      if (found) return found
    }
    if (upstreamFailed) throw new DomainError('SERVER_ERROR', '天气服务暂时不可用，请稍后再试')
    throw new DomainError('NOT_FOUND', '没有找到这个城市，可换一个名字试试')
  }

  async function forecast(point) {
    const url = `${FORECAST_URL}?latitude=${point.latitude}&longitude=${point.longitude}&current=temperature_2m,weather_code&timezone=Asia%2FShanghai`
    // 上游偶发限流或抖动时重试一次，避免把一次失败直接当成没有天气。
    const data = await getJson(url).catch(() => getJson(url))
    const current = data.current
    if (
      !current ||
      !Number.isFinite(current.temperature_2m) ||
      !Number.isFinite(current.weather_code)
    )
      throw new DomainError('SERVER_ERROR', '天气服务暂时不可用，请稍后再试')
    return { temperature: current.temperature_2m, code: current.weather_code }
  }

  async function lookup(input = {}) {
    const point = await resolve(input)
    const key = point.latitude.toFixed(2) + ',' + point.longitude.toFixed(2),
      cached = results.get(key)
    if (cached && now() - cached.at < cacheMs) return { ...cached.weather, ...point }
    const existing = pending.get(key)
    if (existing) return existing
    if (!upstreamAllowed()) throw new DomainError('QUOTA', '天气查询有点频繁，请稍后再试')
    const task = forecast(point)
      .then((weather) => {
        if (results.size >= CACHE_LIMIT) results.clear()
        results.set(key, { weather, at: now() })
        return { ...weather, ...point }
      })
      .finally(() => pending.delete(key))
    pending.set(key, task)
    return task
  }

  return { lookup }
}

module.exports = { createWeather }
