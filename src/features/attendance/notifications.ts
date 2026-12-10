import { applicationPeriod, applicationTitle } from './format.ts'
import type { AttendanceSnapshot } from './model.ts'

export function attendanceNotificationsForUser(snapshot: AttendanceSnapshot, userId: number) {
  return snapshot.requests.flatMap(({ id, employeeId, application, decision }) => {
    if (employeeId !== userId || !decision) return []
    const outcome = decision.status === 'approved' ? '已核准' : '已駁回'
    return [
      {
        id,
        title: `${applicationTitle(application)}${outcome}`,
        time: decision.decidedAt,
        detail: applicationPeriod(application),
        message: decision.status === 'rejected' ? `駁回原因：${decision.reason}` : undefined,
      },
    ]
  })
}
