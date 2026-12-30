import { useEffect, useRef, useState } from 'react'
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
 * 儲存的結果回來之前欄位與儲存按鈕停用（顯示「儲存中…」）；取消仍然可以按，離開後這次寫入的結果不再顯示。
 */
export function EditAnnouncementForm({ announcement, tabId, onSaved }: { announcement: Announcement; tabId: TabId; onSaved: () => void }) {
  const { currentUser } = useCurrentUser()
  const { now, trustLocalClock, updateAnnouncement } = useAnnouncements()
  const { getDraft, saveDraft, rebaseDraft, trackWrite } = useAnnouncementTabs()
  const status = getAnnouncementStatus(announcement, now)
  const published = status === 'published'
  const form = useAnnouncementForm({
    // 跟著最新的公告內容：其他分頁存過同一則時，表單沒改過的欄位會換成新的值
    initial: announcementToForm(announcement),
    draft: getDraft(tabId)?.values,
    draftBase: getDraft(tabId)?.base,
    onChange: (values, dirty, base) => saveDraft(tabId, { mode: 'edit', values, base }, dirty),
    onRebase: (values, dirty, base) => rebaseDraft(tabId, values, dirty, base),
  })
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  /** 編輯途中公告已發布，草稿改到鎖定欄位：詢問是否只套用內文與下架時間 */
  const [lockedPrompt, setLockedPrompt] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // 畫面已知道公告下架時（例如其他分頁提前下架後同步過來）直接提示，不必等到按儲存
  const shownNotice = notice ?? (status === 'expired' ? EXPIRED_NOTICE : null)
  /** 排隊中的寫入；離開編輯（取消、放棄變更、關閉頁籤）的當下同步取消，放棄的內容才不會在之後被寫入 */
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const backToDetail = () => {
    pending.current?.abort()
    saveDraft(tabId, { mode: 'view' }, false)
  }

  /** 寫入成功才回到詳情並顯示成功；失敗時保留草稿 */
  const handle = (result: UpdateResult) => {
    if (result.ok) {
      backToDetail()
      onSaved()
    } else if (result.reason === 'locked_fields_changed') setLockedPrompt(true)
    else if (result.reason === 'invalid') form.showErrors(result.errors)
    else if (result.reason === 'expired') setNotice(EXPIRED_NOTICE)
    else if (result.reason === 'cancelled') return
    // 後端沒有完成或無法確認：顯示資料層給的訊息，草稿保留
    else if (result.reason === 'failed') setNotice(result.message)
    else setNotice('這則公告已不存在，或你已無法管理它')
  }

  // 欄位檢查交給 Provider 在寫入當下做：用最新公告與當下時間決定狀態與鎖定欄位，
  // 其他分頁存過同一則時，也只套用這份表單實際改過的欄位
  /** 寫入進行中：避免連按兩次 */
  const busy = useRef(false)
  /** 寫入進行中（畫面用）：欄位與儲存按鈕停用，送出的內容和畫面上的一致；結果回來才恢復 */
  const [saving, setSaving] = useState(false)
  const write = async (onlyUnlocked: boolean) => {
    if (busy.current) return
    busy.current = true
    setSaving(true)
    const controller = new AbortController()
    pending.current = controller
    trackWrite(tabId, controller)
    const options = { onlyUnlocked, base: form.base, signal: controller.signal }
    const result = await updateAnnouncement(announcement.id, form.values, options).finally(() => {
      busy.current = false
    })
    setSaving(false)
    handle(result)
  }

  const save = () => {
    setNotice(null)
    void write(false)
  }

  const saveUnlockedOnly = () => {
    setLockedPrompt(false)
    void write(true)
  }

  return (
    <section className="flex flex-col gap-6 px-8 py-8">
      <PageHeader title="編輯公告" />
      <AnnouncementFormFields
        values={form.values}
        errors={form.errors}
        setField={form.setField}
        now={trustLocalClock ? now : null}
        departments={departmentOptions(currentUser)}
        lockedPublishAt={published ? announcement.publish_at : undefined}
        disabled={saving}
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
        <Button disabled={saving} onClick={save}>
          {saving ? '儲存中…' : '儲存變更'}
        </Button>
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
