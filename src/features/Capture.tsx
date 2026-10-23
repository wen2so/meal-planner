import { useState, useEffect } from 'react'
import { View, Text, Button, Textarea, Image } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'
import { usePlanner } from '../services/context'
import { useScopedState } from '../services/useScopedState'
import { useAssistant } from '../services/useAssistant'
import { photoUrl, pickPhoto } from '../services/photos'
import { newId } from '../services/ids'
import { Primary, Link, Empty, notify } from '../components/ui'
import { Icon } from '../components/Icon'
import { StockDraftEditor } from '../components/StockDraftEditor'
export function CapturePage() {
  const p = usePlanner()
  const [mode, setMode] = useScopedState(
    'capture-mode',
    useRouter().params.kind === 'stock' ? 'stock' : 'recipe'
  )
  const [text, setText] = useScopedState('capture-description:' + mode, '')
  const [photo, setPhoto] = useScopedState('capture-photo:' + mode, '')
  const [nonce, setNonce] = useScopedState('capture-inbound-id', newId)
  const a = useAssistant({ kind: mode === 'stock' ? 'stock.parse' : 'recipe.draft', text, photo })
  const routeKind = useRouter().params.kind
  useEffect(() => {
    if (routeKind) setMode(routeKind === 'stock' ? 'stock' : 'recipe')
  }, [routeKind])
  const output = a.task?.status === 'done' && !a.stale ? a.task.output : undefined
  return (
    <View className="page-content">
      <Text className="page-title">{mode === 'stock' ? '整理家里的食材' : '记下一道喜欢的菜'}</Text>
      <View className="segment-row">
        {[
          ['recipe', '菜谱'],
          ['stock', '食材'],
        ].map(([id, label]) => (
          <Button
            key={id}
            className={'segment ' + (mode === id ? 'selected' : '')}
            onClick={() => setMode(id)}
          >
            {label}
          </Button>
        ))}
      </View>
      <Text className="muted">
        {mode === 'stock'
          ? '拍食材、包装，或写下买了什么，整理后一起核对。'
          : '写菜名、粘贴做法，或上传菜谱截图和成品照片。'}
      </Text>
      <Textarea
        className="form-input capture-description"
        value={text}
        maxlength={-1}
        placeholder={
          mode === 'stock'
            ? '例如：买了鸡蛋6个、番茄500克，放冷藏…'
            : '例如：番茄炒蛋，或者粘贴一段菜谱…'
        }
        onInput={(e) => setText(e.detail.value)}
      />
      <View className="capture-photo-row">
        {photo && <Image className="photo-thumb" src={photoUrl(photo)} mode="aspectFill" />}
        <Link
          onClick={async () => {
            try {
              setPhoto(await pickPhoto())
            } catch (e) {
              void notify((e as Error).message)
            }
          }}
        >
          <Icon name="camera" />
          {photo ? '换一张照片' : '拍照或选图片'}
        </Link>
        {photo && <Link onClick={() => setPhoto('')}>移除</Link>}
      </View>
      <Primary
        disabled={!!a.loading || (!text.trim() && !photo) || text.length > 4000}
        onClick={() => void a.start({ retry: true })}
      >
        {a.loading ? '正在整理…' : '让 AI 整理初稿'}
      </Primary>
      {text.length > 4000 && (
        <Text className="field-error">请精简到 4000 字以内，原输入已保留。</Text>
      )}
      {a.error && <Text className="field-error">{a.error}</Text>}
      {output && (
        <View className="capture-result">
          <Text className="section-title">{output.summary}</Text>
          <Text className="small-muted">请核对后保存，当前仍是初稿。</Text>
          {mode === 'stock' && output.items && (
            <StockDraftEditor
              key={a.task!.id}
              scope={a.task!.id}
              initial={output.items}
              onSubmit={async (items) => {
                await p.run('stock.addMany', { items, requestId: nonce }, '食材已入库')
                setNonce(newId())
                p.goTab('inventory')
              }}
            />
          )}
          {mode === 'recipe' && output.recipe && (
            <View>
              <Text className="item-title">{output.recipe.name}</Text>
              <Text className="muted">
                {output.recipe.ingredients?.map((i) => i.name).join('、')}
              </Text>
              <Primary
                onClick={() => {
                  p.setDraft({
                    kind: '菜谱截图',
                    source: 'ai',
                    photo,
                    dish: { ...output.recipe, photo, verified: false },
                  })
                  p.go('edit')
                }}
              >
                核对并编辑菜谱
              </Primary>
            </View>
          )}
          {!!output.checks.length && <Text className="field-help">{output.checks.join('；')}</Text>}
        </View>
      )}
      {mode === 'recipe' ? (
        <Link
          onClick={() => {
            p.setDraft(null)
            p.go('edit')
          }}
        >
          <Icon name="pencil" />
          手动写菜谱
        </Link>
      ) : (
        <View>
          <Text className="section-title spaced">手动添加</Text>
          <StockDraftEditor
            scope="manual"
            initial={[{ name: '', unit: 'g' }]}
            onSubmit={async (items) => {
              await p.run('stock.addMany', { items, requestId: nonce }, '食材已入库')
              setNonce(newId())
              p.goTab('inventory')
            }}
          />
        </View>
      )}
    </View>
  )
}
export function RecognitionPage() {
  const p = usePlanner(),
    d = p.draft
  if (!d)
    return (
      <Empty
        title="还没有需要核对的初稿"
        action={{ label: '添加菜谱或食材', onClick: () => p.go('capture') }}
      />
    )
  return (
    <View className="page-content">
      <Text className="page-title">核对这份初稿</Text>
      <Text className="muted">{d.dish.name || '信息待填写'}</Text>
      <Primary onClick={() => p.go('edit')}>打开编辑页</Primary>
    </View>
  )
}
