import { mockUsers } from '../../mocks/users.ts'
import type { User } from '../../types.ts'
import { formatTaipeiMonth } from './format.ts'
import { countDemoWorkdays, DAY_MS, demoWorkPeriods, isDemoWorkday, leaveCoverage } from './leavePolicy.ts'
import { DEMO_MONTH, type AttendanceRecord, type AttendanceRequest, type AttendanceSnapshot, type LeaveType } from './model.ts'

export const RECORDS_PER_PAGE = 5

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

export interface AttendanceRecordList {
  count: number
  indexOf(date: string): number
  slice(offset: number, count: number): AttendanceRow[]
}

type DayRange = { first: number; last: number; weekdaysOnly: boolean }

function dayNumber(instant: number) {
  return Math.floor(instant / DAY_MS)
}

function calendarDay(date: string) {
  return dayNumber(Date.parse(`${date}T00:00:00Z`))
}

function combineDates(ranges: DayRange[]) {
  const boundaries = ranges
    .flatMap(({ first, last, weekdaysOnly }) => [
      { day: first, totalChange: 1, unrestrictedChange: weekdaysOnly ? 0 : 1 },
      { day: last + 1, totalChange: -1, unrestrictedChange: weekdaysOnly ? 0 : -1 },
    ])
    .sort((left, right) => left.day - right.day)

  // 打卡或其他假別的日期可涵蓋週末。區間先合併，分頁時才展開有效日期。
  const combined: DayRange[] = []
  let total = 0
  let unrestricted = 0
  let first = 0
  for (const { day, totalChange, unrestrictedChange } of boundaries) {
    if (total > 0 && day > first) combined.push({ first, last: day - 1, weekdaysOnly: unrestricted === 0 })
    total += totalChange
    unrestricted += unrestrictedChange
    first = day
  }
  return combined.reverse()
}

function countDays(first: number, last: number, weekdaysOnly: boolean) {
  return weekdaysOnly ? countDemoWorkdays(first, last) : last - first + 1
}

function dayAtOffset({ first, last, weekdaysOnly }: DayRange, offset: number) {
  if (!weekdaysOnly) return last - offset

  // 找出從尾端起的第 offset 個工作日，避免跳頁時逐日掃描。
  let low = first
  let high = last
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (countDemoWorkdays(middle, last) > offset) low = middle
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

export function canReview(user: User, request: AttendanceRequest) {
  if (user.role !== 'manager' || !user.department) return false
  const employee = mockUsers.find((person) => person.id === request.employeeId)
  return employee?.role === 'employee' && employee.department === user.department
}

export function pendingLeaveRequests(snapshot: AttendanceSnapshot, user: User) {
  return snapshot.requests
    .filter(
      (request) =>
        request.application.type === 'leave' &&
        request.decision === null &&
        (user.role === 'employee' ? request.employeeId === user.id : canReview(user, request)),
    )
    .sort(newestApplicationFirst)
}

export function attendanceOverviewMonth(snapshot: AttendanceSnapshot, employeeIds: ReadonlySet<number>, now = new Date()) {
  const currentMonth = formatTaipeiMonth(now)
  let latestPast = ''
  let earliestFuture = ''

  function includeMonths(first: string, last = first) {
    if (first <= currentMonth) {
      const candidate = last < currentMonth ? last : currentMonth
      if (candidate > latestPast) latestPast = candidate
    } else if (!earliestFuture || first < earliestFuture) {
      earliestFuture = first
    }
  }

  for (const { employeeId, date } of snapshot.records) {
    if (employeeIds.has(employeeId)) includeMonths(date.slice(0, 7))
  }
  for (const { employeeId, application } of snapshot.requests) {
    if (!employeeIds.has(employeeId)) continue
    if (application.type === 'correction') {
      includeMonths(application.date.slice(0, 7))
    } else {
      const lastDay = new Date(Date.parse(`${application.end}Z`) - 1)
      includeMonths(application.start.slice(0, 7), lastDay.toISOString().slice(0, 7))
    }
  }

  if (!latestPast || !earliestFuture) return latestPast || earliestFuture || currentMonth
  const monthNumber = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5))
  return monthNumber(currentMonth) - monthNumber(latestPast) < monthNumber(earliestFuture) - monthNumber(currentMonth)
    ? latestPast
    : earliestFuture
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
    byDay.set(calendarDay(record.date), { ...record, hasPunchRecord: true, corrected: false, leave: [] })
  }
  const monthStart = month ? new Date(`${firstDate}T00:00:00Z`) : null
  const firstDay = monthStart ? dayNumber(monthStart.getTime()) : -Infinity
  const lastDay = monthStart ? dayNumber(monthStart.setUTCMonth(monthStart.getUTCMonth() + 1)) - 1 : Infinity
  const leaveRanges: (DayRange & { start: number; end: number; leaveType: LeaveType })[] = []
  for (const { application, decision } of applications) {
    if (decision?.status !== 'approved') continue
    if (application.type === 'correction') {
      const row = byDay.get(calendarDay(application.date))
      if (row && row[application.punch] === null) {
        row[application.punch] = application.time
        row.corrected = true
      }
    } else {
      const coverage = leaveCoverage(application)
      if (!coverage) continue
      const first = Math.max(coverage.first, firstDay)
      const last = Math.min(coverage.last, lastDay)
      if (first <= last) leaveRanges.push({ ...coverage, first, last, leaveType: application.leaveType })
    }
  }
  const calendar = combineDates([...byDay.keys()].map((day) => ({ first: day, last: day, weekdaysOnly: false })).concat(leaveRanges))
  const count = calendar.reduce((sum, { first, last, weekdaysOnly }) => sum + countDays(first, last, weekdaysOnly), 0)
  const punches = [...byDay.values()]
  const records: AttendanceRecordList = {
    count,
    indexOf(date) {
      const day = calendarDay(date)
      let skipped = 0
      for (const { first, last, weekdaysOnly } of calendar) {
        if (day >= first && day <= last) {
          if (weekdaysOnly && !isDemoWorkday(day)) return -1
          return skipped + countDays(day + 1, last, weekdaysOnly)
        }
        skipped += countDays(first, last, weekdaysOnly)
      }
      return -1
    },
    slice(offset, limit) {
      const rows: AttendanceRow[] = []
      // 以區間保存長假，只展開目前這一頁需要顯示的日期。
      for (const range of calendar) {
        const { first, last, weekdaysOnly } = range
        const size = countDays(first, last, weekdaysOnly)
        if (offset >= size) {
          offset -= size
          continue
        }
        for (let day = dayAtOffset(range, offset); day >= first && rows.length < limit; day--) {
          if (weekdaysOnly && !isDemoWorkday(day)) continue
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
              .flatMap(({ leaveType, start, end, weekdaysOnly }) => {
                const periods = weekdaysOnly
                  ? demoWorkPeriods(day, start, end)
                  : [{ start: Math.max(start, midnight), end: Math.min(end, midnight + DAY_MS) }]
                return periods.map((period) => ({
                  leaveType,
                  start: new Date(period.start).toISOString().slice(11, 16),
                  end: period.end === midnight + DAY_MS ? '24:00' : new Date(period.end).toISOString().slice(11, 16),
                }))
              })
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
    completedDays: punches.filter(
      (record) => record.date.startsWith(month ?? DEMO_MONTH) && record.clockIn !== null && record.clockOut !== null,
    ).length,
    anomalies: punches.filter((record) => record.clockIn === null || record.clockOut === null).length,
  }
}
