import type { Dish, Member } from './index'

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
  return FOOD_ALIASES[clean] || clean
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
/** 旧资料即时解释，写入时另保存规范标识；未识别文字保留并阻止静默放行。 */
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
      status: ALLERGEN_NAMES.includes(label) || knownFoods.has(label) ? 'known' : 'needs_review',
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
        status: knownFoods.has(label) || ALLERGEN_NAMES.includes(label) ? 'known' : 'needs_review',
      })
    }
  }
  return rows.filter((row, i) => rows.findIndex((other) => other.id === row.id) === i)
}
export function constraintReason(dish: Dish, diners: Member[]): string {
  const constraints = diners.flatMap(memberConstraints)
  if (!constraints.length) return ''
  if (!dish.verified) return '配方与过敏原尚未人工核对'
  const ingredients = dish.ingredients.map((i) => foodName(i.name))
  const declared = dish.allergens.map(allergenName)
  for (const item of constraints) {
    const hit =
      item.kind === 'allergen'
        ? declared.includes(item.label) ||
          ingredients.some(
            (name) => name === item.label || ALLERGEN_FOODS[item.label]?.includes(name)
          )
        : ingredients.includes(item.label) ||
          (ALLERGEN_NAMES.includes(item.label) &&
            (declared.includes(item.label) ||
              ingredients.some((name) => ALLERGEN_FOODS[item.label].includes(name))))
    if (hit) return '与当餐禁忌冲突：' + item.input
  }
  const unknown = constraints.find((item) => item.status === 'needs_review')
  if (unknown) return '禁忌“' + unknown.input + '”待核对，请在饮食资料中选择明确食材或过敏原'
  if (constraints.length) {
    const uncertain = ingredients.find(
      (name) => needsLabelReview(name) && !ALLERGEN_NAMES.includes(name)
    )
    if (uncertain && !dish.allergenReview?.includes(uncertain))
      return '食材“' + uncertain + '”的过敏原待核对，请重新编辑并核对配方'
  }
  return ''
}
/** 明确核对未知食材后仍保留原名称，避免模型或旧 verified 标志自动放行。 */
export function reviewedFoodNames(dish: Pick<Dish, 'ingredients'>): string[] {
  return dish.ingredients.map((i) => foodName(i.name)).filter(needsLabelReview)
}
