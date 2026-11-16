export interface DietOption {
  id: string
  kind: 'allergen' | 'avoid'
  name: string
  aliases: string[]
}

export function defaultDietOptions(): DietOption[] {
  const options: Array<[DietOption['kind'], string, string[]]> = [
    ['allergen', '乳制品', ['牛奶', '奶酪', '黄油']],
    ['allergen', '蛋类', ['鸡蛋', '鸭蛋']],
    ['allergen', '鱼类', ['三文鱼', '鳕鱼']],
    ['allergen', '甲壳类', ['虾', '蟹']],
    ['allergen', '花生', ['花生', '花生酱']],
    ['allergen', '坚果', ['核桃', '杏仁', '腰果']],
    ['allergen', '大豆', ['豆腐', '豆浆']],
    ['allergen', '小麦', ['面条', '面包']],
    ['allergen', '芝麻', ['芝麻酱', '香油']],
    ['avoid', '香菜', ['芫荽']],
    ['avoid', '葱', ['小葱', '大葱', '香葱']],
    ['avoid', '姜', ['生姜']],
    ['avoid', '蒜', ['大蒜', '蒜末']],
    ['avoid', '辣椒', ['青椒', '红椒']],
    ['avoid', '茄子', []],
    ['avoid', '苦瓜', []],
    ['avoid', '芹菜', ['西芹']],
    ['avoid', '香菇', []],
    ['avoid', '洋葱', []],
    ['avoid', '牛肉', []],
    ['avoid', '三文鱼', []],
  ]
  return options.map(([kind, name, aliases], index) => ({
    id: 'diet-' + (index + 1),
    kind,
    name,
    aliases,
  }))
}

export function dietOption(
  options: DietOption[] | undefined,
  kind: DietOption['kind'],
  value: string
): DietOption | undefined {
  return options?.find((item) => item.kind === kind && item.name === value)
}

/** 按稳定标识同步已打开草稿中的改名与删除，同时保留库外的识别结果。 */
export function reconcileDietSelection(
  selected: string[],
  previous: DietOption[],
  current: DietOption[],
  kind: DietOption['kind']
): string[] {
  return [
    ...new Set(
      selected.flatMap((name) => {
        const before = previous.find((option) => option.kind === kind && option.name === name)
        if (!before) return [name]
        const after = current.find((option) => option.kind === kind && option.id === before.id)
        return after ? [after.name] : []
      })
    ),
  ]
}
