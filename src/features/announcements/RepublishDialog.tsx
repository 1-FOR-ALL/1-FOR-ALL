import { useEffect, useRef, useState } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FieldError } from '../../components/ui/FieldError'
import { useAnnouncements } from './announcementsContext'
import { AnnouncementFormFields } from './AnnouncementFormFields'
import { DiscardDialog } from './DiscardDialog'
import { announcementCreatorName, formatDateTime } from './format'
import { departmentOptions, getAnnouncementStatus } from './logic'
import { SuccessDialog } from './PublishDialogs'
import type { Announcement } from './types'
import { emptyForm, useAnnouncementForm } from './useAnnouncementForm'

/**
 * 重新發布公告（畫板 5-1、5-1a）：帶入原標題、範圍、部門、內文（皆可改），新的發布／下架時間清空；
 * 檢查與新增相同，通過後直接建立新公告（不預覽），原公告留在歷史。有變更時取消或 ✕ 先問「放棄變更？」。
 */
export function RepublishDialog({ original, onClose }: { original: Announcement; onClose: () => void }) {
  const { currentUser } = useCurrentUser()
  const { now, trustLocalClock, createAnnouncement } = useAnnouncements()
  const form = useAnnouncementForm({
    initial: {
      title: original.title,
      scope: original.scope,
      // 原公告為全公司時沿用新增的預設（主管預選自己的部門）
      department_id: original.department_id ?? emptyForm(currentUser).department_id,
      publish_mode: 'now',
      publish_at: '',
      expire_at: '',
      is_pinned: false,
      content: original.content,
    },
  })
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [created, setCreated] = useState<Announcement | null>(null)
  /** 後端沒有完成或無法確認時的訊息；表單內容保留 */
  const [notice, setNotice] = useState<string | null>(null)

  /** 寫入進行中：避免連按兩次發布成兩則 */
  const busy = useRef(false)
  /** 寫入進行中（畫面用）：欄位與發布按鈕停用，送出的內容和畫面上的一致；結果回來才恢復 */
  const [submitting, setSubmitting] = useState(false)
  /** 排隊中的寫入；離開表單（放棄變更、關閉頁籤或視窗）時取消，放棄的內容才不會在之後被寫入 */
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  /** 關閉視窗：當下同步取消還在排隊的發布 */
  const close = () => {
    pending.current?.abort()
    onClose()
  }
  const cancel = () => (form.dirty ? setConfirmDiscard(true) : close())
  const submit = async () => {
    if (busy.current) return
    setNotice(null)
    if (!form.validate({ now: trustLocalClock ? new Date() : null, mode: 'republish', allowedDepartments: departmentOptions(currentUser) }))
      return
    busy.current = true
    setSubmitting(true)
    const controller = new AbortController()
    pending.current = controller
    const result = await createAnnouncement(form.values, 'republish', { signal: controller.signal, sourceId: original.id }).finally(() => {
      busy.current = false
    })
    setSubmitting(false)
    if (result.ok) setCreated(result.created)
    else if (result.reason === 'invalid') form.showErrors(result.errors)
    // 來源公告已看不到（例如切換身分後）：不建立新公告，關閉視窗
    else if (result.reason === 'unavailable') onClose()
    else if (result.reason === 'failed') setNotice(result.message)
  }

  if (created) {
    const scheduled = getAnnouncementStatus(created, new Date()) === 'scheduled'
    return (
      <SuccessDialog title="✓ 公告已重新發布" onConfirm={onClose}>
        {scheduled ? (
          <>
            已建立新公告，將於 <span className="font-mono">{formatDateTime(created.publish_at)}</span> 自動發布
          </>
        ) : (
          '已建立新公告並立即發布'
        )}
      </SuccessDialog>
    )
  }

  return (
    <>
      <Dialog
        title="重新發布公告"
        width={800}
        showClose
        onClose={confirmDiscard ? undefined : cancel}
        actions={
          <>
            <Button variant="secondary" onClick={cancel}>
              取消
            </Button>
            <Button disabled={submitting} onClick={submit}>
              {submitting ? '發布中…' : '重新發布'}
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-5 text-ink-2">
          原公告：原發布 <span className="font-mono">{formatDateTime(original.publish_at)}</span> – 下架{' '}
          <span className="font-mono">{formatDateTime(original.expire_at)}</span>
          {'\u3000｜\u3000'}建立者：{announcementCreatorName(original)}
          {'\u3000｜\u3000'}最後更新 <span className="font-mono">{formatDateTime(original.updated_at)}</span>
        </p>
        <AnnouncementFormFields
          values={form.values}
          errors={form.errors}
          setField={form.setField}
          now={trustLocalClock ? now : null}
          departments={departmentOptions(currentUser)}
          variant="dialog"
          disabled={submitting}
        />
        {notice && <FieldError>{notice}</FieldError>}
      </Dialog>
      {confirmDiscard && <DiscardDialog onKeep={() => setConfirmDiscard(false)} onDiscard={close} />}
    </>
  )
}
