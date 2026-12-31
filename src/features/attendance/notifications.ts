import { applicationPeriod, applicationTitle, DECISION_LABELS } from './format.ts'
import type { AttendanceSnapshot } from './model.ts'

export function attendanceNotificationsForUser(snapshot: AttendanceSnapshot, userId: number) {
  return snapshot.requests.flatMap(({ id, employeeId, application, decision }) => {
    if (employeeId !== userId || !decision?.decidedAt || decision.status === 'withdrawn') return []
    return [
      {
        id,
        title: `${applicationTitle(application)}${DECISION_LABELS[decision.status]}`,
        time: decision.decidedAt,
        detail: applicationPeriod(application),
        message: decision.status === 'rejected' ? `駁回原因：${decision.reason}` : undefined,
      },
    ]
  })
}
