export const STORAGE_PLACES = ['冷藏', '冷冻', '常温']
export { INPUT_UNITS as UNITS } from '../domain/validation'
export const DISH_CATEGORIES = [
  '荤菜',
  '素菜',
  '汤羹',
  '主食',
  '凉菜',
  '早餐',
  '小食',
  '甜点',
  '饮品',
]
import { ALLERGEN_NAMES, splitFoodTags } from '../domain/foods'
export const COMMON_ALLERGENS = ALLERGEN_NAMES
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
  return splitFoodTags(value)
}
