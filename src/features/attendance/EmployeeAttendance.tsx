import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { useCurrentUser } from '../../auth/currentUserContext'
import { AttendanceDialog } from './AttendanceDialog'
import { AttendanceRecords } from './AttendanceRecords'
import { AttendanceTag } from './AttendanceTag'
import { CorrectionDialog } from './CorrectionDialog'
import { LeaveDialog } from './LeaveDialog'
import { ProofButton } from './ProofButton'
import { useAttendance } from './attendanceContext'
import { applicationPeriod, applicationTitle } from './format'
import { DEMO_MONTH, type Punch } from './model'
import { attendanceForEmployee, pendingLeaveRequests } from './queries'

export function EmployeeAttendance({
  showPending,
  leaveOnly,
  onClosePending,
}: {
  showPending: boolean
  leaveOnly: boolean
  onClosePending: () => void
}) {
  const { currentUser } = useCurrentUser()
  const { snapshot } = useAttendance()
  const [pendingOpen, setPendingOpen] = useState(false)
  const closePending = () => {
    setPendingOpen(false)
    if (showPending) onClosePending()
  }
  const [correction, setCorrection] = useState<{ date: string; punch: Punch } | null>(null)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const attendance = attendanceForEmployee(snapshot, currentUser.id)
  const { pending } = attendance
  const dialogRequests = leaveOnly ? pendingLeaveRequests(snapshot, currentUser) : pending
  if (currentUser.role === 'admin') {
    return (
      <>
        <h1 className="text-[28px] leading-9 font-black">出缺勤管理首頁</h1>
        <p className="mt-6 text-ink-2">目前沒有個人出勤紀錄。</p>
      </>
    )
  }
  return (
    <>
      <h1 className="text-[28px] leading-9 font-black">出缺勤管理首頁</h1>
      <section className="mt-6">
        <div className="flex min-h-9 items-center justify-between gap-4 border-b-2 border-ink pb-1.5">
          <h2 className="text-xl font-black">我的出缺勤</h2>
          <Button type="button" aria-label="請假申請" aria-haspopup="dialog" className="min-w-[132px]" onClick={() => setLeaveOpen(true)}>
            ＋ 請假申請
          </Button>
        </div>
        <div className="mt-3 grid grid-cols-1 divide-y divide-line rounded-lg border border-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <Summary label={`${Number(DEMO_MONTH.slice(5))} 月出勤`} value={`${attendance.completedDays} 天`} />
          <Summary label="異常紀錄" value={`${attendance.anomalies} 筆`} />
          <button
            className="min-h-[114px] rounded-r-lg px-6 py-5 text-left hover:bg-paper-soft"
            type="button"
            aria-label="待審核申請"
            aria-haspopup="dialog"
            onClick={() => setPendingOpen(true)}
          >
            <span className="block text-sm text-ink-2">待審核申請</span>
            <strong className="font-mono tabular-nums mt-2 block text-[28px] leading-[38px] font-bold">{pending.length} 筆</strong>
          </button>
        </div>
      </section>
      <AttendanceRecords records={attendance.records} pending={pending} onCorrection={(date, punch) => setCorrection({ date, punch })} />
      {correction && <CorrectionDialog {...correction} onClose={() => setCorrection(null)} />}
      {leaveOpen && <LeaveDialog onClose={() => setLeaveOpen(false)} />}
      {(pendingOpen || showPending) && (
        <AttendanceDialog
          title={leaveOnly ? '待審核請假' : '待審核申請'}
          onClose={closePending}
          footer={
            <Button variant="secondary" type="button" onClick={closePending}>
              關閉
            </Button>
          }
        >
          <p className="font-mono tabular-nums mb-3 text-sm text-ink-2">共 {dialogRequests.length} 筆</p>
          {dialogRequests.length === 0 ? (
            <p>{leaveOnly ? '目前沒有待審核請假。' : '目前沒有待審核申請。'}</p>
          ) : (
            <ul className="space-y-2">
              {dialogRequests.map((request) => (
                <li key={request.id} className="flex items-center justify-between gap-2 rounded border border-line px-4 py-3">
                  <div>
                    <p className="font-bold">{applicationTitle(request.application)}</p>
                    <p className="font-mono tabular-nums mt-1 text-sm text-ink-2">{applicationPeriod(request.application)}</p>
                    {request.application.type === 'leave' && request.application.proof && <ProofButton proof={request.application.proof} />}
                  </div>
                  <AttendanceTag tone="pending">待審核</AttendanceTag>
                </li>
              ))}
            </ul>
          )}
        </AttendanceDialog>
      )}
    </>
  )
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-6 py-5">
      <p className="text-sm text-ink-2">{label}</p>
      <p className="font-mono tabular-nums mt-2 text-[28px] leading-[38px] font-bold">{value}</p>
    </div>
  )
}
