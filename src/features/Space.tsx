import { INPUT_LIMITS as L } from '../domain/validation'
import { useRef, useState } from 'react'
import { View } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { APP_NAME, APP_DESCRIPTION } from '../brand'
import { usePlanner, useSpace } from '../services/context'
import { Icon } from '../components/Icon'
import { COMMON_PREFERENCES, splitTags } from '../services/constants'
import { memberConstraints } from '../domain/foods'
import { day } from '../domain'
import { DietLibrary, TagLibrary } from '../components/DietLibrary'
import { defaultDietOptions } from '../domain/diet'
import {
  Avatar,
  Button,
  FormSheet,
  Heading,
  List,
  ListItem,
  Section,
  Text,
  Token,
  confirm,
  notify,
} from '../components/ui'

export default function SpacePage() {
  const p = usePlanner(),
    s = useSpace(),
    me = s.members.find((m) => m.id === p.session.actorId)!
  const params = useRouter().params
  const [form, setForm] = useState(params.form || ''),
    [invite, setInvite] = useState(''),
    [inviting, setInviting] = useState(false),
    [advanced, setAdvanced] = useState(false),
    invitingRef = useRef(false),
    inviteInfo = s.invites.find((i) => i.token === invite),
    inviteHours = inviteInfo
      ? Math.max(0, Math.ceil((inviteInfo.expiresAt - Date.now()) / 3600000))
      : 0
  async function makeInvite() {
    if (invitingRef.current) return
    invitingRef.current = true
    setInviting(true)
    try {
      const token = await p.run('space.invite', {}, '邀请已生成')
      if (typeof token === 'string') {
        setInvite(token)
        p.setShareInvite(token)
      }
    } finally {
      invitingRef.current = false
      setInviting(false)
    }
  }
  const canManage = me.role !== 'member'
  const solo = s.members.length === 1
  const historyBefore = day(Date.now() - 365 * 86400000)
  const oldHistory = s.meals.filter(
    (m) => m.status === 'completed' && m.date < historyBefore
  ).length
  if (form === 'diet' || form === 'tags') {
    const close = () => (params.form === form ? p.goBack() : setForm(''))
    return form === 'diet' ? (
      <DietLibrary onClose={close} initialKind={params.kind === 'avoid' ? 'avoid' : 'allergen'} />
    ) : (
      <TagLibrary onClose={close} />
    )
  }
  return (
    <View className="page-content">
      <View className="page-header">
        <View className="page-header-copy">
          <Heading level={1}>{s.name}</Heading>
          <Text type="supporting">
            {solo
              ? `${s.dishes.filter((d) => !d.archived).length} 道家常菜`
              : `一个小家，装下大家的拿手菜 · ${s.dishes.filter((d) => !d.archived).length} 道菜品 · ${s.members.length} 位成员`}
          </Text>
        </View>
      </View>
      {canManage && (
        <List>
          <ListItem title="编辑餐桌名称" onClick={() => setForm('rename')} />
        </List>
      )}
      <Section>
        <View className="section-head">
          <View className="section-copy">
            <Heading level={3}>{solo ? '我的饮食偏好' : '一起吃饭的人'}</Heading>
          </View>
          {!solo && canManage && (
            <Button
              variant="ghost"
              size="sm"
              icon="user-plus"
              isDisabled={inviting}
              onClick={makeInvite}
            >
              {inviting ? '正在生成…' : '邀请成员'}
            </Button>
          )}
        </View>
        {s.members.map((m) => {
          const constraints = memberConstraints(m),
            labels = constraints.map((item) => item.label),
            preferences = m.preferences.filter((item) => !item.startsWith('不吃')),
            unknown = constraints.filter((item) => item.status === 'needs_review')
          return (
            <View key={m.id} className="member-row">
              <Avatar name={m.name} />
              <View className="member-copy">
                <View className="member-line">
                  <Heading level={4}>
                    {m.name}
                    {solo ? '' : m.id === me.id ? '（当前）' : ''}
                  </Heading>
                  {!solo && (
                    <Token>
                      {m.role === 'owner' ? '创建者' : m.role === 'admin' ? '管理员' : '成员'}
                    </Token>
                  )}
                </View>
                <Text className="member-meta">{preferences.join(' · ') || '无特殊口味偏好'}</Text>
                {labels.length > 0 && (
                  <Text className="member-meta">禁忌：{labels.join('、')}</Text>
                )}
                {unknown.length > 0 && (
                  <Text type="supporting" tone="warning">
                    有 {unknown.length} 项饮食限制无法识别，会影响点菜和推荐。
                  </Text>
                )}
                {m.id === me.id && (
                  <View className="member-actions">
                    <Button variant="ghost" onClick={() => setForm('profile')}>
                      编辑我的偏好
                    </Button>
                  </View>
                )}
              </View>
            </View>
          )
        })}
        <View className="member-actions">
          <Button variant="ghost" onClick={() => setForm('diet')}>
            饮食选项管理
          </Button>
        </View>
      </Section>
      <Section>
        <View className="section-head">
          <View className="section-copy">
            <Heading level={3}>餐桌的小设置</Heading>
          </View>
          <Button variant="ghost" size="sm" onClick={() => setAdvanced(!advanced)}>
            {advanced ? '收起' : '展开'}
          </Button>
        </View>
        {advanced && (
          <View>
            {!solo &&
              (me.role !== 'owner' ? (
                <View className="member-actions">
                  <Button
                    variant="ghost"
                    className="danger-link"
                    onClick={async () => {
                      if (
                        await confirm(
                          '退出餐桌',
                          `退出「${s.name}」后，需要新的邀请才能再次加入。你在未确认餐次中的选择会一并移除；已记录的历史会保留在这张餐桌中。`
                        )
                      ) {
                        await p.run('member.remove', { id: me.id }, '已退出餐桌')
                        p.goTab('home')
                      }
                    }}
                  >
                    <Icon name="log-out" className="inline-icon" />
                    退出这张餐桌
                  </Button>
                </View>
              ) : (
                <Text type="supporting">先把创建者转让给其他成员，才能退出餐桌。</Text>
              ))}
            {!solo && (
              <View className="settings-block">
                <Heading level={4}>我的餐桌</Heading>
                {p.session.spaces
                  .filter((x) => x.members.some((member) => member.id === me.id))
                  .map((x) => (
                    <ListItem
                      key={x.id}
                      title={x.name}
                      onClick={async () => {
                        await p.client.switchSpace(x.id)
                        p.refresh()
                        setInvite('')
                        p.goTab('home')
                        void notify('已切换到「' + x.name + '」')
                      }}
                      endContent={
                        x.id === s.id ? (
                          <Icon name="check" className="list-row-chevron" />
                        ) : (
                          <Icon name="chevron-right" className="list-row-chevron" />
                        )
                      }
                    />
                  ))}
                <ListItem title="创建另一张餐桌" icon="plus" onClick={() => setForm('create')} />
                <ListItem title="使用邀请码加入" icon="user-plus" onClick={() => setForm('join')} />
              </View>
            )}
            <View className="settings-block">
              <Heading level={4}>整理数据</Heading>
              {canManage && (
                <ListItem
                  title="整理较旧的记录"
                  icon="archive"
                  onClick={async () => {
                    if (
                      await confirm(
                        '整理较旧的记录',
                        '会清理较早的重复提交记录、库存变动和转盘记录，只保留最近一部分；菜谱、餐次和历史不会删除。'
                      )
                    )
                      await p.run('space.compact', {}, '已整理较旧的记录')
                  }}
                />
              )}
              {canManage && oldHistory > 0 && (
                <ListItem
                  title={`清理一年前的用餐记录（${oldHistory}）`}
                  icon="history"
                  onClick={async () => {
                    if (
                      await confirm(
                        '清理一年前的用餐记录',
                        `会删除 ${oldHistory} 条一年前的已完成用餐记录，无法恢复；菜谱、库存和最近一年的历史不受影响。`
                      )
                    )
                      await p.run(
                        'meal.pruneHistory',
                        { before: historyBefore },
                        '已清理较早的用餐记录'
                      )
                  }}
                />
              )}
            </View>
            {!solo && me.role === 'owner' && (
              <View className="settings-block">
                <Heading level={4}>成员权限管理</Heading>
                <Text type="supporting">
                  移除成员会清空 TA 在未确认餐次中的选择；如果没有人就餐，该餐次会取消。
                </Text>
                {s.members
                  .filter((m) => m.id !== me.id)
                  .map((m) => (
                    <View key={m.id} className="admin-row">
                      <Text>{m.name}</Text>
                      <View className="row">
                        <Button
                          variant="ghost"
                          onClick={() =>
                            p.run(
                              'member.update',
                              {
                                id: m.id,
                                role: m.role === 'admin' ? 'member' : 'admin',
                              },
                              m.role === 'admin' ? '已取消管理员' : '已设为管理员'
                            )
                          }
                        >
                          {m.role === 'admin' ? '取消管理员' : '设为管理员'}
                        </Button>
                        <Button
                          variant="ghost"
                          className="danger-link"
                          onClick={async () => {
                            if (
                              await confirm(
                                '移除成员',
                                `确认将 ${m.name} 移出餐桌？TA 在未确认餐次中的选择会一并移除；如果没有人就餐，该餐次会取消。已记录的用餐历史会保留。`
                              )
                            )
                              await p.run('member.remove', { id: m.id }, '已移除成员')
                          }}
                        >
                          移除
                        </Button>
                      </View>
                      <Button
                        variant="ghost"
                        className="danger-link"
                        onClick={async () => {
                          if (
                            await confirm(
                              '转让创建者',
                              `确认把创建者转让给 ${m.name}？你会变为管理员，之后不能再直接移除成员。`
                            )
                          )
                            await p.run('space.transfer', { id: m.id }, '已转让创建者')
                        }}
                      >
                        <Icon name="move-right" className="inline-icon" />
                        转让创建者
                      </Button>
                    </View>
                  ))}
              </View>
            )}
          </View>
        )}
      </Section>
      {invite && (
        <View className="invite-card">
          <Heading level={3}>邀请码已生成</Heading>
          <Text type="supporting">
            24 小时内有效，只能用一次。
            {inviteInfo
              ? inviteHours > 0
                ? ` 还剩约 ${inviteHours} 小时。`
                : inviteInfo.expiresAt > Date.now()
                  ? ' 不到 1 小时。'
                  : ' 邀请码过期了，重新生成一个。'
              : ''}
            把邀请码发给家人，确认昵称后就能加入。
          </Text>
          <Text className="invite-code">
            {s.id}|{invite}
          </Text>
          <Button
            variant="primary"
            block
            icon="copy-white"
            onClick={() =>
              Taro.setClipboardData({ data: s.id + '|' + invite }).then(() =>
                notify('邀请码已复制')
              )
            }
          >
            复制邀请码
          </Button>
          <Button variant="secondary" block icon="share-2-green" openType="share">
            通过微信分享邀请
          </Button>
          <Button
            variant="ghost"
            onClick={async () => {
              if (await confirm('撤销邀请', '所有未使用的邀请码会立即失效。')) {
                await p.run('space.revokeInvites', {}, '已撤销未使用的邀请')
                setInvite('')
              }
            }}
          >
            撤销所有未使用的邀请
          </Button>
        </View>
      )}
      <Section>
        <Heading level={3}>关于 {APP_NAME}</Heading>
        <Text type="body" tone="secondary" className="spaced-small">
          {APP_DESCRIPTION}
        </Text>
        <Text type="supporting" className="spaced-small">
          天气数据来自 Open-Meteo；推荐仅作参考，特殊饮食以医生建议为准。
        </Text>
      </Section>
      {!solo && <Text type="supporting">家人加入后，可以一起维护菜单、库存和用餐记录。</Text>}
      {form === 'rename' && (
        <FormSheet
          title="餐桌名称"
          fields={[{ key: 'name', label: '名称', value: s.name, required: true }]}
          submit="保存名称"
          onClose={() => setForm('')}
          onSubmit={async (v) => {
            await p.run('space.rename', v, '餐桌名称已更新')
            setForm('')
          }}
        />
      )}
      {form === 'profile' && (
        <FormSheet
          title="我的饮食偏好"
          description="选择喜欢的口味，以及需要避开的过敏原和食材。"
          fields={[
            { key: 'name', label: '昵称', maxLength: L.nickname, value: me.name, required: true },
            {
              key: 'preferences',
              label: '口味与目标',
              type: 'tags',
              options: COMMON_PREFERENCES.filter((tag) => !tag.startsWith('不吃')),
              value: me.preferences.filter((tag) => !tag.startsWith('不吃')).join('、'),
              placeholder: '少油少盐、高蛋白、蔬菜优先',
              help: '这里填偏好；不吃的东西填在下面两项。',
            },
            {
              key: 'avoids',
              label: '不吃的食材',
              type: 'choices',
              choices: (s.dietOptions || defaultDietOptions()).filter(
                (item) => item.kind === 'avoid'
              ),
              manageChoices: () => p.go('settings', undefined, { form: 'diet', kind: 'avoid' }),
              value: (me.avoids || []).join('、'),
            },
            {
              key: 'allergies',
              type: 'choices',
              choices: (s.dietOptions || defaultDietOptions()).filter(
                (item) => item.kind === 'allergen'
              ),
              manageChoices: () => p.go('settings', undefined, { form: 'diet', kind: 'allergen' }),
              label: '需要避开的过敏原',
              value: me.allergies.join('、'),
            },
          ]}
          submit="保存我的偏好"
          onClose={() => setForm('')}
          onSubmit={async (v) => {
            await p.run(
              'member.update',
              {
                name: v.name,
                preferences: splitTags(v.preferences),
                avoids: splitTags(v.avoids),
                allergies: splitTags(v.allergies),
              },
              '我的偏好已保存'
            )
            setForm('')
          }}
        />
      )}
      {form === 'create' && (
        <FormSheet
          title="创建餐桌"
          fields={[
            { key: 'name', label: '餐桌名称', required: true },
            { key: 'nickname', label: '我的昵称', value: me.name, required: true },
          ]}
          submit="创建餐桌"
          onClose={() => setForm('')}
          onSubmit={async (v) => {
            await p.client.create(v.name, v.nickname)
            p.refresh()
            setForm('')
            void notify('新餐桌已创建')
          }}
        />
      )}
      {form === 'join' && (
        <FormSheet
          title="使用邀请码加入"
          description="输入家人分享的完整邀请码，确认昵称后加入。"
          fields={[
            {
              key: 'code',
              label: '完整邀请码',
              required: true,
              placeholder: '粘贴家人分享的完整邀请码',
            },
            {
              key: 'name',
              label: '加入后的昵称',
              maxLength: L.nickname,
              value: me.name,
              required: true,
            },
          ]}
          submit="确认加入"
          onClose={() => setForm('')}
          onSubmit={async (v) => {
            const [id, token] = v.code.trim().split('|')
            if (!id || !token) throw new Error('邀请码不完整，把家人分享的完整内容粘贴进来')
            await p.client.join(id, token, v.name)
            p.refresh()
            setForm('')
            void notify('已加入餐桌')
          }}
        />
      )}
    </View>
  )
}
