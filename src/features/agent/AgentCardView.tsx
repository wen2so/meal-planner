import { useState } from 'react'
import { View, Text, Button, Textarea } from '@tarojs/components'
import { usePlanner } from '../../services/context'
import { Icon } from '../../components/Icon'
import type { IconName } from '../../components/Icon'
import { ErrorBanner, Link, Primary, notify } from '../../components/ui'
import { useScopedState } from '../../services/useScopedState'
import { friendlyDate } from '../../services/format'
import type { AgentCard } from '../../domain/agent'

export interface AgentCardActions {
  runId: string
  busy: boolean
  appliedMealId?: string
  recipeSaved: boolean
  approvalActive: boolean
  onApplyProposal: (proposalId: string, dishIds: string[]) => void
  onEditRecipe: (card: Extract<AgentCard, { type: 'recipeDraft' }>) => void
  onSwap: (proposalId: string) => void
  onApprove: (approvalId: string, decisions: Record<string, boolean>) => void
  onReject: (approvalId: string, decisions: Record<string, boolean>) => void
  onRetry: () => void
}

function CardTitle({ icon, children }: { icon: IconName; children: string }) {
  return (
    <View className="icon-text agent-card-heading">
      <Icon name={icon} />
      <Text className="agent-card-title">{children}</Text>
    </View>
  )
}

function Checks({ checks }: { checks: string[] }) {
  if (!checks.length) return null
  return (
    <View className="agent-card-checks">
      {checks.slice(0, 3).map((check) => (
        <Text className="agent-muted-note" key={check}>
          {check}
        </Text>
      ))}
    </View>
  )
}

function ContextCard({ card }: { card: Extract<AgentCard, { type: 'context' }> }) {
  const p = usePlanner()
  return (
    <View className="agent-card">
      <CardTitle icon="clipboard-list">{card.title}</CardTitle>
      <View className="agent-card-lines">
        {card.lines.map((line, index) => (
          <Text className="agent-card-line" key={index}>
            {line}
          </Text>
        ))}
      </View>
      {card.mealId && (
        <View className="agent-card-links">
          <Link onClick={() => p.go('meal', card.mealId!)}>看这一餐</Link>
        </View>
      )}
    </View>
  )
}

function InventoryCard({
  card,
}: {
  card: Extract<AgentCard, { type: 'inventory' | 'shortages' }>
}) {
  const p = usePlanner()
  const names = [...new Set(card.items.map((item) => item.name))]
  return (
    <View className="agent-card">
      <CardTitle icon={card.type === 'inventory' ? 'fridge' : 'shopping-basket'}>
        {card.title}
      </CardTitle>
      <Text className="agent-card-line">{names.length ? names.join('、') : '这张清单是空的'}</Text>
      {card.type === 'inventory' && <Link onClick={() => p.goTab('inventory')}>打开食材清单</Link>}
      {card.type === 'shortages' && card.mealId && (
        <Link onClick={() => p.go('meal', card.mealId)}>查看本餐菜单</Link>
      )}
    </View>
  )
}

function PlanCard({
  card,
  actions,
}: {
  card: Extract<AgentCard, { type: 'plan' }>
  actions: AgentCardActions
}) {
  const p = usePlanner()
  const [excluded, setExcluded] = useState<string[]>([])
  const selected = card.dishes.filter((dish) => !excluded.includes(dish.id)).map((dish) => dish.id)
  return (
    <View className="agent-card">
      <CardTitle icon="utensils">{card.title}</CardTitle>
      {card.meal && (
        <View className="agent-plan-context">
          <Text className="agent-plan-target">
            {friendlyDate(card.meal.date)} · {card.meal.name} · {card.meal.servings} 人份
          </Text>
          {!!card.meal.preference && (
            <Text className="agent-plan-preference">本餐偏好 · {card.meal.preference}</Text>
          )}
        </View>
      )}
      <View className="agent-plan-list">
        {card.dishes.map((dish) => {
          const picked = selected.includes(dish.id)
          return (
            <View className="pantry-row" key={dish.id}>
              <View className="agent-plan-dish">
                <Text className="agent-plan-name">{dish.name}</Text>
                {!!dish.reason && <Text className="agent-plan-reason">{dish.reason}</Text>}
              </View>
              {!actions.appliedMealId && (
                <Button
                  className={'choose-button ' + (picked ? 'selected' : '')}
                  disabled={actions.busy}
                  aria-label={(picked ? '取消' : '选中') + dish.name}
                  onClick={() =>
                    setExcluded((old) =>
                      picked ? [...old, dish.id] : old.filter((id) => id !== dish.id)
                    )
                  }
                >
                  <View className="choose-button-face">
                    <Icon name={picked ? 'check-white' : 'plus'} />
                  </View>
                </Button>
              )}
            </View>
          )
        })}
      </View>
      <Checks checks={card.checks} />
      {actions.appliedMealId ? (
        <Link onClick={() => p.go('meal', actions.appliedMealId)}>已加入 · 查看本餐菜单</Link>
      ) : (
        <View className="agent-card-actions">
          <Primary
            disabled={actions.busy || !selected.length}
            onClick={() => actions.onApplyProposal(card.proposalId, selected)}
          >
            加入本餐（{selected.length} 道）
          </Primary>
          <Link disabled={actions.busy} onClick={() => actions.onSwap(card.proposalId)}>
            换一批
          </Link>
        </View>
      )}
    </View>
  )
}

function StockDraftCard({ card }: { card: Extract<AgentCard, { type: 'stockDraft' }> }) {
  const p = usePlanner()
  const [value, setValue] = useScopedState(
    'agent-pantry:' + card.draftId,
    [...new Set(card.items.map((item) => item.name))].join('、')
  )
  const [saved, setSaved] = useScopedState('agent-pantry-saved:' + card.draftId, false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const present = card.present !== false
  const names = value
    .split(/[、，,\n]/)
    .map((name) => name.trim())
    .filter(Boolean)
  async function save() {
    if (saving || saved || !names.length) return
    setError('')
    setSaving(true)
    try {
      await p.run('pantry.set', { names: [...new Set(names)], present, requestId: card.draftId })
      setSaved(true)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <View className="agent-card">
      <CardTitle icon="fridge">{card.title}</CardTitle>
      {saved ? (
        <Text className="agent-applied">
          {names.join('、')} · {present ? '家里有' : '已用完'}
        </Text>
      ) : (
        <>
          <Textarea
            className="form-input pantry-draft-input"
            value={value}
            disabled={saving}
            autoHeight
            maxlength={1000}
            placeholder="填食材名，用顿号隔开"
            onInput={(e) => setValue(e.detail.value)}
          />
          <Checks checks={card.checks} />
          <ErrorBanner message={error} />
          <Primary disabled={saving || !names.length} onClick={() => void save()}>
            {present ? '记为家里有' : '记为已用完'}
          </Primary>
        </>
      )}
    </View>
  )
}

function RecipeDraftCard({
  card,
  actions,
}: {
  card: Extract<AgentCard, { type: 'recipeDraft' }>
  actions: AgentCardActions
}) {
  return (
    <View className="agent-card">
      <CardTitle icon="book">{card.recipe.name}</CardTitle>
      <Text className="agent-card-line">{card.recipe.description}</Text>
      {card.recipe.steps.map((step, index) => (
        <Text className="agent-card-line" key={index}>
          {index + 1}. {step}
        </Text>
      ))}
      <Checks checks={card.checks} />
      {actions.recipeSaved ? (
        <Text className="agent-applied">已保存到菜谱</Text>
      ) : (
        <Primary onClick={() => actions.onEditRecipe(card)}>编辑并保存</Primary>
      )}
    </View>
  )
}

function ReceiptCard({ card }: { card: Extract<AgentCard, { type: 'receipt' }> }) {
  const p = usePlanner()
  const [undoing, setUndoing] = useState(false)
  const [undone, setUndone] = useState(false)
  async function undo() {
    const target = card.undo
    if (!target || undoing || undone) return
    setUndoing(true)
    try {
      for (const dishId of target.dishIds) {
        await p.run('meal.choose', {
          mealId: target.mealId,
          dishId,
          selected: false,
        })
      }
      setUndone(true)
      void notify('已撤回刚加的菜')
    } catch {
      /* p.run 已提示，保留可再次撤销的状态 */
    } finally {
      setUndoing(false)
    }
  }
  return (
    <View className="agent-card">
      <CardTitle icon="receipt">{card.title}</CardTitle>
      {card.lines.map((line, index) => (
        <Text className="agent-card-line" key={index}>
          {line}
        </Text>
      ))}
      {card.undo && (
        <View className="agent-card-actions">
          {undone ? (
            <Text className="agent-applied">已撤回</Text>
          ) : (
            <Link onClick={() => void undo()} disabled={undoing}>
              {undoing ? '正在撤回…' : '撤销这次加菜'}
            </Link>
          )}
        </View>
      )}
    </View>
  )
}

function ApprovalCard({
  card,
  actions,
}: {
  card: Extract<AgentCard, { type: 'approval' }>
  actions: AgentCardActions
}) {
  const expired = card.expiresAt < Date.now()
  const items = card.items
  function decisions(value: boolean) {
    const map: Record<string, boolean> = {}
    items.forEach((item) => (map[item.decisionId] = value))
    return map
  }
  return (
    <View className="agent-card agent-approval-card">
      <CardTitle icon="triangle-alert">有件事要你点头</CardTitle>
      <View className="agent-approval-items">
        {items.map((item) => (
          <View className="agent-approval-item" key={item.decisionId}>
            <View className="agent-approval-dot" />
            <View className="agent-approval-copy">
              <Text className="agent-approval-title">{item.title}</Text>
              <Text className="agent-approval-detail">{item.detail}</Text>
            </View>
          </View>
        ))}
      </View>
      {actions.approvalActive && !expired ? (
        <View className="agent-card-actions agent-approval-actions">
          <Primary
            className="agent-approval-confirm"
            onClick={() => actions.onApprove(card.approvalId, decisions(true))}
          >
            {card.confirmLabel}
          </Primary>
          <Link onClick={() => actions.onReject(card.approvalId, decisions(false))}>
            {card.cancelLabel}
          </Link>
        </View>
      ) : (
        <Text className="agent-approval-done">
          {expired ? '这次确认已经过期，重新说一次就行' : '已经处理过了'}
        </Text>
      )}
    </View>
  )
}

function ErrorCard({
  card,
  actions,
}: {
  card: Extract<AgentCard, { type: 'error' }>
  actions: AgentCardActions
}) {
  return (
    <View className="agent-card agent-error-card">
      <CardTitle icon="circle-alert">{card.title}</CardTitle>
      <Text className="agent-error-text">{card.message}</Text>
      {card.retryable && (
        <View className="agent-card-actions">
          <Primary onClick={actions.onRetry}>再试一次</Primary>
        </View>
      )}
    </View>
  )
}

export function AgentCardView({ card, actions }: { card: AgentCard; actions: AgentCardActions }) {
  switch (card.type) {
    case 'context':
      return <ContextCard card={card} />
    case 'inventory':
    case 'shortages':
      return <InventoryCard card={card} />
    case 'plan':
      return <PlanCard card={card} actions={actions} />
    case 'stockDraft':
      return <StockDraftCard card={card} />
    case 'recipeDraft':
      return <RecipeDraftCard card={card} actions={actions} />
    case 'receipt':
      return <ReceiptCard card={card} />
    case 'approval':
      return <ApprovalCard card={card} actions={actions} />
    case 'error':
      return <ErrorCard card={card} actions={actions} />
    default:
      return null
  }
}
