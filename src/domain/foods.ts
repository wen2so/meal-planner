import type { Dish, Member } from './index'
import type { DietOption } from './diet'

/** 食材别名与过敏原类别分开维护；类别命中不改变某一种食材禁忌的范围。 */
export const FOOD_ALIASES: Record<string, string> = {
  西红柿: '番茄',
  马铃薯: '土豆',
  芫荽: '香菜',
  大蒜: '蒜',
  生姜: '姜',
  牛乳: '牛奶',
  鲑鱼: '三文鱼',
  黄豆: '大豆',
}
export const ALLERGEN_FOODS: Record<string, string[]> = {
  花生: ['花生', '花生酱', '花生油'],
  坚果: ['核桃', '杏仁', '腰果', '榛子', '碧根果', '开心果', '松子', '夏威夷果'],
  鱼类: ['鱼', '三文鱼', '鳕鱼', '鲈鱼', '鲫鱼', '鲤鱼', '带鱼', '金枪鱼'],
  甲壳类: ['虾', '大虾', '河虾', '海虾', '虾米', '虾皮', '蟹', '螃蟹', '龙虾'],
  蛋类: ['鸡蛋', '鸭蛋', '鹌鹑蛋', '鹅蛋', '蛋白', '蛋黄'],
  乳制品: ['牛奶', '羊奶', '奶', '奶粉', '酸奶', '奶酪', '黄油', '奶油', '乳清'],
  大豆: ['大豆', '豆腐', '豆干', '豆皮', '豆浆', '酱油', '生抽', '老抽'],
  小麦: ['小麦', '面粉', '小麦粉', '面条', '面包', '酱油', '生抽', '老抽'],
  芝麻: ['芝麻', '白芝麻', '黑芝麻', '芝麻酱', '芝麻油', '香油'],
}
export const ALLERGEN_NAMES = Object.keys(ALLERGEN_FOODS)
const knownFoods = new Set([
  ...Object.keys(FOOD_ALIASES),
  ...Object.values(FOOD_ALIASES),
  ...Object.values(ALLERGEN_FOODS).flat(),
  ...'葱 姜 蒜 香菜 辣椒 花椒 胡椒 番茄 土豆 菠菜 青菜 生菜 油麦菜 西兰花 花菜 白菜 黄瓜 冬瓜 南瓜 丝瓜 苦瓜 茄子 胡萝卜 白萝卜 玉米 豌豆 四季豆 蘑菇 香菇 木耳 海带 紫菜 鸡肉 猪肉 牛肉 羊肉 鸭肉 牛腩 排骨 五花肉 鸡胸肉 鸡腿肉 牛油果 大米 米饭 小米 燕麦 红薯 山药 莲藕 盐 糖 白糖 水 食用油 植物油 菜籽油 橄榄油 醋 陈醋 料酒 蚝油'.split(
    ' '
  ),
])
const combinations: Record<string, string[]> = {
  葱姜蒜: ['葱', '姜', '蒜'],
  辣: ['辣椒', '花椒', '胡椒'],
}
const compoundFoods = new Set([
  '食用油',
  '植物油',
  '醋',
  '陈醋',
  '料酒',
  '蚝油',
  '酱油',
  '生抽',
  '老抽',
  '面包',
  '面条',
  '花生酱',
  '芝麻酱',
])
knownFoods.add('柠檬')
const needsLabelReview = (name: string) => !knownFoods.has(name) || compoundFoods.has(name)
export interface FoodConstraint {
  kind: 'allergen' | 'ingredient'
  id: string
  label: string
  input: string
  status: 'known' | 'needs_review'
}
export function foodName(value: string): string {
  const clean = value.trim()
  return Object.prototype.hasOwnProperty.call(FOOD_ALIASES, clean) ? FOOD_ALIASES[clean] : clean
}
export function splitFoodTags(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[,，、\n\r;；]/)
        .map((s) => s.trim())
        .filter(Boolean)
    ),
  ]
}
export function allergenName(value: string): string {
  const clean = value
    .trim()
    .replace(/^(对)(.+)(过敏)$/, '$2')
    .replace(/过敏$/, '')
  if (ALLERGEN_NAMES.includes(clean)) return clean
  const food = foodName(clean)
  const groups = ALLERGEN_NAMES.filter((name) => ALLERGEN_FOODS[name].includes(food))
  return groups.length === 1 ? groups[0] : food
}
export function inputTags(value: string, kind: 'plain' | 'allergen' | 'avoid' = 'plain'): string[] {
  const tags = splitFoodTags(value)
  return [
    ...new Set(
      kind === 'allergen'
        ? tags.map(allergenName)
        : kind === 'avoid'
          ? tags.flatMap((tag) => combinations[tag] || [tag]).map(foodName)
          : tags
    ),
  ]
}
/** 将个人过敏原和不吃的食材整理为统一的匹配条件。 */
export function memberConstraints(
  member: Pick<Member, 'allergies' | 'preferences' | 'avoids'>
): FoodConstraint[] {
  const rows: FoodConstraint[] = []
  for (const input of member.allergies) {
    const label = allergenName(input)
    rows.push({
      kind: 'allergen',
      id: 'allergen:' + label,
      label,
      input,
      status: 'known',
    })
  }
  const avoid = [
    ...(member.avoids || []),
    ...member.preferences.filter((p) => /^不吃.+/.test(p)).map((p) => p.slice(2)),
  ]
  for (const input of avoid) {
    for (const item of combinations[input] || [input]) {
      const label = foodName(item)
      rows.push({
        kind: 'ingredient',
        id: 'food:' + label,
        label,
        input,
        status: 'known',
      })
    }
  }
  return rows.filter((row, i) => rows.findIndex((other) => other.id === row.id) === i)
}
export function constraintReason(dish: Dish, diners: Member[], options: DietOption[] = []): string {
  const constraints = diners.flatMap(memberConstraints)
  if (!constraints.length) return ''
  const ingredients = dish.ingredients.map((i) => foodName(i.name))
  const declared = dish.allergens.map(allergenName)
  const recipeText = dish.simple ? [dish.name, dish.description, ...dish.steps].join(' ') : ''
  for (const item of constraints) {
    const option = options.find(
      (entry) =>
        entry.kind === (item.kind === 'allergen' ? 'allergen' : 'avoid') &&
        entry.name === item.input
    )
    const avoided = [item.label, ...(option?.aliases || []).map(foodName)]
    const foods = ALLERGEN_NAMES.includes(item.label) ? ALLERGEN_FOODS[item.label] : []
    const hit =
      item.kind === 'allergen'
        ? declared.some((name) => avoided.map(allergenName).includes(name)) ||
          ingredients.some((name) => avoided.includes(name) || foods.includes(name))
        : ingredients.some((name) => avoided.includes(name)) ||
          (ALLERGEN_NAMES.includes(item.label) &&
            (declared.includes(item.label) || ingredients.some((name) => foods.includes(name))))
    if (hit) return '与当餐禁忌冲突：' + item.input
    const terms = [
      ...avoided,
      ...foods,
      ...(item.label === '蛋类' ? ['炒蛋', '蒸蛋', '煎蛋', '蛋羹'] : []),
    ]
    if (
      recipeText &&
      terms.some(
        (term) =>
          recipeText.includes(term) ||
          Object.entries(FOOD_ALIASES).some(
            ([alias, name]) => name === term && recipeText.includes(alias)
          )
      )
    )
      return '与当餐禁忌可能冲突：' + item.input
  }
  return ''
}
/** 明确核对未知食材后仍保留原名称，避免模型或旧 verified 标志自动放行。 */
export function reviewedFoodNames(dish: Pick<Dish, 'ingredients'>): string[] {
  return dish.ingredients.map((i) => foodName(i.name)).filter(needsLabelReview)
}
