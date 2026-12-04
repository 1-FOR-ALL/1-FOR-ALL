import { useState } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { PageHeader } from '../broadcasts/PageHeader'
import { useAnnouncementTabs } from './announcementTabsContext'
import { useAnnouncements } from './announcementsContext'
import { AnnouncementFormFields } from './AnnouncementFormFields'
import { DiscardDialog } from './DiscardDialog'
import { departmentOptions, getAnnouncementStatus } from './logic'
import type { TabId } from './tabs'
import type { Announcement } from './types'
import { announcementToForm, useAnnouncementForm } from './useAnnouncementForm'

/**
 * 編輯公告（畫板 4-1、4-1b）：在詳情頁籤內切換。已發布只開放下架時間與內文；排程中全部可改。
 * 取消：沒有修改直接回詳情；有修改先問「放棄變更？」，放棄後回詳情。
 */
export function EditAnnouncementForm({ announcement, tabId, onSaved }: { announcement: Announcement; tabId: TabId; onSaved: () => void }) {
  const { currentUser } = useCurrentUser()
  const { now, updateAnnouncement } = useAnnouncements()
  const { getDraft, saveDraft } = useAnnouncementTabs()
  const published = getAnnouncementStatus(announcement, now) === 'published'
  const form = useAnnouncementForm({
    initial: announcementToForm(announcement),
    draft: getDraft(tabId)?.values,
    onChange: (values, dirty) => saveDraft(tabId, { mode: 'edit', values }, dirty),
  })
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const backToDetail = () => saveDraft(tabId, { mode: 'view' }, false)

  const save = () => {
    const at = new Date()
    if (
      !form.validate({
        now: at,
        mode: 'edit',
        original: announcement,
        originalIsPublished: getAnnouncementStatus(announcement, at) === 'published',
      })
    )
      return
    updateAnnouncement(announcement.id, form.values)
    backToDetail()
    onSaved()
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
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => (form.dirty ? setConfirmDiscard(true) : backToDetail())}>
          取消
        </Button>
        <Button onClick={save}>儲存變更</Button>
      </div>
      {confirmDiscard && <DiscardDialog onKeep={() => setConfirmDiscard(false)} onDiscard={backToDetail} />}
    </section>
  )
}
