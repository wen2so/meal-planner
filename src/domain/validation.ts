/** 前端提示、领域校验与模型初稿共同使用的输入边界。 */
export const INPUT_LIMITS = {
  name: 24,
  nickname: 16,
  ingredient: 24,
  category: 12,
  description: 160,
  mealPreference: 160,
  unit: 8,
  minutes: 300,
  servings: 20,
  ingredients: 40,
  tags: 100,
  tagLength: 100,
  steps: 100,
  stepLength: 500,
  stepText: 20000,
} as const
export const INPUT_UNITS = [
  'g',
  'kg',
  'ml',
  'l',
  '个',
  '份',
  '瓶',
  '袋',
  '根',
  '颗',
  '盒',
  '把',
  '片',
  '勺',
]

const INPUT_UNIT_ALIASES: Record<string, string> = {
  克: 'g',
  公克: 'g',
  千克: 'kg',
  公斤: 'kg',
  毫升: 'ml',
  升: 'l',
}

/** 将等价的中文单位统一到表单使用的单位，不推测不明确的单位或数量。 */
export function normalizeInputUnit(value: unknown): string {
  const unit = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return Object.prototype.hasOwnProperty.call(INPUT_UNIT_ALIASES, unit)
    ? INPUT_UNIT_ALIASES[unit]
    : unit
}
export function stepInputError(value: string): string | undefined {
  if (value.length > INPUT_LIMITS.stepText)
    return `做法总字数不能超过 ${INPUT_LIMITS.stepText} 字，请精简后保存`
  const rows = value.split('\n').filter((row) => row.trim())
  if (rows.length > INPUT_LIMITS.steps) return `做法最多 ${INPUT_LIMITS.steps} 步`
  const index = rows.findIndex((row) => row.length > INPUT_LIMITS.stepLength)
  if (index >= 0) return `第 ${index + 1} 步超过 ${INPUT_LIMITS.stepLength} 字，请拆成两步`
  return undefined
}
export function rangeInputError(value: unknown, field: 'minutes' | 'servings'): string | undefined {
  const n = Number(value)
  if (
    !['number', 'string'].includes(typeof value) ||
    !Number.isFinite(n) ||
    n < 1 ||
    n > INPUT_LIMITS[field]
  )
    return field === 'minutes' ? '时间需为 1–300 分钟' : '份数需为 1–20 人'
  return undefined
}
