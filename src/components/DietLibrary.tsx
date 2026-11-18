import { useState } from 'react'
import { Button, Input, Text, View } from '@tarojs/components'
import { defaultDietOptions } from '../domain/diet'
import type { DietOption } from '../domain/diet'
import { splitFoodTags } from '../domain/foods'
import { usePlanner, useSpace } from '../services/context'
import { Icon } from './Icon'
import { Empty, FormSheet, Link, confirm } from './ui'

export function DietLibrary({
  onClose,
  initialKind = 'allergen',
}: {
  onClose: () => void
  initialKind?: 'allergen' | 'avoid'
}) {
  const p = usePlanner()
  const s = useSpace()
  const [kind, setKind] = useState<'allergen' | 'avoid'>(initialKind)
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<DietOption | 'new' | null>(null)
  const role = s.members.find((member) => member.id === p.session.actorId)?.role
  const options = s.dietOptions || defaultDietOptions()
  const visible = options.filter(
    (option) =>
      option.kind === kind &&
      (!query.trim() || [option.name, ...option.aliases].join(' ').includes(query.trim()))
  )
  const label = kind === 'allergen' ? '过敏原' : '不吃的食材'
  return (
    <View className="page-content diet-library">
      <View className="row between">
        <View>
          <Text className="page-title">家里的饮食选项</Text>
          <Text className="muted">在这里添加或修改，各处都能选到。</Text>
        </View>
        {role !== 'member' && (
          <Button
            className="icon-button"
            onClick={() => setEditing('new')}
            aria-label={'新增' + label}
          >
            <Icon name="plus" />
          </Button>
        )}
      </View>
      <View className="diet-tabs">
        {(['allergen', 'avoid'] as const).map((item) => (
          <Button
            key={item}
            className={'diet-tab ' + (item === kind ? 'selected' : '')}
            onClick={() => {
              setKind(item)
              setQuery('')
            }}
          >
            <Icon name={item === 'allergen' ? 'leaf' : 'carrot'} />
            {item === 'allergen' ? '过敏原' : '不吃的食材'} ·{' '}
            {options.filter((option) => option.kind === item).length}
          </Button>
        ))}
      </View>
      <View className="search-box">
        <Icon name="search" />
        <Input
          value={query}
          placeholder="找一个名称或别名"
          onInput={(event) => setQuery(event.detail.value)}
        />
      </View>
      <Text className="diet-hint">
        {kind === 'allergen'
          ? '常见项只是起点，也能添加家里需要的。'
          : '名字和别名写清，选菜时也能认出来。'}
      </Text>
      {visible.map((option) => (
        <View className="diet-option-row" key={option.id}>
          <View className="diet-option-icon">
            <Icon name={kind === 'allergen' ? 'leaf' : 'carrot'} />
          </View>
          <Button
            className="diet-option-main"
            onClick={() => role !== 'member' && setEditing(option)}
          >
            <Text className="item-title">{option.name}</Text>
            <Text className="small-muted">{option.aliases.join('、') || '自定义选项'}</Text>
          </Button>
          {role !== 'member' && (
            <Button
              className="icon-button danger-icon"
              aria-label={'删除' + option.name}
              onClick={async () => {
                if (
                  await confirm(
                    '删除' + option.name + '？',
                    '会同时移除个人偏好、本餐条件和菜谱里的选择。历史用餐记录保留当时的标注。'
                  )
                ) {
                  try {
                    await p.run(
                      'diet.delete',
                      { id: option.id, revision: s.revision },
                      '已删除饮食选项'
                    )
                  } catch {
                    /* 错误由全局操作提示 */
                  }
                }
              }}
            >
              <Icon name="trash-2" />
            </Button>
          )}
        </View>
      ))}
      {!visible.length && <Empty title="没有找到这一项" description="可以添加家里需要的选项。" />}
      <Link onClick={onClose}>返回</Link>
      {editing && (
        <FormSheet
          title={editing === 'new' ? '新增' + label : '编辑' + label}
          fields={[
            {
              key: 'name',
              label: '选项名称',
              value: editing === 'new' ? '' : editing.name,
              required: true,
              maxLength: 24,
            },
            {
              key: 'aliases',
              label: kind === 'avoid' ? '同一种食材的别名' : '包含的食材或别名',
              type: 'textarea',
              value: editing === 'new' ? '' : editing.aliases.join('、'),
              placeholder: '每行一个，也可以用顿号分开',
              help: '选菜和推荐会同时看名称和列出的食材。',
            },
          ]}
          submit="保存选项"
          onClose={() => setEditing(null)}
          onSubmit={async (value) => {
            await p.run(
              'diet.save',
              {
                id: editing === 'new' ? undefined : editing.id,
                kind,
                name: value.name,
                aliases: splitFoodTags(value.aliases),
                revision: s.revision,
              },
              '饮食选项已保存'
            )
            setEditing(null)
          }}
        />
      )}
    </View>
  )
}

export function TagLibrary({ onClose }: { onClose: () => void }) {
  const p = usePlanner()
  const s = useSpace()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const tags = [...new Set([...(s.tags || []), ...s.dishes.flatMap((dish) => dish.tags)])]
  return (
    <View className="page-content diet-library">
      <View className="row between">
        <View>
          <Text className="page-title">给菜谱的小标签</Text>
          <Text className="muted">所有标签都在这，选菜时更好找。</Text>
        </View>
        <Button className="icon-button" onClick={() => setEditing('')} aria-label="新增标签">
          <Icon name="plus" />
        </Button>
      </View>
      <View className="search-box">
        <Icon name="search" />
        <Input
          value={query}
          placeholder="找一个标签"
          onInput={(event) => setQuery(event.detail.value)}
        />
      </View>
      {tags
        .filter((tag) => tag.includes(query.trim()))
        .map((tag) => (
          <View className="diet-option-row" key={tag}>
            <View className="diet-option-icon">
              <Icon name="book-heart" />
            </View>
            <Button className="diet-option-main" onClick={() => setEditing(tag)}>
              <Text className="item-title">{tag}</Text>
              <Text className="small-muted">
                {s.dishes.filter((dish) => dish.tags.includes(tag)).length} 道菜正在使用
              </Text>
            </Button>
            <Button
              className="icon-button danger-icon"
              aria-label={'删除标签' + tag}
              onClick={async () => {
                if (
                  await confirm('删除标签？', '会移除菜谱上的这个标签和筛选条件，菜谱本身保留。')
                ) {
                  try {
                    await p.run('tag.delete', { name: tag, revision: s.revision }, '标签已删除')
                  } catch {
                    /* 错误由全局操作提示 */
                  }
                }
              }}
            >
              <Icon name="trash-2" />
            </Button>
          </View>
        ))}
      {!tags.length && <Empty title="还没有小标签" description="加个标签，按标签找菜更方便。" />}
      <Link onClick={onClose}>返回</Link>
      {editing !== null && (
        <FormSheet
          title={editing ? '编辑标签' : '新增标签'}
          fields={[
            { key: 'name', label: '标签名称', value: editing, maxLength: 24, required: true },
          ]}
          submit="保存标签"
          onClose={() => setEditing(null)}
          onSubmit={async (value) => {
            await p.run(
              'tag.save',
              { previous: editing, name: value.name, revision: s.revision },
              '标签已保存'
            )
            setEditing(null)
          }}
        />
      )}
    </View>
  )
}
