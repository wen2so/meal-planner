import { Button, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { Icon } from '../components/Icon'

export function ProfilePage() {
  const p = usePlanner()
  const space = useSpace()
  const me = space.members.find((member) => member.id === p.session.actorId)!
  const rows = [
    {
      title: '我们的餐桌',
      description: space.members.length + ' 位家人，一起选菜',
      icon: 'people' as const,
      click: () => p.go('settings'),
    },
    {
      title: '一起吃过的饭',
      description: '做过的菜，和当时的评价',
      icon: 'history' as const,
      click: () => p.go('history'),
    },
    {
      title: '口味与过敏原',
      description: '喜欢什么，避开什么',
      icon: 'leaf' as const,
      click: () => p.go('settings', undefined, { form: 'profile' }),
    },
    {
      title: '饮食选项管理',
      description: '添加、编辑、删除，共用一组选项',
      icon: 'sliders-horizontal' as const,
      click: () => p.go('settings', undefined, { form: 'diet' }),
    },
    {
      title: '更多',
      description: '',
      icon: 'ellipsis' as const,
      click: () => {
        void Taro.showActionSheet({ itemList: ['标签管理', '餐桌与家人'] })
          .then(({ tapIndex }) => {
            if (tapIndex === 0) p.go('settings', undefined, { form: 'tags' })
            else p.go('settings')
          })
          .catch(() => {})
      },
    },
  ]
  return (
    <View className="page-content profile-page">
      <View className="profile-v3-heading">
        <Text className="avatar">{me.name.slice(0, 1)}</Text>
        <View className="profile-copy">
          <Text className="page-title">{me.name}</Text>
          <Text className="muted">有人一起吃饭，就很开心。</Text>
        </View>
        <View className="profile-mini-peach">
          <View className="mini-peach-leaf" />
          <View className="mini-peach-face" />
        </View>
      </View>
      <View className="profile-taste">
        <Text className="scene-eyebrow">MY TASTE</Text>
        <View className="row between">
          <Text className="section-title">记住你喜欢的</Text>
          <Button
            className="link-button"
            onClick={() => p.go('settings', undefined, { form: 'profile' })}
          >
            去设置
          </Button>
        </View>
        <Text className="muted">
          {me.preferences.filter((item) => !item.startsWith('不吃')).join(' · ') ||
            '告诉小桃你的口味'}
        </Text>
      </View>
      <View className="profile-v3-menu">
        {rows.map((item) => (
          <Button className="profile-v3-row" key={item.title} onClick={item.click}>
            <Icon name={item.icon} />
            <View className="profile-copy">
              <Text>{item.title}</Text>
              {!!item.description && <Text className="small-muted">{item.description}</Text>}
            </View>
            <Icon name="chevron-right" />
          </Button>
        ))}
      </View>
      <Text className="profile-signature">一日三餐，有人惦记。</Text>
    </View>
  )
}
