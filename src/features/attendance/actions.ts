import type { User } from '../../types.ts'
import { formatDate } from './format.ts'
import { CHILDCARE_POLICY_START, leavePeriodsOverlap, validateLeaveQuota, validateLeaveWorkTime } from './leavePolicy.ts'
import {
  PROOF_LIMIT,
  isDate,
  isLeaveType,
  isLocalDateTime,
  isPendingOrApproved,
  isTime,
  LEAVE_SCHEDULE_VERSION,
  type Application,
  type AttendanceSnapshot,
  type Decision,
} from './model.ts'
import { isProof } from './proof.ts'
import { canReview } from './queries.ts'
import type { createAttendanceStore } from './storage.ts'

type AttendanceStore = ReturnType<typeof createAttendanceStore>

export async function submitCorrection(store: AttendanceStore, user: User, application: Extract<Application, { type: 'correction' }>) {
  if (user.role !== 'employee') return '只有員工可以申請補登。'
  if (!isTime(application.time)) return '請輸入有效的補登時間。'
  return store.update((snapshot) => {
    const record = snapshot.records.find((item) => item.employeeId === user.id && item.date === application.date)
    if (!isDate(application.date) || record?.[application.punch] !== null) return '這筆打卡目前無法補登。'
    const existing = snapshot.requests.find(
      (item) =>
        item.employeeId === user.id &&
        isPendingOrApproved(item.decision) &&
        item.application.type === 'correction' &&
        item.application.date === application.date &&
        item.application.punch === application.punch,
    )
    if (existing?.decision?.status === 'approved') return '這筆打卡已完成補登。'
    if (existing) return '這筆打卡已有待審核的補登申請。'
    return appendApplication(snapshot, user, application)
  })
}

export function validateLeave(leaveType: string, start: string, end: string) {
  if (!isLeaveType(leaveType)) return '請選擇假別。'
  const fullDay = leaveType === '育兒假'
  if (!isLocalDateTime(start) || !isLocalDateTime(end)) {
    return fullDay ? '請輸入有效的開始與結束日期。' : '請輸入有效的開始與結束時間。'
  }
  if (start >= end) return '結束時間必須晚於開始時間。'
  if (fullDay) {
    if (start.slice(0, 10) < CHILDCARE_POLICY_START) return `育兒假的示範申請日期須為 ${formatDate(CHILDCARE_POLICY_START)} 或之後。`
    if (!start.endsWith('T00:00') || !end.endsWith('T00:00')) return '育兒假請以整日申請。'
  }
  return validateLeaveWorkTime(leaveType, start, end)
}

export async function submitLeave(store: AttendanceStore, user: User, application: Extract<Application, { type: 'leave' }>) {
  if (user.role !== 'employee') return '只有員工可以申請請假。'
  const error = validateLeave(application.leaveType, application.start, application.end)
  if (error) return error
  if (application.proof && !isProof(application.proof, PROOF_LIMIT)) return '請選擇有效的證明文件。'
  const submitted: typeof application = { ...application, reason: application.reason.trim(), scheduleVersion: LEAVE_SCHEDULE_VERSION }
  if (submitted.leaveType === '事假') submitted.workHoursOnly = true
  else delete submitted.workHoursOnly
  return store.update((snapshot) => {
    const overlaps = snapshot.requests.some(
      (item) =>
        item.employeeId === user.id &&
        isPendingOrApproved(item.decision) &&
        item.application.type === 'leave' &&
        leavePeriodsOverlap(item.application, submitted),
    )
    if (overlaps) return '請假時段與待審核或已核准的申請重疊。'
    const quotaError = validateLeaveQuota(snapshot, user.id, submitted)
    if (quotaError) return quotaError
    return appendApplication(snapshot, user, submitted)
  })
}

export function withdrawLeave(store: AttendanceStore, user: User, id: string) {
  return store.update((snapshot) => {
    const request = snapshot.requests.find((item) => item.id === id)
    if (!request || request.employeeId !== user.id || user.role !== 'employee' || request.application.type !== 'leave') {
      return '你無法撤回這筆請假申請。'
    }
    if (request.decision?.status === 'withdrawn') return '這筆請假已撤回。'
    if (request.decision) return '這筆請假已完成審核，無法撤回。'
    return recordDecision(snapshot, id, { status: 'withdrawn', decidedAt: new Date().toISOString() })
  })
}

export type ReviewChoice = { status: 'approved' } | { status: 'rejected'; reason: string }

export function reviewRequest(store: AttendanceStore, user: User, id: string, choice: ReviewChoice) {
  return store.update((snapshot) => {
    const request = snapshot.requests.find((item) => item.id === id)
    if (!request || !canReview(user, request)) return '你無法審核這筆申請。'
    if (request.decision?.status === 'withdrawn') return '申請人已撤回這筆請假。'
    if (request.decision) return '這筆申請已完成審核。'
    const base = { reviewerId: user.id, decidedAt: new Date().toISOString() }
    const decision: Decision =
      choice.status === 'rejected' ? { ...base, status: 'rejected', reason: choice.reason.trim() } : { ...base, status: 'approved' }
    if (decision.status === 'rejected' && !decision.reason) return '請輸入駁回原因。'
    return recordDecision(snapshot, id, decision)
  })
}

function recordDecision(snapshot: AttendanceSnapshot, id: string, decision: Decision): AttendanceSnapshot {
  return { ...snapshot, requests: snapshot.requests.map((request) => (request.id === id ? { ...request, decision } : request)) }
}

function appendApplication(snapshot: AttendanceSnapshot, user: User, application: Application): AttendanceSnapshot {
  return {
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
  }
}
