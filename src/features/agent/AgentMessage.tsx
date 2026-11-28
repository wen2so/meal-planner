import { View, Image } from '@tarojs/components'
import { Icon } from '../../components/Icon'
import { ChatMessage, ChatMessageBubble, ChatSystemMessage, Text } from '../../components/ui'
import { photoUrl } from '../../services/photos'
import type { AgentMessage } from '../../domain/agent'
import { AgentCardView } from './AgentCardView'
import type { AgentCardActions } from './AgentCardView'

export function AgentMessageView({
  message,
  streaming = false,
  photo,
  actions,
}: {
  message: AgentMessage
  streaming?: boolean
  photo?: string
  actions: AgentCardActions
}) {
  if (message.role === 'system') {
    return (
      <ChatMessage sender="system">
        <ChatSystemMessage>{message.text}</ChatSystemMessage>
      </ChatMessage>
    )
  }
  if (message.role === 'user') {
    return (
      <ChatMessage sender="user">
        <ChatMessageBubble sender="user">
          {!!photo && <Image className="bubble-photo" src={photoUrl(photo)} mode="aspectFill" />}
          {!!message.text && <Text className="bubble-text">{message.text}</Text>}
        </ChatMessageBubble>
      </ChatMessage>
    )
  }
  return (
    <ChatMessage
      sender="assistant"
      avatar={
        <View className="message-avatar">
          <Icon name="sparkles" />
        </View>
      }
    >
      <View className="message-stack">
        {(!!message.text || streaming) && (
          <ChatMessageBubble sender="assistant">
            {!!message.text && <Text className="bubble-text">{message.text}</Text>}
            {streaming && <View className="streaming-cursor" />}
          </ChatMessageBubble>
        )}
        {message.card && <AgentCardView card={message.card} actions={actions} />}
      </View>
    </ChatMessage>
  )
}
