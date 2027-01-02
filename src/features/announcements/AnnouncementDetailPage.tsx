import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { StatusTag } from '../../components/ui/StatusTag'
import { useAnnouncementTabs } from './announcementTabsContext'
import { useAnnouncements, type ManageResult } from './announcementsContext'
import { EditAnnouncementForm } from './EditAnnouncementForm'
import { DeleteDialog, UnpublishDialog } from './EndDialogs'
import { displayTitle, scopeLabel } from './format'
import { InfoCard } from './InfoCard'
import { LoadFailed, Loading } from './LoadFailed'
import { draftChanges } from './draftChanges'
import { LostDraft } from './LostDraft'
import { canManageAnnouncement, getAnnouncementStatus } from './logic'
import { SuccessDialog } from './PublishDialogs'
import type { Announcement } from './types'

/**
 * 公告詳情（畫板 4）：標題（900 28）＋右側操作 → 範圍＋狀態標籤 → 資訊卡 → 內文（唯讀、保留換行）。
 * 能管理時顯示編輯、刪除，已發布再加提前下架。
 */
function DetailView({
  announcement,
  now,
  manageable,
  busy = false,
  onEdit,
  onUnpublish,
  onDelete,
}: {
  announcement: Announcement
  now: Date
  manageable: boolean
  /** 提前下架或刪除寫入中：結果出來之前不能再編輯、下架或刪除 */
  busy?: boolean
  onEdit: () => void
  onUnpublish: () => void
  onDelete: () => void
}) {
  const published = getAnnouncementStatus(announcement, now) === 'published'
  return (
    <section className="flex flex-col px-8 py-8">
      <div className="flex items-start justify-between gap-6">
        <h1 className="min-w-0 text-[28px] leading-9 font-black break-words text-ink">{displayTitle(announcement)}</h1>
        {manageable && (
          <div className="flex shrink-0 gap-2">
            <Button variant="secondary" disabled={busy} onClick={onEdit}>
              編輯
            </Button>
            {published && (
              <Button variant="danger" disabled={busy} onClick={onUnpublish}>
                提前下架
              </Button>
            )}
            <Button variant="danger" disabled={busy} onClick={onDelete}>
              刪除
            </Button>
          </div>
        )}
      </div>
      <div className="mt-3 flex gap-2">
        <StatusTag type="範圍">{scopeLabel(announcement)}</StatusTag>
        {published ? <StatusTag type="已完成">已發布</StatusTag> : <StatusTag type="等待他人">排程中</StatusTag>}
      </div>
      <InfoCard announcement={announcement} className="mt-4" />
      <h2 className="mt-6 text-[12px] leading-4 font-bold text-ink">內文</h2>
      <div className="mt-2 min-h-[510px] rounded-lg border border-line bg-white p-6 text-[15px] leading-6 whitespace-pre-wrap text-ink">
        {announcement.content}
      </div>
    </section>
  )
}

/** 提前下架或刪除完成：保留當時的內容，成功對話框按確定前仍顯示詳情 */
interface Ended {
  kind: 'unpublished' | 'deleted'
  snapshot: Announcement
}

/** 提前下架或刪除沒有完成的原因：兩種固定的情況，或資料層給的訊息（uncertain 是無法確認有沒有完成） */
type EndFailure = 'unavailable' | 'expired' | { message: string; uncertain: boolean }

function failureText(failure: EndFailure): { title: string; body: string } {
  if (failure === 'expired') {
    return { title: '這則公告已經下架', body: '公告在你確認之前已經下架，原本的下架時間不變，可以到「歷史公告」查看。' }
  }
  if (failure === 'unavailable') {
    return { title: '無法完成這個操作', body: '這則公告已不存在，或你目前的身分無法管理它，公告沒有變動。' }
  }
  // 無法確認時不能說「沒有變動」：後端可能已經完成
  return { title: failure.uncertain ? '無法確認是否完成' : '無法完成這個操作', body: failure.message }
}

/**
 * 公告詳情頁籤：公告不存在、已下架或目前使用者看不到時，關閉頁籤回列表；還沒讀到或讀取失敗時不關閉。
 * 後端說已不存在或看不到之後，資料層不再提供原本的內容，這裡也就不再顯示；編輯到一半時只留使用者自己改過的欄位（LostDraft）。
 */
export function AnnouncementDetailPage() {
  const { id = '' } = useParams()
  // 以 id 為 key：從一則詳情切到另一則時，對話框等狀態不沿用
  return <DetailPage key={id} id={id} />
}

function DetailPage({ id }: { id: string }) {
  const { currentUser } = useCurrentUser()
  const { getAnnouncement, announcementState, watchAnnouncement, reloadAnnouncement, now, unpublishAnnouncement, deleteAnnouncement } =
    useAnnouncements()
  const { closeTab, getDraft, saveDraft } = useAnnouncementTabs()
  const [saved, setSaved] = useState(false)
  const [confirming, setConfirming] = useState<'unpublish' | 'delete' | null>(null)
  const [ended, setEnded] = useState<Ended | null>(null)
  /** 提前下架或刪除在寫入時被擋下的原因；按確定前不關閉頁籤 */
  const [failed, setFailed] = useState<EndFailure | null>(null)
  const tabId = `detail:${id}` as const
  // 這一則開著的期間讀取它，並跟著定時重讀（後端模式）
  useEffect(() => watchAnnouncement(id, { poll: true }), [watchAnnouncement, id])
  const announcement = getAnnouncement(id)
  const state = announcementState(id)
  /** 還不知道這則公告的狀況（讀取中或讀取失敗）：不能當成不存在而關閉頁籤 */
  const unknown = state === 'loading' || state === 'error'
  const visible = !!announcement && state === 'ready' && getAnnouncementStatus(announcement, now) !== 'expired'
  const manageable = !!announcement && canManageAnnouncement(currentUser, announcement)
  // 編輯模式存在頁籤裡：切到其他頁籤再回來仍在編輯；編輯途中公告下架時保留草稿，不自動關閉頁籤
  const draft = getDraft(tabId)
  const editing = manageable && draft?.mode === 'edit'
  /**
   * 編輯到一半，公告已不存在、看不到或不能管理：不能再顯示表單（裡面有公告原文）也不能儲存，
   * 只留使用者自己改過的欄位；沒有改過任何內容時不必留，照一般情況處理。
   */
  const changes = draft?.mode === 'edit' && draft.values && draft.base ? draftChanges(draft.values, draft.base) : []
  const lost = changes.length > 0 && !unknown && !manageable
  // 權限或狀態變了，開著的確認視窗已經失效：關掉，之後權限恢復也不會自己再跳出來
  const published = !!announcement && getAnnouncementStatus(announcement, now) === 'published'
  if (confirming && (!manageable || !visible || (confirming === 'unpublish' && !published))) setConfirming(null)

  /** 提前下架或刪除寫入中：公告會先從列表消失，等結果出來再決定顯示完成或關閉頁籤 */
  const [writing, setWriting] = useState(false)
  /** 同步的進行中標記：畫面還沒重繪（按鈕還沒停用）之前連按，也只送出一次 */
  const busy = useRef(false)

  useEffect(() => {
    if (!visible && !unknown && !ended && !failed && !editing && !writing && !lost) closeTab(tabId)
  }, [visible, unknown, ended, failed, editing, writing, lost, tabId, closeTab])

  /** 寫入成功才顯示完成；被擋下時說明原因，公告不變 */
  const finish = async (kind: Ended['kind'], snapshot: Announcement, write: () => Promise<ManageResult>) => {
    // 前一次提前下架或刪除還沒有結果：不再送出
    if (busy.current) return
    busy.current = true
    // 關閉確認視窗；寫入期間詳情上的編輯、提前下架、刪除按鈕停用
    setConfirming(null)
    setWriting(true)
    const result = await write().finally(() => {
      busy.current = false
    })
    if (result.ok) setEnded({ kind, snapshot })
    else if (result.reason === 'cancelled') {
      // 結果回來時登入者已經換人：不屬於現在的登入者，不顯示
    } else if (result.reason === 'failed') setFailed({ message: result.message, uncertain: result.uncertain === true })
    else setFailed(result.reason)
    setWriting(false)
  }
  const failedDialog = failed && (
    <Dialog
      title={failureText(failed).title}
      onClose={() => setFailed(null)}
      actions={<Button onClick={() => setFailed(null)}>確定</Button>}
    >
      <p className="text-[15px] leading-6">{failureText(failed).body}</p>
    </Dialog>
  )

  if (ended) {
    return (
      <>
        <DetailView announcement={ended.snapshot} now={now} manageable onEdit={() => {}} onUnpublish={() => {}} onDelete={() => {}} />
        {ended.kind === 'unpublished' ? (
          <SuccessDialog title="✓ 公告已下架" onConfirm={() => closeTab(tabId)}>
            已移至「歷史公告」
          </SuccessDialog>
        ) : (
          <SuccessDialog title="✓ 公告已刪除" onConfirm={() => closeTab(tabId)}>
            「{ended.snapshot.title}」已永久刪除
          </SuccessDialog>
        )}
      </>
    )
  }
  if (lost) {
    // 公告還看得到（只是不能管理）時回到唯讀的詳情；已不存在或看不到時關閉頁籤
    return <LostDraft changes={changes} onDiscard={() => (visible ? saveDraft(tabId, { mode: 'view' }, false) : closeTab(tabId))} />
  }
  if (announcement && editing) {
    return <EditAnnouncementForm key={announcement.id} announcement={announcement} tabId={tabId} onSaved={() => setSaved(true)} />
  }
  if (!visible && unknown) {
    return (
      <section className="flex flex-col px-8 py-8">
        <h1 className="sr-only">公告詳情</h1>
        {state === 'loading' ? <Loading /> : <LoadFailed onReload={() => reloadAnnouncement(id)} />}
        {failedDialog}
      </section>
    )
  }
  if (!announcement || !visible) return failedDialog || null
  return (
    <>
      <DetailView
        announcement={announcement}
        now={now}
        manageable={manageable}
        busy={writing}
        onEdit={() => !busy.current && saveDraft(tabId, { mode: 'edit' }, false)}
        onUnpublish={() => !busy.current && setConfirming('unpublish')}
        onDelete={() => !busy.current && setConfirming('delete')}
      />
      {saved && (
        <SuccessDialog title="✓ 公告已更新" onConfirm={() => setSaved(false)}>
          變更已即時套用到員工端
        </SuccessDialog>
      )}
      {confirming === 'unpublish' && (
        <UnpublishDialog
          onCancel={() => setConfirming(null)}
          onConfirm={() => void finish('unpublished', announcement, () => unpublishAnnouncement(announcement.id))}
        />
      )}
      {confirming === 'delete' && (
        <DeleteDialog
          title={announcement.title}
          onCancel={() => setConfirming(null)}
          onConfirm={() => void finish('deleted', announcement, () => deleteAnnouncement(announcement.id))}
        />
      )}
      {failedDialog}
    </>
  )
}
