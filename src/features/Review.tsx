import { View, Text } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import { Empty, Link, Tag } from '../components/ui'
import { Icon } from '../components/Icon'
import { reviewSummary } from '../services/review'

export function ReviewPage() {
  const p = usePlanner(),
    s = useSpace(),
    summary = reviewSummary(s)
  if (!summary.total)
    return (
      <Empty
        icon="circle-check"
        title="暂时没有需要确认的事"
        description="当前没有会阻止点菜或推荐的待核对项。"
        action={{ label: '回到今天', onClick: () => p.goTab('home') }}
      />
    )
  return (
    <View className="page-content">
      <Text className="page-title">需要确认的事</Text>
      <Text className="muted">
        家人登记禁忌后，未核对的配方或识别不了的食材会让相关菜品暂时不能选择。确认后即可恢复。
      </Text>
      {summary.members.length > 0 && (
        <View>
          <View className="row between spaced">
            <Text className="section-title">家人的饮食资料</Text>
            <Tag warm>{summary.members.length} 位</Tag>
          </View>
          {summary.members.map(({ member, issues }) => (
            <View className="card review-row" key={member.id}>
              <View className="row between">
                <Text className="item-title">
                  {member.name}
                  {member.id === p.session.actorId ? '（我）' : ''}
                </Text>
                {member.id === p.session.actorId ? (
                  <Link onClick={() => p.go('settings', undefined, { form: 'profile' })}>
                    去补充
                  </Link>
                ) : (
                  <Text className="small-muted">请 TA 自己补充</Text>
                )}
              </View>
              <Text className="warning-text">
                无法识别：{issues.map((item) => item.input).join('、')}
              </Text>
              <Text className="muted">
                换成常见食材或过敏原名称后，点菜和推荐会重新检查。不吃的食材和过敏原请分开填写。
              </Text>
            </View>
          ))}
        </View>
      )}
      {summary.dishes.length > 0 && (
        <View>
          <View className="row between spaced">
            <Text className="section-title">菜品配方</Text>
            <Tag warm>{summary.dishes.length} 道</Tag>
          </View>
          {summary.dishes.map(({ dish, issues }) => (
            <View
              className="card review-row"
              key={dish.id}
              onClick={() =>
                p.go('edit', dish.id, {
                  mealId:
                    s.meals.find((m) => m.candidates?.some((d) => d.id === dish.id))?.id || '',
                })
              }
            >
              <View className="row between">
                <Text className="item-title">{dish.name}</Text>
                <Icon name="chevron-right" className="inline-icon" />
              </View>
              {issues.map((issue) => (
                <Text className="warning-text" key={issue}>
                  {issue}
                </Text>
              ))}
              <Text className="muted">打开菜品，编辑配方并确认已核对状态。</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}
