import { Text } from './ui'
import { useEffect, useRef, useState } from 'react'
import { Button, Image, View } from '@tarojs/components'
import pot from '../assets/motion/pot.png'
import scan from '../assets/motion/scan.png'
import basket from '../assets/motion/basket.png'
import mix from '../assets/motion/mix.png'
import table from '../assets/motion/table.png'
import success from '../assets/motion/success.png'
import potLid from '../assets/motion/pot-lid.png'
import tablePlate from '../assets/motion/table-plate.png'
import tableFork from '../assets/motion/table-fork.png'
import tableSpoon from '../assets/motion/table-spoon.png'
import successRing from '../assets/motion/success-ring.png'
import successCheck from '../assets/motion/success-check.png'

const artwork = { pot, scan, basket, mix, table, success }
export type MotionKind = keyof typeof artwork

/** SVG 绘制稿转换为小程序可加载的素材，动作由独立图层完成。 */
export function FoodMotion({ kind, label = '' }: { kind: MotionKind; label?: string }) {
  return (
    <View className={'food-motion food-motion-' + kind} aria-label={label || '正在准备'}>
      <View className="motion-stage">
        <Image className="motion-art" src={artwork[kind]} mode="aspectFit" />
        {kind === 'pot' && (
          <Image className="motion-layer motion-pot-lid" src={potLid} mode="aspectFit" />
        )}
        {kind === 'pot' && (
          <View className="motion-steam">
            <View />
            <View />
            <View />
          </View>
        )}
        {kind === 'scan' && <View className="motion-scanline" />}
        {kind === 'basket' && (
          <View className="motion-floating-food">
            <View />
            <View />
            <View />
          </View>
        )}
        {kind === 'mix' && <View className="motion-stir-dot" />}
        {kind === 'table' && (
          <>
            <Image className="motion-layer motion-table-plate" src={tablePlate} mode="aspectFit" />
            <Image className="motion-layer motion-table-fork" src={tableFork} mode="aspectFit" />
            <Image className="motion-layer motion-table-spoon" src={tableSpoon} mode="aspectFit" />
            <View className="motion-table-spark">
              <View />
              <View />
            </View>
          </>
        )}
        {kind === 'success' && (
          <>
            <Image
              className="motion-layer motion-success-ring"
              src={successRing}
              mode="aspectFit"
            />
            <Image
              className="motion-layer motion-success-check"
              src={successCheck}
              mode="aspectFit"
            />
            <View className="motion-success-spark">
              <View />
              <View />
              <View />
            </View>
          </>
        )}
      </View>
      {label && <Text className="motion-label">{label}</Text>}
      {kind !== 'success' && (
        <View className="motion-dots">
          <View />
          <View />
          <View />
        </View>
      )}
    </View>
  )
}

export function FoodFriends() {
  const [greeting, setGreeting] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <View className="food-friends">
      <Text className="friend-message">
        {greeting ? '嘿，今天也要好好吃饭呀' : '小桃和小豌豆，等你开饭'}
      </Text>
      <Button
        className={'peach-friend ' + (greeting ? 'waving' : '')}
        aria-label="和小桃打招呼"
        onClick={() => {
          setGreeting(true)
          clearTimeout(timer.current)
          timer.current = setTimeout(() => setGreeting(false), 2200)
        }}
      >
        <View className="peach-leaf leaf-a" />
        <View className="peach-leaf leaf-b" />
        <View className="peach-body">
          <View className="peach-eyes" />
          <View className="peach-mouth" />
          <View className="peach-blush left" />
          <View className="peach-blush right" />
        </View>
        <View className="peach-feet" />
      </Button>
      <View className="pea-friend">
        <View className="pea-leaf" />
        <View className="pea-eyes" />
        <View className="pea-mouth" />
      </View>
      <View className="friend-spark spark-a" />
      <View className="friend-spark spark-b" />
      <View className="friend-spark spark-c" />
    </View>
  )
}
