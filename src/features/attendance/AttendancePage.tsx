import { useMemo } from 'react'
import { useSearchParams, type SetURLSearchParams } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useTopBarTabs } from '../../components/topBar/topBarTabsContext'
import { AdminAttendance } from './AdminAttendance'
import { useAttendance } from './attendanceContext'
import { EmployeeAttendance } from './EmployeeAttendance'
import { ManagerAttendance } from './ManagerAttendance'
import { isAttendanceReviewer } from './queries'
import { PENDING_LEAVE_VIEW } from './routes'
import './attendance.css'

export function AttendancePage() {
  const { currentUser } = useCurrentUser()
  const { error, loading } = useAttendance()
  const [params, setParams] = useSearchParams()
  const pendingView = params.get('show')
  const leaveOnly = pendingView === PENDING_LEAVE_VIEW
  const showPending = pendingView === 'pending' || leaveOnly
  const reviewer = isAttendanceReviewer(currentUser)
  const reviewView = reviewer && params.get('view') !== 'personal'
  function closePending() {
    const next = new URLSearchParams(params)
    next.delete('show')
    setParams(next, { replace: true })
  }
  return (
    <section className={`max-w-[1208px] px-4 pt-16 pb-10 text-ink sm:px-8 ${currentUser.role === 'admin' ? 'max-[380px]:px-2' : ''}`}>
      {reviewer && <AttendanceReviewerTabs reviewing={reviewView} setParams={setParams} />}
      {error && (
        <p role="alert" className="mb-4 rounded border border-warning/30 bg-warning/5 p-3 text-sm">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status" className="text-sm text-ink-2">
          正在讀取出缺勤資料。
        </p>
      ) : currentUser.role === 'admin' ? (
        <AdminAttendance key={currentUser.id} />
      ) : reviewView ? (
        <ManagerAttendance key={currentUser.id} leaveOnly={leaveOnly} onShowAll={closePending} />
      ) : (
        <EmployeeAttendance key={currentUser.id} showPending={showPending} leaveOnly={leaveOnly} onClosePending={closePending} />
      )}
    </section>
  )
}

function AttendanceReviewerTabs({ reviewing, setParams }: { reviewing: boolean; setParams: SetURLSearchParams }) {
  const tabs = useMemo(
    () => [
      { id: 'attendance-review', label: '出缺勤審核', selected: reviewing, onSelect: () => setParams({}) },
      {
        id: 'attendance-personal',
        label: '我的出缺勤',
        selected: !reviewing,
        onSelect: () => setParams({ view: 'personal' }),
      },
    ],
    [reviewing, setParams],
  )
  useTopBarTabs(tabs)
  return null
}
