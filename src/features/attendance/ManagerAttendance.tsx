import { useState, useTransition } from 'react'
import { Button } from '../../components/ui/Button'
import { FieldError } from '../../components/ui/FieldError'
import { TextArea } from '../../components/ui/TextArea'
import { useCurrentUser } from '../../auth/currentUserContext'
import { mockUsers } from '../../mocks/users'
import { AttendanceDialog } from './AttendanceDialog'
import { AttendanceLoadStatus } from './AttendanceLoadStatus'
import { AttendanceRecords } from './AttendanceRecords'
import { AttendanceRequestTable } from './AttendanceRequestTable'
import { AttendanceTag } from './AttendanceTag'
import { RequestAttachments, type AttachmentCheck } from './RequestAttachments'
import { listAttachments, sameAttachments } from './attachments'
import { reviewRequest, type ReviewChoice } from './actions'
import { useAttendance } from './attendanceContext'
import {
  applicationPeriod,
  correctionLabel,
  DECISION_LABELS,
  formatLeaveQuotaHours,
  formatSubmittedDate,
  formatWithdrawalTime,
} from './format'
import { firstLeaveDate, usesPersonalLeaveQuota } from './leavePolicy'
import type { AttendanceRequest } from './model'
import { attendanceForEmployee, canReview, newestApplicationFirst, newestDecisionFirst, pendingLeaveRequests } from './queries'

function sameLeaveForReview(previous: AttendanceRequest, current: AttendanceRequest | undefined) {
  if (!current?.remote?.reviewer || current.decision || !previous.remote) return false
  const before = previous.application
  const after = current.application
  return (
    before.type === 'leave' &&
    after.type === 'leave' &&
    previous.employeeId === current.employeeId &&
    previous.submittedAt === current.submittedAt &&
    before.leaveType === after.leaveType &&
    before.start === after.start &&
    before.end === after.end &&
    before.reason === after.reason &&
    previous.remote.name === current.remote.name &&
    previous.remote.department === current.remote.department &&
    previous.remote.hours === current.remote.hours &&
    previous.remote.requiresAttachment === current.remote.requiresAttachment &&
    previous.remote.attachmentCount === current.remote.attachmentCount
  )
}

function applicantName(request: AttendanceRequest) {
  if (request.remote) return request.remote.name
  const id = request.employeeId
  return mockUsers.find((user) => user.id === id)?.name ?? '未知申請人'
}

export function ManagerAttendance({ leaveOnly, onShowAll }: { leaveOnly: boolean; onShowAll: () => void }) {
  const { currentUser } = useCurrentUser()
  const { snapshot, issues, limited, lastReview } = useAttendance()
  const pendingIncomplete =
    issues?.pendingLeaves || limited?.pendingLeaves || (!leaveOnly && (issues?.pendingCorrections || limited?.pendingCorrections))
  const historyIncomplete =
    issues?.processedLeaves || issues?.processedCorrections || limited?.processedLeaves || limited?.processedCorrections
  const reviewerLabel = currentUser.role === 'admin' ? '管理員' : '人資主管'
  const [openedId, setOpenedId] = useState<string | null>(null)
  const [unavailableId, setUnavailableId] = useState<string | null>(null)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const eligible = snapshot.requests.filter((request) => canReview(currentUser, request))
  const pending = leaveOnly
    ? pendingLeaveRequests(snapshot, currentUser)
    : eligible.filter((request) => !request.decision).sort(newestApplicationFirst)
  const pendingTitle = leaveOnly ? '待審核請假' : '待審核申請'
  const history = eligible.filter((request) => request.decision).sort(newestDecisionFirst)
  const selected = eligible.find((request) => request.id === openedId)
  // 申請離開可見清單後，只保留提示或審核回執。重取權限後需由主管重新選單。
  if (openedId && !selected) {
    setUnavailableId(openedId)
    setOpenedId(null)
  }
  function close() {
    setOpenedId(null)
    setUnavailableId(null)
  }
  const preview = eligible.find((request) => request.id === previewId && request.decision?.status === 'approved')
  const openPreview = (id: string) => {
    close()
    setPreviewId(id)
  }

  if (preview) {
    const { application } = preview
    const attendance = attendanceForEmployee(snapshot, preview.employeeId)
    const date = application.type === 'correction' ? application.date : firstLeaveDate(application)
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[28px] leading-9 font-black">{applicantName(preview)}的出缺勤紀錄</h1>
            <p className="mt-1 text-sm text-ink-2">{reviewerLabel}唯讀預覽</p>
          </div>
          <Button type="button" variant="secondary" className="attendance-review-action" onClick={() => setPreviewId(null)}>
            返回審核清單
          </Button>
        </div>
        <AttendanceRecords key={preview.id} records={attendance.records} focusDate={date} />
      </>
    )
  }

  return (
    <>
      <h1 className="text-[28px] leading-9 font-black">出缺勤審核管理（{reviewerLabel}）</h1>
      <section className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-ink pb-3">
          <h2 className="text-xl leading-7 font-black">{pendingTitle}</h2>
          {leaveOnly && (
            <Button variant="text" className="attendance-review-action" onClick={onShowAll}>
              查看全部待審核申請
            </Button>
          )}
        </div>
        <AttendanceLoadStatus sources={leaveOnly ? ['pendingLeaves'] : ['pendingLeaves', 'pendingCorrections']} />
        {(!pendingIncomplete || pending.length > 0) && (
          <AttendanceRequestTable
            label={pendingTitle}
            requests={pending}
            showDepartment
            action={(request) => (
              <Button type="button" aria-haspopup="dialog" variant="secondary" onClick={() => setOpenedId(request.id)}>
                查看詳情
              </Button>
            )}
          />
        )}
        {pending.length > 0 && (
          <p className="font-mono tabular-nums mt-4 text-center text-sm text-ink-2">
            {pendingIncomplete ? '已載入' : '共'} {pending.length} 筆
          </p>
        )}
      </section>
      {!leaveOnly && (history.length > 0 || historyIncomplete) && (
        <section className="mt-8">
          <h2 className="border-b-2 border-ink pb-3 text-xl leading-7 font-black">審核紀錄</h2>
          <AttendanceLoadStatus sources={['processedLeaves', 'processedCorrections']} />
          {history.length > 0 && (
            <AttendanceRequestTable
              label="審核紀錄"
              requests={history}
              showDepartment
              action={(request) =>
                request.decision?.status === 'approved' && !request.remote ? (
                  <Button type="button" variant="secondary" onClick={() => openPreview(request.id)}>
                    查看出勤紀錄
                  </Button>
                ) : (
                  <Button type="button" aria-haspopup="dialog" variant="secondary" onClick={() => setOpenedId(request.id)}>
                    {request.decision?.status === 'approved'
                      ? '查看詳情'
                      : request.decision?.status === 'withdrawn'
                        ? '查看撤回紀錄'
                        : '查看駁回原因'}
                  </Button>
                )
              }
            />
          )}
        </section>
      )}
      {selected ? (
        <ReviewDialog key={selected.id} request={selected} onClose={close} onPreview={() => openPreview(selected.id)} />
      ) : unavailableId && lastReview?.id === unavailableId ? (
        <AttendanceDialog
          title={DECISION_LABELS[lastReview.status]}
          onClose={close}
          footer={
            <Button type="button" onClick={close}>
              返回審核清單
            </Button>
          }
        >
          <p role="status">已成功送出審核結果，目前無法顯示審核紀錄。</p>
        </AttendanceDialog>
      ) : (
        unavailableId && (
          <AttendanceDialog
            title="申請清單已變更"
            onClose={close}
            footer={
              <Button type="button" onClick={close}>
                返回審核清單
              </Button>
            }
          >
            <p>這筆申請已無法審核，請返回審核清單確認最新狀態。</p>
          </AttendanceDialog>
        )
      )}
    </>
  )
}

function ReviewDialog({ request, onClose, onPreview }: { request: AttendanceRequest; onClose: () => void; onPreview: () => void }) {
  const { currentUser } = useCurrentUser()
  const { store, issues } = useAttendance()
  const [screen, setScreen] = useState<'detail' | 'approve' | 'reject' | 'confirmReject'>('detail')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [saving, startSaving] = useTransition()
  const { application, decision } = request
  const [fileCheck, setFileCheck] = useState<AttachmentCheck>()
  const [reviewedLeave, setReviewedLeave] = useState<AttendanceRequest>()
  const required = request.remote?.requiresAttachment
  const count = request.remote?.attachmentCount ?? 0
  // 同一單號的附件件數可能先歸零再恢復，舊清單的驗證不能沿用。
  if (fileCheck && fileCheck.files.length !== count) setFileCheck(undefined)
  const listIncomplete = count > 0 && !fileCheck
  const missingProof = required && (!count || !fileCheck?.ready)
  const changed = Boolean(reviewedLeave && !sameLeaveForReview(reviewedLeave, request))
  const source = application.type === 'leave' ? 'pendingLeaves' : 'pendingCorrections'
  const blocked = Boolean(request.remote && issues?.[source])
  const reviewStatus = blocked && <AttendanceLoadStatus sources={[source]} />
  const changeNotice = (changed || listIncomplete) && <FieldError>申請內容或證明文件已變更，請返回申請詳情重新確認。</FieldError>
  const summary = (
    <>
      <p className="font-bold">
        {applicantName(request)}｜{application.type === 'leave' ? '請假' : '補登'}
      </p>
      <p className="font-mono tabular-nums mt-1 text-sm text-ink-2">{applicationPeriod(application)}</p>
    </>
  )

  function open(next: typeof screen) {
    if (saving) return
    setError('')
    if (next === 'detail') {
      setFileCheck(undefined)
      setReviewedLeave(undefined)
    } else if (screen === 'detail' && request.remote && application.type === 'leave') {
      setReviewedLeave(request)
    }
    setScreen(next)
  }

  function decide(choice: ReviewChoice) {
    if (saving || blocked || changed || listIncomplete || (choice.status === 'approved' && missingProof)) return
    startSaving(async () => {
      // 選填附件或原本沒有附件，也可能在核准或駁回前由申請人補傳。
      if (request.remote && application.type === 'leave') {
        try {
          const currentRequest = () => store.getState().snapshot.requests.find((item) => item.id === request.id)
          let latest = await listAttachments(request.remote.id)
          const current = currentRequest()
          if (current !== request && sameLeaveForReview(request, current)) {
            latest = await listAttachments(request.remote.id)
          }
          if (!sameLeaveForReview(request, current) || currentRequest() !== current || !sameAttachments(fileCheck?.files ?? [], latest)) {
            setScreen('detail')
            setReviewedLeave(undefined)
            setError('證明文件已變更，請重新確認附件後再審核。')
            if (latest.length !== count) void store.remote?.retry('pendingLeaves')
            return
          }
        } catch {
          setScreen('detail')
          setReviewedLeave(undefined)
          setError('無法確認最新證明文件，請重新檢查附件後再審核。')
          return
        }
      }
      setError(await reviewRequest(store, currentUser, request.id, choice))
    })
  }

  if (decision) {
    return (
      <AttendanceDialog
        title={DECISION_LABELS[decision.status]}
        onClose={onClose}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              返回審核清單
            </Button>
            {decision.status === 'approved' && !request.remote && (
              <Button type="button" className="min-w-28" onClick={onPreview}>
                預覽出勤結果
              </Button>
            )}
          </>
        }
      >
        {summary}
        {request.remote && <RequestDetails request={request} />}
        {decision.status === 'rejected' && (
          <div className="mt-4 rounded border border-line p-3 text-sm">
            <p className="font-bold">駁回原因</p>
            <p className="mt-1 wrap-anywhere whitespace-pre-wrap">{decision.reason}</p>
          </div>
        )}
        {decision.status === 'approved' && (
          <p className="mt-4 text-sm text-ink-2">
            {application.type === 'leave' ? `請假時段已標記為${application.leaveType}。` : '已更新缺漏的打卡時間。'}
          </p>
        )}
        {decision.status === 'withdrawn' && (
          <p className="mt-4 text-sm text-ink-2">
            撤回時間 {decision.decidedAt ? <time dateTime={decision.decidedAt}>{formatWithdrawalTime(decision.decidedAt)}</time> : '未提供'}
          </p>
        )}
      </AttendanceDialog>
    )
  }

  if (screen === 'approve') {
    const back = () => open('detail')
    return (
      <AttendanceDialog
        title="確認核准申請？"
        onClose={back}
        footer={
          <>
            <Button type="button" variant="secondary" disabled={saving} onClick={back}>
              取消
            </Button>
            <Button
              type="button"
              className="min-w-28"
              disabled={saving || blocked || changed || listIncomplete || missingProof}
              aria-busy={saving}
              onClick={() => decide({ status: 'approved' })}
            >
              {saving ? '儲存中…' : '確認核准'}
            </Button>
          </>
        }
      >
        {summary}
        {reviewStatus}
        {changeNotice}
        <p className="mt-4 text-sm text-ink-2">核准後將更新出勤紀錄並通知申請人。</p>
        {error && <FieldError>{error}</FieldError>}
      </AttendanceDialog>
    )
  }

  if (screen === 'reject') {
    const back = () => open('detail')
    return (
      <AttendanceDialog
        title="駁回申請"
        onClose={back}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={back}>
              取消
            </Button>
            <Button
              type="button"
              variant="danger"
              className="min-w-28"
              disabled={blocked || changed || listIncomplete}
              onClick={() => {
                if (request.remote && reason.trim().length > 500) setError('駁回原因最多 500 字。')
                else if (reason.trim()) open('confirmReject')
                else setError('請輸入駁回原因。')
              }}
            >
              確認駁回
            </Button>
          </>
        }
      >
        {summary}
        {reviewStatus}
        {changeNotice}
        <TextArea
          label="駁回原因 *"
          className="mt-4"
          name="rejectionReason"
          maxLength={request.remote ? 500 : undefined}
          rows={3}
          style={{ height: '6rem' }}
          required
          placeholder="請輸入駁回原因"
          error={error}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value)
            setError('')
          }}
        />
        <p className="mt-2 text-xs text-ink-2">原因將隨審核結果通知申請人。</p>
      </AttendanceDialog>
    )
  }

  if (screen === 'confirmReject') {
    const back = () => open(changed || listIncomplete ? 'detail' : 'reject')
    return (
      <AttendanceDialog
        title="確定駁回？"
        onClose={back}
        footer={
          <>
            <Button type="button" variant="secondary" disabled={saving} onClick={back}>
              取消
            </Button>
            <Button
              type="button"
              variant="danger"
              className="min-w-28"
              disabled={saving || blocked || changed || listIncomplete}
              aria-busy={saving}
              onClick={() => decide({ status: 'rejected', reason })}
            >
              {saving ? '儲存中…' : '確定駁回'}
            </Button>
          </>
        }
      >
        {summary}
        {reviewStatus}
        {changeNotice}
        <div className="mt-4 rounded border border-line p-3 text-sm">
          <p className="font-bold">駁回原因</p>
          <p className="mt-1 wrap-anywhere whitespace-pre-wrap">{reason.trim()}</p>
        </div>
        {error && <FieldError>{error}</FieldError>}
      </AttendanceDialog>
    )
  }

  return (
    <AttendanceDialog
      title="申請詳情"
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" className="mr-auto" onClick={onClose}>
            關閉
          </Button>
          <Button type="button" variant="danger" className="min-w-28" disabled={blocked} onClick={() => open('reject')}>
            駁回
          </Button>
          <Button type="button" className="min-w-28" disabled={blocked || listIncomplete || missingProof} onClick={() => open('approve')}>
            核准
          </Button>
        </>
      }
    >
      {reviewStatus}
      <RequestDetails request={request} onFilesLoaded={setFileCheck} />
      {error && <FieldError>{error}</FieldError>}
      {required && !count && <FieldError>待申請人補傳證明文件後才能核准。</FieldError>}
      <p className="mt-4 text-sm text-ink-2">核准後將更新出勤紀錄，並通知申請人。</p>
    </AttendanceDialog>
  )
}

function RequestDetails({
  request,
  onFilesLoaded,
}: {
  request: AttendanceRequest
  onFilesLoaded?: (check: AttachmentCheck | undefined) => void
}) {
  const { application } = request
  return (
    <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-3 text-sm [&_dt]:text-ink-2">
      <dt>申請人</dt>
      <dd className="font-bold">{applicantName(request)}</dd>
      <dt>類型</dt>
      <dd>{application.type === 'leave' ? '請假' : '補登'}</dd>
      <dt>{application.type === 'leave' ? '請假日期／時間' : '補登日期／時間'}</dt>
      <dd className="font-mono tabular-nums">{applicationPeriod(application)}</dd>
      <dt>送出日期</dt>
      <dd className="font-mono tabular-nums">{formatSubmittedDate(request.submittedAt)}</dd>
      {application.type === 'leave' ? (
        <>
          <dt>假別</dt>
          <dd>{application.leaveType}</dd>
          {request.remote && (
            <>
              <dt>請假時數</dt>
              <dd>{request.remote.hours} 小時</dd>
            </>
          )}
          {!request.remote && usesPersonalLeaveQuota(application.leaveType) && (
            <>
              <dt>示範扣帳時數</dt>
              <dd>{formatLeaveQuotaHours(application)}</dd>
            </>
          )}
          {application.leaveType === '補休' && (
            <>
              <dt>補休額度</dt>
              <dd>請向人資確認加班補休餘額。</dd>
            </>
          )}
          <dt>請假原因</dt>
          <dd className="wrap-anywhere whitespace-pre-wrap">{application.reason || '—'}</dd>
          <dt>證明文件</dt>
          <dd>
            <RequestAttachments key={request.remote?.attachmentCount} request={request} onFilesLoaded={onFilesLoaded} />
          </dd>
        </>
      ) : (
        <>
          {application.reason && (
            <>
              <dt>補登原因</dt>
              <dd className="wrap-anywhere whitespace-pre-wrap">{application.reason}</dd>
            </>
          )}
          <dt>打卡異常</dt>
          <dd>
            <AttendanceTag tone="missing">缺{correctionLabel(application)}打卡</AttendanceTag>
          </dd>
        </>
      )}
    </dl>
  )
}
