import type { User } from '../../types.ts'
import { PROOF_LIMIT, isDate, isLeaveType, isLocalDateTime, isTime, type Application, type Decision } from './model.ts'
import { isProof } from './proof.ts'
import { canReview } from './queries.ts'
import type { createAttendanceStore } from './storage.ts'

type AttendanceStore = ReturnType<typeof createAttendanceStore>

export function submitCorrection(store: AttendanceStore, user: User, application: Extract<Application, { type: 'correction' }>) {
  if (user.role !== 'employee') return '只有員工可以申請補登。'
  if (!isTime(application.time)) return '請輸入有效的補登時間。'
  const { snapshot } = store.getState()
  const record = snapshot.records.find((item) => item.employeeId === user.id && item.date === application.date)
  if (!isDate(application.date) || record?.[application.punch] !== null) return '這筆打卡目前無法補登。'
  const existing = snapshot.requests.find(
    (item) =>
      item.employeeId === user.id &&
      item.decision?.status !== 'rejected' &&
      item.application.type === 'correction' &&
      item.application.date === application.date &&
      item.application.punch === application.punch,
  )
  if (existing?.decision?.status === 'approved') return '這筆打卡已完成補登。'
  if (existing) return '這筆打卡已有待審核的補登申請。'
  return saveApplication(store, user, application)
}

export function validateLeave(leaveType: string, start: string, end: string) {
  if (!isLeaveType(leaveType)) return '請選擇假別。'
  if (!isLocalDateTime(start) || !isLocalDateTime(end)) return '請輸入有效的開始與結束時間。'
  if (start >= end) return '結束時間必須晚於開始時間。'
  return ''
}

export function submitLeave(store: AttendanceStore, user: User, application: Extract<Application, { type: 'leave' }>) {
  if (user.role !== 'employee') return '只有員工可以申請請假。'
  const error = validateLeave(application.leaveType, application.start, application.end)
  if (error) return error
  if (application.proof && !isProof(application.proof, PROOF_LIMIT)) return '請選擇有效的證明文件。'
  return saveApplication(store, user, { ...application, reason: application.reason.trim() })
}

export type ReviewChoice = { status: 'approved' } | { status: 'rejected'; reason: string }

export function reviewRequest(store: AttendanceStore, user: User, id: string, choice: ReviewChoice) {
  const { snapshot } = store.getState()
  const request = snapshot.requests.find((item) => item.id === id)
  if (!request || !canReview(user, request)) return '你無法審核這筆申請。'
  if (request.decision) return '這筆申請已完成審核。'
  const base = { reviewerId: user.id, decidedAt: new Date().toISOString() }
  const decision: Decision =
    choice.status === 'rejected' ? { ...base, status: 'rejected', reason: choice.reason.trim() } : { ...base, status: 'approved' }
  if (decision.status === 'rejected' && !decision.reason) return '請輸入駁回原因。'
  const ok = store.commit({
    ...snapshot,
    requests: snapshot.requests.map((item) => (item.id === id ? { ...item, decision } : item)),
  })
  return ok ? '' : store.getState().error
}

function saveApplication(store: AttendanceStore, user: User, application: Application) {
  const { snapshot } = store.getState()
  const ok = store.commit({
    ...snapshot,
    requests: [
      ...snapshot.requests,
      {
        id: crypto.randomUUID(),
        employeeId: user.id,
        submittedAt: new Date().toISOString(),
        application,
        decision: null,
      },
    ],
  })
  return ok ? '' : store.getState().error
}
