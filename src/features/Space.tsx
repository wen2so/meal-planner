import { useState } from 'react'
import { View, Text, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { APP_NAME, APP_DESCRIPTION } from '../brand'
import { usePlanner, useSpace } from '../services/context'
import { Primary, Link, NavLink, FormSheet, Tag, confirm } from '../components/ui'
import { Icon } from '../components/Icon'

export default function SpacePage() {
  const p = usePlanner(),
    s = useSpace(),
    me = s.members.find((m) => m.id === p.session.actorId)!
  const [form, setForm] = useState(''),
    [invite, setInvite] = useState('')
  async function makeInvite() {
    const token = await p.run('space.invite')
    if (typeof token === 'string') setInvite(token)
  }
  const canManage = me.role !== 'member'
  return (
    <View className="page-content">
      <Text className="page-title">我们的餐桌</Text>
      <Text className="muted">一个小家，装下大家的拿手菜</Text>
      <View className="card pale">
        <Text className="section-title">{s.name}</Text>
        <Text className="muted">
          {s.dishes.filter((d) => !d.archived).length} 道菜品 · {s.members.length} 位成员 · 共同打理
        </Text>
        {canManage && <NavLink onClick={() => setForm('rename')}>编辑空间名称</NavLink>}
      </View>
      <View className="row between">
        <Text className="section-title">一起吃饭的人</Text>
        {canManage && (
          <Link onClick={makeInvite}>
            <Icon name="user-plus" className="inline-icon" />
            邀请成员
          </Link>
        )}
      </View>
      {s.members.map((m) => (
        <View key={m.id} className="card row between member-card">
          <View className="row">
            <Text className="avatar">{m.name.slice(0, 1)}</Text>
            <View>
              <View className="row">
                <Text className="item-title">
                  {m.name}
                  {m.id === me.id ? '（当前）' : ''}
                </Text>
                <Tag>{m.role === 'owner' ? '创建者' : m.role === 'admin' ? '管理员' : '成员'}</Tag>
              </View>
              <Text className="muted">{m.preferences.join(' · ') || '无特殊口味偏好'}</Text>
              {m.allergies.length > 0 && (
                <Text className="warning-text">禁忌：{m.allergies.join('、')}</Text>
              )}
            </View>
          </View>
        </View>
      ))}
      <Primary onClick={() => setForm('profile')}>编辑我的口味与饮食禁忌</Primary>
      {me.role !== 'owner' && (
        <Link
          onClick={async () => {
            if (
              await confirm(
                '退出共享空间',
                `退出「${s.name}」后，需要新的邀请才能再次加入。已记录的历史会保留在空间中。`
              )
            ) {
              await p.run('member.remove', { id: me.id })
              p.go('home')
            }
          }}
        >
          <Icon name="log-out" className="inline-icon" />
          退出这个共享空间
        </Link>
      )}
      <View className="card">
        <Text className="section-title">共享空间</Text>
        {p.session.spaces
          .filter((x) => x.members.some((m) => m.id === me.id))
          .map((x) => (
            <Link
              key={x.id}
              onClick={async () => {
                await p.client.switchSpace(x.id)
                p.refresh()
              }}
            >
              {x.id === s.id && <Icon name="check" className="inline-icon" />}
              {x.name}
            </Link>
          ))}
        <Link onClick={() => setForm('create')}>
          <Icon name="plus" className="inline-icon" />
          创建另一个空间
        </Link>
        <Link onClick={() => setForm('join')}>
          <Icon name="user-plus" className="inline-icon" />
          使用邀请码加入
        </Link>
      </View>
      {me.role === 'owner' && (
        <View className="card">
          <Text className="section-title">成员权限管理</Text>
          {s.members
            .filter((m) => m.id !== me.id)
            .map((m) => (
              <View key={m.id} className="member-admin-row">
                <View className="row between">
                  <Text>{m.name}</Text>
                  <View className="row">
                    <Link
                      onClick={() =>
                        p.run('member.update', {
                          id: m.id,
                          role: m.role === 'admin' ? 'member' : 'admin',
                        })
                      }
                    >
                      {m.role === 'admin' ? '取消管理员' : '设为管理员'}
                    </Link>
                    <Link
                      onClick={async () => {
                        if (await confirm('移除成员', `确认将 ${m.name} 移出空间？`))
                          await p.run('member.remove', { id: m.id })
                      }}
                    >
                      移除
                    </Link>
                  </View>
                </View>
                <Link
                  onClick={async () => {
                    if (
                      await confirm(
                        '转让创建者',
                        `确认把创建者转让给 ${m.name}？你会变为管理员，之后不能再直接移除成员。`
                      )
                    )
                      await p.run('space.transfer', { id: m.id })
                  }}
                >
                  <Icon name="move-right" className="inline-icon" />
                  转让创建者
                </Link>
              </View>
            ))}
        </View>
      )}
      {invite && (
        <View className="card pale">
          <Text className="section-title">邀请码已生成</Text>
          <Text className="muted">
            24 小时有效，只能使用一次。把邀请码发给家人，确认昵称后即可加入。
          </Text>
          <Text className="invite-code">
            {s.id}|{invite}
          </Text>
          <Primary onClick={() => Taro.setClipboardData({ data: s.id + '|' + invite })}>
            <Icon name="copy-white" className="button-icon" />
            复制邀请码
          </Primary>
          <Button className="primary share-button" openType="share">
            <Icon name="share-2" className="button-icon" />
            通过微信分享邀请
          </Button>
          <Link
            onClick={async () => {
              await p.run('space.revokeInvites')
              setInvite('')
            }}
          >
            撤销全部未使用邀请
          </Link>
        </View>
      )}
      <View className="card">
        <Text className="section-title">{APP_NAME}</Text>
        <Text className="muted">{APP_DESCRIPTION}</Text>
      </View>
      <Text className="local-note">家人加入后，可以一起维护菜单、库存和用餐记录。</Text>
      <Link
        onClick={() =>
          Taro.setClipboardData({ data: JSON.stringify({ ...s, invites: [], receipts: {} }) })
        }
      >
        <Icon name="copy" className="inline-icon" />
        复制当前空间的数据备份
      </Link>
      {form === 'rename' && (
        <FormSheet
          title="空间名称"
          fields={[{ key: 'name', label: '名称', value: s.name, required: true }]}
          submit="保存名称"
          onClose={() => setForm('')}
          onSubmit={async (v) => {
            await p.run('space.rename', v)
            setForm('')
          }}
        />
      )}
      {form === 'profile' && (
        <FormSheet
          title="我的饮食偏好"
          description="用顿号或逗号分隔。明确过敏原会在推荐及确认菜单时过滤；不确定配方仍需人工核实。"
          fields={[
            { key: 'name', label: '昵称', value: me.name, required: true },
            {
              key: 'preferences',
              label: '口味与目标',
              value: me.preferences.join('、'),
              placeholder: '少油少盐、不吃香菜、蔬菜优先',
            },
            {
              key: 'allergies',
              label: '明确禁忌 / 过敏原',
              value: me.allergies.join('、'),
              placeholder: '花生、鱼类、乳制品',
            },
          ]}
          submit="保存我的偏好"
          onClose={() => setForm('')}
          onSubmit={async (v) => {
            await p.run('member.update', {
              name: v.name,
              preferences: v.preferences.split(/[,，、]/).filter(Boolean),
              allergies: v.allergies.split(/[,，、]/).filter(Boolean),
            })
            setForm('')
          }}
        />
      )}
      {form === 'create' && (
        <FormSheet
          title="创建共享空间"
          fields={[
            { key: 'name', label: '空间名称', required: true },
            { key: 'nickname', label: '我的昵称', value: me.name, required: true },
          ]}
          submit="创建空间"
          onClose={() => setForm('')}
          onSubmit={async (v) => {
            await p.client.create(v.name, v.nickname)
            p.refresh()
            setForm('')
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
            { key: 'name', label: '加入后的昵称', value: me.name, required: true },
          ]}
          submit="确认加入"
          onClose={() => setForm('')}
          onSubmit={async (v) => {
            const [id, token] = v.code.split('|')
            await p.client.join(id, token, v.name)
            p.refresh()
            setForm('')
          }}
        />
      )}
    </View>
  )
}
