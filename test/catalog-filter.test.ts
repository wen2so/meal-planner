import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sampleDishes } from '../src/domain/fixtures.ts'
import { filterCatalogDishes } from '../src/services/catalog-filter.ts'

const dishes = sampleDishes()
test('catalog combines text search with all selected tags', () => {
  assert.deepEqual(
    filterCatalogDishes(dishes, '菠菜', ['高蛋白', '少油']).map((dish) => dish.id),
    ['fish']
  )
  assert.deepEqual(filterCatalogDishes(dishes, '菠菜', ['快手菜', '少油']), [])
})

test('catalog searches categories and tags, ignoring case and outer spaces', () => {
  assert.deepEqual(
    filterCatalogDishes(dishes, '  轻食  ', []).map((dish) => dish.id),
    ['bowl', 'greens']
  )
  assert.deepEqual(
    filterCatalogDishes(dishes, '高蛋白', []).map((dish) => dish.id),
    ['fish']
  )
})
