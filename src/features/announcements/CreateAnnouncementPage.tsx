import { useEffect, useRef, useState } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { PageHeader } from '../broadcasts/PageHeader'
import { useAnnouncementTabs } from './announcementTabsContext'
import { useAnnouncements } from './announcementsContext'
import { AnnouncementFormFields } from './AnnouncementFormFields'
import { formatDateTime } from './format'
import { departmentOptions, getAnnouncementStatus } from './logic'
import { ConfirmPublishDialog, SuccessDialog } from './PublishDialogs'
import type { Announcement } from './types'
import { emptyForm, useAnnouncementForm } from './useAnnouncementForm'

/** 新增公告（畫板 3、3-1、3-1a、3-2） */
export function CreateAnnouncementPage() {
  const { currentUser } = useCurrentUser()
  const { now, createAnnouncement } = useAnnouncements()
  const { getDraft, saveDraft, trackWrite, requestClose, closeTab } = useAnnouncementTabs()
  const form = useAnnouncementForm({
    initial: emptyForm(currentUser),
    draft: getDraft('new')?.values,
    onChange: (values, dirty) => saveDraft('new', { values }, dirty),
  })
  const [previewing, setPreviewing] = useState(false)
  const [created, setCreated] = useState<Announcement | null>(null)

  // 部門以目前使用者可選的部門檢查：草稿的部門可能是切換身分前選的
  const check = () => form.validate({ now: new Date(), mode: 'create', allowedDepartments: departmentOptions(currentUser) })

  const preview = () => {
    if (check()) setPreviewing(true)
  }

  /** 寫入進行中：避免連按兩次發布成兩則 */
  const busy = useRef(false)
  /** 排隊中的寫入；離開表單（放棄變更、關閉頁籤或視窗）時取消，放棄的內容才不會在之後被寫入 */
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])

  const confirm = async () => {
    if (busy.current) return
    // 預覽期間時間或身分可能已變：再檢查一次，有錯就回到表單顯示並保留草稿
    setPreviewing(false)
    if (!check()) return
    busy.current = true
    const controller = new AbortController()
    pending.current = controller
    // 登記到頁籤：確認「放棄變更？」或關閉頁籤的當下就取消，不必等表單卸載
    trackWrite('new', controller)
    const result = await createAnnouncement(form.values, 'create', { signal: controller.signal }).finally(() => {
      busy.current = false
    })
    if (result.ok) setCreated(result.created)
    else if (result.reason === 'invalid') form.showErrors(result.errors)
  }

  const scheduled = created && getAnnouncementStatus(created, new Date()) === 'scheduled'

  return (
    <section className="flex flex-col gap-6 px-8 py-8">
      <PageHeader title="新增公告" />
      <AnnouncementFormFields
        values={form.values}
        errors={form.errors}
        setField={form.setField}
        now={now}
        departments={departmentOptions(currentUser)}
      />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => requestClose('new')}>
          取消
        </Button>
        <Button onClick={preview}>預覽並發布</Button>
      </div>

      {previewing && (
        <ConfirmPublishDialog
          values={form.values}
          now={new Date()}
          creatorId={currentUser.id}
          onBack={() => setPreviewing(false)}
          onConfirm={confirm}
        />
      )}
      {created && (
        <SuccessDialog title={scheduled ? '✓ 公告已排程' : '✓ 公告已發布'} onConfirm={() => closeTab('new')}>
          {scheduled ? (
            <>
              將於 <span className="font-mono">{formatDateTime(created.publish_at)}</span> 自動發布
            </>
          ) : (
            <>
              將於 <span className="font-mono">{formatDateTime(created.expire_at)}</span> 自動下架
            </>
          )}
        </SuccessDialog>
      )}
    </section>
  )
}
