import { View, Text, Button } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { Icon } from '../components/Icon'
import { AgentChat } from './agent/AgentChat'

export default function HomePage() {
  const p = usePlanner()
  const space = useSpace()
  return (
    <View className="page-content home-page agent-home">
      <View className="row between home-context agent-home-top">
        <Text className="home-assistant-name">小桃</Text>
        <Button className="home-space-button" onClick={() => p.go('space')}>
          <Text>{space.name}</Text>
          <Icon name="chevron-right" />
        </Button>
      </View>
      <AgentChat key={p.session.actorId + ':' + space.id} />
    </View>
  )
}
