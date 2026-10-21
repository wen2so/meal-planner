import Taro from '@tarojs/taro'
import type { PlannerContext } from './context'
import { STORAGE_KEY, localId } from './local'
import type { Session } from './local'

/** 读取当前设备上的本地体验数据，用于一次性导入自建服务空间。 */
export function localSnapshotForImport(): Session | null {
  try {
    const raw = Taro.getStorageSync(STORAGE_KEY) as Session
    return raw && raw.schema === 1 && Array.isArray(raw.spaces) ? raw : null
  } catch {
    return null
  }
}

export async function importLocalIntoRemote(p: PlannerContext) {
  if (p.client.mode !== 'remote') throw new Error('只有自建服务模式支持导入本地数据')
  const local = localSnapshotForImport()
  if (!local) throw new Error('没有找到本地体验数据')
  const source = local.spaces.find((s) => s.id === local.activeSpaceId) || local.spaces[0]
  if (!source) throw new Error('本地没有可导入的空间')
  const target = p.client.snapshot().spaces.find((s) => s.id === p.session.activeSpaceId)
  if (!target) throw new Error('找不到当前共享空间')
  const dishes = new Set((target.dishes || []).map((d) => d.name)),
    batches = new Set((target.batches || []).map((b) => b.name + '|' + b.unit + '|' + b.expiresOn))
  let importedDishes = 0,
    importedBatches = 0,
    skipped = 0,
    failed = 0
  for (const d of source.dishes || []) {
    if (d.archived || dishes.has(d.name)) {
      skipped++
      continue
    }
    const payload = {
      name: d.name,
      category: d.category,
      photo: d.photo,
      minutes: d.minutes,
      servings: d.servings,
      ingredients: d.ingredients,
      steps: d.steps,
      tags: d.tags,
      allergens: d.allergens,
      verified: d.verified,
    }
    try {
      await p.client.run('dish.create', payload)
      dishes.add(d.name)
      importedDishes++
    } catch (error) {
      // 只有本地保存的照片丢失时才无图重试；网络重试可能已在服务端写入，不能重复创建。
      if (!(error as Error).message.includes('图片上传失败')) {
        failed++
        continue
      }
      try {
        await p.client.run('dish.create', { ...payload, photo: '' })
        dishes.add(d.name)
        importedDishes++
      } catch {
        failed++
      }
    }
  }
  for (const b of source.batches || []) {
    if (b.qty <= 0) continue
    const key = b.name + '|' + b.unit + '|' + b.expiresOn
    if (batches.has(key)) {
      skipped++
      continue
    }
    try {
      await p.client.run('stock.add', {
        name: b.name,
        qty: b.qty,
        unit: b.unit,
        place: b.place,
        expiresOn: b.expiresOn,
        requestId: localId(),
      })
      batches.add(key)
      importedBatches++
    } catch {
      failed++
    }
  }
  p.refresh()
  return { importedDishes, importedBatches, skipped, failed }
}
