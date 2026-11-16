import { View, Text } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { FoodFriends } from '../components/FoodMotion'
import { Link } from '../components/ui'

export function ReviewPage() {
  const p = usePlanner()
  const space = useSpace()
  const me = space.members.find((member) => member.id === p.session.actorId)!
  return (
    <View className="page-content dietary-page">
      <Text className="page-title">记住你的口味</Text>
      <Text className="muted">选一选，家人也能更了解你。</Text>
      <View className="dietary-friends">
        <FoodFriends />
      </View>
      <Text className="section-title">需要避开的过敏原</Text>
      <Text className="muted">{me.allergies.join('、') || '暂未选择'}</Text>
      <Text className="section-title spaced">不吃的食材</Text>
      <Text className="muted">{me.avoids?.join('、') || '暂未选择'}</Text>
      <Link onClick={() => p.go('settings', undefined, { form: 'profile' })}>重新选择</Link>
      <Link onClick={() => p.go('settings', undefined, { form: 'diet' })}>统一管理饮食选项</Link>
    </View>
  )
}
