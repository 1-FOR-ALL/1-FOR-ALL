import type { User } from '../../types.ts'
import { formatDate } from './format.ts'
import { CHILDCARE_POLICY_START, leavePeriodsOverlap, validateLeaveQuota, validateLeaveWorkTime } from './leavePolicy.ts'
import {
  correctionTimes,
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
import { attendanceForEmployee, canReview, correctionNeedsCalendar } from './queries.ts'
import type { AttendanceStore } from './storage.ts'

export async function submitCorrection(
  store: AttendanceStore,
  user: User,
  application: Extract<Application, { type: 'correction' }>,
  onCreated?: (id: string) => void,
) {
  const times = correctionTimes(application)
  if (times.some(([, time]) => !isTime(time))) return '請輸入有效的補登時間。'
  if (store.remote) {
    const { snapshot, issues } = store.getState()
    if (issues?.holidays && correctionNeedsCalendar(snapshot, user.id, application.date)) {
      return '請先確認公司行事曆與核准假單，再送出補登。'
    }
    if (issues?.records || issues?.personalCorrections) return '請先更新出勤紀錄與補登申請，再送出補登。'
    // 確認送出時重新套用已核准假單，避免已開啟的表單沿用舊缺卡狀態。
    const { records } = attendanceForEmployee(snapshot, user.id, application.date.slice(0, 7))
    const index = records.indexOf(application.date)
    const record = index >= 0 ? records.slice(index, 1)[0] : undefined
    if (!record?.hasPunchRecord || record.inProgress) return '出勤狀態已變更，這筆打卡目前無法補登。'

    // 同一天分開送出的上下班補登，也要一起比對時間先後。
    const known = { clockIn: record.clockIn, clockOut: record.clockOut }
    for (const item of snapshot.requests) {
      const other = item.application
      if (
        item.employeeId !== user.id ||
        other.type !== 'correction' ||
        other.date !== application.date ||
        !isPendingOrApproved(item.decision)
      )
        continue
      for (const [field, time] of correctionTimes(other)) {
        if (times.some(([punch]) => punch === field)) {
          return item.decision ? '這次打卡已完成補登。' : '這次打卡已有待審核的補登申請，請勿重複送件。'
        }
        known[field] ??= time
      }
    }
    if (times.some(([punch]) => record[punch] !== null)) return '這筆打卡目前無法補登。'
    for (const [punch, time] of times) known[punch] = time
    if (known.clockIn && known.clockOut && known.clockOut < known.clockIn) {
      return '下班時間不能早於上班時間（' + known.clockIn + '），請確認補登時間。'
    }
    return store.remote.submit(application, onCreated)
  }
  return store.update((snapshot) => {
    const record = snapshot.records.find((item) => item.employeeId === user.id && item.date === application.date)
    if (!isDate(application.date) || times.some(([punch]) => record?.[punch] !== null)) return '這筆打卡目前無法補登。'
    const existing = snapshot.requests.find(
      (item) =>
        item.employeeId === user.id &&
        isPendingOrApproved(item.decision) &&
        item.application.type === 'correction' &&
        item.application.date === application.date &&
        correctionTimes(item.application).some(([field]) => times.some(([punch]) => field === punch)),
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

export async function submitLeave(
  store: AttendanceStore,
  user: User,
  application: Extract<Application, { type: 'leave' }>,
  onCreated?: (id: string) => void,
  proofs?: import('./model.ts').Proof[],
) {
  if (store.remote) return store.remote.submit(application, onCreated, proofs)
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
  return withdrawApplication(store, user, id, 'leave')
}

export function withdrawApplication(store: AttendanceStore, user: User, id: string, type: Application['type']) {
  const label = type === 'leave' ? '請假' : '補登'
  if (store.remote) {
    const request = store.getState().snapshot.requests.find((item) => item.id === id)
    if (!request || request.employeeId !== user.id || request.application.type !== type) return Promise.resolve('你無法撤回這筆申請。')
    return store.remote.withdraw(id)
  }
  return store.update((snapshot) => {
    const request = snapshot.requests.find((item) => item.id === id)
    if (!request || request.employeeId !== user.id || request.application.type !== type) {
      return '你無法撤回這筆' + label + '申請。'
    }
    if (request.decision?.status === 'withdrawn') return '這筆' + label + '已撤回。'
    if (request.decision) return '這筆' + label + '已完成審核，無法撤回。'
    return recordDecision(snapshot, id, { status: 'withdrawn', decidedAt: new Date().toISOString() })
  })
}

export type ReviewChoice = { status: 'approved' } | { status: 'rejected'; reason: string }

export function reviewRequest(store: AttendanceStore, user: User, id: string, choice: ReviewChoice) {
  if (store.remote) {
    const request = store.getState().snapshot.requests.find((item) => item.id === id)
    if (!request || !canReview(user, request)) return Promise.resolve('你無法審核這筆申請。')
    return store.remote.review(id, choice)
  }
  return store.update((snapshot) => {
    const request = snapshot.requests.find((item) => item.id === id)
    if (!request || !canReview(user, request)) return '你無法審核這筆申請。'
    if (request.decision?.status === 'withdrawn') return '申請人已撤回這筆申請。'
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
