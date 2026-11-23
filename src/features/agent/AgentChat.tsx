import { useEffect, useState } from 'react'
import { View, Text, Button, ScrollView } from '@tarojs/components'
import { usePlanner, useSpace } from '../../services/context'
import { useAgentChat } from '../../services/useAgent'
import { useWeather } from '../../services/useWeather'
import { useScopedState } from '../../services/useScopedState'
import { activeMeal, mealSlot, selectedIds } from '../../domain'
import { friendlyDate } from '../../services/format'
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
  const current = activeMeal(s, Date.now(), p.mealId)
  const selected =
    current?.status === 'collecting' ? selectedIds(current).length : current?.dishes.length || 0
  const [mealError, setMealError] = useState('')
  const [openingMeal, setOpeningMeal] = useState(false)
  const [draft, setDraft] = useState<RecipeDraft>()
  const [savedRecipes, setSavedRecipes] = useScopedState<string[]>('agent-saved-recipes', [])
  const [input, setInput] = useScopedState('agent-chat-draft', '')
  const [scrollTarget, setScrollTarget] = useState('')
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
    if (last)
      setScrollTarget((target) => (target === 'agent-end-a' ? 'agent-end-b' : 'agent-end-a'))
  }, [last?.id, status])

  function clearSentInput(sent: string) {
    setInput((old) => (old.trim() === sent ? '' : old))
  }
  function send(text: string) {
    return chat.send(text, { mealId: current?.id, weather: weatherInput })
  }
  async function sendInput() {
    const text = input.trim()
    if (await send(text)) clearSentInput(text)
  }
  function retry() {
    void chat.retry().then((sent) => {
      if (sent) clearSentInput(sent)
    })
  }

  function actionsFor(card?: AgentCard): AgentCardActions {
    return {
      runId,
      busy,
      appliedMealId:
        card?.type === 'plan' ? chat.applied[card.proposalId] || card.appliedMealId : undefined,
      recipeSaved: card?.type === 'recipeDraft' && savedRecipes.includes(card.draftId),
      onEditRecipe: setDraft,
      approvalActive:
        status === 'waiting_approval' &&
        card?.type === 'approval' &&
        !!chat.run?.approvals.some((approval) => approval.id === card.approvalId),
      onApplyProposal: (proposalId, ids) => void chat.applyProposal(proposalId, ids),
      onSwap: (proposalId) =>
        void chat.send('按这顿饭原来的偏好换一批菜', {
          previousProposalId: proposalId,
          weather: weatherInput,
        }),
      onApprove: (id, decisions) => {
        if (runId) void chat.approve(runId, id, decisions)
      },
      onReject: (id, decisions) => {
        if (runId) void chat.reject(runId, id, decisions)
      },
      onRetry: retry,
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
          <View className="agent-context-text">
            <Text className="agent-context-strong">
              {current
                ? friendlyDate(current.date) +
                  ' · ' +
                  current.name +
                  ' · ' +
                  (current.status === 'cooking' ? '菜单已定' : '已选 ' + selected + ' 道')
                : '发起' + mealSlot()}
            </Text>
            {!!current?.preference && (
              <Text className="agent-context-muted">{current.preference}</Text>
            )}
          </View>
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
                <View className="agent-welcome-copy">
                  <Text className="agent-welcome-title">这顿想怎么吃？</Text>
                  <Text className="agent-welcome-sub">可以说说人数、口味，或想用的食材。</Text>
                </View>
              </View>
              <Button
                className="agent-suggestion"
                disabled={busy || !!input.trim()}
                onClick={() => setInput('清淡一点，半小时内做好')}
              >
                <Icon name="sparkles" />
                <Text>清淡一点，半小时内做好</Text>
              </Button>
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
          <View className="agent-scroll-anchor" id="agent-end-a" />
          <View className="agent-scroll-anchor" id="agent-end-b" />
        </View>
      </ScrollView>
      <ErrorBanner
        message={chat.error}
        actionLabel={chat.canRetry ? '再试一次' : undefined}
        onAction={chat.canRetry ? retry : undefined}
      />
      <View className="agent-quick-row">
        <Button
          className="agent-chip"
          disabled={busy}
          onClick={() => void send('帮我搭配这顿饭，优先用家里有的食材')}
        >
          <Icon name="sparkles" />
          <Text>帮我搭配</Text>
        </Button>
        <Button className="agent-chip" disabled={busy} onClick={() => void chat.quick('inventory')}>
          <Icon name="fridge" />
          <Text>家里有什么</Text>
        </Button>
      </View>
      <AgentComposer
        busy={busy}
        text={input}
        onChange={setInput}
        onSend={() => void sendInput()}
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
