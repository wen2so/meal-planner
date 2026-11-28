import { PropsWithChildren, useEffect, useState } from 'react'
import { View } from '@tarojs/components'
import { Banner, Button, EmptyState, FormSheet, Heading, notify, Text } from './ui'

import Taro, { useRouter, useShareAppMessage, usePullDownRefresh } from '@tarojs/taro'
import { Planner, usePlanner } from '../services/context'
import type { Screen } from '../services/context'

import { usePlannerBoot } from '../services/provider'

import { routeUrl } from '../services/navigation'
import { APP_NAME, APP_TAGLINE } from '../brand'
import { MealSelectionProvider, MealBasket } from './MealBasket'
import { mealDish } from '../domain'
import { FoodMotion } from './FoodMotion'
import { useMotion } from '../services/motion'

export function PageFrame(props: PropsWithChildren<{ screen: Screen }>) {
  const boot = usePlannerBoot()
  const { mode } = useMotion()
  const params = useRouter().params
  if (!boot.ready)
    return (
      <View className={'page-content startup motion-' + mode}>
        <Heading level={1}>美味予你</Heading>
        {!boot.error && <FoodMotion kind="table" label="正在准备你的小餐桌" />}
        <Text tone="secondary">{boot.error || '正在打开你的餐桌…'}</Text>
        {boot.error && (
          <Button variant="primary" onClick={() => void boot.reload()}>
            重新打开
          </Button>
        )}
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
  const { mode } = useMotion()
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
    const valid = (i: { remaining: number; expiresAt: number }) =>
      i.remaining > 0 && i.expiresAt > Date.now()
    const invite =
      screen === 'settings'
        ? s.invites.find((i) => i.token === parent.shareInvite && valid(i))
        : undefined
    const sharingMeal =
      !!meal &&
      (['meal', 'cooking', 'menu'].includes(screen) ||
        (screen === 'settings' && params.form === 'invite' && params.mealId && invite))
    const query: Record<string, string> = {}
    if (invite) {
      query.spaceId = s.id
      query.invite = invite.token
    }
    if (screen === 'detail' && dish) {
      query.spaceId = s.id
      query.dishId = dishId
      if (meal && params.origin !== 'library') {
        query.mealId = meal.id
        query.origin = 'meal'
      } else query.origin = 'library'
    } else if (meal && sharingMeal) {
      query.spaceId = s.id
      query.mealId = meal.id
    }
    return {
      title:
        screen === 'detail' && dish
          ? dish.name + ' · ' + APP_NAME
          : meal && sharingMeal
            ? '一起来挑「' + meal.name + '」的菜'
            : invite
              ? `邀请你加入「${s.name}」`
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
        <View className={'app-shell native-page screen-' + screen + ' motion-' + mode}>
          {boot.error && (
            <View className="page-content">
              <Banner
                status="warning"
                title="网络暂时不可用，已保留上次内容"
                endContent={
                  <Button variant="ghost" size="sm" onClick={() => void parent.reload()}>
                    重试
                  </Button>
                }
              />
            </View>
          )}
          {accessError ? (
            <EmptyState
              title={/尚未加入/.test(accessError) ? '需要先加入这张餐桌' : '暂时无法打开分享内容'}
              description={
                /尚未加入/.test(accessError)
                  ? '让家人发一条带邀请的分享给你；加入后就能一起选菜、看菜单。'
                  : accessError
              }
              actions={
                <Button variant="primary" onClick={() => parent.goTab('home')}>
                  返回今天
                </Button>
              }
            />
          ) : !params.spaceId || params.spaceId === s.id ? (
            children
          ) : (
            <Text type="body" tone="secondary" className="page-content">
              正在打开分享的餐桌…
            </Text>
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
