import { useEffect, useState } from 'react'
import { View, Text, Button, ScrollView } from '@tarojs/components'
import { usePlanner, useSpace } from '../../services/context'
import { useAgentChat } from '../../services/useAgent'
import { useWeather } from '../../services/useWeather'
import { useScopedState } from '../../services/useScopedState'
import { day, mealSlot, selectedIds } from '../../domain'
import { Icon } from '../../components/Icon'
import { ErrorBanner } from '../../components/ui'
import { DishForm } from '../Dishes'
import { AgentMessageView } from './AgentMessage'
import { AgentComposer } from './AgentComposer'
import type { AgentCardActions } from './AgentCardView'
import type { AgentCard } from '../../domain/agent'

type RecipeDraft = Extract<AgentCard, { type: 'recipeDraft' }>

export function AgentChat() {
  const p = usePlanner()
  const s = useSpace()
  const chat = useAgentChat()
  const { weather } = useWeather()
  const today = day(Date.now())
  const active = s.meals.filter(
    (meal) => meal.date === today && ['collecting', 'cooking'].includes(meal.status)
  )
  const current = active.find((meal) => meal.id === p.mealId) || active[0]
  const selected =
    current?.status === 'collecting' ? selectedIds(current).length : current?.dishes.length || 0
  const [mealError, setMealError] = useState('')
  const [openingMeal, setOpeningMeal] = useState(false)
  const [draft, setDraft] = useState<RecipeDraft>()
  const [savedRecipes, setSavedRecipes] = useScopedState<string[]>('agent-saved-recipes', [])
  const [scrollTarget, setScrollTarget] = useState('')
  const [scrollTop, setScrollTop] = useState(0)
  const status = chat.run?.status
  const busy = chat.loading || chat.sending || status === 'running' || status === 'waiting_approval'
  const runId = chat.run?.id || ''
  const weatherInput = weather
    ? { city: weather.city, temperature: weather.temperature, code: weather.code }
    : undefined
  const last = chat.messages[chat.messages.length - 1]

  useEffect(() => {
    setDraft(undefined)
    setMealError('')
  }, [s.id])
  useEffect(() => {
    if (last) setScrollTarget('msg-' + last.id)
  }, [last?.id, chat.loading])
  useEffect(() => {
    if (chat.streamingId) setScrollTop((value) => value + 1200)
  }, [chat.messages, chat.streamingId])

  function actionsFor(card?: AgentCard): AgentCardActions {
    return {
      runId,
      busy,
      applied: card?.type === 'plan' && !!chat.applied[card.proposalId],
      recipeSaved: card?.type === 'recipeDraft' && savedRecipes.includes(card.draftId),
      onEditRecipe: setDraft,
      approvalActive:
        status === 'waiting_approval' &&
        card?.type === 'approval' &&
        !!chat.run?.approvals.some((approval) => approval.id === card.approvalId),
      onApplyProposal: (proposalId, ids) => void chat.applyProposal(proposalId, ids),
      onSwap: () => void chat.send('再搭配一组菜，换一批', weatherInput),
      onApprove: (id, decisions) => {
        if (runId) void chat.approve(runId, id, decisions)
      },
      onReject: (id, decisions) => {
        if (runId) void chat.reject(runId, id, decisions)
      },
      onRetry: chat.retry,
    }
  }
  async function openContext() {
    if (openingMeal) return
    if (current) {
      p.go('meal', current.id)
      return
    }
    setOpeningMeal(true)
    setMealError('')
    try {
      const id = await p.run('meal.open')
      p.go('meal', String(id))
    } catch (e) {
      setMealError((e as Error).message)
    } finally {
      setOpeningMeal(false)
    }
  }

  return (
    <View className="agent-chat">
      <View className="agent-context-bar">
        <Button
          className="agent-context-main"
          disabled={openingMeal}
          onClick={() => void openContext()}
        >
          <Icon name={current ? 'utensils' : 'calendar-days'} />
          <Text className="agent-context-strong">
            {current
              ? current.name +
                ' · ' +
                (current.status === 'cooking' ? '菜单已定' : '已选 ' + selected + ' 道')
              : '发起' + mealSlot()}
          </Text>
          <Text className="agent-context-action">
            {current ? (current.status === 'cooking' ? '查看菜单' : '继续点菜') : ''}
          </Text>
          <Icon name="chevron-right" />
        </Button>
      </View>
      <ErrorBanner message={mealError} />
      <ScrollView
        className="agent-messages"
        scrollY
        enhanced
        showScrollbar={false}
        scrollIntoView={scrollTarget}
        scrollTop={scrollTop}
        scrollWithAnimation
      >
        <View className="agent-message-list">
          {chat.loading ? (
            <Text className="agent-muted-note">正在打开对话…</Text>
          ) : !chat.messages.length ? (
            <View className="agent-welcome">
              <View className="agent-welcome-head">
                <View className="agent-welcome-peach">
                  <View className="agent-welcome-leaf" />
                  <View className="agent-welcome-face" />
                </View>
                <Text className="agent-welcome-title">今天想吃什么？</Text>
              </View>
            </View>
          ) : (
            chat.messages.map((message) => (
              <AgentMessageView
                key={message.id}
                message={message}
                streaming={chat.streamingId === message.id}
                photo={chat.photos[message.id]}
                actions={actionsFor(message.card)}
              />
            ))
          )}
          {status === 'running' || status === 'waiting_approval' ? (
            <View className="agent-status">
              <View className="agent-status-dots">
                <View />
                <View />
                <View />
              </View>
              <Text>
                {status === 'waiting_approval' ? '等你确认这一步' : chat.statusText || '正在想…'}
              </Text>
              <Button className="link-button" onClick={() => void chat.cancel()}>
                {status === 'waiting_approval' ? '结束这次操作' : '停下'}
              </Button>
            </View>
          ) : null}
        </View>
      </ScrollView>
      <ErrorBanner
        message={chat.error}
        actionLabel={chat.canRetry ? '再试一次' : undefined}
        onAction={chat.canRetry ? chat.retry : undefined}
      />
      <View className="agent-quick-row">
        <Button
          className="agent-chip"
          disabled={busy}
          onClick={() => void chat.send('帮我搭配这顿饭，优先用家里有的食材', weatherInput)}
        >
          <Icon name="sparkles" />
          <Text>帮我搭配</Text>
        </Button>
        <Button
          className="agent-chip"
          disabled={busy}
          onClick={() => void chat.send('家里现在有什么食材？', weatherInput)}
        >
          <Icon name="fridge" />
          <Text>家里有什么</Text>
        </Button>
      </View>
      <AgentComposer
        busy={busy}
        onSend={(text) => chat.send(text, weatherInput)}
        onPhoto={chat.sendPhoto}
      />
      {draft && (
        <DishForm
          key={draft.draftId}
          scope={draft.draftId}
          initial={draft.recipe}
          onClose={() => setDraft(undefined)}
          onSaved={() => {
            setSavedRecipes((old) => [draft.draftId, ...old].slice(0, 100))
            setDraft(undefined)
          }}
        />
      )}
    </View>
  )
}
