import { useState, useEffect, useRef } from 'react'
import { View, Text, Button, Canvas, Switch } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { Primary, Empty, Tag, notify } from '../components/ui'
import { Icon } from '../components/Icon'
import { conflict, mealPeople } from '../domain'
import type { Draw } from '../domain'
import { recommend } from '../domain/recommend'
import { newId } from '../services/ids'
import { mealSlot } from '../services/format'
import { addDishToMeal, collectingMealFor } from '../services/actions'
import { useMotion } from '../services/motion'

function hash(value: string) {
  let h = 2166136261
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function WheelPage() {
  const p = usePlanner(),
    s = useSpace(),
    [source, setSource] = useState('我的想吃'),
    [weighted, setWeighted] = useState(false),
    [reduceMotion, setReduceMotion] = useState(false),
    [seed, setSeed] = useState(0),
    [rotation, setRotation] = useState(0),
    [spinning, setSpinning] = useState(false),
    [draw, setDraw] = useState<Draw | null>(null),
    lock = useRef(false),
    timer = useRef<ReturnType<typeof setTimeout>>()
  const { mode } = useMotion()
  const newMeal = useRouter().params.newMeal === 'yes'
  const effectiveReduceMotion = reduceMotion || mode === 'reduced'
  const duration = effectiveReduceMotion ? 250 : mode === 'gentle' ? 2200 : 1450
  const targetMeal = newMeal ? undefined : collectingMealFor(s, p.session.actorId, p.mealId),
    scoped = s.members.filter((m) => !targetMeal || targetMeal.diners.includes(m.id)),
    people = scoped.length ? scoped : s.members
  const rec = people.length
    ? recommend(s, {
        diners: people.map((m) => m.id),
        servings: people.length,
        maxMinutes: 120,
        inventoryOnly: false,
        light: true,
        excludeRecent: false,
        now: Date.now(),
      })
    : []
  const pool = s.dishes.filter(
      (d) =>
        !d.archived &&
        !conflict(d, targetMeal ? mealPeople(s, targetMeal) : people, s.dietOptions) &&
        (source === '全部菜品' ||
          (source === '我的想吃'
            ? (s.wishes[p.session.actorId] || []).includes(d.id)
            : rec.some((r) => r.dish.id === d.id)))
    ),
    candidates = [...pool]
      .sort((a, b) => hash(a.id + ':' + seed) - hash(b.id + ':' + seed))
      .slice(0, 20)
  const size = Math.min(300, (Taro.getWindowInfo().windowWidth || 390) - 80),
    center = size / 2,
    radius = center - 10
  const weights = candidates.map((d) =>
      weighted ? 1 + Object.values(s.wishes).filter((ids) => ids.includes(d.id)).length : 1
    ),
    total = weights.reduce((a, b) => a + b, 0)
  useEffect(() => {
    Taro.nextTick(() => {
      if (!candidates.length) return
      const ctx = Taro.createCanvasContext('food-wheel'),
        colors = ['#D7E4CB', '#F4DFC4', '#ECEDDA', '#B7CBA9', '#E4D0BD']
      let start = -Math.PI / 2
      candidates.forEach((d, i) => {
        const end = start + (2 * Math.PI * weights[i]) / total
        ctx.beginPath()
        ctx.moveTo(center, center)
        ctx.arc(center, center, radius, start, end, false)
        ctx.closePath()
        ctx.setFillStyle(colors[i % colors.length])
        ctx.fill()
        ctx.setStrokeStyle('#F8F7F1')
        ctx.setLineWidth(2)
        ctx.stroke()
        ctx.save()
        ctx.translate(center, center)
        ctx.rotate((start + end) / 2)
        ctx.setFillStyle('#526A44')
        ctx.setFontSize(13)
        ctx.setTextAlign('center')
        const line1 = d.name.slice(0, 5),
          line2 = d.name.length > 5 ? d.name.slice(5, 10) + (d.name.length > 10 ? '…' : '') : ''
        ctx.fillText(line1, size * 0.31, line2 ? -3 : 5)
        if (line2) ctx.fillText(line2, size * 0.31, 13)
        ctx.restore()
        start = end
      })
      ctx.draw()
    })
  }, [candidates.map((d) => d.id).join(','), weights.join(',')])
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    []
  )
  async function spin() {
    if (lock.current || !candidates.length) return
    lock.current = true
    setSpinning(true)
    setDraw(null)
    try {
      const result = (await p.run('draw.create', {
        requestId: newId(),
        candidateIds: candidates.map((d) => d.id),
        weighted,
        mealId: targetMeal?.id,
        diners: people.map((m) => m.id),
      })) as Draw
      const i = result.candidateIds.indexOf(result.dishId),
        sum = result.weights.reduce((a, b) => a + b, 0),
        before = result.weights.slice(0, i).reduce((a, b) => a + b, 0),
        desired = (360 - ((before + result.weights[i] / 2) / sum) * 360) % 360
      setRotation((old) => old + 1080 + ((desired - (old % 360) + 360) % 360))
      timer.current = setTimeout(() => {
        setDraw(result)
        setSpinning(false)
        lock.current = false
        try {
          void Promise.resolve(Taro.vibrateShort({ type: 'light' })).catch(() => {})
        } catch {
          /* 部分设备不支持震动 */
        }
      }, duration)
    } catch {
      setSpinning(false)
      lock.current = false
    }
  }
  return (
    <View className="page-content">
      <Text className="page-title">{(targetMeal?.name || mealSlot()) + '吃什么，由它决定'}</Text>
      <Text className="muted">一点点随机，给选择多一点轻松</Text>
      <View className="segment-row">
        {['我的想吃', '推荐菜', '全部菜品'].map((v) => (
          <Button
            key={v}
            disabled={spinning}
            className={'segment ' + (source === v ? 'selected' : '')}
            onClick={() => {
              setSource(v)
              setDraw(null)
              setRotation(0)
            }}
          >
            {v}
          </Button>
        ))}
      </View>
      {candidates.length ? (
        <View>
          <View className="option">
            <Text>按想吃人数加权</Text>
            <Switch
              disabled={spinning}
              checked={weighted}
              color="#365b43"
              onChange={(e) => {
                setWeighted(e.detail.value)
                setDraw(null)
                setRotation(0)
              }}
            />
          </View>
          <View className="option">
            <Text>减少转动动画</Text>
            <Switch
              disabled={spinning || mode === 'reduced'}
              checked={effectiveReduceMotion}
              color="#b05b40"
              onChange={(e) => setReduceMotion(e.detail.value)}
            />
          </View>
          <View className="row between">
            <Text className="small-muted">
              从 {pool.length} 道中抽 {candidates.length} 道
            </Text>
            {pool.length > candidates.length && (
              <Button
                className="link-button"
                disabled={spinning}
                onClick={() => {
                  setSeed((value) => value + 1)
                  setDraw(null)
                  setRotation(0)
                }}
              >
                <Icon name="refresh-cw" className="inline-icon" />
                换一批候选
              </Button>
            )}
          </View>
          <View className="wheel-shell" style={{ width: size + 12, height: size + 12 }}>
            <View
              className="wheel-disc"
              style={{
                width: size,
                height: size,
                transform: `rotate(${rotation}deg)`,
                transition: spinning
                  ? effectiveReduceMotion
                    ? 'transform .2s ease-out'
                    : `transform ${duration - 50}ms cubic-bezier(.12,.72,.12,1)`
                  : 'none',
              }}
            >
              <Canvas
                canvasId="food-wheel"
                id="food-wheel"
                className="wheel-canvas"
                style={{ width: size, height: size }}
              />
            </View>
            <View className="wheel-pointer" />
            <Button disabled={spinning} className="wheel-center" onClick={spin}>
              {spinning ? '好运中' : '转一转'}
            </Button>
          </View>
          <View className="card">
            <Tag>{draw ? '好运选中了' : '从' + source + '中抽一道'}</Tag>
            <Text className="section-title spaced-small">
              {draw ? s.dishes.find((d) => d.id === draw.dishId)?.name : '把纠结，交给一点好运气'}
            </Text>
            <Text className="muted">抽选不会自动加入当餐，也不会记录为吃过。</Text>
          </View>
          <Primary
            disabled={spinning}
            onClick={
              draw
                ? async () => {
                    try {
                      const added = await addDishToMeal(p, s, draw.dishId, newMeal)
                      if (!added) return
                      void notify(added.created ? '已发起一餐' : '已加入这餐')
                    } catch (e) {
                      void notify((e as Error).message)
                    }
                  }
                : spin
            }
          >
            <Icon name={draw ? 'plus-white' : 'sparkles-white'} className="button-icon" />
            {spinning
              ? '转盘选择中…'
              : draw
                ? targetMeal
                  ? '加入这餐菜单'
                  : '发起一餐并加入'
                : '开始抽一道菜'}
          </Primary>
          {draw && (
            <Button className="link-button center" onClick={spin}>
              <Icon name="rotate-ccw" className="inline-icon" />
              再转一次，换个灵感
            </Button>
          )}
        </View>
      ) : (
        <Empty
          icon="wheel"
          title="还没有符合条件的候选菜"
          description="先去菜单点亮几颗爱心；当餐禁忌会优先过滤。"
          action={{ label: '去共享菜单', onClick: () => p.goTab('menu') }}
        />
      )}
    </View>
  )
}
