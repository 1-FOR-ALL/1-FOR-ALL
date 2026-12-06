import { useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { mockUsers } from '../../mocks/users'
import { AttendanceDialog } from './AttendanceDialog'
import { AttendanceRecords } from './AttendanceRecords'
import { AttendanceTag } from './AttendanceTag'
import { ProofButton } from './ProofButton'
import { reviewRequest, type ReviewChoice } from './actions'
import { useAttendance } from './attendanceContext'
import { applicationPeriod, formatSubmittedDate } from './format'
import { PUNCH_LABELS, type AttendanceRequest } from './model'
import { attendanceForEmployee, canReview, newestApplicationFirst } from './queries'

function employeeName(id: number) {
  return mockUsers.find((user) => user.id === id)?.name ?? '未知員工'
}

export function ManagerAttendance() {
  const { currentUser } = useCurrentUser()
  const { snapshot } = useAttendance()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const eligible = snapshot.requests.filter((request) => canReview(currentUser, request))
  const pending = eligible.filter((request) => !request.decision).sort(newestApplicationFirst)
  const history = eligible.filter((request) => request.decision).sort((left, right) =>
    Date.parse(right.decision!.decidedAt) - Date.parse(left.decision!.decidedAt) || left.id.localeCompare(right.id),
  )
  const selected = eligible.find((request) => request.id === selectedId)
  const close = () => setSelectedId(null)
  const preview = eligible.find((request) => request.id === previewId && request.decision?.status === 'approved')
  const openPreview = (id: string) => { close(); setPreviewId(id) }

  if (preview) {
    const { application } = preview
    const attendance = attendanceForEmployee(snapshot, preview.employeeId)
    const date = application.type === 'correction' ? application.date : application.start.slice(0, 10)
    return <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-9 font-black">{employeeName(preview.employeeId)}的出缺勤紀錄</h1>
          <p className="mt-1 text-sm text-ink-2">主管唯讀預覽</p>
        </div>
        <button type="button" className="attendance-action" onClick={() => setPreviewId(null)}>返回審核清單</button>
      </div>
      <AttendanceRecords key={preview.id} records={attendance.records} focusDate={date} />
    </>
  }

  return (
    <>
      <h1 className="text-[28px] leading-9 font-black">出缺勤審核管理（主管）</h1>
      <section className="mt-6">
        <h2 className="border-b-2 border-ink pb-3 text-xl leading-7 font-black">待審核申請</h2>
        <ReviewTable label="待審核申請" requests={pending} action={(request) =>
          <button type="button" aria-haspopup="dialog" className="attendance-action" onClick={() => setSelectedId(request.id)}>查看詳情</button>
        } />
        {pending.length > 0 && <p className="attendance-number mt-4 text-center text-sm text-ink-2">共 {pending.length} 筆</p>}
      </section>
      {history.length > 0 && <section className="mt-8">
        <h2 className="border-b-2 border-ink pb-3 text-xl leading-7 font-black">審核紀錄</h2>
        <ReviewTable label="審核紀錄" requests={history} action={(request) =>
          request.decision?.status === 'approved'
            ? <button type="button" className="attendance-action" onClick={() => openPreview(request.id)}>查看員工出勤</button>
            : <button type="button" aria-haspopup="dialog" className="attendance-action" onClick={() => setSelectedId(request.id)}>查看駁回原因</button>
        } />
      </section>}
      {selected && <ReviewDialog key={selected.id} request={selected} onClose={close} onPreview={() => openPreview(selected.id)} />}
    </>
  )
}

function ReviewTable({ label, requests, action }: {
  label: string
  requests: AttendanceRequest[]
  action: (request: AttendanceRequest) => ReactNode
}) {
  return <div className="mt-3.5 overflow-x-auto border-x border-t border-line">
    <table aria-label={label} className="attendance-table min-w-[900px] table-fixed">
      <thead><tr><th scope="col" className="w-[14.7%]">申請人</th><th scope="col" className="w-[12.2%]">類型</th><th scope="col" className="w-[23.1%]">日期／時間</th><th scope="col" className="w-[16.4%]">送出日期</th><th scope="col" className="w-[14%]">狀態</th><th scope="col">操作</th></tr></thead>
      <tbody>
        {requests.map((request) => {
          const { application, decision } = request
          const kind = application.type === 'leave' ? '請假' : '補登'
          const subtype = application.type === 'leave' ? application.leaveType : PUNCH_LABELS[application.punch]
          return <tr key={request.id}>
            <td className="font-bold">{employeeName(request.employeeId)}</td>
            <td>{decision ? `${kind}｜${subtype}` : kind}</td>
            <td className="attendance-number">{applicationPeriod(application, !decision)}</td>
            <td className="attendance-number">{formatSubmittedDate(request.submittedAt, true)}</td>
            <td>{request.decision?.status === 'approved' ? <AttendanceTag tone="approved">已核准</AttendanceTag>
              : request.decision ? <AttendanceTag tone="missing">已駁回</AttendanceTag>
                : <AttendanceTag tone="pending">待審核</AttendanceTag>}</td>
            <td>{action(request)}</td>
          </tr>
        })}
      </tbody>
    </table>
    {requests.length === 0 && <p className="border-b border-line p-6 text-sm text-ink-2">目前沒有{label}。</p>}
  </div>
}

function ReviewDialog({ request, onClose, onPreview }: { request: AttendanceRequest; onClose: () => void; onPreview: () => void }) {
  const { currentUser } = useCurrentUser()
  const { store } = useAttendance()
  const [screen, setScreen] = useState<'detail' | 'approve' | 'reject' | 'confirmReject'>('detail')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const { application, decision } = request
  const summary = <>
    <p className="font-bold">{employeeName(request.employeeId)}｜{application.type === 'leave' ? '請假' : '補登'}</p>
    <p className="attendance-number mt-1 text-sm text-ink-2">{applicationPeriod(application)}</p>
  </>

  function open(next: typeof screen) {
    setError('')
    setScreen(next)
  }

  function decide(choice: ReviewChoice) {
    setError(reviewRequest(store, currentUser, request.id, choice))
  }

  if (decision) {
    return <AttendanceDialog title={decision.status === 'rejected' ? '已駁回' : '已核准'} onClose={onClose}
      footer={<>
        <button type="button" className="attendance-action" onClick={onClose}>返回審核清單</button>
        {decision.status === 'approved' && <button type="button" className="attendance-action attendance-action--primary" onClick={onPreview}>預覽員工結果</button>}
      </>}>
      {summary}
      {decision.status === 'rejected'
        ? <div className="mt-4 rounded border border-line p-3 text-sm">
          <p className="font-bold">駁回原因</p><p className="mt-1 wrap-anywhere whitespace-pre-wrap">{decision.reason}</p>
        </div>
        : <p className="mt-4 text-sm text-ink-2">{application.type === 'leave' ? `請假時段已標記為${application.leaveType}。` : '已更新缺漏的打卡時間。'}</p>}
    </AttendanceDialog>
  }

  if (screen === 'approve') {
    const back = () => open('detail')
    return <AttendanceDialog title="確認核准申請？" onClose={back}
      footer={<>
        <button type="button" className="attendance-action" onClick={back}>取消</button>
        <button type="button" className="attendance-action attendance-action--primary" onClick={() => decide({ status: 'approved' })}>確認核准</button>
      </>}>
      {summary}
      <p className="mt-4 text-sm text-ink-2">核准後將更新出勤紀錄並通知申請人。</p>
      {error && <p role="alert" className="mt-2 text-sm text-warning">{error}</p>}
    </AttendanceDialog>
  }

  if (screen === 'reject') {
    const back = () => open('detail')
    return <AttendanceDialog title="駁回申請" onClose={back}
      footer={<>
        <button type="button" className="attendance-action" onClick={back}>取消</button>
        <button type="button" className="attendance-action attendance-action--danger" onClick={() => {
          if (reason.trim()) open('confirmReject')
          else setError('請輸入駁回原因。')
        }}>確認駁回</button>
      </>}>
      {summary}
      <label className="attendance-field mt-4">駁回原因 *
        <textarea name="rejectionReason" rows={3} required placeholder="請輸入駁回原因"
          value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      {error && <p role="alert" className="mt-2 text-sm text-warning">{error}</p>}
      <p className="mt-2 text-xs text-ink-2">原因將隨審核結果通知申請人。</p>
    </AttendanceDialog>
  }

  if (screen === 'confirmReject') {
    const back = () => open('reject')
    return <AttendanceDialog title="確定駁回？" onClose={back}
      footer={<>
        <button type="button" className="attendance-action" onClick={back}>取消</button>
        <button type="button" className="attendance-action attendance-action--danger" onClick={() => decide({ status: 'rejected', reason })}>確定駁回</button>
      </>}>
      {summary}
      <div className="mt-4 rounded border border-line p-3 text-sm">
        <p className="font-bold">駁回原因</p><p className="mt-1 wrap-anywhere whitespace-pre-wrap">{reason.trim()}</p>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-warning">{error}</p>}
    </AttendanceDialog>
  }

  return <AttendanceDialog title="申請詳情" onClose={onClose}
    footer={<>
      <button type="button" className="attendance-action mr-auto" onClick={onClose}>關閉</button>
      <button type="button" className="attendance-action attendance-action--danger" onClick={() => open('reject')}>駁回</button>
      <button type="button" className="attendance-action attendance-action--primary" onClick={() => open('approve')}>核准</button>
    </>}>
    <RequestDetails request={request} />
    <p className="mt-4 text-sm text-ink-2">核准後將更新出勤紀錄，並通知申請人。</p>
  </AttendanceDialog>
}

function RequestDetails({ request }: { request: AttendanceRequest }) {
  const { application } = request
  return (
    <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-3 text-sm [&_dt]:text-ink-2">
      <dt>申請人</dt><dd className="font-bold">{employeeName(request.employeeId)}</dd>
      <dt>類型</dt><dd>{application.type === 'leave' ? '請假' : '補登'}</dd>
      <dt>{application.type === 'leave' ? '請假日期／時間' : '補登日期／時間'}</dt>
      <dd className="attendance-number">{applicationPeriod(application)}</dd>
      <dt>送出日期</dt><dd className="attendance-number">{formatSubmittedDate(request.submittedAt)}</dd>
      {application.type === 'leave' ? <>
        <dt>假別</dt><dd>{application.leaveType}</dd>
        <dt>請假原因</dt><dd className="wrap-anywhere whitespace-pre-wrap">{application.reason || '—'}</dd>
        <dt>證明文件</dt><dd>{application.proof ? <ProofButton proof={application.proof} /> : '—'}</dd>
      </> : <>
        <dt>打卡異常</dt><dd><AttendanceTag tone="missing">缺{PUNCH_LABELS[application.punch]}打卡</AttendanceTag></dd>
      </>}
    </dl>
  )
}
