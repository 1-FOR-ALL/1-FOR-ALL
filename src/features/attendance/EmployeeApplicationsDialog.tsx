import { useEffect, useRef, useState, useTransition } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { FieldError } from '../../components/ui/FieldError'
import { AttendanceDialog } from './AttendanceDialog'
import { AttendanceLoadStatus } from './AttendanceLoadStatus'
import { AttendanceTag } from './AttendanceTag'
import { RequestAttachments } from './RequestAttachments'
import { withdrawApplication } from './actions'
import { useAttendance } from './attendanceContext'
import { applicationPeriod, applicationTitle, DECISION_LABELS, formatWithdrawalTime } from './format'
import { leaveQuotaHours, usesPersonalLeaveQuota } from './leavePolicy'
import type { AttendanceRequest } from './model'
import { applicationCounts } from './queries'

export function EmployeeApplicationsDialog({
  view,
  pending,
  withdrawn,
  onClose,
}: {
  view: 'pending' | 'pending-leave' | 'withdrawn' | 'processed'
  pending: AttendanceRequest[]
  withdrawn: AttendanceRequest[]
  onClose: () => void
}) {
  const { currentUser } = useCurrentUser()
  const { snapshot, store, issues, limited, leaveOperations } = useAttendance()
  const pendingList = useRef<HTMLUListElement>(null)
  const returnFocusId = useRef<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, startSaving] = useTransition()
  const selected = selectedId
    ? snapshot.requests.find((request) => request.id === selectedId && request.employeeId === currentUser.id)
    : null

  // 清單暫時移除這筆申請時，一併結束確認，避免資料恢復後自行重開。
  if (selectedId && !selected) setSelectedId(null)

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

  if (selected) {
    const { application } = selected
    const label = application.type === 'leave' ? '請假' : '補登'
    const status = selected.decision?.status
    const operation = leaveOperations?.get(selected.id)
    const hasReservedHours =
      application.type === 'leave' &&
      !store.remote &&
      !status &&
      usesPersonalLeaveQuota(application.leaveType) &&
      leaveQuotaHours(application) > 0
    return (
      <AttendanceDialog
        title={status ? DECISION_LABELS[status] : `確定撤回${label}？`}
        onClose={back}
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={back}>
              {status ? '返回清單' : '取消'}
            </Button>
            {!status && (
              <Button
                variant="danger"
                disabled={saving || Boolean(operation)}
                aria-busy={saving}
                onClick={() => {
                  startSaving(async () => {
                    const message = await withdrawApplication(store, currentUser, selected.id, application.type)
                    setError(message)
                    if (!message) {
                      setSelectedId(null)
                      setNotice(label + '已撤回。')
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
            <p>
              這筆{label}申請{DECISION_LABELS[status]}。
            </p>
            {selected.decision?.status === 'rejected' && (
              <div className="rounded border border-line p-3">
                <p className="font-bold text-ink">駁回原因</p>
                <p className="mt-1 wrap-anywhere whitespace-pre-wrap">{selected.decision.reason}</p>
              </div>
            )}
          </div>
        ) : (
          <p className="mt-4 text-sm text-ink-2">
            撤回後，這筆{label}申請會從待審核清單移除。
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
                撤回時間{' '}
                {request.decision.decidedAt ? (
                  <time dateTime={request.decision.decidedAt}>{formatWithdrawalTime(request.decision.decidedAt)}</time>
                ) : (
                  '未提供'
                )}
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

  const historyIncomplete = issues?.personalLeaves || issues?.personalCorrections || limited?.personalLeaves || limited?.personalCorrections
  if (view === 'processed') {
    const processed = snapshot.requests.filter(
      (request) => request.employeeId === currentUser.id && request.decision && request.decision.status !== 'withdrawn',
    )
    return (
      <AttendanceDialog title="審核結果" onClose={onClose} footer={closeButton}>
        <AttendanceLoadStatus sources={['personalLeaves', 'personalCorrections']} />
        {!historyIncomplete && processed.length === 0 && <p role="status">審核結果已更新，目前沒有可顯示的紀錄。</p>}
        <ul className="space-y-3">
          {processed.map((request) => (
            <li key={request.id} className="rounded border border-line p-3">
              <ApplicationSummary request={request} />
              {request.decision && <p className="mt-2 font-bold">{DECISION_LABELS[request.decision.status]}</p>}
              {request.decision?.status === 'rejected' && (
                <p className="wrap-anywhere whitespace-pre-wrap">駁回原因：{request.decision.reason}</p>
              )}
            </li>
          ))}
        </ul>
      </AttendanceDialog>
    )
  }
  if (view === 'withdrawn') {
    return (
      <AttendanceDialog title="撤回紀錄" onClose={onClose} footer={closeButton}>
        <AttendanceLoadStatus sources={['personalLeaves', 'personalCorrections']} />
        {(!historyIncomplete || withdrawn.length > 0) && (
          <p className="mb-3 font-mono text-sm text-ink-2 tabular-nums">
            {historyIncomplete ? '已載入' : '共'} {withdrawn.length} 筆
          </p>
        )}
        {history}
      </AttendanceDialog>
    )
  }

  const leaveOnly = view === 'pending-leave'
  const incomplete =
    issues?.personalLeaves || limited?.personalLeaves || (!leaveOnly && (issues?.personalCorrections || limited?.personalCorrections))
  const { pendingCount, syncing } = applicationCounts(pending)
  return (
    <AttendanceDialog title={leaveOnly ? '待審核請假' : '待審核申請'} onClose={onClose} footer={closeButton}>
      {error && <FieldError>{error}</FieldError>}
      {notice && (
        <p role="status" className="mb-3 rounded bg-teal-50 px-3 py-2 text-sm font-bold text-teal-800">
          {notice}
        </p>
      )}
      <AttendanceLoadStatus sources={leaveOnly ? ['personalLeaves'] : ['personalLeaves', 'personalCorrections']} />
      {(!incomplete || pending.length > 0) && (
        <p className="mb-3 font-mono text-sm text-ink-2 tabular-nums">
          {incomplete ? '已載入' : '共'} {pendingCount} 筆{syncing > 0 && `，另有 ${syncing} 筆狀態同步中`}
        </p>
      )}
      {pending.length === 0 ? (
        !incomplete && <p>{leaveOnly ? '目前沒有待審核請假。' : '目前沒有待審核申請。'}</p>
      ) : (
        <ul ref={pendingList} className="space-y-2">
          {pending.map((request) => (
            <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-line px-4 py-3">
              <ApplicationSummary request={request} />
              <div className="flex flex-wrap items-center gap-2">
                <AttendanceTag tone="pending">{request.remote?.awaitingStatus ? '暫時無法確認' : '待審核'}</AttendanceTag>
                <Button
                  data-request-id={request.id}
                  disabled={leaveOperations?.has(request.id)}
                  variant="text"
                  aria-label={`撤回${request.application.type === 'leave' ? '請假 ' + request.application.leaveType : '補登'} ${applicationPeriod(request.application)}`}
                  onClick={() => {
                    returnFocusId.current = request.id
                    setError('')
                    setNotice('')
                    setSelectedId(request.id)
                  }}
                >
                  {request.application.type === 'leave' ? '撤回請假' : '撤回補登'}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!leaveOnly && withdrawn.length > 0 && (
        <details className="mt-5 border-t border-line pt-3" open={notice ? true : undefined}>
          <summary className="cursor-pointer text-sm font-bold">
            撤回紀錄（{historyIncomplete ? '已載入 ' : ''}
            {withdrawn.length} 筆）
          </summary>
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
      {application.type === 'leave' && (request.remote || application.proof) && <RequestAttachments request={request} editable />}
    </div>
  )
}
