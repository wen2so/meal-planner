import { createSpace, day } from '../src/domain/index.ts'
import { sampleDishes } from '../src/domain/fixtures.ts'

/** 测试用空间，仅用于领域规则测试。 */
export function sampleSpace() {
  const space = createSpace('sample-home', '我们的小家', 'sample-me', '我')
  space.members[0].preferences = ['少油少盐', '不吃香菜']
  space.members.push(
    { id: 'sample-yuan', name: '阿远', role: 'member', preferences: [], allergies: [] },
    { id: 'sample-mom', name: '妈妈', role: 'admin', preferences: ['清淡饮食'], allergies: [] }
  )
  space.dishes = sampleDishes()
  space.wishes = {
    'sample-me': ['fish', 'bowl', 'soup'],
    'sample-yuan': ['fish'],
    'sample-mom': ['bowl', 'soup'],
  }
  const now = Date.now()
  space.batches = [
    ['pumpkin', '南瓜', 600, 'g', '冷藏', 2],
    ['spinach', '菠菜', 450, 'g', '冷藏', 1],
    ['salmon', '三文鱼', 250, 'g', '冷冻', 12],
    ['eggs', '鸡蛋', 8, '个', '冷藏', 9],
    ['milk', '牛奶', 500, 'ml', '冷藏', 5],
    ['carrot', '胡萝卜', 500, 'g', '冷藏', 6],
    ['avocado', '牛油果', 2, '个', '常温', 4],
    ['rice', '大米', 1000, 'g', '常温', 90],
  ].map(([id, name, qty, unit, place, days]) => ({
    id: String(id),
    name: String(name),
    qty: Number(qty),
    unit: String(unit),
    place: String(place),
    expiresOn: day(now + Number(days) * 86400000),
    createdAt: now,
  }))
  return space
}
