import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { useCurrentUser } from '../../auth/currentUserContext'
import { AttendanceRecords } from './AttendanceRecords'
import { AttendanceSummary } from './AttendanceSummary'
import { CorrectionDialog } from './CorrectionDialog'
import { EmployeeApplicationsDialog } from './EmployeeApplicationsDialog'
import { LeaveDialog } from './LeaveDialog'
import { useAttendance } from './attendanceContext'
import { DEMO_MONTH, type Punch } from './model'
import { attendanceForEmployee } from './queries'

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
  const admin = currentUser.role === 'admin'
  const { snapshot } = useAttendance()
  const [applicationsView, setApplicationsView] = useState<'pending' | 'withdrawn' | null>(null)
  const [correction, setCorrection] = useState<{ date: string; punch: Punch } | null>(null)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const pendingApplicationsButton = useRef<HTMLButtonElement>(null)
  const focusPendingAfterClose = useRef(false)
  const attendance = attendanceForEmployee(snapshot, currentUser.id)
  const { pending, withdrawn } = attendance
  const dialogView = leaveOnly ? 'pending-leave' : showPending ? 'pending' : applicationsView
  const dialogRequests = leaveOnly ? pending.filter(({ application }) => application.type === 'leave') : pending

  useEffect(() => {
    if (dialogView || !focusPendingAfterClose.current) return
    focusPendingAfterClose.current = false
    pendingApplicationsButton.current?.focus()
  }, [dialogView])

  function closeApplications() {
    if (leaveOnly) focusPendingAfterClose.current = true
    setApplicationsView(null)
    if (showPending) onClosePending()
  }

  return (
    <>
      <h1 className="text-[28px] leading-9 font-black">出缺勤管理首頁</h1>
      <section className="mt-6">
        <div className="attendance-personal-heading flex min-h-9 items-center justify-between gap-4 border-b-2 border-ink pb-1.5">
          <h2 className="text-xl font-black">我的出缺勤</h2>
          <Button type="button" aria-label="請假申請" aria-haspopup="dialog" className="min-w-[132px]" onClick={() => setLeaveOpen(true)}>
            ＋ 請假申請
          </Button>
        </div>
        <div className="mt-3 grid grid-cols-1 divide-y divide-line rounded-lg border border-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <AttendanceSummary label={`${Number(DEMO_MONTH.slice(5))} 月出勤`} value={`${attendance.completedDays} 天`} />
          <AttendanceSummary label="異常紀錄" value={`${attendance.anomalies} 筆`} />
          <button
            ref={pendingApplicationsButton}
            className="min-h-[114px] rounded-r-lg px-6 py-5 text-left hover:bg-paper-soft"
            type="button"
            aria-label="待審核申請"
            aria-haspopup="dialog"
            onClick={() => setApplicationsView('pending')}
          >
            <span className="block text-sm text-ink-2">待審核申請</span>
            <strong className="font-mono tabular-nums mt-2 block text-[28px] leading-[38px] font-bold">{pending.length} 筆</strong>
          </button>
        </div>
        {withdrawn.length > 0 && (
          <div className="mt-2 flex justify-end">
            <Button variant="text" aria-haspopup="dialog" onClick={() => setApplicationsView('withdrawn')}>
              查看撤回紀錄
            </Button>
          </div>
        )}
      </section>
      <AttendanceRecords
        records={attendance.records}
        pending={pending}
        stackOnNarrow={admin}
        emptyMessage={admin ? '目前沒有管理員的示範打卡紀錄。請假核准後會顯示在這裡。' : undefined}
        onCorrection={currentUser.role === 'employee' ? (date, punch) => setCorrection({ date, punch }) : undefined}
      />
      {correction && <CorrectionDialog {...correction} onClose={() => setCorrection(null)} />}
      {leaveOpen && <LeaveDialog onClose={() => setLeaveOpen(false)} />}
      {dialogView && (
        <EmployeeApplicationsDialog
          key={dialogView}
          view={dialogView}
          pending={dialogRequests}
          withdrawn={withdrawn}
          onClose={closeApplications}
        />
      )}
    </>
  )
}
