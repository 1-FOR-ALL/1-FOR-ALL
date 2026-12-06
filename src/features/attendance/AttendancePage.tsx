import { useCurrentUser } from '../../auth/currentUserContext'
import { useAttendance } from './attendanceContext'
import { EmployeeAttendance } from './EmployeeAttendance'
import { ManagerAttendance } from './ManagerAttendance'
import './attendance.css'

export function AttendancePage() {
  const { currentUser } = useCurrentUser()
  const { error } = useAttendance()
  return (
    <section className="max-w-[1208px] px-4 pt-16 pb-10 text-ink sm:px-8">
      {error && <p role="alert" className="mb-4 rounded border border-warning/30 bg-warning/5 p-3 text-sm">{error}</p>}
      {currentUser.role === 'manager'
        ? <ManagerAttendance key={currentUser.id} />
        : <EmployeeAttendance key={currentUser.id} />}
    </section>
  )
}
