import { INPUT_LIMITS as L } from '../domain/validation'
import { useRef, useState } from 'react'
import { View, Text, Button, Switch } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { APP_NAME, APP_DESCRIPTION } from '../brand'
import { usePlanner, useSpace } from '../services/context'
import { Primary, Link, NavLink, FormSheet, Tag, confirm, notify } from '../components/ui'
import { Icon } from '../components/Icon'
import { COMMON_ALLERGENS, COMMON_PREFERENCES, splitTags } from '../services/constants'
import { memberConstraints } from '../domain/foods'
import { day } from '../domain'
import { DietLibrary, TagLibrary } from '../components/DietLibrary'
import { defaultDietOptions } from '../domain/diet'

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
  const reviewStatus = s.aiReviewEnabled ? '已开启自动点评' : '自动点评尚未开启，可在搭配页手动查看'
  const reviewNote = `${reviewStatus}。你的饮食偏好可以自己修改，邀请和自动点评由管理员设置。`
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
      <Text className="page-title">我们的餐桌</Text>
      <Text className="muted">一个小家，装下大家的拿手菜</Text>
      <View className="card pale">
        <Text className="section-title">{s.name}</Text>
        <Text className="muted">
          {s.dishes.filter((d) => !d.archived).length} 道菜品 · {s.members.length} 位成员 · 共同打理
        </Text>
        {canManage && <NavLink onClick={() => setForm('rename')}>编辑餐桌名称</NavLink>}
      </View>
      <View className="row between">
        <Text className="section-title">一起吃饭的人</Text>
        {canManage && (
          <Link onClick={makeInvite}>
            <Icon name="user-plus" className="inline-icon" />
            {inviting ? '正在生成…' : '邀请成员'}
          </Link>
        )}
      </View>
      {s.members.map((m) => {
        const constraints = memberConstraints(m),
          labels = constraints.map((item) => item.label),
          preferences = m.preferences.filter((item) => !item.startsWith('不吃')),
          unknown = constraints.filter((item) => item.status === 'needs_review')
        return (
          <View key={m.id} className="card row between member-card">
            <View className="row">
              <Text className="avatar">{m.name.slice(0, 1)}</Text>
              <View>
                <View className="row">
                  <Text className="item-title">
                    {m.name}
                    {m.id === me.id ? '（当前）' : ''}
                  </Text>
                  <Tag>
                    {m.role === 'owner' ? '创建者' : m.role === 'admin' ? '管理员' : '成员'}
                  </Tag>
                </View>
                <Text className="muted">{preferences.join(' · ') || '无特殊口味偏好'}</Text>
                {labels.length > 0 && (
                  <Text className="small-muted block">禁忌：{labels.join('、')}</Text>
                )}
                {unknown.length > 0 && (
                  <Text className="warning-text">
                    有 {unknown.length} 项饮食限制无法识别，会影响点菜和推荐。
                  </Text>
                )}
              </View>
            </View>
            {m.id === me.id && <NavLink onClick={() => setForm('profile')}>编辑我的偏好</NavLink>}
          </View>
        )
      })}
      <Link onClick={() => setForm('diet')}>饮食选项管理</Link>
      <Link onClick={() => setForm('tags')}>菜谱标签管理</Link>
      <Link onClick={() => setAdvanced(!advanced)}>
        {advanced ? '收起餐桌设置' : '餐桌的小设置'}
      </Link>
      {advanced && (
        <View>
          {me.role !== 'owner' ? (
            <Link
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
            </Link>
          ) : (
            <Text className="local-note">
              创建者需要先把创建者身份转让给其他成员，才能退出餐桌。
            </Text>
          )}
          <View className="card">
            <Text className="section-title">这一餐的 AI 点评</Text>
            <Text className="muted">
              点评会使用本餐菜谱、汇总饮食偏好、库存及近期用餐记录。开启后，确认菜单时自动生成；也可以在搭配页主动查看。
            </Text>
            {me.role !== 'member' ? (
              <View className="switch-row">
                <View>
                  <Text className="item-title">
                    {s.aiReviewEnabled ? '自动点评已开启' : '自动点评已关闭'}
                  </Text>
                  <Text className="muted">确认菜单时自动生成；也可以在搭配页主动查看。</Text>
                </View>
                <Switch
                  color="#b05b40"
                  checked={!!s.aiReviewEnabled}
                  onChange={(e) =>
                    p.run(
                      'space.aiReview',
                      { enabled: e.detail.value },
                      e.detail.value ? '已开启自动点评' : '已关闭自动点评'
                    )
                  }
                />
              </View>
            ) : (
              <Text className="small-muted">{reviewNote}</Text>
            )}
          </View>
          <View className="card">
            <Text className="section-title">我的餐桌</Text>
            {p.session.spaces
              .filter((x) => x.members.some((m) => m.id === me.id))
              .map((x) => (
                <Link
                  key={x.id}
                  onClick={async () => {
                    await p.client.switchSpace(x.id)
                    p.refresh()
                    setInvite('')
                    p.goTab('home')
                    void notify('已切换到「' + x.name + '」')
                  }}
                >
                  {x.id === s.id && <Icon name="check" className="inline-icon" />}
                  {x.name}
                </Link>
              ))}
            <Link onClick={() => setForm('create')}>
              <Icon name="plus" className="inline-icon" />
              创建另一张餐桌
            </Link>
            <Link onClick={() => setForm('join')}>
              <Icon name="user-plus" className="inline-icon" />
              使用邀请码加入
            </Link>
            {canManage && (
              <Link
                onClick={async () => {
                  if (
                    await confirm(
                      '整理较旧的记录',
                      '会清理较早的防重记录、库存变动和转盘记录，只保留最近一部分；菜谱、餐次和历史不会删除。'
                    )
                  )
                    await p.run('space.compact', {}, '已整理较旧的记录')
                }}
              >
                <Icon name="archive" className="inline-icon" />
                整理较旧的记录
              </Link>
            )}
            {canManage && oldHistory > 0 && (
              <Link
                className="danger-link"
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
              >
                <Icon name="history" className="inline-icon" />
                清理一年前的用餐记录（{oldHistory}）
              </Link>
            )}
          </View>
          {me.role === 'owner' && (
            <View className="card">
              <Text className="section-title">成员权限管理</Text>
              <Text className="field-help">
                移除成员会清空 TA 在未确认餐次中的选择；如果没有人就餐，该餐次会取消。
              </Text>
              {s.members
                .filter((m) => m.id !== me.id)
                .map((m) => (
                  <View key={m.id} className="member-admin-row">
                    <View className="row between">
                      <Text>{m.name}</Text>
                      <View className="row">
                        <Link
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
                        </Link>
                        <Link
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
                        </Link>
                      </View>
                    </View>
                    <Link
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
                    </Link>
                  </View>
                ))}
            </View>
          )}
        </View>
      )}
      {invite && (
        <View className="card pale">
          <Text className="section-title">邀请码已生成</Text>
          <Text className="muted">
            24 小时有效，只能使用一次。
            {inviteInfo
              ? inviteHours > 0
                ? ` 还剩约 ${inviteHours} 小时。`
                : inviteInfo.expiresAt > Date.now()
                  ? ' 不到 1 小时。'
                  : ' 邀请码已经过期，请重新生成。'
              : ''}
            把邀请码发给家人，确认昵称后即可加入。
          </Text>
          <Text className="invite-code">
            {s.id}|{invite}
          </Text>
          <Primary
            onClick={() =>
              Taro.setClipboardData({ data: s.id + '|' + invite }).then(() =>
                notify('邀请码已复制')
              )
            }
          >
            <Icon name="copy-white" className="button-icon" />
            复制邀请码
          </Primary>
          <Button className="primary share-button" openType="share">
            <Icon name="share-2" className="button-icon" />
            通过微信分享邀请
          </Button>
          <Link
            onClick={async () => {
              if (await confirm('撤销邀请', '所有未使用的邀请码会立即失效。')) {
                await p.run('space.revokeInvites', {}, '已撤销未使用的邀请')
                setInvite('')
              }
            }}
          >
            撤销全部未使用邀请
          </Link>
        </View>
      )}
      <View className="card">
        <Text className="section-title">关于 {APP_NAME}</Text>
        <Text className="muted">{APP_DESCRIPTION}</Text>
        <Text className="small-muted block spaced-small">
          天气数据来自 Open-Meteo；推荐仅作参考，特殊饮食请以医生建议为准。
        </Text>
      </View>
      <Text className="local-note">家人加入后，可以一起维护菜单、库存和用餐记录。</Text>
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
              help: '这里填偏好；不吃的东西请填在下面两项。',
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
            if (!id || !token) throw new Error('邀请码不完整，请粘贴家人分享的完整内容')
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
