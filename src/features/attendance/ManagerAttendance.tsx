import { useState, useTransition, type ReactNode } from 'react'
import { Button } from '../../components/ui/Button'
import { FieldError } from '../../components/ui/FieldError'
import { TextArea } from '../../components/ui/TextArea'
import { useCurrentUser } from '../../auth/currentUserContext'
import { mockUsers } from '../../mocks/users'
import { AttendanceDialog } from './AttendanceDialog'
import { AttendanceRecords } from './AttendanceRecords'
import { AttendanceTag } from './AttendanceTag'
import { ProofButton } from './ProofButton'
import { reviewRequest, type ReviewChoice } from './actions'
import { useAttendance } from './attendanceContext'
import { applicationPeriod, DECISION_LABELS, formatDemoWorkHours, formatSubmittedDate } from './format'
import { firstLeaveDate, usesPersonalLeaveQuota } from './leavePolicy'
import { PUNCH_LABELS, type AttendanceRequest } from './model'
import { attendanceForEmployee, canReview, newestApplicationFirst, newestDecisionFirst, pendingLeaveRequests } from './queries'

const decisionTone = { approved: 'approved', rejected: 'missing', withdrawn: 'withdrawn' } as const

function employeeName(id: number) {
  return mockUsers.find((user) => user.id === id)?.name ?? '未知員工'
}

export function ManagerAttendance({ leaveOnly, onShowAll }: { leaveOnly: boolean; onShowAll: () => void }) {
  const { currentUser } = useCurrentUser()
  const { snapshot } = useAttendance()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const eligible = snapshot.requests.filter((request) => canReview(currentUser, request))
  const pending = leaveOnly
    ? pendingLeaveRequests(snapshot, currentUser)
    : eligible.filter((request) => !request.decision).sort(newestApplicationFirst)
  const pendingTitle = leaveOnly ? '待審核請假' : '待審核申請'
  const history = eligible.filter((request) => request.decision).sort(newestDecisionFirst)
  const selected = eligible.find((request) => request.id === selectedId)
  const close = () => setSelectedId(null)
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
            <h1 className="text-[28px] leading-9 font-black">{employeeName(preview.employeeId)}的出缺勤紀錄</h1>
            <p className="mt-1 text-sm text-ink-2">主管唯讀預覽</p>
          </div>
          <Button type="button" variant="secondary" onClick={() => setPreviewId(null)}>
            返回審核清單
          </Button>
        </div>
        <AttendanceRecords key={preview.id} records={attendance.records} focusDate={date} />
      </>
    )
  }

  return (
    <>
      <h1 className="text-[28px] leading-9 font-black">出缺勤審核管理（主管）</h1>
      <section className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-ink pb-3">
          <h2 className="text-xl leading-7 font-black">{pendingTitle}</h2>
          {leaveOnly && (
            <Button variant="text" onClick={onShowAll}>
              查看全部待審核申請
            </Button>
          )}
        </div>
        <ReviewTable
          label={pendingTitle}
          requests={pending}
          action={(request) => (
            <Button type="button" aria-haspopup="dialog" variant="secondary" onClick={() => setSelectedId(request.id)}>
              查看詳情
            </Button>
          )}
        />
        {pending.length > 0 && <p className="font-mono tabular-nums mt-4 text-center text-sm text-ink-2">共 {pending.length} 筆</p>}
      </section>
      {!leaveOnly && history.length > 0 && (
        <section className="mt-8">
          <h2 className="border-b-2 border-ink pb-3 text-xl leading-7 font-black">審核紀錄</h2>
          <ReviewTable
            label="審核紀錄"
            requests={history}
            action={(request) =>
              request.decision?.status === 'approved' ? (
                <Button type="button" variant="secondary" onClick={() => openPreview(request.id)}>
                  查看員工出勤
                </Button>
              ) : (
                <Button type="button" aria-haspopup="dialog" variant="secondary" onClick={() => setSelectedId(request.id)}>
                  {request.decision?.status === 'withdrawn' ? '查看撤回紀錄' : '查看駁回原因'}
                </Button>
              )
            }
          />
        </section>
      )}
      {selected && <ReviewDialog key={selected.id} request={selected} onClose={close} onPreview={() => openPreview(selected.id)} />}
    </>
  )
}

function ReviewTable({
  label,
  requests,
  action,
}: {
  label: string
  requests: AttendanceRequest[]
  action: (request: AttendanceRequest) => ReactNode
}) {
  return (
    <div className="mt-3.5 overflow-x-auto border-x border-t border-line">
      <table
        aria-label={label}
        className="w-full border-collapse [&_th]:bg-paper-soft [&_th]:font-bold [&_tr>*]:h-12 [&_tr>*]:border-b [&_tr>*]:border-line [&_tr>*]:px-4 [&_tr>*]:py-1 [&_tr>*]:text-left [&_tr>*]:align-middle min-w-[900px] table-fixed"
      >
        <thead>
          <tr>
            <th scope="col" className="w-[14.7%]">
              申請人
            </th>
            <th scope="col" className="w-[12.2%]">
              類型
            </th>
            <th scope="col" className="w-[23.1%]">
              日期／時間
            </th>
            <th scope="col" className="w-[16.4%]">
              送出日期
            </th>
            <th scope="col" className="w-[14%]">
              狀態
            </th>
            <th scope="col">操作</th>
          </tr>
        </thead>
        <tbody>
          {requests.map((request) => {
            const { application, decision } = request
            const kind = application.type === 'leave' ? '請假' : '補登'
            const subtype = application.type === 'leave' ? application.leaveType : PUNCH_LABELS[application.punch]
            return (
              <tr key={request.id}>
                <td className="font-bold">{employeeName(request.employeeId)}</td>
                <td>{decision ? `${kind}｜${subtype}` : kind}</td>
                <td className="font-mono tabular-nums">{applicationPeriod(application, !decision)}</td>
                <td className="font-mono tabular-nums">{formatSubmittedDate(request.submittedAt, true)}</td>
                <td>
                  {decision ? (
                    <AttendanceTag tone={decisionTone[decision.status]}>{DECISION_LABELS[decision.status]}</AttendanceTag>
                  ) : (
                    <AttendanceTag tone="pending">待審核</AttendanceTag>
                  )}
                </td>
                <td>{action(request)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {requests.length === 0 && <p className="border-b border-line p-6 text-sm text-ink-2">目前沒有{label}。</p>}
    </div>
  )
}

function ReviewDialog({ request, onClose, onPreview }: { request: AttendanceRequest; onClose: () => void; onPreview: () => void }) {
  const { currentUser } = useCurrentUser()
  const { store } = useAttendance()
  const [screen, setScreen] = useState<'detail' | 'approve' | 'reject' | 'confirmReject'>('detail')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [saving, startSaving] = useTransition()
  const { application, decision } = request
  const summary = (
    <>
      <p className="font-bold">
        {employeeName(request.employeeId)}｜{application.type === 'leave' ? '請假' : '補登'}
      </p>
      <p className="font-mono tabular-nums mt-1 text-sm text-ink-2">{applicationPeriod(application)}</p>
    </>
  )

  function open(next: typeof screen) {
    if (saving) return
    setError('')
    setScreen(next)
  }

  function decide(choice: ReviewChoice) {
    startSaving(async () => {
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
            {decision.status === 'approved' && (
              <Button type="button" className="min-w-28" onClick={onPreview}>
                預覽員工結果
              </Button>
            )}
          </>
        }
      >
        {summary}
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
            撤回日期 <time dateTime={decision.decidedAt}>{formatSubmittedDate(decision.decidedAt)}</time>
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
            <Button type="button" className="min-w-28" disabled={saving} aria-busy={saving} onClick={() => decide({ status: 'approved' })}>
              {saving ? '儲存中…' : '確認核准'}
            </Button>
          </>
        }
      >
        {summary}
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
              onClick={() => {
                if (reason.trim()) open('confirmReject')
                else setError('請輸入駁回原因。')
              }}
            >
              確認駁回
            </Button>
          </>
        }
      >
        {summary}
        <TextArea
          label="駁回原因 *"
          className="mt-4"
          name="rejectionReason"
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
    const back = () => open('reject')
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
              disabled={saving}
              aria-busy={saving}
              onClick={() => decide({ status: 'rejected', reason })}
            >
              {saving ? '儲存中…' : '確定駁回'}
            </Button>
          </>
        }
      >
        {summary}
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
          <Button type="button" variant="danger" className="min-w-28" onClick={() => open('reject')}>
            駁回
          </Button>
          <Button type="button" className="min-w-28" onClick={() => open('approve')}>
            核准
          </Button>
        </>
      }
    >
      <RequestDetails request={request} />
      <p className="mt-4 text-sm text-ink-2">核准後將更新出勤紀錄，並通知申請人。</p>
    </AttendanceDialog>
  )
}

function RequestDetails({ request }: { request: AttendanceRequest }) {
  const { application } = request
  return (
    <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-3 text-sm [&_dt]:text-ink-2">
      <dt>申請人</dt>
      <dd className="font-bold">{employeeName(request.employeeId)}</dd>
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
          {usesPersonalLeaveQuota(application.leaveType) && (
            <>
              <dt>示範扣帳時數</dt>
              <dd>{formatDemoWorkHours(application.start, application.end)}</dd>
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
          <dd>{application.proof ? <ProofButton proof={application.proof} /> : '—'}</dd>
        </>
      ) : (
        <>
          <dt>打卡異常</dt>
          <dd>
            <AttendanceTag tone="missing">缺{PUNCH_LABELS[application.punch]}打卡</AttendanceTag>
          </dd>
        </>
      )}
    </dl>
  )
}
