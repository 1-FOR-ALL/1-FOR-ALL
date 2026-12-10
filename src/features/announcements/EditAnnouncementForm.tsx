import { useState } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FieldError } from '../../components/ui/FieldError'
import { PageHeader } from '../broadcasts/PageHeader'
import { useAnnouncementTabs } from './announcementTabsContext'
import { useAnnouncements } from './announcementsContext'
import { AnnouncementFormFields } from './AnnouncementFormFields'
import { DiscardDialog } from './DiscardDialog'
import type { UpdateResult } from './announcementsContext'
import { departmentOptions, getAnnouncementStatus } from './logic'
import type { TabId } from './tabs'
import type { Announcement } from './types'
import { announcementToForm, useAnnouncementForm } from './useAnnouncementForm'

const EXPIRED_NOTICE = '這則公告已下架，無法再修改，變更沒有儲存。草稿仍保留在這裡，需要的話可以複製內容，再到「歷史公告」重新發布。'

/**
 * 編輯公告（畫板 4-1、4-1b）：在詳情頁籤內切換。已發布只開放下架時間與內文；排程中全部可改。
 * 取消：沒有修改直接回詳情；有修改先問「放棄變更？」，放棄後回詳情。
 * 編輯途中公告已下架：不能儲存，保留草稿並提示。
 */
export function EditAnnouncementForm({ announcement, tabId, onSaved }: { announcement: Announcement; tabId: TabId; onSaved: () => void }) {
  const { currentUser } = useCurrentUser()
  const { now, updateAnnouncement } = useAnnouncements()
  const { getDraft, saveDraft } = useAnnouncementTabs()
  const status = getAnnouncementStatus(announcement, now)
  const published = status === 'published'
  const form = useAnnouncementForm({
    initial: announcementToForm(announcement),
    draft: getDraft(tabId)?.values,
    onChange: (values, dirty) => saveDraft(tabId, { mode: 'edit', values }, dirty),
  })
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  /** 編輯途中公告已發布，草稿改到鎖定欄位：詢問是否只套用內文與下架時間 */
  const [lockedPrompt, setLockedPrompt] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // 畫面已知道公告下架時（例如其他分頁提前下架後同步過來）直接提示，不必等到按儲存
  const shownNotice = notice ?? (status === 'expired' ? EXPIRED_NOTICE : null)
  const backToDetail = () => saveDraft(tabId, { mode: 'view' }, false)

  /** 寫入成功才回到詳情並顯示成功；失敗時保留草稿 */
  const handle = (result: UpdateResult) => {
    if (result.ok) {
      backToDetail()
      onSaved()
    } else if (result.reason === 'locked_fields_changed') setLockedPrompt(true)
    else if (result.reason === 'invalid') form.showErrors(result.errors)
    else if (result.reason === 'expired') setNotice(EXPIRED_NOTICE)
    else setNotice('這則公告已不存在，或你已無法管理它')
  }

  const save = () => {
    const at = new Date()
    const statusAt = getAnnouncementStatus(announcement, at)
    const isPublished = statusAt === 'published'
    setNotice(null)
    if (statusAt === 'expired') {
      setNotice(EXPIRED_NOTICE)
      return
    }
    if (
      !form.validate({
        now: at,
        mode: 'edit',
        original: announcement,
        originalIsPublished: isPublished,
        allowedDepartments: isPublished ? undefined : departmentOptions(currentUser),
      })
    )
      return
    handle(updateAnnouncement(announcement.id, form.values))
  }

  const saveUnlockedOnly = () => {
    setLockedPrompt(false)
    handle(updateAnnouncement(announcement.id, form.values, { onlyUnlocked: true }))
  }

  return (
    <section className="flex flex-col gap-6 px-8 py-8">
      <PageHeader title="編輯公告" />
      <AnnouncementFormFields
        values={form.values}
        errors={form.errors}
        setField={form.setField}
        now={now}
        departments={departmentOptions(currentUser)}
        lockedPublishAt={published ? announcement.publish_at : undefined}
      />
      <div className="flex items-center justify-end gap-2">
        {shownNotice && (
          <div className="mr-auto">
            <FieldError>{shownNotice}</FieldError>
          </div>
        )}
        <Button variant="secondary" onClick={() => (form.dirty ? setConfirmDiscard(true) : backToDetail())}>
          取消
        </Button>
        <Button onClick={save}>儲存變更</Button>
      </div>
      {confirmDiscard && <DiscardDialog onKeep={() => setConfirmDiscard(false)} onDiscard={backToDetail} />}
      {lockedPrompt && (
        <Dialog
          title="公告已發布"
          onClose={() => setLockedPrompt(false)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setLockedPrompt(false)}>
                繼續編輯
              </Button>
              <Button onClick={saveUnlockedOnly}>只儲存內文與下架時間</Button>
            </>
          }
        >
          <p className="text-[15px] leading-6">
            公告已發布，目前只能修改內文與下架時間。標題、範圍、部門、發布時間與置頂的修改不會儲存，要只套用內文與下架時間嗎？
          </p>
        </Dialog>
      )}
    </section>
  )
}
