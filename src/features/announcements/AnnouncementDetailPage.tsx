import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { StatusTag } from '../../components/ui/StatusTag'
import { useAnnouncementTabs } from './announcementTabsContext'
import { useAnnouncements } from './announcementsContext'
import { EditAnnouncementForm } from './EditAnnouncementForm'
import { DeleteDialog, UnpublishDialog } from './EndDialogs'
import { displayTitle, scopeLabel } from './format'
import { InfoCard } from './InfoCard'
import { canManage, canSee, getAnnouncementStatus } from './logic'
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
  onEdit,
  onUnpublish,
  onDelete,
}: {
  announcement: Announcement
  now: Date
  manageable: boolean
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
            <Button variant="secondary" onClick={onEdit}>
              編輯
            </Button>
            {published && (
              <Button variant="danger" onClick={onUnpublish}>
                提前下架
              </Button>
            )}
            <Button variant="danger" onClick={onDelete}>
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

/** 公告詳情頁籤：公告不存在、已下架或目前使用者看不到時，關閉頁籤回列表 */
/** 提前下架或刪除完成：保留當時的內容，成功對話框按確定前仍顯示詳情 */
interface Ended {
  kind: 'unpublished' | 'deleted'
  snapshot: Announcement
}

/** 公告詳情頁籤：公告不存在、已下架或目前使用者看不到時，關閉頁籤回列表 */
export function AnnouncementDetailPage() {
  const { id = '' } = useParams()
  // 以 id 為 key：從一則詳情切到另一則時，對話框等狀態不沿用
  return <DetailPage key={id} id={id} />
}

function DetailPage({ id }: { id: string }) {
  const { currentUser } = useCurrentUser()
  const { getAnnouncement, now, unpublishAnnouncement, deleteAnnouncement } = useAnnouncements()
  const { closeTab, getDraft, saveDraft } = useAnnouncementTabs()
  const [saved, setSaved] = useState(false)
  const [confirming, setConfirming] = useState<'unpublish' | 'delete' | null>(null)
  const [ended, setEnded] = useState<Ended | null>(null)
  const tabId = `detail:${id}` as const
  const announcement = getAnnouncement(id)
  const visible = !!announcement && canSee(currentUser, announcement, now)

  useEffect(() => {
    if (!visible && !ended) closeTab(tabId)
  }, [visible, ended, tabId, closeTab])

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
  if (!announcement || !visible) return null
  const manageable = canManage(currentUser, announcement)
  // 編輯模式存在頁籤裡：切到其他頁籤再回來仍在編輯
  if (manageable && getDraft(tabId)?.mode === 'edit') {
    return <EditAnnouncementForm key={announcement.id} announcement={announcement} tabId={tabId} onSaved={() => setSaved(true)} />
  }
  return (
    <>
      <DetailView
        announcement={announcement}
        now={now}
        manageable={manageable}
        onEdit={() => saveDraft(tabId, { mode: 'edit' }, false)}
        onUnpublish={() => setConfirming('unpublish')}
        onDelete={() => setConfirming('delete')}
      />
      {saved && (
        <SuccessDialog title="✓ 公告已更新" onConfirm={() => setSaved(false)}>
          變更已即時套用到員工端
        </SuccessDialog>
      )}
      {confirming === 'unpublish' && (
        <UnpublishDialog
          onCancel={() => setConfirming(null)}
          onConfirm={() => {
            setConfirming(null)
            setEnded({ kind: 'unpublished', snapshot: announcement })
            unpublishAnnouncement(announcement.id)
          }}
        />
      )}
      {confirming === 'delete' && (
        <DeleteDialog
          title={announcement.title}
          onCancel={() => setConfirming(null)}
          onConfirm={() => {
            setConfirming(null)
            setEnded({ kind: 'deleted', snapshot: announcement })
            deleteAnnouncement(announcement.id)
          }}
        />
      )}
    </>
  )
}
