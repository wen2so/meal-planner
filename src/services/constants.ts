export const STORAGE_PLACES = ['冷藏', '冷冻', '常温']
export const UNITS = [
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
export const DISH_CATEGORIES = ['家常', '主菜', '配菜', '汤羹', '轻食', '主食', '甜点']
export const COMMON_ALLERGENS = [
  '花生',
  '坚果',
  '鱼类',
  '甲壳类',
  '蛋类',
  '乳制品',
  '大豆',
  '小麦',
  '芝麻',
]
export const COMMON_PREFERENCES = [
  '少油少盐',
  '清淡',
  '高蛋白',
  '蔬菜优先',
  '不吃辣',
  '不吃香菜',
  '不吃葱姜蒜',
]
export function splitTags(value: string) {
  return value
    .split(/[,，、]/)
    .map((s) => s.trim())
    .filter(Boolean)
}
export function toggleTag(value: string, tag: string) {
  const tags = splitTags(value)
  return (tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag]).join('、')
}
