import type { Dish } from '../domain'

/** 搜索和所选标签共同生效，多个标签要求同时匹配。 */
export function filterCatalogDishes(dishes: Dish[], query: string, tags: string[]): Dish[] {
  const term = query.trim().toLocaleLowerCase()
  return dishes.filter((dish) => {
    const matchesText =
      !term ||
      [dish.name, dish.category, ...dish.tags, ...dish.ingredients.map((item) => item.name)].some(
        (value) => value.toLocaleLowerCase().includes(term)
      )
    return matchesText && tags.every((tag) => dish.tags.includes(tag))
  })
}
