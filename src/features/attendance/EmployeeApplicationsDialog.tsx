import { useEffect, useRef, useState, useTransition } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { FieldError } from '../../components/ui/FieldError'
import { AttendanceDialog } from './AttendanceDialog'
import { AttendanceTag } from './AttendanceTag'
import { ProofButton } from './ProofButton'
import { withdrawLeave } from './actions'
import { useAttendance } from './attendanceContext'
import { applicationPeriod, applicationTitle, DECISION_LABELS, formatSubmittedDate } from './format'
import { demoWorkHours, usesPersonalLeaveQuota } from './leavePolicy'
import type { AttendanceRequest } from './model'

export function EmployeeApplicationsDialog({
  view,
  pending,
  withdrawn,
  onClose,
}: {
  view: 'pending' | 'pending-leave' | 'withdrawn'
  pending: AttendanceRequest[]
  withdrawn: AttendanceRequest[]
  onClose: () => void
}) {
  const { currentUser } = useCurrentUser()
  const { snapshot, store } = useAttendance()
  const pendingList = useRef<HTMLUListElement>(null)
  const returnFocusId = useRef<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, startSaving] = useTransition()
  const selected = selectedId
    ? snapshot.requests.find((request) => request.id === selectedId && request.employeeId === currentUser.id)
    : null

  useEffect(() => {
    if (selected || !returnFocusId.current) return
    const buttons = pendingList.current?.querySelectorAll<HTMLButtonElement>('button[data-request-id]') ?? []
    Array.from(buttons)
      .find((button) => button.dataset.requestId === returnFocusId.current)
      ?.focus()
    returnFocusId.current = null
  }, [selected])

  function back() {
    if (saving) return
    setSelectedId(null)
    setError('')
  }

  if (selected?.application.type === 'leave') {
    const { application } = selected
    const status = selected.decision?.status
    const hasReservedHours =
      !status && usesPersonalLeaveQuota(application.leaveType) && demoWorkHours(application.start, application.end) > 0
    return (
      <AttendanceDialog
        title={status ? DECISION_LABELS[status] : '確定撤回請假？'}
        onClose={back}
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={back}>
              {status ? '返回清單' : '取消'}
            </Button>
            {!status && (
              <Button
                variant="danger"
                disabled={saving}
                aria-busy={saving}
                onClick={() => {
                  startSaving(async () => {
                    const message = await withdrawLeave(store, currentUser, selected.id)
                    setError(message)
                    if (!message) {
                      setSelectedId(null)
                      setNotice('請假已撤回。')
                    }
                  })
                }}
              >
                {saving ? '儲存中…' : '確認撤回'}
              </Button>
            )}
          </>
        }
      >
        <p className="font-bold">{applicationTitle(application)}</p>
        <p className="mt-1 font-mono text-sm text-ink-2 tabular-nums">{applicationPeriod(application)}</p>
        {status ? (
          <div role="status" className="mt-4 space-y-2 text-sm text-ink-2">
            <p>這筆假單{DECISION_LABELS[status]}。</p>
            {selected.decision?.status === 'rejected' && (
              <div className="rounded border border-line p-3">
                <p className="font-bold text-ink">駁回原因</p>
                <p className="mt-1 wrap-anywhere whitespace-pre-wrap">{selected.decision.reason}</p>
              </div>
            )}
          </div>
        ) : (
          <p className="mt-4 text-sm text-ink-2">
            撤回後，主管的待審核清單會移除這筆假單。
            {hasReservedHours && '預留的請假時數會釋回。'}
          </p>
        )}
        {error && !status && <FieldError>{error}</FieldError>}
      </AttendanceDialog>
    )
  }

  const history = (
    <ul className="space-y-2">
      {withdrawn.map((request) => (
        <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-line px-4 py-3">
          <div>
            <ApplicationSummary request={request} />
            {request.decision && (
              <p className="mt-1 text-sm text-ink-2">
                撤回日期 <time dateTime={request.decision.decidedAt}>{formatSubmittedDate(request.decision.decidedAt)}</time>
              </p>
            )}
          </div>
          <AttendanceTag tone="withdrawn">已撤回</AttendanceTag>
        </li>
      ))}
    </ul>
  )
  const closeButton = (
    <Button variant="secondary" onClick={onClose}>
      關閉
    </Button>
  )

  if (view === 'withdrawn') {
    return (
      <AttendanceDialog title="撤回紀錄" onClose={onClose} footer={closeButton}>
        <p className="mb-3 font-mono text-sm text-ink-2 tabular-nums">共 {withdrawn.length} 筆</p>
        {history}
      </AttendanceDialog>
    )
  }

  const leaveOnly = view === 'pending-leave'
  return (
    <AttendanceDialog title={leaveOnly ? '待審核請假' : '待審核申請'} onClose={onClose} footer={closeButton}>
      {notice && (
        <p role="status" className="mb-3 rounded bg-teal-50 px-3 py-2 text-sm font-bold text-teal-800">
          {notice}
        </p>
      )}
      <p className="mb-3 font-mono text-sm text-ink-2 tabular-nums">共 {pending.length} 筆</p>
      {pending.length === 0 ? (
        <p>{leaveOnly ? '目前沒有待審核請假。' : '目前沒有待審核申請。'}</p>
      ) : (
        <ul ref={pendingList} className="space-y-2">
          {pending.map((request) => (
            <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-line px-4 py-3">
              <ApplicationSummary request={request} />
              <div className="flex flex-wrap items-center gap-2">
                <AttendanceTag tone="pending">待審核</AttendanceTag>
                {request.application.type === 'leave' && (
                  <Button
                    data-request-id={request.id}
                    variant="text"
                    aria-label={`撤回請假 ${request.application.leaveType} ${applicationPeriod(request.application)}`}
                    onClick={() => {
                      returnFocusId.current = request.id
                      setNotice('')
                      setSelectedId(request.id)
                    }}
                  >
                    撤回請假
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!leaveOnly && withdrawn.length > 0 && (
        <details className="mt-5 border-t border-line pt-3" open={notice ? true : undefined}>
          <summary className="cursor-pointer text-sm font-bold">撤回紀錄（{withdrawn.length} 筆）</summary>
          <div className="mt-3">{history}</div>
        </details>
      )}
    </AttendanceDialog>
  )
}

function ApplicationSummary({ request }: { request: AttendanceRequest }) {
  const { application } = request
  return (
    <div className="min-w-0">
      <p className="font-bold">{applicationTitle(application)}</p>
      <p className="mt-1 font-mono text-sm text-ink-2 tabular-nums">{applicationPeriod(application)}</p>
      {application.type === 'leave' && application.proof && <ProofButton proof={application.proof} />}
    </div>
  )
}
