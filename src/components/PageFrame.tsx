import { PropsWithChildren, useEffect, useState } from 'react'
import { View, Text } from '@tarojs/components'
import Taro, { useRouter, useShareAppMessage, usePullDownRefresh } from '@tarojs/taro'
import { Planner, usePlanner } from '../services/context'
import type { Screen } from '../services/context'
import { FormSheet, Empty, notify, Link } from './ui'
import { usePlannerBoot } from '../services/provider'
import { Primary } from './ui'
import { routeUrl } from '../services/navigation'
import { APP_NAME, APP_TAGLINE } from '../brand'
import { MealSelectionProvider, MealBasket } from './MealBasket'
import { mealDish } from '../domain'

export function PageFrame(props: PropsWithChildren<{ screen: Screen }>) {
  const boot = usePlannerBoot()
  const params = useRouter().params
  if (!boot.ready)
    return (
      <View className="page-content startup">
        <Text className="page-title">美味予你</Text>
        <Text className="muted">{boot.error || '正在打开你的餐桌…'}</Text>
        {boot.error && <Primary onClick={() => void boot.reload()}>重新打开</Primary>}
      </View>
    )
  return <ReadyPageFrame {...props} params={params} />
}
function ReadyPageFrame({
  screen,
  children,
  params,
}: PropsWithChildren<{ screen: Screen; params: Record<string, string | undefined> }>) {
  const parent = usePlanner(),
    boot = usePlannerBoot()
  const [invitation, setInvitation] = useState<{
    spaceId: string
    token: string
    name: string
  } | null>(null)
  const [accessError, setAccessError] = useState('')
  const mealId = params.newMeal === 'yes' ? '' : params.mealId || parent.mealId,
    dishId = params.dishId || ''
  const s = parent.session.spaces.find((s) => s.id === parent.session.activeSpaceId)!
  usePullDownRefresh(async () => {
    await parent.reload()
    await Taro.stopPullDownRefresh()
  })
  useEffect(() => {
    if (!params.spaceId) return
    let current = true
    const open = async () => {
      try {
        if (params.invite) {
          if (parent.session.spaces.some((s) => s.id === params.spaceId)) {
            await parent.client.switchSpace(params.spaceId!)
            parent.refresh()
          } else {
            const info = await parent.client.inviteInfo(params.spaceId!, params.invite)
            if (current)
              setInvitation({
                spaceId: params.spaceId!,
                token: params.invite,
                name: info.spaceName,
              })
          }
        } else if (parent.session.activeSpaceId !== params.spaceId) {
          await parent.client.switchSpace(params.spaceId!)
          parent.refresh()
        }
      } catch (e) {
        if (current) setAccessError((e as Error).message)
      }
    }
    void open()
    return () => {
      current = false
    }
  }, [params.spaceId, params.invite])
  useEffect(() => {
    if (screen !== 'home' || !params.spaceId || (params.invite && invitation)) return
    if (parent.session.activeSpaceId !== params.spaceId) return
    if (params.dishId)
      parent.go('detail', params.dishId, {
        spaceId: params.spaceId,
        ...(params.mealId ? { mealId: params.mealId } : {}),
        origin: params.origin || (params.mealId ? 'meal' : 'library'),
      })
    else if (params.mealId) parent.go('meal', params.mealId, { spaceId: params.spaceId })
  }, [screen, params.dishId, params.mealId, parent.session.activeSpaceId, invitation])
  useShareAppMessage(() => {
    const meal = s.meals.find((m) => m.id === mealId)
    const dish =
      params.origin === 'library'
        ? s.dishes.find((d) => d.id === dishId)
        : mealDish(s, meal, dishId)
    const invite = ['settings', 'space'].includes(screen)
      ? s.invites.find(
          (i) => i.token === parent.shareInvite && i.remaining > 0 && i.expiresAt > Date.now()
        )
      : undefined
    const query = invite
      ? { spaceId: s.id, invite: invite.token }
      : screen === 'detail' && dish
        ? {
            spaceId: s.id,
            dishId,
            ...(meal && params.origin !== 'library'
              ? { mealId: meal.id, origin: 'meal' }
              : { origin: 'library' }),
          }
        : meal && ['meal', 'cooking'].includes(screen)
          ? { spaceId: s.id, mealId }
          : {}
    return {
      title: invite
        ? `邀请你加入「${s.name}」`
        : dish
          ? dish.name + ' · ' + APP_NAME
          : meal
            ? '一起来挑「' + meal.name + '」的菜'
            : APP_TAGLINE,
      path:
        '/pages/index/index?' +
        Object.entries(query)
          .map(([k, v]) => k + '=' + encodeURIComponent(v))
          .join('&'),
    }
  })
  const value = {
    ...parent,
    setMealTarget: (id: string) => {
      parent.setMealTarget(id)
      if (params.mealId && id !== params.mealId && ['meal', 'detail'].includes(screen))
        void Taro.redirectTo({
          url: routeUrl(screen, screen === 'detail' ? dishId : id, {
            mealId: id,
            origin: params.origin || 'meal',
          }),
        })
    },
    screen,
    mealId,
    dishId,
    go: (next: Screen, id?: string, extra: Record<string, string> = {}) =>
      parent.go(next, id, {
        ...(mealId && (!id || next === 'detail' || next === 'edit') ? { mealId } : {}),
        ...extra,
      }),
  }
  return (
    <Planner.Provider value={value}>
      <MealSelectionProvider>
        <View className="app-shell native-page">
          {boot.error && (
            <View className="sync-banner row between">
              <Text>网络暂时不可用，已保留上次内容</Text>
              <Link onClick={() => void parent.reload()}>重试</Link>
            </View>
          )}
          {accessError ? (
            <Empty
              title="暂时无法打开分享内容"
              description={accessError}
              action={{ label: '返回今天', onClick: () => parent.goTab('home') }}
            />
          ) : !params.spaceId || params.spaceId === s.id ? (
            children
          ) : (
            <Text className="muted page-content">正在打开分享的餐桌…</Text>
          )}
          {invitation && (
            <FormSheet
              title="加入餐桌"
              description={`确认昵称后加入「${invitation.name}」。`}
              fields={[{ key: 'name', label: '我的昵称', required: true, maxLength: 16 }]}
              submit="加入并继续"
              onClose={() => {
                setInvitation(null)
                parent.goTab('home')
              }}
              onSubmit={async (v) => {
                await parent.client.join(invitation.spaceId, invitation.token, v.name)
                parent.refresh()
                setInvitation(null)
                void notify('已加入餐桌')
              }}
            />
          )}
          <MealBasket />
        </View>
      </MealSelectionProvider>
    </Planner.Provider>
  )
}
