/** 依 Penpot 顯示行程詳情，並提供建立者操作與刪除確認。 */
import { useEffect, useRef, useState } from 'react'
import { EVENT_SCOPE_LABELS, ALL_DAY_LABEL, type CalendarEvent } from '../calendar'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { getCalendarDepartments } from '../utils/calendarDepartments'

function detailDepartments(event: CalendarEvent) {
  if (event.createdBy === undefined) return getCalendarDepartments(event.participants, event.department)
  return event.department ? [event.department] : []
}

// 顯示日期、範圍及這筆示範行程已有的詳情。
export function CalendarEventDetail({
  event,
  onBack,
  onEdit,
  onDelete,
}: {
  event: CalendarEvent
  onBack: () => void
  onEdit?: () => void
  onDelete?: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const scope = EVENT_SCOPE_LABELS[event.scope]
  const departments = event.scope === 'department' ? detailDepartments(event) : []
  const scopeLabel = departments.length > 1 ? '跨部門' : scope
  const endDate = event.endDate ?? event.date
  const startLabel = event.date.replaceAll('-', '/')
  const endLabel = endDate === event.date ? '' : `${endDate.replaceAll('-', '/')} `

  // 開啟詳情後，將鍵盤及讀屏焦點移到頁標。
  useEffect(() => {
    heading.current?.focus()
  }, [])

  return (
    <section className="calendar-detail" aria-label="行程詳情">
      <h1 ref={heading} tabIndex={-1}>
        行程詳情
      </h1>
      <article className="calendar-detail-card">
        <h2>{event.title}</h2>
        <p className="calendar-detail-time">
          {event.allDay
            ? `${startLabel}${endLabel ? `–${endLabel.trim()}` : ''} ${ALL_DAY_LABEL}`
            : `${startLabel} ${event.time}–${endLabel}${event.endTime}`}
        </p>
        <dl>
          <dt>範圍</dt>
          <dd>{departments.length ? `${scopeLabel}｜${departments.join('、')}` : scopeLabel}</dd>
          <dt>建立者</dt>
          <dd>{event.creator ?? '未提供'}</dd>
          <dt>參與者</dt>
          <dd>{event.participants?.join('、') || '未提供'}</dd>
          <dt>行程說明</dt>
          <dd>{event.description || '無行程說明'}</dd>
          {event.location && (
            <>
              <dt>地點</dt>
              <dd>{event.location}</dd>
            </>
          )}
          {event.meetingLink && (
            <>
              <dt>會議連結</dt>
              <dd className="wrap-anywhere">
                <a className="underline" href={event.meetingLink} target="_blank" rel="noopener noreferrer">
                  {event.meetingLink}
                </a>
              </dd>
            </>
          )}
          {event.repeat && (
            <>
              <dt>重複</dt>
              <dd>
                每 {event.repeat.interval} {{ daily: '天', weekly: '週', monthly: '月（同序星期）' }[event.repeat.frequency]}
              </dd>
            </>
          )}
        </dl>
        <footer className="calendar-detail-actions">
          <Button variant="secondary" onClick={onBack}>
            返回日檢視
          </Button>
          {onDelete && (
            <Button variant="secondary" onClick={() => setConfirmDelete(true)}>
              刪除行程
            </Button>
          )}
          {onEdit && <Button onClick={onEdit}>編輯行程</Button>}
        </footer>
      </article>
      {onDelete && confirmDelete && (
        <Dialog
          title="刪除這筆行程？"
          onClose={() => setConfirmDelete(false)}
          actions={
            <>
              <Button variant="secondary" autoFocus onClick={() => setConfirmDelete(false)}>
                取消
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setConfirmDelete(false)
                  onDelete()
                }}
              >
                刪除行程
              </Button>
            </>
          }
        >
          <p className="break-words">
            「{event.title}」將從行事曆移除。{event.repeat && '這會移除整個重複行程。'}
          </p>
        </Dialog>
      )}
      {event.createdBy === undefined && <p className="demo-note">畫面行程為假資料，僅供展示</p>}
    </section>
  )
}
