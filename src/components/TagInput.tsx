import { View, Text, Input, Button } from '@tarojs/components'
import { Icon } from './Icon'
import { inputTags, memberConstraints } from '../domain/foods'

/** 由表单持有标签和未添加文字，保存与点击加号使用同一份输入。 */
export function TagInput({
  values,
  draft,
  onChange,
  onDraft,
  options = [],
  allergen = false,
  avoid = false,
  focus = false,
}: {
  values: string[]
  draft: string
  onChange: (values: string[]) => void
  onDraft: (draft: string) => void
  options?: string[]
  allergen?: boolean
  avoid?: boolean
  focus?: boolean
}) {
  function add(input = draft) {
    onChange([
      ...new Set([
        ...values,
        ...inputTags(input, allergen ? 'allergen' : avoid ? 'avoid' : 'plain'),
      ]),
    ])
    onDraft('')
  }
  return (
    <View className="tag-input">
      <View className="tag-input-values">
        {values.map((tag) => (
          <View className="tag-input-chip" key={tag}>
            <Text>
              {tag}
              {allergen &&
              memberConstraints({ allergies: [tag], preferences: [] })[0]?.status === 'needs_review'
                ? ' · 待核对'
                : ''}
            </Text>
            <Button
              className="icon-button"
              ariaLabel={'删除标签' + tag}
              onClick={() => onChange(values.filter((s) => s !== tag))}
            >
              <Icon name="x" className="inline-icon" />
            </Button>
          </View>
        ))}
      </View>
      <View className="tag-input-entry">
        <Input
          className="form-input"
          value={draft}
          placeholder="输入一项"
          maxlength={1000}
          confirmType="done"
          focus={focus}
          cursorSpacing={24}
          adjustPosition
          onInput={(e) => onDraft(e.detail.value)}
          onConfirm={(e) => add(e.detail.value)}
        />
        <Button
          className="icon-button tag-add"
          ariaLabel="添加标签"
          disabled={!draft.trim()}
          onClick={() => add()}
        >
          <Icon name="plus" />
        </Button>
      </View>
      {!!options.length && (
        <View className="filter-row">
          {options.map((tag) => (
            <Button
              key={tag}
              className={'filter ' + (values.includes(tag) ? 'selected' : '')}
              onClick={() =>
                onChange(values.includes(tag) ? values.filter((s) => s !== tag) : [...values, tag])
              }
            >
              {tag}
            </Button>
          ))}
        </View>
      )}
    </View>
  )
}
