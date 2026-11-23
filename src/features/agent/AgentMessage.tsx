import { View, Text, Image } from '@tarojs/components'
import { Icon } from '../../components/Icon'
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
      <View className="agent-system-row" id={'msg-' + message.id}>
        <Text className="agent-system-text">{message.text}</Text>
      </View>
    )
  }
  if (message.role === 'user') {
    return (
      <View className="agent-row agent-row-user" id={'msg-' + message.id}>
        <View className="agent-bubble agent-bubble-user">
          {!!photo && (
            <Image className="agent-bubble-photo" src={photoUrl(photo)} mode="aspectFill" />
          )}
          {!!message.text && <Text className="agent-bubble-text">{message.text}</Text>}
        </View>
      </View>
    )
  }
  return (
    <View className="agent-row agent-row-assistant" id={'msg-' + message.id}>
      <View className="agent-avatar">
        <Icon name="sparkles" />
      </View>
      <View className="agent-stack">
        {(!!message.text || streaming) && (
          <View className="agent-bubble agent-bubble-assistant">
            {!!message.text && <Text className="agent-bubble-text">{message.text}</Text>}
            {streaming && <View className="agent-cursor" />}
          </View>
        )}
        {message.card && <AgentCardView card={message.card} actions={actions} />}
      </View>
    </View>
  )
}
