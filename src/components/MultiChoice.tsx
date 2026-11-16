import { useEffect, useRef, useState } from 'react'
import { Button, Input, ScrollView, Text, View } from '@tarojs/components'
import type { DietOption } from '../domain/diet'
import { splitFoodTags } from '../domain/foods'
import { Icon } from './Icon'

/** 只从餐桌共享的选项库中选择；输入框仅用于搜索。 */
export function MultiChoice({
  label,
  value,
  options,
  onChange,
  onManage,
}: {
  label: string
  value: string
  options: DietOption[]
  onChange: (value: string) => void
  onManage?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const identities = useRef<Record<string, string>>({})
  const selected = splitFoodTags(value)
  useEffect(() => {
    const next = selected.flatMap((name) => {
      const current = options.find((item) => item.name === name)
      if (current) {
        identities.current[name] = current.id
        return [name]
      }
      const oldId = identities.current[name]
      if (!oldId) return [name]
      const renamed = options.find((item) => item.id === oldId)
      return renamed ? [renamed.name] : []
    })
    if (next.join('、') !== selected.join('、')) onChange([...new Set(next)].join('、'))
  }, [value, options])
  const visible = options.filter(
    (item) => !query.trim() || [item.name, ...item.aliases].join(' ').includes(query.trim())
  )
  const unlisted = selected.filter((name) => !options.some((item) => item.name === name))
  return (
    <View className="multi-choice">
      <Button
        className="choice-open"
        onClick={() => setOpen(true)}
        aria-label={label + '，点击选择'}
      >
        <Text>{selected.length ? selected.join('、') : '选择'}</Text>
        <Icon name="chevron-right" />
      </Button>
      {open && (
        <View className="sheet-mask choice-mask" onClick={() => setOpen(false)}>
          <View className="sheet choice-sheet" onClick={(event) => event.stopPropagation()}>
            <View className="sheet-body">
              <View className="sheet-handle" />
              <View className="row between">
                <Text className="sheet-title">{label}</Text>
                <Button
                  className="icon-button"
                  onClick={() => setOpen(false)}
                  aria-label="关闭选择"
                >
                  <Icon name="x" />
                </Button>
              </View>
              <View className="search-box">
                <Icon name="search" />
                <Input
                  value={query}
                  placeholder="搜索名称或别名"
                  onInput={(event) => setQuery(event.detail.value)}
                />
              </View>
              <View className="row between choice-heading">
                <Text className="small-muted">已选 {selected.length} 项，可多选</Text>
                {onManage && (
                  <Button className="link-button" onClick={onManage}>
                    管理选项
                  </Button>
                )}
              </View>
              <ScrollView scrollY className="choice-list">
                <View className="choice-grid">
                  {unlisted.map((name) => (
                    <Button
                      key={'unlisted:' + name}
                      className="choice-item selected"
                      aria-label={name + '，未在选项库中，点击移除'}
                      onClick={() => onChange(selected.filter((item) => item !== name).join('、'))}
                    >
                      <Icon name="circle-alert" />
                      <View className="choice-copy">
                        <Text>{name}</Text>
                        <Text className="small-muted">未在选项库中，点击移除</Text>
                      </View>
                      <View className="choice-check checked">
                        <Icon name="check-white" />
                      </View>
                    </Button>
                  ))}
                  {visible.map((item) => {
                    const checked = selected.includes(item.name)
                    return (
                      <Button
                        key={item.id}
                        className={'choice-item ' + (checked ? 'selected' : '')}
                        aria-label={item.name + (checked ? '，已选择' : '，未选择')}
                        onClick={() =>
                          onChange(
                            (checked
                              ? selected.filter((name) => name !== item.name)
                              : [...selected, item.name]
                            ).join('、')
                          )
                        }
                      >
                        <Icon name={item.kind === 'allergen' ? 'leaf' : 'carrot'} />
                        <View className="choice-copy">
                          <Text>{item.name}</Text>
                          <Text className="small-muted">
                            {item.aliases.join('、') || '自定义选项'}
                          </Text>
                        </View>
                        <View className={'choice-check ' + (checked ? 'checked' : '')}>
                          {checked && <Icon name="check-white" />}
                        </View>
                      </Button>
                    )
                  })}
                </View>
                {!visible.length && !unlisted.length && (
                  <Text className="muted">没有找到，可以到选项库新增。</Text>
                )}
              </ScrollView>
              {onManage && (
                <Button className="link-button" onClick={onManage}>
                  没有想选的？新增一项
                </Button>
              )}
            </View>
            <View className="sheet-footer">
              <Button className="primary" onClick={() => setOpen(false)}>
                <View className="primary-face">选好了</View>
              </Button>
              <View className="safe-bottom" />
            </View>
          </View>
        </View>
      )}
    </View>
  )
}
