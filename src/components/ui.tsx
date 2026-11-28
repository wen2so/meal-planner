import { ComponentProps, PropsWithChildren, ReactNode, useEffect, useRef, useState } from 'react'
import {
  View,
  Text as TaroText,
  Button as TaroButton,
  Input,
  Textarea,
  Switch,
  Picker,
} from '@tarojs/components'
import Taro from '@tarojs/taro'
import { Icon } from './Icon'
import type { IconName } from './Icon'
import { TagInput, TAG_UI_LIMIT, TAG_UI_LENGTH } from './TagInput'
import { inputTags } from '../domain/foods'
import { useScopedState } from '../services/useScopedState'
import type { DietOption } from '../domain/diet'
import { MultiChoice } from './MultiChoice'
import { theme } from '../services/theme'

/*
 * Astryx 组件的小程序原生实现。
 * 组件名称、props、变体与默认值对齐 @astryxdesign/core；渲染层替换为 Taro 组件与 WXSS。
 * 组件只读取 styles/tokens.css 的语义令牌。
 */

let overlayCount = 0
let lastToast = { title: '', at: 0 }
export const notify = (title: string) => {
  const now = Date.now()
  if (title === lastToast.title && now - lastToast.at < 800) return
  lastToast = { title, at: now }
  void Taro.showToast({ title, icon: 'none', duration: 2500 })
}
export async function confirm(title: string, content: string) {
  return (await Taro.showModal({ title, content, confirmColor: theme.accent })).confirm
}
function safeAction(action?: () => void | Promise<unknown>) {
  if (!action) return
  try {
    void Promise.resolve(action()).catch((e) => notify((e as Error).message))
  } catch (e) {
    void notify((e as Error).message)
  }
}
function cx(...values: (string | false | undefined)[]) {
  return values.filter(Boolean).join(' ')
}

type TextType = 'body' | 'large' | 'label' | 'supporting' | 'display-2' | 'display-3'
type TextTone = 'primary' | 'secondary' | 'disabled' | 'accent' | 'success' | 'warning' | 'error'
type TextWeight = 'normal' | 'medium' | 'semibold' | 'bold'

/* Astryx Text：正文、标签、辅助说明与展示数字。 */
export function Text({
  type = 'body',
  tone,
  weight,
  className = '',
  children,
  ...rest
}: ComponentProps<typeof TaroText> & {
  type?: TextType
  tone?: TextTone
  weight?: TextWeight
}) {
  return (
    <TaroText
      {...rest}
      className={cx(
        'text',
        'text-' + type,
        tone && 'text-tone-' + tone,
        weight && 'text-weight-' + weight,
        className
      )}
    >
      {children}
    </TaroText>
  )
}

/* Astryx Heading：文档层级由 level 决定，视觉与层级分开。 */
export function Heading({
  level = 2,
  type,
  className = '',
  children,
}: PropsWithChildren<{
  level?: 1 | 2 | 3 | 4 | 5 | 6
  type?: 'display-1' | 'display-2' | 'display-3'
  className?: string
}>) {
  return (
    <TaroText className={cx('heading', 'heading-' + (type || level), className)}>
      {children}
    </TaroText>
  )
}

/* Astryx Button：variant primary / secondary / ghost / destructive，size sm / md。 */
export function Button({
  label,
  children,
  onClick,
  variant = 'secondary',
  size = 'md',
  block = false,
  isDisabled = false,
  disabled,
  openType,
  icon,
  ariaLabel,
  className = '',
}: PropsWithChildren<{
  label?: string
  onClick?: () => void | Promise<unknown>
  variant?: 'primary' | 'secondary' | 'ghost' | 'destructive'
  size?: 'sm' | 'md'
  block?: boolean
  isDisabled?: boolean
  /** Taro 原生禁用属性，兼容原生按钮写法；优先使用 isDisabled。 */
  disabled?: boolean
  openType?: 'share'
  icon?: IconName
  ariaLabel?: string
  className?: string
}>) {
  const off = isDisabled || disabled
  return (
    <TaroButton
      className={cx(
        'btn',
        'btn-' + variant,
        size === 'sm' && 'btn-sm',
        block && 'btn-block',
        className
      )}
      disabled={off}
      openType={openType}
      aria-label={ariaLabel || label}
      onClick={() => safeAction(onClick)}
    >
      {icon && <Icon name={icon} className="btn-icon" />}
      {children ?? label}
    </TaroButton>
  )
}

/* Astryx IconButton：只有图标，label 即无障碍名称。 */
export function IconButton({
  icon,
  label,
  onClick,
  isDisabled = false,
  disabled = false,
  variant = 'secondary',
  openType,
  className = '',
}: {
  icon: IconName
  label: string
  onClick?: (event?: { stopPropagation?: () => void }) => void | Promise<unknown>
  isDisabled?: boolean
  disabled?: boolean
  variant?: 'primary' | 'secondary' | 'ghost' | 'destructive'
  openType?: 'share'
  className?: string
}) {
  return (
    <TaroButton
      className={cx('icon-btn', 'icon-btn-' + variant, className)}
      disabled={isDisabled || disabled}
      openType={openType}
      aria-label={label}
      onClick={(event) => safeAction(() => onClick?.(event))}
    >
      <Icon name={icon} className="icon-btn-icon" />
      <TaroText className="sr-only">{label}</TaroText>
    </TaroButton>
  )
}

/* Astryx Badge：只表示状态或分类，不用于普通元数据。 */
export function Badge({
  label,
  variant = 'neutral',
  icon,
}: {
  label: ReactNode
  variant?: 'neutral' | 'info' | 'success' | 'warning' | 'error'
  icon?: IconName
}) {
  return (
    <View className={'badge badge-' + variant}>
      {icon && <Icon name={icon} className="badge-icon" />}
      <TaroText className="badge-label">{label}</TaroText>
    </View>
  )
}

/* Astryx Token：可点击或可移除的短标签。 */
export function Token({
  label,
  children,
  icon,
  color = 'default',
  onRemove,
  onClick,
  className = '',
}: PropsWithChildren<{
  label?: string
  icon?: IconName
  color?: 'default' | 'blue' | 'green' | 'yellow' | 'red'
  onRemove?: () => void
  onClick?: () => void
  className?: string
}>) {
  const content = (
    <>
      {icon && <Icon name={icon} className="token-icon" />}
      <TaroText className="token-label">{label ?? children}</TaroText>
      {onRemove && (
        <TaroButton className="token-remove" aria-label="移除" onClick={() => safeAction(onRemove)}>
          <Icon name="x" className="token-remove-icon" />
        </TaroButton>
      )}
    </>
  )
  return onClick ? (
    <TaroButton
      className={cx('token', 'token-' + color, className)}
      onClick={() => safeAction(onClick)}
    >
      {content}
    </TaroButton>
  ) : (
    <View className={cx('token', 'token-' + color, className)}>{content}</View>
  )
}

/* Astryx Banner：常驻提示；动作放在 endContent。 */
export function Banner({
  status,
  title,
  description,
  endContent,
  children,
}: {
  status: 'info' | 'success' | 'warning' | 'error'
  title: string
  description?: string
  endContent?: ReactNode
  children?: ReactNode
}) {
  if (!title) return null
  return (
    <View className={'banner banner-' + status}>
      <View className="banner-head">
        <View className="banner-copy">
          <TaroText className="banner-title">{title}</TaroText>
          {!!description && <TaroText className="banner-description">{description}</TaroText>}
        </View>
        {endContent}
      </View>
      {children && <View className="banner-body">{children}</View>}
    </View>
  )
}

/* Astryx EmptyState：插画 + 标题 + 说明 + 下一步。 */
export function EmptyState({
  title,
  description,
  icon = 'sprout',
  actions,
  isCompact = false,
}: {
  title: string
  description?: string
  icon?: IconName
  actions?: ReactNode
  isCompact?: boolean
}) {
  return (
    <View className={cx('empty-state', isCompact && 'empty-state-compact')}>
      <Icon name={icon} className="empty-state-icon" />
      <TaroText className="empty-state-title">{title}</TaroText>
      {!!description && <TaroText className="empty-state-description">{description}</TaroText>}
      {actions && <View className="empty-state-actions">{actions}</View>}
    </View>
  )
}

/* Astryx Section：页面区域容器；标题用 Heading，成组内容用 List。 */
export function Section({
  children,
  variant = 'section',
  dividers,
  className = '',
}: PropsWithChildren<{
  variant?: 'section' | 'transparent' | 'muted'
  dividers?: Array<'top' | 'bottom' | 'start' | 'end'>
  className?: string
}>) {
  return (
    <View
      className={cx(
        'section',
        variant === 'muted' && 'section-muted',
        variant === 'transparent' && 'section-transparent',
        dividers?.includes('top') && 'section-divider-top',
        dividers?.includes('bottom') && 'section-divider-bottom',
        className
      )}
    >
      {children}
    </View>
  )
}

/* Astryx List / ListItem：密排信息用行表达。 */
export function List({
  children,
  hasDividers = true,
  className = '',
}: PropsWithChildren<{ hasDividers?: boolean; className?: string }>) {
  return <View className={cx('list', hasDividers && 'list-dividers', className)}>{children}</View>
}

export function ListItem({
  title,
  description,
  icon,
  endContent,
  onClick,
  ariaLabel,
  className = '',
}: {
  title: ReactNode
  description?: ReactNode
  icon?: IconName
  endContent?: ReactNode
  onClick?: () => void
  ariaLabel?: string
  className?: string
}) {
  const content = (
    <>
      {icon && <Icon name={icon} className="list-item-icon" />}
      <View className="list-item-copy">
        <TaroText className="list-item-title">{title}</TaroText>
        {!!description && <TaroText className="list-item-description">{description}</TaroText>}
      </View>
      {endContent ?? (onClick && <Icon name="chevron-right" className="list-item-chevron" />)}
    </>
  )
  return onClick ? (
    <TaroButton
      className={'list-item list-item-button ' + className}
      aria-label={ariaLabel}
      onClick={() => safeAction(onClick)}
    >
      {content}
    </TaroButton>
  ) : (
    <View className={'list-item ' + className}>{content}</View>
  )
}

/* Astryx ToggleButton：独立选择的胶囊。 */
export function ToggleButton({
  label,
  icon,
  isSelected = false,
  onClick,
  isDisabled = false,
}: {
  label: string
  icon?: IconName
  isSelected?: boolean
  onClick: () => void
  isDisabled?: boolean
}) {
  return (
    <TaroButton
      className={'toggle' + (isSelected ? ' selected' : '')}
      disabled={isDisabled}
      onClick={() => safeAction(onClick)}
    >
      {icon && <Icon name={icon} className="toggle-icon" />}
      {label}
    </TaroButton>
  )
}

/* Astryx ToggleButtonGroup：一组互斥选项。 */
export function ToggleButtonGroup({
  options,
  value,
  onChange,
  isDisabled = false,
}: {
  options: { value: string; label: string; icon?: IconName }[]
  value: string
  onChange: (value: string) => void
  isDisabled?: boolean
}) {
  return (
    <View className="toggle-group">
      {options.map((option) => (
        <ToggleButton
          key={option.value}
          label={option.label}
          icon={option.icon}
          isSelected={option.value === value}
          isDisabled={isDisabled}
          onClick={() => onChange(option.value)}
        />
      ))}
    </View>
  )
}

/* Astryx Field：自绘控件的外壳，含标签、描述和状态。 */
export function Field({
  label,
  description,
  status,
  isLabelHidden = false,
  isRequired = false,
  children,
}: PropsWithChildren<{
  label: string
  description?: string
  status?: { type: 'error' | 'warning' | 'success'; message?: string }
  isLabelHidden?: boolean
  isRequired?: boolean
  children: ReactNode
}>) {
  return (
    <View className="field">
      {!isLabelHidden && (
        <TaroText className="field-label">
          {label}
          {isRequired ? ' *' : ''}
        </TaroText>
      )}
      {!!description && <TaroText className="field-description">{description}</TaroText>}
      {children}
      {!!status?.message && (
        <TaroText className={'field-' + status.type}>{status.message}</TaroText>
      )}
    </View>
  )
}

/* Astryx TextInput：受控输入框，带标签、起始图标、清除和校验状态。 */
export function TextInput({
  label,
  value,
  onChange,
  placeholder,
  description,
  startIcon,
  hasClear = false,
  isDisabled = false,
  isLabelHidden = false,
  isRequired = false,
  status,
  onEnter,
  focus = false,
  inputType = 'text',
  maxLength = 500,
  confirmType = 'done',
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  description?: string
  startIcon?: IconName
  hasClear?: boolean
  isDisabled?: boolean
  isLabelHidden?: boolean
  isRequired?: boolean
  status?: { type: 'error' | 'warning' | 'success'; message?: string }
  onEnter?: () => void
  focus?: boolean
  inputType?: 'text' | 'number' | 'digit'
  maxLength?: number
  confirmType?: 'send' | 'search' | 'next' | 'go' | 'done'
}) {
  return (
    <Field
      label={label}
      description={description}
      status={status}
      isLabelHidden={isLabelHidden}
      isRequired={isRequired}
    >
      <View
        className={cx(
          'text-input',
          status && 'text-input-' + status.type,
          isDisabled && 'text-input-disabled'
        )}
      >
        {startIcon && <Icon name={startIcon} className="text-input-icon" />}
        <Input
          className="text-input-control"
          value={value}
          type={inputType}
          maxlength={maxLength}
          placeholder={placeholder}
          placeholderClass="input-placeholder"
          cursorSpacing={24}
          adjustPosition
          focus={focus}
          disabled={isDisabled}
          confirmType={confirmType}
          aria-label={isLabelHidden ? label : undefined}
          onInput={(e) => onChange(e.detail.value)}
          onConfirm={() => onEnter?.()}
        />
        {hasClear && !!value && !isDisabled && (
          <IconButton
            icon="x"
            label="清除"
            variant="ghost"
            className="text-input-clear"
            onClick={() => onChange('')}
          />
        )}
      </View>
    </Field>
  )
}

/* Astryx TextArea：多行输入。 */
export function TextArea({
  label,
  value,
  onChange,
  placeholder,
  description,
  isDisabled = false,
  isLabelHidden = false,
  isRequired = false,
  status,
  height = 140,
  focus = false,
  maxLength = -1,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  description?: string
  isDisabled?: boolean
  isLabelHidden?: boolean
  isRequired?: boolean
  status?: { type: 'error' | 'warning' | 'success'; message?: string }
  height?: number
  focus?: boolean
  maxLength?: number
}) {
  return (
    <Field
      label={label}
      description={description}
      status={status}
      isLabelHidden={isLabelHidden}
      isRequired={isRequired}
    >
      <Textarea
        className={cx('text-input textarea-input', status && 'text-input-' + status.type)}
        style={{ height: height + 'px' }}
        value={value}
        maxlength={maxLength}
        placeholder={placeholder}
        placeholderClass="input-placeholder"
        cursorSpacing={24}
        adjustPosition
        focus={focus}
        disabled={isDisabled}
        onInput={(e) => onChange(e.detail.value)}
      />
    </Field>
  )
}

/* Astryx Card：只用于自包含的小部件。 */
export function Card({
  children,
  variant = 'default',
  className = '',
}: PropsWithChildren<{ variant?: 'default' | 'muted'; className?: string }>) {
  return (
    <View className={cx('card', variant === 'muted' && 'card-muted', className)}>{children}</View>
  )
}

/* Astryx Avatar：成员头像。 */
export function Avatar({ name, className = '' }: { name: string; className?: string }) {
  return <TaroText className={'avatar ' + className}>{name.slice(0, 1)}</TaroText>
}

/* Astryx BottomSheet：遮罩、顶部圆角、标题和固定页脚。 */
export function BottomSheet({
  isOpen = true,
  title,
  onClose,
  children,
  footer,
  headerActions,
  className = '',
  bodyClassName = '',
}: PropsWithChildren<{
  isOpen?: boolean
  title: string
  onClose: () => void
  footer?: ReactNode
  headerActions?: ReactNode
  className?: string
  bodyClassName?: string
}>) {
  if (!isOpen) return null
  return (
    <View className="sheet-mask" onClick={onClose}>
      <View className={'sheet ' + className} onClick={(e) => e.stopPropagation()}>
        <View className={'sheet-body ' + bodyClassName}>
          <View className="sheet-handle" />
          <View className="sheet-head">
            <TaroText className="sheet-title">{title}</TaroText>
            {headerActions}
            <IconButton icon="x" label="关闭" variant="ghost" onClick={onClose} />
          </View>
          {children}
        </View>
        {footer && <View className="sheet-footer">{footer}</View>}
      </View>
    </View>
  )
}

/* Astryx ChatMessage / ChatMessageBubble / ChatSystemMessage。 */
export function ChatMessage({
  sender,
  avatar,
  children,
}: PropsWithChildren<{ sender: 'user' | 'assistant' | 'system'; avatar?: ReactNode }>) {
  if (sender === 'system') return <View className="system-message">{children}</View>
  return (
    <View className={'message message-' + sender}>
      {avatar}
      {children}
    </View>
  )
}

export interface ChatToolCall {
  id: string
  tool: string
  title: string
  phase: 'start' | 'done'
}

/* Astryx ChatToolCalls：折叠展示本次运行里调用过的工具。 */
export function ChatToolCalls({
  calls,
  defaultOpen = true,
}: {
  calls: ChatToolCall[]
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  if (!calls.length) return null
  const done = calls.filter((call) => call.phase === 'done').length
  return (
    <View className="tool-calls">
      <TaroButton className="tool-calls-toggle" onClick={() => setOpen(!open)}>
        <Icon name="list-checks" className="tool-calls-icon" />
        <TaroText className="tool-calls-title">
          工具调用 · {done}/{calls.length}
        </TaroText>
        <TaroText className="tool-calls-action">{open ? '收起' : '展开'}</TaroText>
      </TaroButton>
      {open && (
        <View className="tool-calls-list">
          {calls.map((call) => (
            <View className="tool-call" key={call.id}>
              <Icon name={call.phase === 'done' ? 'check' : 'clock'} className="tool-call-icon" />
              <TaroText className="tool-call-title">{call.title}</TaroText>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}

export function ChatMessageBubble({
  sender,
  children,
}: PropsWithChildren<{ sender: 'user' | 'assistant' }>) {
  return <View className={'bubble bubble-' + sender}>{children}</View>
}

export function ChatSystemMessage({ children }: PropsWithChildren) {
  return <TaroText className="system-message-text">{children}</TaroText>
}

export function SrOnly({ children }: PropsWithChildren) {
  return <TaroText className="sr-only">{children}</TaroText>
}

export interface FieldConfig {
  key: string
  label: string
  value?: string
  type?:
    | 'text'
    | 'number'
    | 'digit'
    | 'textarea'
    | 'boolean'
    | 'date'
    | 'select'
    | 'tags'
    | 'choices'
  allergen?: boolean
  avoid?: boolean
  placeholder?: string
  required?: boolean
  options?: string[]
  choices?: DietOption[]
  manageChoices?: () => void
  collapsible?: boolean
  help?: string
  maxLength?: number
  counter?: (value: string) => string
  minToday?: boolean
  validate?: (value: string, values: Record<string, string>) => string | undefined
}
function todayString() {
  return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
}

/*
 * 表单面板：由 Astryx BottomSheet / Field / TextInput / TextArea / Button / Banner 组合而成，
 * 统一处理草稿、校验和提交。它不是旧 FormSheet 的视觉延续。
 */
export function FormSheet({
  title,
  fields,
  submit,
  onClose,
  onSubmit,
  description,
  header,
  render,
  dirty = false,
  reviewToken,
  reviewInvalid = false,
  draftScope = '',
  baseRevision,
  headerPosition = 0,
  fullPage = false,
  foldAfter,
  foldLabel = '更多信息',
  onDiscard,
  actions,
}: {
  title: string
  fields: FieldConfig[]
  submit: string
  description?: string
  header?: ReactNode
  render?: (
    values: Record<string, string>,
    setValues: (next: Record<string, string>) => void
  ) => ReactNode
  dirty?: boolean
  reviewToken?: string
  reviewInvalid?: boolean
  draftScope?: string
  baseRevision?: number
  headerPosition?: number
  fullPage?: boolean
  foldAfter?: number
  foldLabel?: string
  onDiscard?: () => void
  actions?: ReactNode
  onClose: () => void
  onSubmit: (values: Record<string, string>) => void | Promise<void>
}) {
  useEffect(() => {
    if (fullPage) return
    overlayCount++
    Taro.eventCenter.trigger('planner:overlay', true)
    return () => {
      overlayCount--
      Taro.eventCenter.trigger('planner:overlay', overlayCount > 0)
    }
  }, [fullPage])
  const initialRef = useRef<Record<string, string>>(
    Object.fromEntries(fields.map((f) => [f.key, f.value || '']))
  )
  const [values, setValues, clearValues, staleDraft] = useScopedState<Record<string, string>>(
    'form:' + title + ':' + draftScope,
    () => ({ ...initialRef.current }),
    baseRevision
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [tagDrafts, setTagDrafts, clearTags] = useScopedState<Record<string, string>>(
    'tags:' + title + ':' + draftScope,
    {}
  )
  const lastReviewToken = useRef(reviewToken)
  const firstReview = useRef(true)
  useEffect(() => {
    if (lastReviewToken.current !== reviewToken || (firstReview.current && reviewInvalid)) {
      setValues((old) => ({ ...old, verified: 'no' }))
      lastReviewToken.current = reviewToken
    }
    firstReview.current = false
  }, [reviewToken, reviewInvalid])
  const [focusKey, setFocusKey] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [openFields, setOpenFields] = useState<Record<string, boolean>>({})
  const [saving, setSaving] = useState(false),
    savingRef = useRef(false)
  const changed =
    dirty ||
    Object.values(tagDrafts).some(Boolean) ||
    fields.some((f) => (values[f.key] || '') !== (initialRef.current[f.key] || ''))
  const errorCount = Object.values(errors).filter(Boolean).length
  async function attemptClose() {
    if (savingRef.current) return
    if (changed) void notify('草稿已保留，下次打开接着填')
    onClose()
  }
  async function save() {
    if (savingRef.current) return
    if (
      staleDraft &&
      !(await confirm('配方已更新', '你填的内容还在。对照字段旁的最新内容核对，确认后再保存。'))
    )
      return
    const next: Record<string, string> = {}
    const submitted = { ...values }
    fields
      .filter((f) => f.type === 'tags')
      .forEach((f) => {
        const tags = inputTags(
          [values[f.key], tagDrafts[f.key]].filter(Boolean).join('、'),
          f.allergen ? 'allergen' : f.avoid ? 'avoid' : 'plain'
        )
        if (tags.length > TAG_UI_LIMIT || tags.some((tag) => tag.length > TAG_UI_LENGTH))
          next[f.key] = `最多 ${TAG_UI_LIMIT} 项，每项不超过 ${TAG_UI_LENGTH} 字`
        submitted[f.key] = [...new Set(tags)].join('、')
      })
    fields.forEach((f) => {
      const value = submitted[f.key] || ''
      if (f.required && !value.trim()) next[f.key] = '还没填' + f.label
      else if (f.maxLength && value.trim().length > f.maxLength)
        next[f.key] = `${f.label}不能超过 ${f.maxLength} 字`
      else if (f.validate) {
        const message = f.validate(value, values)
        if (message) next[f.key] = message
      }
    })
    setErrors(next)
    const first = fields.find((f) => next[f.key])
    if (first) {
      if (!['select', 'date', 'boolean'].includes(first.type || 'text')) setFocusKey(first.key)
      void notify('检查一下' + first.label)
      return
    }
    savingRef.current = true
    setSaving(true)
    try {
      await onSubmit(submitted)
      clearValues()
      clearTags()
    } catch (e) {
      void notify((e as Error).message)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  function update(key: string, value: string) {
    setValues((current) => ({
      ...current,
      [key]: value,
      ...(['steps', 'allergens'].includes(key) && fields.some((field) => field.key === 'verified')
        ? { verified: 'no' }
        : {}),
    }))
    if (errors[key]) setErrors((current) => ({ ...current, [key]: '' }))
  }
  function fieldDescription(f: FieldConfig) {
    const parts = [f.help]
    if (f.counter) parts.push(f.counter(values[f.key] || ''))
    else if (f.maxLength) parts.push(`${(values[f.key] || '').trim().length}/${f.maxLength}`)
    if (staleDraft && f.value !== values[f.key]) parts.push('最新内容：' + (f.value || '未填写'))
    return parts.filter(Boolean).join(' · ')
  }
  const body = (
    <>
      {fullPage && (
        <View className="sheet-head">
          <TaroText className="sheet-title">{title}</TaroText>
          {actions}
        </View>
      )}
      {!!description && <TaroText className="sheet-description">{description}</TaroText>}
      {headerPosition === 0 && header}
      <View className="sheet-fields">
        {fields.map((f, index) => {
          if (foldAfter !== undefined && index >= foldAfter && !expanded && !errorCount) return null
          const options =
            f.options && !f.options.includes(values[f.key] || '')
              ? [values[f.key], ...f.options].filter(Boolean)
              : f.options || []
          const collapsed = !!f.collapsible && !openFields[f.key] && !errors[f.key]
          const status = errors[f.key]
            ? ({ type: 'error', message: errors[f.key] } as const)
            : undefined
          const descriptionText = fieldDescription(f)
          const label = f.label
          return (
            <View key={f.key}>
              {f.collapsible ? (
                <TaroButton
                  className="field-fold"
                  onClick={() =>
                    setOpenFields((current) => ({ ...current, [f.key]: !current[f.key] }))
                  }
                >
                  <TaroText className="field-label">{label}</TaroText>
                  <Icon name="chevron-down" className="field-icon" />
                </TaroButton>
              ) : null}
              {!collapsed && (
                <>
                  {f.type === 'choices' ? (
                    <Field
                      label={label}
                      description={descriptionText || undefined}
                      status={status}
                      isRequired={f.required}
                      isLabelHidden={f.collapsible}
                    >
                      <MultiChoice
                        label={label}
                        value={values[f.key] || ''}
                        options={f.choices || []}
                        onChange={(value) => update(f.key, value)}
                        onManage={f.manageChoices}
                      />
                    </Field>
                  ) : f.type === 'tags' ? (
                    <Field
                      label={label}
                      description={descriptionText || undefined}
                      status={status}
                      isRequired={f.required}
                      isLabelHidden={f.collapsible}
                    >
                      <TagInput
                        values={inputTags(
                          values[f.key] || '',
                          f.allergen ? 'allergen' : f.avoid ? 'avoid' : 'plain'
                        )}
                        draft={tagDrafts[f.key] || ''}
                        onChange={(tags) => update(f.key, tags.join('、'))}
                        onDraft={(draft) => setTagDrafts((old) => ({ ...old, [f.key]: draft }))}
                        options={f.options}
                        allergen={f.allergen}
                        avoid={f.avoid}
                        focus={focusKey === f.key}
                        placeholder={f.placeholder}
                      />
                      {f.manageChoices && (
                        <Button variant="ghost" size="sm" onClick={f.manageChoices}>
                          管理全部标签
                        </Button>
                      )}
                    </Field>
                  ) : f.type === 'boolean' ? (
                    <View className="switch-row">
                      <TaroText className="field-label">
                        {label}
                        {f.required ? ' *' : ''}
                      </TaroText>
                      <Switch
                        checked={values[f.key] === 'yes'}
                        color={theme.accent}
                        onChange={(e) => update(f.key, e.detail.value ? 'yes' : 'no')}
                      />
                    </View>
                  ) : f.type === 'select' ? (
                    <Field
                      label={label}
                      description={descriptionText || undefined}
                      status={status}
                      isRequired={f.required}
                      isLabelHidden={f.collapsible}
                    >
                      <Picker
                        mode="selector"
                        range={options}
                        value={Math.max(0, options.indexOf(values[f.key] || ''))}
                        onChange={(e) => update(f.key, options[Number(e.detail.value)] || '')}
                      >
                        <View className="text-input picker-field">
                          <TaroText>{values[f.key] || f.placeholder || '选择'}</TaroText>
                          <Icon name="chevron-down" className="field-icon" />
                        </View>
                      </Picker>
                    </Field>
                  ) : f.type === 'date' ? (
                    <Field
                      label={label}
                      description={descriptionText || undefined}
                      status={status}
                      isRequired={f.required}
                      isLabelHidden={f.collapsible}
                    >
                      <View className="picker-row">
                        <Picker
                          mode="date"
                          value={values[f.key] || todayString()}
                          start={f.minToday ? todayString() : undefined}
                          onChange={(e) => update(f.key, String(e.detail.value))}
                        >
                          <View className="text-input picker-field">
                            <TaroText>{values[f.key] || '未设置'}</TaroText>
                            <Icon name="chevron-down" className="field-icon" />
                          </View>
                        </Picker>
                        {!f.required && values[f.key] && (
                          <Button variant="ghost" size="sm" onClick={() => update(f.key, '')}>
                            清除
                          </Button>
                        )}
                      </View>
                    </Field>
                  ) : f.type === 'textarea' ? (
                    <TextArea
                      label={label}
                      value={values[f.key] || ''}
                      onChange={(value) => update(f.key, value)}
                      placeholder={f.placeholder}
                      description={descriptionText || undefined}
                      status={status}
                      isRequired={f.required}
                      isLabelHidden={f.collapsible}
                      focus={focusKey === f.key}
                    />
                  ) : (
                    <TextInput
                      label={label}
                      value={values[f.key] || ''}
                      onChange={(value) => update(f.key, value)}
                      placeholder={f.placeholder}
                      description={descriptionText || undefined}
                      status={status}
                      isRequired={f.required}
                      isLabelHidden={f.collapsible}
                      focus={focusKey === f.key}
                      inputType={
                        f.type === 'number' ? 'number' : f.type === 'digit' ? 'digit' : 'text'
                      }
                      maxLength={f.maxLength || 500}
                      onEnter={() => setFocusKey('')}
                    />
                  )}
                </>
              )}
              {headerPosition === index + 1 && header}
            </View>
          )
        })}
      </View>
      {foldAfter !== undefined && (
        <Button variant="ghost" onClick={() => setExpanded(!expanded)}>
          {expanded ? '收起更多信息' : foldLabel}
        </Button>
      )}
      {render?.(values, setValues)}
    </>
  )
  if (fullPage)
    return (
      <View className="form-page">
        <View className="form-page-inner">
          <View className="form-page-body">{body}</View>
          <View className="sheet-footer">
            {errorCount > 0 && (
              <TaroText className="form-error-summary">还有 {errorCount} 项要改</TaroText>
            )}
            <Button variant="primary" block isDisabled={saving} onClick={() => void save()}>
              {saving ? '保存中…' : submit}
            </Button>
            {changed && (
              <Button
                variant="ghost"
                block
                onClick={async () => {
                  if (savingRef.current || !(await confirm('放弃这份草稿', '填过的内容会清掉。')))
                    return
                  clearValues()
                  clearTags()
                  onDiscard?.()
                  onClose()
                }}
              >
                放弃草稿
              </Button>
            )}
            <View className="safe-bottom" />
          </View>
        </View>
      </View>
    )
  return (
    <BottomSheet
      title={title}
      onClose={() => void attemptClose()}
      headerActions={actions}
      className="form-sheet"
      footer={
        <>
          {errorCount > 0 && (
            <TaroText className="form-error-summary">还有 {errorCount} 项要改</TaroText>
          )}
          <Button variant="primary" block isDisabled={saving} onClick={() => void save()}>
            {saving ? '保存中…' : submit}
          </Button>
          {changed && (
            <Button
              variant="ghost"
              block
              onClick={async () => {
                if (savingRef.current || !(await confirm('放弃这份草稿', '填过的内容会清掉。')))
                  return
                clearValues()
                clearTags()
                onDiscard?.()
                onClose()
              }}
            >
              放弃草稿
            </Button>
          )}
          <View className="safe-bottom" />
        </>
      }
    >
      {body}
    </BottomSheet>
  )
}
