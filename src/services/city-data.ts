import { Converter } from 'opencc-js/t2cn'

const convertToSimplified = Converter({ from: 't', to: 'cn' })
export const simplifiedCityText = (text: string) => convertToSimplified(text)
const directRegions = ['北京市', '上海市', '天津市', '重庆市', '香港特别行政区', '澳门特别行政区']
const isDistrict = (name: string) =>
  !directRegions.includes(name) && /(?:区|县|旗|乡|镇|街道)$/.test(name)

export interface GeoLocation {
  latitude: number
  longitude: number
}
export interface CityRegion {
  province: string
  city: string
}
export interface CityPreference extends CityRegion {
  source: 'location' | 'manual'
  location?: GeoLocation
  updatedAt: number
}
export interface CityState {
  selection: CityPreference | null
  loading: boolean
  ready: boolean
  error: string
}

export function validLocation(value: unknown): value is GeoLocation {
  if (!value || typeof value !== 'object') return false
  const point = value as GeoLocation
  return (
    Number.isFinite(point.latitude) &&
    Math.abs(point.latitude) <= 90 &&
    Number.isFinite(point.longitude) &&
    Math.abs(point.longitude) <= 180
  )
}

export function validCityPreference(value: unknown): value is CityPreference {
  if (!value || typeof value !== 'object') return false
  const v = value as CityPreference
  return (
    ['location', 'manual'].includes(v.source) &&
    typeof v.city === 'string' &&
    typeof v.province === 'string' &&
    Number.isFinite(v.updatedAt) &&
    (v.source === 'manual' ? !!v.city && !!v.province : validLocation(v.location))
  )
}

interface ReverseCity {
  lookupSource?: string
  principalSubdivision?: string
  city?: string
  locality?: string
  localityInfo?: { administrative?: { name: string; adminLevel?: number }[] }
}

/** 优先使用地级市，避免把区县名称当成省市选择器的城市；直辖市保持同名省市。 */
export function reverseCity(value: ReverseCity): CityRegion | null {
  if (value.lookupSource && /^ip/i.test(value.lookupSource)) return null
  const province = simplifiedCityText(String(value.principalSubdivision || '').trim())
  const municipal = directRegions.includes(province)
  const candidates = (value.localityInfo?.administrative || [])
    .filter((item) => item.adminLevel === 5 || item.adminLevel === 6)
    .sort((a, b) => (a.adminLevel || 0) - (b.adminLevel || 0))
    .map((item) => simplifiedCityText(String(item.name || '').trim()))
  const prefecture = candidates.find((name) => name && name !== province && !isDistrict(name))
  const reportedCity = simplifiedCityText(String(value.city || '').trim())
  const city = municipal ? province : prefecture || (!isDistrict(reportedCity) ? reportedCity : '')
  return province && city ? { province, city } : null
}

/** 多个页面共用一次定位；手动选择立即生效，晚到的定位结果不能覆盖它。 */
export class CityController {
  private actions: {
    read: () => CityPreference | null
    write: (selection: CityPreference) => void
    locate: (interactive: boolean) => Promise<GeoLocation>
    reverse: (location: GeoLocation) => Promise<CityRegion | null>
    now?: () => number
  }
  private state: CityState
  private listeners = new Set<(state: CityState) => void>()
  private sequence = 0
  private attempted = false
  private pending: Promise<CityState> | null = null
  constructor(actions: {
    read: () => CityPreference | null
    write: (selection: CityPreference) => void
    locate: (interactive: boolean) => Promise<GeoLocation>
    reverse: (location: GeoLocation) => Promise<CityRegion | null>
    now?: () => number
  }) {
    this.actions = actions
    const saved = actions.read()
    this.state = {
      selection: saved
        ? {
            ...saved,
            province: simplifiedCityText(saved.province),
            city: simplifiedCityText(saved.city),
          }
        : null,
      loading: false,
      ready: false,
      error: '',
    }
  }
  snapshot = () => this.state
  subscribe = (listener: (state: CityState) => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  private update(patch: Partial<CityState>) {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener(this.state)
  }
  ensure = (): Promise<CityState> => {
    if (this.pending) return this.pending
    const expired =
      this.state.selection?.source === 'location' &&
      (isDistrict(this.state.selection.city) ||
        this.now() - this.state.selection.updatedAt >= 2 * 3600000)
    if (this.attempted && (!expired || this.state.error)) return Promise.resolve(this.state)
    const saved = this.state.selection
    if (saved?.source === 'manual' || (saved?.city && !expired)) {
      this.attempted = true
      this.update({ ready: true })
      return Promise.resolve(this.state)
    }
    return this.refresh(false)
  }
  private now() {
    return this.actions.now?.() ?? Date.now()
  }
  select = (region: CityRegion) => {
    if (!region.province.trim() || !region.city.trim()) throw new Error('请选择省份和城市')
    this.sequence++
    this.pending = null
    this.attempted = true
    const selection: CityPreference = {
      province: simplifiedCityText(region.province.trim()),
      city: simplifiedCityText(region.city.trim()),
      source: 'manual',
      updatedAt: this.now(),
    }
    this.actions.write(selection)
    this.update({ selection, ready: true, loading: false, error: '' })
  }
  refresh = (interactive = true): Promise<CityState> => {
    if (this.pending) return this.pending
    this.attempted = true
    const seq = ++this.sequence
    this.update({ loading: true, error: '' })
    const task = (async () => {
      try {
        const location = await this.actions.locate(interactive)
        if (seq !== this.sequence) return this.state
        if (!validLocation(location)) throw new Error('定位失败，请选择省份和城市')
        const region = await this.actions.reverse(location).catch(() => null)
        if (seq !== this.sequence) return this.state
        const selection: CityPreference = {
          province: simplifiedCityText(region?.province || ''),
          city: simplifiedCityText(region?.city || ''),
          source: 'location',
          location,
          updatedAt: this.now(),
        }
        this.actions.write(selection)
        this.update({
          selection,
          error: region ? '' : '暂时无法识别城市，天气按当前位置显示；也可以手动选择省市',
        })
      } catch (error) {
        if (seq === this.sequence)
          this.update({ error: (error as Error).message || '定位失败，可手动选择省市' })
      } finally {
        if (seq === this.sequence) {
          this.pending = null
          this.update({ loading: false, ready: true })
        }
      }
      return this.state
    })()
    this.pending = task
    return task
  }
}
