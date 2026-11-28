import { View, ScrollView } from '@tarojs/components'
import { Fragment, useEffect, useState } from 'react'
import { usePlanner, useSpace } from '../../services/context'
import { useAgentChat } from '../../services/useAgent'
import { useWeather } from '../../services/useWeather'
import { useScopedState } from '../../services/useScopedState'
import { activeMeal, mealSlot, selectedIds } from '../../domain'
import { friendlyDate } from '../../services/format'
import { Icon } from '../../components/Icon'
import { DishForm } from '../Dishes'
import { AgentMessageView } from './AgentMessage'
import { AgentComposer } from './AgentComposer'
import type { AgentCardActions } from './AgentCardView'
import type { AgentCard } from '../../domain/agent'
import {
  Banner,
  Button as UiButton,
  ChatToolCalls,
  Heading,
  IconButton,
  Text,
  notify,
} from '../../components/ui'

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
  const currentRunId = chat.run?.id
  const currentAnswerId = [...chat.messages]
    .reverse()
    .find(
      (message) =>
        message.role === 'assistant' &&
        message.text &&
        (!currentRunId || message.runId === currentRunId)
    )?.id

  useEffect(() => {
    setDraft(undefined)
    setMealError('')
  }, [s.id])
  useEffect(() => {
    if (last) setScrollTarget((target) => (target === 'chat-end-a' ? 'chat-end-b' : 'chat-end-a'))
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
  function startNewChat() {
    if (!chat.messages.length && !chat.run) {
      void notify('已经是新对话了')
      return
    }
    chat.newConversation()
    void notify('已开始新对话')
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
    <View className="chat">
      <View className="chat-context">
        <UiButton
          className="chat-context-btn"
          disabled={openingMeal}
          onClick={() => void openContext()}
        >
          <Icon name={current ? 'utensils' : 'calendar-days'} />
          <View className="chat-context-copy">
            <Text className="chat-context-title">
              {current ? friendlyDate(current.date) + ' · ' + current.name : '发起' + mealSlot()}
            </Text>
            {!!current && (
              <Text className="chat-context-meta">
                {current.preference ||
                  (current.status === 'cooking' ? '菜单已定' : '已选 ' + selected + ' 道')}
              </Text>
            )}
          </View>
          <Icon name="chevron-right" />
        </UiButton>
        <IconButton
          icon="message-plus"
          label="开始新对话"
          variant="ghost"
          className="chat-new"
          onClick={startNewChat}
        />
      </View>
      {!!mealError && <Banner status="error" title={mealError} />}
      <ScrollView
        className="chat-messages"
        scrollY
        enhanced
        showScrollbar={false}
        scrollIntoView={scrollTarget}
        scrollWithAnimation
      >
        <View className="chat-message-list">
          {chat.loading ? (
            <Text className="chat-note">正在打开对话…</Text>
          ) : !chat.messages.length ? (
            <View className="chat-welcome">
              <View className="chat-welcome-head">
                <View className="chat-mascot">
                  <View className="chat-mascot-leaf" />
                  <View className="chat-mascot-face" />
                </View>
                <View className="chat-welcome-copy">
                  <Heading level={2} className="chat-welcome-title">
                    这顿想怎么吃？
                  </Heading>
                  <Text type="supporting">可以说说人数、口味，或想用的食材。</Text>
                </View>
              </View>
              <UiButton
                className="chat-suggestion"
                disabled={busy || !!input.trim()}
                icon="sparkles"
                onClick={() => setInput('清淡一点，半小时内做好')}
              >
                清淡一点，半小时内做好
              </UiButton>
              <View className="chat-welcome-manual">
                <UiButton
                  variant="secondary"
                  size="sm"
                  icon="utensils"
                  onClick={() => void openContext()}
                >
                  自己点菜
                </UiButton>
                <UiButton
                  variant="secondary"
                  size="sm"
                  icon="fridge"
                  onClick={() => p.goTab('inventory')}
                >
                  记食材
                </UiButton>
              </View>
            </View>
          ) : (
            chat.messages.map((message) => (
              <Fragment key={message.id}>
                {message.id === currentAnswerId && !!chat.toolCalls.length && (
                  <ChatToolCalls calls={chat.toolCalls} />
                )}
                <AgentMessageView
                  message={message}
                  streaming={chat.streamingId === message.id}
                  photo={chat.photos[message.id]}
                  actions={actionsFor(message.card)}
                />
              </Fragment>
            ))
          )}
          {!currentAnswerId && !!chat.toolCalls.length && <ChatToolCalls calls={chat.toolCalls} />}
          {status === 'running' || status === 'waiting_approval' ? (
            <View className="chat-status">
              <View className="typing-dots">
                <View />
                <View />
                <View />
              </View>
              <Text type="supporting">
                {status === 'waiting_approval' ? '等你确认这一步' : chat.statusText || '正在想…'}
              </Text>
              <UiButton variant="ghost" size="sm" onClick={() => void chat.cancel()}>
                {status === 'waiting_approval' ? '结束这次操作' : '停下'}
              </UiButton>
            </View>
          ) : null}
          <View className="chat-anchor" id="chat-end-a" />
          <View className="chat-anchor" id="chat-end-b" />
        </View>
      </ScrollView>
      {!!chat.error && (
        <Banner
          status="error"
          title={chat.error}
          endContent={
            chat.canRetry ? (
              <UiButton variant="ghost" size="sm" onClick={retry}>
                再试一次
              </UiButton>
            ) : undefined
          }
        />
      )}
      <View className="chat-quick">
        <UiButton
          variant="secondary"
          size="sm"
          icon="sparkles"
          disabled={busy}
          onClick={() => void send('帮我搭配这顿饭，优先用家里有的食材')}
        >
          帮我搭配
        </UiButton>
        <UiButton
          variant="secondary"
          size="sm"
          icon="fridge"
          disabled={busy}
          onClick={() => void chat.quick('inventory')}
        >
          家里有什么
        </UiButton>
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
