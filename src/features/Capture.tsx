import { View, Text, Textarea, Image } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { useScopedState } from '../services/useScopedState'
import { useAssistant } from '../services/useAssistant'
import { usePageTitle } from '../services/pageTitle'
import { photoUrl, pickPhoto } from '../services/photos'
import { newId } from '../services/ids'
import { Primary, Link, notify } from '../components/ui'
import { Icon } from '../components/Icon'
import { StockDraftEditor } from '../components/StockDraftEditor'
export function CapturePage() {
  const p = usePlanner(),
    s = useSpace()
  const mode = useRouter().params.kind === 'stock' ? 'stock' : 'recipe'
  usePageTitle(mode === 'stock' ? '整理食材' : '添加菜谱')
  const [manual, setManual] = useScopedState('capture-manual:' + mode, false)
  const [text, setText] = useScopedState('capture-description:' + mode, '')
  const [photo, setPhoto] = useScopedState('capture-photo:' + mode, '')
  const [nonce, setNonce] = useScopedState('capture-inbound-id:' + mode, newId)
  const a = useAssistant({ kind: mode === 'stock' ? 'stock.parse' : 'recipe.draft', text, photo })
  const output = a.task?.status === 'done' && !a.stale ? a.task.output : undefined
  function finishStock() {
    setText('')
    setPhoto('')
    setManual(false)
    a.clear()
    setNonce(newId())
    p.goTab('inventory')
  }
  return (
    <View className="page-content">
      <Text className="page-title">{mode === 'stock' ? '整理家里的食材' : '记下一道喜欢的菜'}</Text>
      {!manual && (
        <>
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
          {s.limits?.assistant && s.limits.assistant.limit > 0 && (
            <Text className="field-help">
              今天还可让 AI 整理 {Math.max(0, s.limits.assistant.limit - s.limits.assistant.used)}{' '}
              次
            </Text>
          )}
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
                    finishStock()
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
              {!!output.checks.length && (
                <Text className="field-help">{output.checks.join('；')}</Text>
              )}
            </View>
          )}
        </>
      )}
      {mode === 'recipe' ? (
        !output && (
          <Link
            onClick={() => {
              p.setDraft(null)
              p.go('edit')
            }}
          >
            <Icon name="pencil" />
            手动写菜谱
          </Link>
        )
      ) : manual ? (
        <View>
          <Text className="section-title spaced">手动添加</Text>
          <StockDraftEditor
            scope="manual"
            initial={[{ name: '', unit: 'g' }]}
            onSubmit={async (items) => {
              await p.run('stock.addMany', { items, requestId: nonce }, '食材已入库')
              finishStock()
            }}
          />
          <Link onClick={() => setManual(false)}>改用照片或文字整理</Link>
        </View>
      ) : (
        !output && (
          <Link onClick={() => setManual(true)}>
            <Icon name="pencil" />
            手动添加食材
          </Link>
        )
      )}
    </View>
  )
}
