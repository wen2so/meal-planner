import { View } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { Avatar, Heading, List, ListItem, Section, Text, Token } from '../components/ui'

export function ProfilePage() {
  const p = usePlanner()
  const space = useSpace()
  const me = space.members.find((member) => member.id === p.session.actorId)!
  const solo = space.members.length === 1
  const rows = [
    ...(solo
      ? []
      : [
          {
            title: '我们的餐桌',
            description: space.members.length + ' 位家人，一起选菜',
            icon: 'people' as const,
            click: () => p.go('settings'),
          },
        ]),
    {
      title: '吃过的饭',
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
  ]
  const taste = me.preferences.filter((item) => !item.startsWith('不吃'))
  return (
    <View className="page-content">
      <View className="profile-header">
        <Avatar name={me.name} className="profile-avatar" />
        <View className="profile-name">
          <Heading level={1}>{me.name}</Heading>
          <Text type="supporting">这顿饭，从记住你的口味开始</Text>
        </View>
        <View className="profile-mascot">
          <View className="mascot-leaf" />
          <View className="mascot-face" />
        </View>
      </View>
      <View className="taste-card">
        <View className="row between">
          <Heading level={3}>记住你喜欢的</Heading>
          <View className="row">
            <Token icon="heart">{taste.length} 项</Token>
          </View>
        </View>
        <Text tone="secondary">{taste.join(' · ') || '告诉小桃你的口味'}</Text>
      </View>
      <List>
        {rows.map((row) => (
          <ListItem
            key={row.title}
            icon={row.icon}
            title={row.title}
            description={row.description}
            onClick={row.click}
          />
        ))}
      </List>
      <Section>
        <Heading level={3}>关于</Heading>
        <Text type="supporting" className="spaced-small">
          {solo
            ? '天气与推荐只作参考，特殊饮食请以医生建议为准。'
            : '家人加入后，可以一起维护菜单、库存和用餐记录。天气与推荐只作参考，特殊饮食请以医生建议为准。'}
        </Text>
      </Section>
    </View>
  )
}
