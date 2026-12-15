import { useCurrentUser } from '../../auth/currentUserContext'
import { AdminAttendance } from './AdminAttendance'
import { useAttendance } from './attendanceContext'
import { EmployeeAttendance } from './EmployeeAttendance'
import { ManagerAttendance } from './ManagerAttendance'

export function AttendancePage() {
  const { currentUser } = useCurrentUser()
  const { error, loading } = useAttendance()
  return (
    <section className="max-w-[1208px] px-4 pt-16 pb-10 text-ink sm:px-8">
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
      ) : currentUser.role === 'manager' ? (
        <ManagerAttendance key={currentUser.id} />
      ) : (
        <EmployeeAttendance key={currentUser.id} />
      )}
    </section>
  )
}
