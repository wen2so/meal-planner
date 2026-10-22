import { useState } from 'react'
import { useScopedState } from '../services/useScopedState'

import { View, Text, Image, Button } from '@tarojs/components'
import { usePlanner, useSpace } from '../services/context'
import type { RecognitionDraft } from '../services/context'
import { Primary, Link, Tag, FormSheet, Empty, notify } from '../components/ui'
import { Icon } from '../components/Icon'
import { DishForm } from './Dishes'
import { photoUrl, pickPhoto } from '../services/photos'
import { newId } from '../services/ids'
import { sampleDishes } from '../domain/fixtures'
import { STORAGE_PLACES, UNITS } from '../services/constants'

export function CapturePage() {
  const p = usePlanner(),
    s = useSpace(),
    [kind, setKind] = useScopedState<RecognitionDraft['kind']>('capture-kind', '成品照片'),
    [photo, setPhoto] = useScopedState('capture-photo', ''),
    [manual, setManual] = useState(false),
    [recognizing, setRecognizing] = useState(false),
    [requestId, setRequestId] = useScopedState('capture-request', newId)
  const recognizeLeft = s.limits?.recognize
    ? Math.max(0, s.limits.recognize.limit - s.limits.recognize.used)
    : null
  function useSample() {
    p.setDraft({
      kind,
      photo: 'salad',
      source: 'sample',
      dish: { ...sampleDishes()[0], name: '香煎三文鱼拼盘（少油版）', verified: false },
    })
    p.go('recognition')
  }
  return (
    <View className="page-content">
      <Text className="page-title">留住这一口喜欢</Text>
      <Text className="muted">拍一张，慢慢收集我们家的拿手菜</Text>
      <View className="segment-row">
        {(['成品照片', '菜谱截图', '食材照片'] as const).map((k) => (
          <Button
            key={k}
            className={'segment ' + (kind === k ? 'selected' : '')}
            onClick={() => {
              if (k !== kind) {
                setKind(k)
                setRequestId(newId())
              }
            }}
          >
            {k}
          </Button>
        ))}
      </View>
      <Text className="small-muted">
        {kind === '食材照片'
          ? '食材照用于入库，余量和保质期仍需要你填写。'
          : '成品照和菜谱截图用于整理菜谱，食材与过敏原仍需要人工核对。'}
      </Text>
      <View
        className="camera-frame"
        onClick={async () => {
          try {
            setPhoto(await pickPhoto())
            setRequestId(newId())
          } catch (e) {
            void notify((e as Error).message || '未选择图片')
          }
        }}
      >
        <Image src={photoUrl(photo || 'salad')} mode="aspectFill" className="camera-image" />
        <View className="camera-brackets" />
        <View className="camera-caption">
          {!photo && (
            <View className="camera-badge">
              <Tag>示例</Tag>
            </View>
          )}
          <Icon name="scan-line-white" className="camera-icon" />
          <Text>{photo ? '已选择你的照片，点击可更换' : '还没有选择照片'}</Text>
          <Text className="camera-tap">点击这里拍照或从相册选择</Text>
        </View>
      </View>
      <View className="card">
        <Text className="section-title">识别后，你可以逐项确认</Text>
        <View className="muted icon-text">
          <Icon name="check" className="inline-icon" />
          <Text>
            {kind === '食材照片' ? '食材名称、数量和日期由你核对' : '菜名、食材、份数都可以修改'}
          </Text>
        </View>
        <View className="muted icon-text">
          <Icon name="check" className="inline-icon" />
          <Text>图片无法证明完整配方与过敏原</Text>
        </View>
      </View>
      <Text className="local-note">
        照片仅用于本次识别，确认后才加入菜谱或库存；示例只用于体验。
      </Text>
      {photo && (
        <Primary
          disabled={recognizing || recognizeLeft === 0}
          onClick={async () => {
            setRecognizing(true)
            try {
              p.setDraft(await p.client.recognize(kind, photo, requestId))
              p.go('recognition')
            } catch (e) {
              void notify((e as Error).message)
            } finally {
              setRecognizing(false)
            }
          }}
        >
          <Icon name="sparkles-white" className="button-icon" />
          {recognizing ? '正在识别，请稍候…' : '识别这张照片'}
        </Primary>
      )}
      {recognizeLeft !== null && (
        <Text className="field-help">
          今天还可识别 {recognizeLeft} 次{recognizeLeft === 0 ? '，可以手动录入菜品' : ''}
        </Text>
      )}
      <Primary onClick={useSample} className={photo ? 'secondary' : ''}>
        体验示例识别结果
      </Primary>
      <Link onClick={() => setManual(true)}>
        <Icon name="pencil" className="inline-icon" />
        也可以手动录入菜品
      </Link>
      {manual && <DishForm onClose={() => setManual(false)} onSaved={() => p.go('menu')} />}
    </View>
  )
}
export function RecognitionPage() {
  const p = usePlanner(),
    [editing, setEditing] = useState(false),
    [stockForm, setStockForm] = useState(false),
    [stockRequestId] = useState(newId),
    d = p.draft
  if (!d)
    return (
      <Empty
        icon="camera"
        title="先选择一张照片"
        action={{ label: '返回拍照录菜', onClick: () => p.go('capture') }}
      />
    )
  const stock = d.dish.ingredients?.[0]
  return (
    <View className="page-content">
      <View className="row recognition-heading">
        <Image className="recognition-thumb" src={photoUrl(d.photo)} mode="aspectFill" />
        <View>
          <Tag>{d.source === 'sample' ? '示例识别初稿' : '自动识别初稿'}</Tag>
          <Text className="item-title block spaced-small">来核对一下，再保存</Text>
          <Text className="muted">确认之前，不会写入正式数据</Text>
        </View>
      </View>
      <View className="card warm-card">
        <Text className="item-title">图片无法确认完整信息</Text>
        <Text className="muted">
          初稿中的食材、用量与调味需要人工核实；食材照片无法可靠判断重量和保质期。
        </Text>
      </View>
      {d.kind === '食材照片' ? (
        <View className="card">
          <Text className="section-title">食材录入</Text>
          <Text className="muted">填写真实食材名称、剩余量和日期，再确认入库。</Text>
          {stock && (
            <Text className="warning-text">
              初稿：{stock.name} {stock.qty ? stock.qty + ' ' + stock.unit : '数量待确认'}
            </Text>
          )}
        </View>
      ) : (
        <View className="card">
          <Text className="muted">菜品名称</Text>
          <Text className="section-title spaced-small">{d.dish.name || '待填写'}</Text>
          <Text className="muted">标准用量（待核对）</Text>
          {d.dish.ingredients?.map((i, n) => (
            <View key={n} className="ingredient-row">
              <Text>{i.name}</Text>
              <Text>
                {i.qty} {i.unit}
              </Text>
            </View>
          ))}
          <Text className="warning-text">含有与不含有的过敏原均需人工核对</Text>
        </View>
      )}
      <Primary onClick={() => (d.kind === '食材照片' ? setStockForm(true) : setEditing(true))}>
        <Icon name="check-white" className="button-icon" />
        {d.kind === '食材照片' ? '核对食材并入库' : '核对并保存到菜单'}
      </Primary>
      <Link onClick={() => p.go('capture')}>
        <Icon name="camera" className="inline-icon" />
        换一张照片
      </Link>
      {editing && (
        <DishForm
          initial={{ ...d.dish, photo: d.photo, verified: false }}
          onClose={() => setEditing(false)}
          onSaved={() => p.go('menu')}
        />
      )}{' '}
      {stockForm && (
        <FormSheet
          title="核对食材后入库"
          description="照片不能准确判断余量和保质期，请根据实际填写。"
          fields={[
            { key: 'name', label: '食材名称', value: stock?.name || '', required: true },
            {
              key: 'qty',
              label: '实际余量',
              value: stock?.qty ? String(stock.qty) : '',
              type: 'digit',
              required: true,
              validate: (v) => (Number(v) > 0 && Number(v) <= 100000 ? undefined : '余量需大于 0'),
            },
            {
              key: 'unit',
              label: '单位',
              value: stock?.unit || 'g',
              type: 'select',
              options: UNITS,
              required: true,
            },
            {
              key: 'place',
              label: '存放位置',
              value: '冷藏',
              type: 'select',
              options: STORAGE_PLACES,
              required: true,
            },
            { key: 'expiresOn', label: '保质日期（可空）', type: 'date' },
          ]}
          submit="确认入库"
          onClose={() => setStockForm(false)}
          onSubmit={async (v) => {
            await p.run(
              'stock.add',
              {
                ...v,
                qty: Number(v.qty),
                requestId: stockRequestId,
              },
              '已入库'
            )
            p.go('inventory')
          }}
        />
      )}
    </View>
  )
}
