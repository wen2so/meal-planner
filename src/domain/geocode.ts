export interface GeoPoint {
  latitude: number
  longitude: number
}

/** 行政区通称，按长度降序匹配，避免「香港特别行政区」先被当成「区」。 */
const ADMIN_SUFFIXES = [
  '特别行政区',
  '自治州',
  '自治区',
  '地区',
  '林区',
  '市',
  '盟',
  '县',
  '区',
  '旗',
]
/** 全名很少被地名库收录，长名再退化到简称；简称多为两字。 */
const SHORT_SIZES = [2, 3, 4]
const MAX_CANDIDATES = 4
/** 省份归一化时逐个剥掉的通称。 */
const PROVINCE_SUFFIXES = ['特别行政区', '自治区', '维吾尔', '壮族', '回族', '省', '市']

/** 去掉尾部通称；剥完不足两字时保留原名，避免「市」这类过短的查询。 */
function stripAdmin(name: string): string {
  const suffix = ADMIN_SUFFIXES.find((item) => name.endsWith(item))
  if (!suffix) return name
  const stripped = name.slice(0, -suffix.length)
  return stripped.length >= 2 ? stripped : name
}

/**
 * 地名库对中文名的收录方式很不一致：有的只收「延吉市」，有的只收「苏州」。
 * 按「原名 → 去通称 → 简称」的顺序给出查询候选，由调用方依次尝试。
 */
export function cityNameCandidates(city: string): string[] {
  const name = String(city || '').trim()
  if (!name) return []
  const candidates = [name]
  const add = (value: string) => {
    if (value && !candidates.includes(value)) candidates.push(value)
  }
  const base = stripAdmin(name)
  if (base !== name) add(base)
  if (base.length >= 4)
    for (const size of SHORT_SIZES) if (size < base.length) add(base.slice(0, size))
  return candidates.slice(0, MAX_CANDIDATES)
}

/** 省份做归一化比较：「浙江省」「广西壮族自治区」分别对应 admin1 的「浙江」「广西」。 */
function normalizeProvince(value: unknown): string {
  let name = String(value || '').trim()
  let changed = name.length > 0
  while (changed) {
    changed = false
    for (const suffix of PROVINCE_SUFFIXES)
      if (name.length > suffix.length && name.endsWith(suffix)) {
        name = name.slice(0, -suffix.length)
        changed = true
        break
      }
  }
  return name
}

function coordinate(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function placePoint(value: unknown): GeoPoint | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as { latitude?: unknown; longitude?: unknown }
  const latitude = coordinate(raw.latitude),
    longitude = coordinate(raw.longitude)
  if (latitude === null || longitude === null) return null
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
  return { latitude, longitude }
}

/**
 * 同名地名的候选可能有多个（如「大理」在云南和四川）。优先取 admin1 与省份一致的，
 * 没有就取第一个坐标有效的结果，避免用省份纠偏把本来正确的直查结果也挡掉。
 */
export function pickGeocode(results: unknown, province: string): GeoPoint | null {
  if (!Array.isArray(results)) return null
  const places: { point: GeoPoint; admin1: string }[] = []
  for (const value of results) {
    const point = placePoint(value)
    if (!point) continue
    const admin1 = normalizeProvince((value as { admin1?: unknown }).admin1)
    places.push({ point, admin1 })
  }
  if (!places.length) return null
  const region = normalizeProvince(province)
  const matched = region ? places.find((place) => place.admin1 === region) : undefined
  return (matched || places[0]).point
}
