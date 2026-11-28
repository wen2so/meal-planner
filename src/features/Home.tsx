import { View } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { AgentChat } from './agent/AgentChat'
import { Button, Text, Heading } from '../components/ui'

export default function HomePage() {
  const p = usePlanner()
  const space = useSpace()
  return (
    <View className="page-content home-page">
      <View className="home-header">
        <View className="home-heading">
          <Heading level={1}>小桃</Heading>
          <Text type="supporting">说说话，就把这顿饭定下来</Text>
        </View>
        <Button
          variant="secondary"
          size="sm"
          className="home-space-btn"
          icon="people-base"
          onClick={() => p.go('space')}
        >
          {space.name}
        </Button>
      </View>
      <AgentChat key={p.session.actorId + ':' + space.id} />
    </View>
  )
}
