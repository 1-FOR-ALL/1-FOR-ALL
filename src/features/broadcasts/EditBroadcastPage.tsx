import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { BroadcastFormFields } from './BroadcastFormFields'
import { useBroadcastTabs } from './broadcastTabsContext'
import { useBroadcasts } from './broadcastsContext'
import { toLocalInputValue } from './format'
import { PageHeader } from './PageHeader'
import { getBroadcastStatus } from './status'
import type { TabId } from './tabs'
import type { Broadcast } from './types'
import { useBroadcastForm } from './useBroadcastForm'
import type { BroadcastFormValues } from './validation'

function toFormValues(broadcast: Broadcast): BroadcastFormValues {
  return {
    message: broadcast.message,
    button_text: broadcast.button_text ?? '',
    link_url: broadcast.link_url ?? '',
    start_mode: 'scheduled',
    start_at: toLocalInputValue(new Date(broadcast.start_at)),
    end_at: toLocalInputValue(new Date(broadcast.end_at)),
  }
}

function EditForm({ broadcast, tabId, onUnavailable }: { broadcast: Broadcast; tabId: TabId; onUnavailable: () => void }) {
  const { now, updateBroadcast } = useBroadcasts()
  const { getDraft, saveDraft, requestClose, closeTab } = useBroadcastTabs()
  const [initial] = useState(() => toFormValues(broadcast))
  const isLive = getBroadcastStatus(broadcast, now) === 'live'
  const form = useBroadcastForm({
    initial,
    draft: getDraft(tabId),
    onChange: (values, dirty) => saveDraft(tabId, values, dirty),
  })
  const [saved, setSaved] = useState(false)

  const submit = () => {
    if (!form.validate({ now: new Date(), mode: 'edit', original: broadcast, originalIsLive: isLive })) return
    // Provider 在寫入當下用最新資料再檢查一次：畫面最多 30 秒才更新，這段時間廣播可能已開始播放或已下線
    const result = updateBroadcast(broadcast.id, form.values)
    if (result.ok) setSaved(true)
    else if (result.reason === 'invalid') form.showErrors(result.errors)
    else onUnavailable()
  }

  return (
    <section className="flex flex-col gap-6 px-8 py-8">
      <PageHeader title="編輯廣播" />
      <BroadcastFormFields
        values={form.values}
        errors={form.errors}
        setField={form.setField}
        now={now}
        lockedStart={isLive ? broadcast.start_at : undefined}
      />
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={() => requestClose(tabId)}>
          取消
        </Button>
        <Button onClick={submit}>儲存變更</Button>
      </div>
      {saved && (
        <Dialog title="✓ 廣播已更新" onClose={() => closeTab(tabId)} actions={<Button onClick={() => closeTab(tabId)}>確定</Button>}>
          <p className="text-[15px] leading-6">全站廣播列已換成新內容</p>
        </Dialog>
      )}
    </section>
  )
}

/** 編輯廣播（畫板 3、3-1、3-2）；廣播不存在或已下線時關閉頁籤回到廣播管理 */
export function EditBroadcastPage() {
  const { id = '' } = useParams()
  const { getBroadcast, now } = useBroadcasts()
  const { closeTab } = useBroadcastTabs()
  const tabId: TabId = `edit:${id}`
  const broadcast = getBroadcast(id)
  const editable = broadcast && getBroadcastStatus(broadcast, now) !== 'ended'
  /** 按儲存時廣播已下線：先說明變更沒有儲存，按確定才關閉頁籤 */
  const [unavailableId, setUnavailableId] = useState<string | null>(null)
  const unavailable = unavailableId === id

  useEffect(() => {
    if (!editable && !unavailable) closeTab(tabId)
  }, [editable, unavailable, closeTab, tabId])

  if (unavailable) {
    return (
      <Dialog title="這則廣播已經下線" onClose={() => closeTab(tabId)} actions={<Button onClick={() => closeTab(tabId)}>確定</Button>}>
        <p className="text-[15px] leading-6">已下線的廣播不能再修改，這次的變更沒有儲存。需要再播一次的話，可以到歷史廣播重新發布。</p>
      </Dialog>
    )
  }
  if (!broadcast || !editable) return null
  // 以 id 為 key：在兩個編輯頁籤之間切換時重新帶入各自的內容
  return <EditForm key={id} broadcast={broadcast} tabId={tabId} onUnavailable={() => setUnavailableId(id)} />
}
