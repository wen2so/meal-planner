import { View, Text, Button } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { Icon } from '../components/Icon'
import { NavLink, Tag } from '../components/ui'
import { memberConstraints } from '../domain/foods'
import { reviewSummary } from '../services/review'
import { WeatherPreferences } from '../components/WeatherPreferences'
export function ProfilePage() {
  const p = usePlanner(),
    s = useSpace(),
    me = s.members.find((m) => m.id === p.session.actorId)!
  const review = reviewSummary(s)
  return (
    <View className="page-content">
      <View className="profile-heading">
        <Text className="avatar">{me.name.slice(0, 1)}</Text>
        <View>
          <Text className="page-title">{me.name}</Text>
          <Text className="muted">一起把每一餐照顾好</Text>
        </View>
      </View>
      <View className="card">
        <View className="row between">
          <Text className="section-title">我的口味</Text>
          <NavLink onClick={() => p.go('settings', undefined, { form: 'profile' })}>编辑</NavLink>
        </View>
        <Text className="muted">
          {me.preferences.filter((x) => !x.startsWith('不吃')).join('、') || '还没设置偏好'}
        </Text>
        <WeatherPreferences />
        <Text className="small-muted">
          饮食限制：
          {memberConstraints(me)
            .map((c) => c.label)
            .join('、') || '未登记'}
        </Text>
      </View>
      <View className="card">
        <View className="row between">
          <View>
            <Text className="section-title">{s.name}</Text>
            <Text className="muted">
              {s.members.length} 位家人 · {s.dishes.filter((d) => !d.archived).length} 道菜谱
            </Text>
          </View>
          <Icon name="people" />
        </View>
        <NavLink onClick={() => p.go('settings')}>家人、邀请与餐桌设置</NavLink>
        <NavLink onClick={() => p.go('settings', undefined, { form: 'switch' })}>切换餐桌</NavLink>
      </View>
      <View className="card">
        <NavLink onClick={() => p.go('history')}>一起吃过的饭</NavLink>
        <NavLink onClick={() => p.go('review')}>
          需要核对的事 {review.total ? `（${review.total}）` : ''}
        </NavLink>
        <NavLink onClick={() => p.go('menu', undefined, { archived: 'yes' })}>菜谱管理</NavLink>
      </View>
      <Text className="small-muted">用餐建议结合已登记的信息，口味和禁忌可随时更新。</Text>
    </View>
  )
}
