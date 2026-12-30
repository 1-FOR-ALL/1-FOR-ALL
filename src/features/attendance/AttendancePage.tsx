import { useMemo, useState } from 'react'
import { useSearchParams, type SetURLSearchParams } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useTopBarTabs } from '../../components/topBar/topBarTabsContext'
import type { User } from '../../types'
import { AdminAttendance, type OverviewFilters } from './AdminAttendance'
import { useAttendance } from './attendanceContext'
import { EmployeeAttendance } from './EmployeeAttendance'
import { ManagerAttendance } from './ManagerAttendance'
import { isAttendanceReviewer } from './queries'
import { PENDING_LEAVE_VIEW } from './routes'
import { CompanyRecords } from './CompanyRecords'
import './attendance.css'

export function AttendancePage() {
  const { currentUser } = useCurrentUser()
  return <AttendanceWorkspace key={currentUser.id} currentUser={currentUser} />
}

function AttendanceWorkspace({ currentUser }: { currentUser: User }) {
  const { error, loading, store } = useAttendance()
  const [overviewFilters, setOverviewFilters] = useState<OverviewFilters>({ department: '', employeeId: '', month: '' })
  const [params, setParams] = useSearchParams()
  const pendingView = params.get('show')
  const leaveOnly = pendingView === PENDING_LEAVE_VIEW
  const showPending = pendingView === 'pending' || leaveOnly
  const reviewer = isAttendanceReviewer(currentUser)
  const admin = currentUser.role === 'admin'
  const view = params.get('view')
  const reviewView = reviewer && view !== 'personal' && (!admin || view === 'review' || leaveOnly || (store.remote && view !== 'overview'))
  const overviewView = admin && !reviewView && view !== 'personal'
  function closePending() {
    const next = new URLSearchParams(params)
    next.delete('show')
    if (admin && reviewView) next.set('view', 'review')
    setParams(next, { replace: true })
  }
  return (
    <section
      data-attendance-admin={admin || undefined}
      className={`max-w-[1208px] px-4 pt-16 pb-10 text-ink sm:px-8 ${admin ? 'max-[380px]:px-2' : ''}`}
    >
      {reviewer && (
        <AttendanceReviewerTabs
          admin={admin}
          activeView={overviewView ? 'overview' : reviewView ? 'review' : 'personal'}
          setParams={setParams}
        />
      )}
      {error && (
        <p role="alert" className="mb-4 rounded border border-warning/30 bg-warning/5 p-3 text-sm">
          {error}{' '}
          <button type="button" className="font-bold underline" onClick={() => void store.refresh()}>
            重新讀取
          </button>
        </p>
      )}
      {loading ? (
        <p role="status" className="text-sm text-ink-2">
          正在讀取出缺勤資料。
        </p>
      ) : overviewView ? (
        store.remote ? (
          <CompanyRecords />
        ) : (
          <AdminAttendance filters={overviewFilters} onFiltersChange={setOverviewFilters} />
        )
      ) : reviewView ? (
        <ManagerAttendance leaveOnly={leaveOnly} onShowAll={closePending} />
      ) : (
        <EmployeeAttendance showPending={showPending} leaveOnly={leaveOnly} onClosePending={closePending} />
      )}
    </section>
  )
}

function AttendanceReviewerTabs({
  admin,
  activeView,
  setParams,
}: {
  admin: boolean
  activeView: 'overview' | 'review' | 'personal'
  setParams: SetURLSearchParams
}) {
  const tabs = useMemo(() => {
    const tabs = [
      {
        id: 'attendance-review',
        label: '出缺勤審核',
        selected: activeView === 'review',
        onSelect: () => setParams(admin ? { view: 'review' } : {}),
      },
      {
        id: 'attendance-personal',
        label: '我的出缺勤',
        selected: activeView === 'personal',
        onSelect: () => setParams({ view: 'personal' }),
      },
    ]
    if (admin) {
      tabs.unshift({
        id: 'attendance-overview',
        label: '總覽',
        selected: activeView === 'overview',
        onSelect: () => setParams({ view: 'overview' }),
      })
    }
    return tabs
  }, [activeView, admin, setParams])
  useTopBarTabs(tabs)
  return null
}
