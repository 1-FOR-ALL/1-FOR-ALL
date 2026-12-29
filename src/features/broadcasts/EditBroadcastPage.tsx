import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FieldError } from '../../components/ui/FieldError'
import { BroadcastFormFields } from './BroadcastFormFields'
import { useBroadcastTabs } from './broadcastTabsContext'
import { useBroadcasts } from './broadcastsContext'
import { toFormValues } from './formValues'
import { LoadStatus } from './LoadStatus'
import { PageHeader } from './PageHeader'
import { getBroadcastStatus } from './status'
import type { TabId } from './tabs'
import type { Broadcast } from './types'
import { useBroadcastForm } from './useBroadcastForm'

function EditForm({
  broadcast,
  tabId,
  onSaving,
  onUnavailable,
}: {
  broadcast: Broadcast
  tabId: TabId
  /** 寫入進行中：這段時間即使廣播變成已下線，也先不關閉頁籤，等結果出來再決定 */
  onSaving: (saving: boolean) => void
  onUnavailable: () => void
}) {
  const { now, trustLocalClock, updateBroadcast } = useBroadcasts()
  const { getDraft, getDraftBase, saveDraft, rebaseDraft, trackWrite, requestClose, closeTab } = useBroadcastTabs()
  // 跟著最新的廣播內容：其他分頁存過同一則時，表單沒改過的欄位會換成新的值
  const initial = useMemo(() => toFormValues(broadcast), [broadcast])
  const isLive = getBroadcastStatus(broadcast, now) === 'live'
  const form = useBroadcastForm({
    initial,
    draft: getDraft(tabId),
    draftBase: getDraftBase(tabId),
    onChange: (values, dirty, base) => saveDraft(tabId, values, dirty, base),
    onRebase: (values, dirty, base) => rebaseDraft(tabId, values, dirty, base),
  })
  const [saved, setSaved] = useState(false)
  /** 儲存成功，但表單裡改過的開始時間因為廣播已經開始播放而沒有套用 */
  const [startNotApplied, setStartNotApplied] = useState(false)
  /** 無法完成（連不上後端、沒有權限等）時顯示在表單的提示；表單內容保留，可以直接再按一次 */
  const [notice, setNotice] = useState<string | null>(null)

  /** 寫入進行中：避免連按兩次 */
  const busy = useRef(false)
  /** 排隊中的寫入；放棄變更或關閉頁籤（離開這個表單）時取消，放棄的內容才不會在之後被寫入 */
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])

  const submit = async () => {
    if (busy.current) return
    busy.current = true
    setNotice(null)
    onSaving(true)
    // 欄位檢查交給 Provider 在寫入當下做：畫面最多 30 秒才更新，這段時間廣播可能已開始播放或已下線，
    // 要用最新狀態決定開始時間是否鎖定；其他分頁存過同一則時，也只套用這份表單實際改過的欄位
    const controller = new AbortController()
    pending.current = controller
    // 登記到頁籤：確認「放棄變更」或關閉頁籤的當下就取消，不必等表單卸載
    trackWrite(tabId, controller)
    const result = await updateBroadcast(broadcast.id, form.values, form.base, controller.signal).finally(() => {
      busy.current = false
    })
    if (result.ok) {
      setStartNotApplied(result.startNotApplied === true)
      setSaved(true)
    } else if (result.reason === 'cancelled') {
      // 已離開表單，不做任何事
    } else if (result.reason === 'invalid') {
      form.showErrors(result.errors)
      // 清單重新讀取後開始時間欄位會鎖定，欄位下方的錯誤跟著看不到：在表單上另外說明
      if (result.startLocked) setNotice(result.nothingSaved ? NOTHING_SAVED_NOTICE : START_LOCKED_NOTICE)
    } else if (result.reason === 'failed') setNotice(result.message)
    else onUnavailable()
    onSaving(false)
  }

  return (
    <section className="flex flex-col gap-6 px-8 py-8">
      <PageHeader title="編輯廣播" />
      <BroadcastFormFields
        values={form.values}
        errors={form.errors}
        setField={form.setField}
        now={trustLocalClock ? now : null}
        lockedStart={isLive ? broadcast.start_at : undefined}
      />
      <div className="mt-6 flex items-center justify-end gap-2">
        {notice && (
          <div className="mr-auto">
            <FieldError>{notice}</FieldError>
          </div>
        )}
        <Button variant="secondary" onClick={() => requestClose(tabId)}>
          取消
        </Button>
        <Button onClick={() => void submit()}>儲存變更</Button>
      </div>
      {saved && (
        <Dialog title="✓ 廣播已更新" onClose={() => closeTab(tabId)} actions={<Button onClick={() => closeTab(tabId)}>確定</Button>}>
          <p className="text-[15px] leading-6">全站廣播列已換成新內容</p>
          {startNotApplied && <p className="text-[15px] leading-6">{START_NOT_APPLIED_NOTICE}</p>}
        </Dialog>
      )}
    </section>
  )
}

/** 儲存時後端回報已經開始播放：這次沒有儲存，開始時間不會再送出，其他修改再按一次就能存 */
export const START_LOCKED_NOTICE = '這則廣播已經開始播放，開始時間不能再修改；其他變更還沒有儲存，請再按一次「儲存變更」'

/** 只改了開始時間、廣播卻已經開始播放：沒有東西可以儲存，不能顯示儲存成功 */
export const NOTHING_SAVED_NOTICE = '廣播已開始播放，開始時間無法修改，本次沒有儲存任何變更'
/** 其他欄位已經儲存，改過的開始時間沒有套用 */
export const START_NOT_APPLIED_NOTICE = '廣播已開始播放，開始時間沒有套用，其他變更已儲存。'

/** 編輯廣播（畫板 3、3-1、3-2）；廣播不存在或已下線時關閉頁籤回到廣播管理 */
export function EditBroadcastPage() {
  const { id = '' } = useParams()
  const { getBroadcast, now, loadState, reload } = useBroadcasts()
  const { closeTab } = useBroadcastTabs()
  const tabId: TabId = `edit:${id}`
  const found = getBroadcast(id)
  /** 最後一次讀到的這則廣播：儲存途中它從清單消失（後端的管理清單不含已下線的廣播）時，表單繼續用這一份 */
  const [held, setHeld] = useState(found)
  if (found && found !== held) setHeld(found)
  const [saving, setSaving] = useState(false)
  const broadcast = found ?? (saving && held?.id === id ? held : undefined)
  const editable = found && getBroadcastStatus(found, now) !== 'ended'
  /** 按儲存時廣播已下線：先說明變更沒有儲存，按確定才關閉頁籤 */
  const [unavailableId, setUnavailableId] = useState<string | null>(null)
  const unavailable = unavailableId === id

  // 管理清單還沒讀到（後端模式剛進來、或讀取失敗）時不能斷定廣播不存在，不關閉頁籤
  const loaded = loadState.manage === 'ready'
  useEffect(() => {
    if (loaded && !editable && !unavailable && !saving) closeTab(tabId)
  }, [loaded, editable, unavailable, saving, closeTab, tabId])

  if (unavailable) {
    return (
      <Dialog title="這則廣播已經下線" onClose={() => closeTab(tabId)} actions={<Button onClick={() => closeTab(tabId)}>確定</Button>}>
        <p className="text-[15px] leading-6">已下線的廣播不能再修改，這次的變更沒有儲存。需要再播一次的話，可以到歷史廣播重新發布。</p>
      </Dialog>
    )
  }
  if (loadState.manage !== 'ready') {
    return (
      <section className="flex flex-col gap-6 px-8 py-8">
        <PageHeader title="編輯廣播" />
        <LoadStatus state={loadState.manage} onRetry={() => reload('manage')} />
      </section>
    )
  }
  // 寫入中即使廣播剛變成已下線、或已經不在清單裡，也先保留表單，等結果出來再決定（否則表單卸載會取消這次寫入）
  if (!broadcast || (!editable && !saving)) return null
  // 以 id 為 key：在兩個編輯頁籤之間切換時重新帶入各自的內容
  return <EditForm key={id} broadcast={broadcast} tabId={tabId} onSaving={setSaving} onUnavailable={() => setUnavailableId(id)} />
}
