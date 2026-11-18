import { View, Text, Textarea, Image } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { usePlanner, useSpace } from '../services/context'
import { useScopedState, scopedObject } from '../services/useScopedState'
import { draftKey } from '../services/draft-data'
import { useAssistant } from '../services/useAssistant'
import { usePageTitle } from '../services/pageTitle'
import { photoUrl, pickPhoto } from '../services/photos'
import { newId } from '../services/ids'
import { Primary, Link, ErrorBanner, notify } from '../components/ui'
import { Icon } from '../components/Icon'
import { StockDraftEditor } from '../components/StockDraftEditor'
import { FoodMotion } from '../components/FoodMotion'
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
  // 家人改动会让上下文过期，但已完成的初稿不必消失：食材/菜谱入库不走方案校验，可以继续核对。
  const shownTask = a.task?.status === 'done' ? a.task : a.previous
  const output = shownTask?.status === 'done' ? shownTask.output : undefined
  const assistantLeft =
    s.limits?.assistant && s.limits.assistant.limit > 0
      ? Math.max(0, s.limits.assistant.limit - s.limits.assistant.used)
      : null
  function rowsKey(taskId: string) {
    return draftKey(p.session.actorId, s.id, scopedObject(p), 'stock-rows:' + taskId)
  }
  /** 重新识别会生成新任务 ID；把上一份逐项核对的数量迁过去，避免重填。 */
  async function rerun() {
    const oldId = shownTask?.id
    const next = await a.refresh()
    if (oldId && next?.id && next.id !== oldId) {
      const from = rowsKey(oldId),
        to = rowsKey(next.id)
      try {
        const saved = Taro.getStorageSync(from)
        if (saved) Taro.setStorageSync(to, saved)
        Taro.removeStorageSync(from)
      } catch {
        /* 本机空间不足时仍保留旧草稿，不打断核对 */
      }
    }
  }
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
              ? '拍下食材或包装，或者写下买了什么，再一起核对。'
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
          {assistantLeft !== null && (
            <Text className="field-help">
              {assistantLeft > 0
                ? `今天还能让 AI 整理 ${assistantLeft} 次`
                : '今天的整理次数用完了，可以手动填写'}
            </Text>
          )}
          <Primary
            disabled={
              !!a.loading || assistantLeft === 0 || (!text.trim() && !photo) || text.length > 4000
            }
            onClick={() => void (output ? rerun() : a.start({ retry: true }))}
          >
            {a.loading
              ? `正在整理…${a.elapsed ? ` ${a.elapsed} 秒` : ''}`
              : output
                ? '按最新情况重新整理'
                : '让 AI 整理初稿'}
          </Primary>
          {a.loading && (
            <View className="loading-illustration">
              <FoodMotion
                kind={mode === 'stock' ? 'basket' : 'scan'}
                label={mode === 'stock' ? '正在整理食材清单' : '正在整理这份菜谱'}
              />
              <Link onClick={a.cancel}>先不整理了</Link>
            </View>
          )}
          {text.length > 4000 && (
            <Text className="field-error">超过 4000 字了，精简一下；原输入已保留。</Text>
          )}
          <ErrorBanner message={a.error} actionLabel="重试" onAction={() => void a.refresh()} />
          {a.notice && <Text className="field-help">{a.notice}</Text>}
          {output && (
            <View className="capture-result">
              <Text className="section-title">{output.summary}</Text>
              <Text className="small-muted">初稿已经整理好，可以继续编辑。</Text>
              {a.stale && (
                <View className="stale-notice">
                  <Text className="stale-notice-text">
                    家人刚更新了餐桌信息，这份初稿是按之前的内容整理的。已填的数量会保留，可以继续核对，也可以重新整理；想按新结果重填，先「丢弃这份初稿」再整理。
                  </Text>
                  <Link onClick={() => a.clear()}>丢弃这份初稿</Link>
                </View>
              )}
              {mode === 'stock' && output.items && (
                <StockDraftEditor
                  key={shownTask!.id}
                  scope={shownTask!.id}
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
                    编辑这份菜谱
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
        <Link
          onClick={() => {
            p.setDraft(null)
            a.clear()
            p.go('edit')
          }}
        >
          <Icon name="pencil" />
          手动写菜谱
        </Link>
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
        <Link onClick={() => setManual(true)}>
          <Icon name="pencil" />
          手动添加食材
        </Link>
      )}
    </View>
  )
}
