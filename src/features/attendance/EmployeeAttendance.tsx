import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { useCurrentUser } from '../../auth/currentUserContext'
import { AttendanceLoadStatus } from './AttendanceLoadStatus'
import { AttendanceRecords } from './AttendanceRecords'
import { AttendanceSummary } from './AttendanceSummary'
import { CorrectionDialog } from './CorrectionDialog'
import { EmployeeApplicationsDialog } from './EmployeeApplicationsDialog'
import { LeaveDialog } from './LeaveDialog'
import { useAttendance } from './attendanceContext'
import { DEMO_MONTH, type Punch } from './model'
import { applicationCounts, attendanceForEmployee, correctionNeedsCalendar } from './queries'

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
  const { snapshot, issues, store, limited } = useAttendance()
  const incomplete = issues?.personalLeaves || issues?.personalCorrections
  const [applicationsView, setApplicationsView] = useState<'pending' | 'withdrawn' | 'processed' | null>(null)
  const [correction, setCorrection] = useState<{ date: string; punch: Punch } | null>(null)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const pendingApplicationsButton = useRef<HTMLButtonElement>(null)
  const focusPendingAfterClose = useRef(false)
  const attendance = attendanceForEmployee(snapshot, currentUser.id)
  const { pending, withdrawn } = attendance
  const { syncing, pendingCount } = applicationCounts(pending)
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
          <Button
            type="button"
            aria-label="請假申請"
            aria-haspopup="dialog"
            disabled={Boolean(store.remote && (issues?.leaveTypes || !snapshot.leaveTypes?.length))}
            className="min-w-[132px]"
            onClick={() => setLeaveOpen(true)}
          >
            ＋ 請假申請
          </Button>
        </div>
        <AttendanceLoadStatus sources={['leaveTypes', 'personalLeaves', 'personalCorrections', 'records', 'holidays']} />
        <div className="mt-3 grid grid-cols-1 divide-y divide-line rounded-lg border border-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <AttendanceSummary
            label={`${Number((snapshot.month ?? DEMO_MONTH).slice(5))} 月出勤`}
            value={issues?.records ? '—' : `${attendance.completedDays} 天`}
          />
          <AttendanceSummary label="本月異常紀錄" value={issues?.records ? '—' : `${attendance.anomalies} 筆`} />
          <button
            ref={pendingApplicationsButton}
            className="min-h-[114px] rounded-r-lg px-6 py-5 text-left hover:bg-paper-soft"
            type="button"
            aria-label="待審核申請"
            aria-haspopup="dialog"
            onClick={() => setApplicationsView('pending')}
          >
            <span className="block text-sm text-ink-2">待審核申請</span>
            <strong className="font-mono tabular-nums mt-2 block text-[28px] leading-[38px] font-bold">
              {incomplete && !pendingCount
                ? '—'
                : `${incomplete || limited?.personalLeaves || limited?.personalCorrections ? '已載入 ' : ''}${pendingCount} 筆`}
            </strong>
            {syncing > 0 && <span className="block text-sm text-ink-2">另有 {syncing} 筆狀態同步中</span>}
          </button>
        </div>
        {store.remote && attendance.applications.some((item) => item.decision && item.decision.status !== 'withdrawn') && (
          <div className="mt-2 flex justify-end">
            <Button variant="text" aria-haspopup="dialog" onClick={() => setApplicationsView('processed')}>
              查看審核結果
            </Button>
          </div>
        )}
        {withdrawn.length > 0 && (
          <div className="mt-2 flex justify-end">
            <Button variant="text" aria-haspopup="dialog" onClick={() => setApplicationsView('withdrawn')}>
              查看撤回紀錄
            </Button>
          </div>
        )}
      </section>
      {!issues?.records && (
        <AttendanceRecords
          records={attendance.records}
          pending={pending}
          canCorrect={(date) => !issues?.holidays || !correctionNeedsCalendar(snapshot, currentUser.id, date)}
          stackOnNarrow={admin}
          onCorrection={issues?.personalCorrections ? undefined : (date, punch) => setCorrection({ date, punch })}
        />
      )}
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
