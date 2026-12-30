import { mockUsers } from '../../mocks/users.ts'
import type { User } from '../../types.ts'
import {
  countLeaveDays,
  coversFullWorkday,
  DAY_MS,
  LEAVE_DAYS,
  leaveCoverage,
  leavePeriodsOnDay,
  matchesLeaveDay,
  usesCalendarDays,
} from './leavePolicy.ts'
import {
  correctionTimes,
  DEMO_MONTH,
  type AttendanceRecord,
  type AttendanceRequest,
  type AttendanceSnapshot,
  type LeaveType,
} from './model.ts'

export const RECORDS_PER_PAGE = 5

export function correctionNeedsCalendar(snapshot: AttendanceSnapshot, employeeId: number, date: string) {
  return snapshot.requests.some(
    ({ employeeId: owner, application, decision, remote }) =>
      owner === employeeId &&
      remote &&
      decision?.status === 'approved' &&
      application.type === 'leave' &&
      application.start < date + 'T24:00' &&
      application.end > date + 'T00:00' &&
      !usesCalendarDays(application.leaveType),
  )
}

// 示範模式送件後直接待審。API 模式要先取得該單的狀態，只有單號時還不能判定。
export function submissionDecision(snapshot: AttendanceSnapshot, id: string | undefined, unavailable: boolean) {
  if (unavailable) return undefined
  if (!id) return null
  const request = snapshot.requests.find((item) => item.id === id)
  return request?.remote?.awaitingStatus ? undefined : request?.decision
}

interface LeaveInterval {
  leaveType: LeaveType
  start: string
  end: string
}

export interface AttendanceRow extends AttendanceRecord {
  hasPunchRecord: boolean
  corrected: boolean
  leave: LeaveInterval[]
}

export function isAttendanceAnomaly(row: AttendanceRecord) {
  if (row.status === 'leave' && !row.clockIn && !row.clockOut) return false
  if (row.status === 'late' || row.status === 'early_leave') return true
  return !row.inProgress && (row.clockIn === null || row.clockOut === null)
}

export interface AttendanceRecordList {
  count: number
  indexOf(date: string): number
  slice(offset: number, count: number): AttendanceRow[]
}

type DayRange = { first: number; last: number; rules: number }

function dayNumber(instant: number) {
  return Math.floor(instant / DAY_MS)
}

function calendarDay(date: string) {
  return dayNumber(Date.parse(`${date}T00:00:00Z`))
}

function combineDates(ranges: DayRange[]) {
  const boundaries = ranges
    .flatMap(({ first, last, rules }) => [
      { day: first, rule: rules, change: 1 },
      { day: last + 1, rule: rules, change: -1 },
    ])
    .sort((left, right) => left.day - right.day)

  // 合併同時生效的班表，分頁時才展開符合任一班表的日期。
  const combined: DayRange[] = []
  const active = new Map<number, number>()
  let rules = 0
  let first = 0
  for (const { day, rule, change } of boundaries) {
    if (rules && day > first) combined.push({ first, last: day - 1, rules })
    const remaining = (active.get(rule) ?? 0) + change
    active.set(rule, remaining)
    rules = remaining ? rules | rule : rules & ~rule
    first = day
  }
  return combined.reverse()
}

function dayAtOffset({ first, last, rules }: DayRange, offset: number, overrides?: ReadonlyMap<number, boolean>) {
  if (rules & LEAVE_DAYS.calendar) return last - offset

  // 找出從尾端起的第 offset 個工作日，避免跳頁時逐日掃描。
  let low = first
  let high = last
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (countLeaveDays(middle, last, rules, false, overrides) > offset) low = middle
    else high = middle - 1
  }
  return low
}

export function newestApplicationFirst(left: AttendanceRequest, right: AttendanceRequest) {
  return Date.parse(right.submittedAt) - Date.parse(left.submittedAt) || left.id.localeCompare(right.id)
}

export function newestDecisionFirst(left: AttendanceRequest, right: AttendanceRequest) {
  const leftTime = left.decision?.decidedAt ?? left.submittedAt
  const rightTime = right.decision?.decidedAt ?? right.submittedAt
  return Date.parse(rightTime) - Date.parse(leftTime) || left.id.localeCompare(right.id)
}

function isHrManager(user: User) {
  return user.role === 'manager' && user.department === 'hr'
}

export function leaveReviewerRole(applicant: User) {
  return isHrManager(applicant) ? 'admin' : 'hrManager'
}

export function isAttendanceReviewer(user: User) {
  return user.role === 'admin' || isHrManager(user)
}

export function canReview(user: User, request: AttendanceRequest) {
  if (!isAttendanceReviewer(user) || request.employeeId === user.id) return false
  if (request.remote) return request.remote.reviewer
  const applicant = mockUsers.find((person) => person.id === request.employeeId)
  if (!applicant) return false
  return leaveReviewerRole(applicant) === 'admin' ? user.role === 'admin' : isHrManager(user)
}

export function applicationCounts(items: AttendanceRequest[]) {
  const syncing = items.filter((item) => item.remote?.awaitingStatus).length
  return { pendingCount: items.length - syncing, syncing }
}

export function pendingLeaveRequests(snapshot: AttendanceSnapshot, user: User) {
  return snapshot.requests
    .filter(
      (request) =>
        request.application.type === 'leave' &&
        request.decision === null &&
        (isAttendanceReviewer(user) ? canReview(user, request) : request.employeeId === user.id),
    )
    .sort(newestApplicationFirst)
}

export function attendanceForEmployee(snapshot: AttendanceSnapshot, employeeId: number, month?: string) {
  const firstDate = month ? `${month}-01` : ''
  const applications = snapshot.requests.filter(({ employeeId: applicantId, application }) => {
    if (applicantId !== employeeId) return false
    if (!month) return true
    if (application.type === 'correction') return application.date.startsWith(month)
    return application.start.slice(0, 7) <= month && application.end > `${firstDate}T00:00`
  })
  const byDay = new Map<number, AttendanceRow>()
  for (const record of snapshot.records) {
    if (record.employeeId !== employeeId || (month && !record.date.startsWith(month))) continue
    byDay.set(calendarDay(record.date), {
      ...record,
      hasPunchRecord: record.status !== 'leave' || !!record.clockIn || !!record.clockOut,
      corrected: false,
      leave: [],
    })
  }
  const monthStart = month ? new Date(`${firstDate}T00:00:00Z`) : null
  const firstDay = monthStart ? dayNumber(monthStart.getTime()) : -Infinity
  const lastDay = monthStart ? dayNumber(monthStart.setUTCMonth(monthStart.getUTCMonth() + 1)) - 1 : Infinity
  const overrides = snapshot.workdays
  const leaveRanges: (DayRange & { start: number; end: number; leaveType: LeaveType; workHours: boolean; remote: boolean })[] = []
  for (const { application, decision, remote } of applications) {
    if (decision?.status !== 'approved') continue
    if (application.type === 'correction') {
      const day = calendarDay(application.date)
      let row = byDay.get(day)
      if (!row) {
        // 補登結果可能比出勤紀錄早到。只顯示已核准時間，等待原始紀錄再開放其他缺卡操作。
        row = { employeeId, date: application.date, clockIn: null, clockOut: null, hasPunchRecord: false, corrected: false, leave: [] }
        byDay.set(day, row)
      }
      for (const [punch, time] of correctionTimes(application)) {
        if (row[punch] === null) row[punch] = time
        if (row[punch] === time) row.corrected = true
      }
      if (row.clockOut && row.inProgress) row.inProgress = false
    } else {
      const code = snapshot.leaveTypes?.find((type) => type.name === application.leaveType)?.code
      const calendarDays = code ? code === 'MATERNITY' || code === 'PARENTAL' : usesCalendarDays(application.leaveType)
      const coverage = leaveCoverage(application, overrides, remote ? calendarDays : undefined)
      if (!coverage) continue
      const first = Math.max(coverage.first, firstDay)
      const last = Math.min(coverage.last, lastDay)
      if (first <= last) leaveRanges.push({ ...coverage, first, last, leaveType: application.leaveType, remote: Boolean(remote) })
    }
  }
  // 已核准假單可能先於打卡 API 更新。僅處理上下班都未打卡的日期，保留實際打卡與補登結果。
  for (const [day, row] of byDay) {
    if (!row.hasPunchRecord || row.clockIn || row.clockOut) continue
    const periods = leaveRanges
      .filter((range) => range.remote && day >= range.first && day <= range.last)
      .flatMap(({ start, end, rules, workHours }) => leavePeriodsOnDay(day, start, end, rules, workHours, overrides))
    if (periods.length && coversFullWorkday(day, periods)) {
      row.status = 'leave'
      row.hasPunchRecord = false
    }
  }
  const punchRanges: DayRange[] = [...byDay.keys()].map((day) => ({ first: day, last: day, rules: LEAVE_DAYS.calendar }))
  const calendar = combineDates(punchRanges.concat(leaveRanges))
  const count = calendar.reduce((sum, { first, last, rules }) => sum + countLeaveDays(first, last, rules, false, overrides), 0)
  const summaryMonth = month ?? snapshot.month ?? DEMO_MONTH
  const punches = [...byDay.values()].filter((record) => record.date.startsWith(summaryMonth))
  const records: AttendanceRecordList = {
    count,
    indexOf(date) {
      const day = calendarDay(date)
      let skipped = 0
      for (const { first, last, rules } of calendar) {
        if (day >= first && day <= last) {
          if (!matchesLeaveDay(day, rules, overrides)) return -1
          return skipped + countLeaveDays(day + 1, last, rules, false, overrides)
        }
        skipped += countLeaveDays(first, last, rules, false, overrides)
      }
      return -1
    },
    slice(offset, limit) {
      const rows: AttendanceRow[] = []
      // 以區間保存長假，只展開目前這一頁需要顯示的日期。
      for (const range of calendar) {
        const { first, last, rules } = range
        const size = countLeaveDays(first, last, rules, false, overrides)
        if (offset >= size) {
          offset -= size
          continue
        }
        for (let day = dayAtOffset(range, offset, overrides); day >= first && rows.length < limit; day--) {
          if (!matchesLeaveDay(day, rules, overrides)) continue
          const row = byDay.get(day)
          const midnight = day * DAY_MS
          rows.push({
            ...(row ?? {
              employeeId,
              date: new Date(midnight).toISOString().slice(0, 10),
              clockIn: null,
              clockOut: null,
              hasPunchRecord: false,
              corrected: false,
            }),
            leave: leaveRanges
              .filter((leave) => day >= leave.first && day <= leave.last)
              .flatMap(({ leaveType, start, end, rules: leaveRules, workHours }) =>
                leavePeriodsOnDay(day, start, end, leaveRules, workHours, overrides).map((period) => ({
                  leaveType,
                  start: new Date(period.start).toISOString().slice(11, 16),
                  end: period.end === midnight + DAY_MS ? '24:00' : new Date(period.end).toISOString().slice(11, 16),
                })),
              )
              .sort((left, right) => left.start.localeCompare(right.start) || left.end.localeCompare(right.end)),
          })
        }
        if (rows.length === limit) break
        offset = 0
      }
      return rows
    },
  }
  return {
    records,
    applications,
    pending: applications.filter((request) => request.decision === null).sort(newestApplicationFirst),
    withdrawn: applications.filter((request) => request.decision?.status === 'withdrawn').sort(newestDecisionFirst),
    completedDays: punches.filter((record) => record.clockIn !== null && record.clockOut !== null).length,
    anomalies: punches.filter((row) => row.hasPunchRecord && isAttendanceAnomaly(row)).length,
  }
}
