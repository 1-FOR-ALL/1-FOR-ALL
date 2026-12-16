import { mockUsers } from '../../mocks/users.ts'
import type { User } from '../../types.ts'
import { formatTaipeiMonth } from './format.ts'
import { DEMO_MONTH, type AttendanceRecord, type AttendanceRequest, type AttendanceSnapshot, type LeaveType } from './model.ts'

export const RECORDS_PER_PAGE = 5
const DAY_MS = 86400000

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

type DayRange = { first: number; last: number }

function dayNumber(instant: number) {
  return Math.floor(instant / DAY_MS)
}

function calendarDay(date: string) {
  return dayNumber(Date.parse(`${date}T00:00:00Z`))
}

function combineDates(ranges: DayRange[]) {
  const combined: DayRange[] = []
  for (const range of ranges.sort((a, b) => a.first - b.first || a.last - b.last)) {
    const previous = combined.at(-1)
    if (previous && range.first <= previous.last + 1) previous.last = Math.max(previous.last, range.last)
    else combined.push({ ...range })
  }
  return combined.reverse()
}

export function newestApplicationFirst(left: AttendanceRequest, right: AttendanceRequest) {
  return Date.parse(right.submittedAt) - Date.parse(left.submittedAt) || left.id.localeCompare(right.id)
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
      const start = Date.parse(`${application.start}Z`)
      const end = Date.parse(`${application.end}Z`)
      leaveRanges.push({
        start,
        end,
        first: Math.max(dayNumber(start), firstDay),
        last: Math.min(dayNumber(end - 1), lastDay),
        leaveType: application.leaveType,
      })
    }
  }
  leaveRanges.sort((a, b) => a.start - b.start || a.end - b.end)
  const calendar = combineDates([...byDay.keys()].map((day) => ({ first: day, last: day })).concat(leaveRanges))
  const count = calendar.reduce((sum, { first, last }) => sum + last - first + 1, 0)
  const punches = [...byDay.values()]
  const records: AttendanceRecordList = {
    count,
    indexOf(date) {
      const day = calendarDay(date)
      let skipped = 0
      for (const { first, last } of calendar) {
        if (day >= first && day <= last) return skipped + last - day
        skipped += last - first + 1
      }
      return -1
    },
    slice(offset, limit) {
      const rows: AttendanceRow[] = []
      // 以區間保存長假，只展開目前這一頁需要顯示的日期。
      for (const { first, last } of calendar) {
        const size = last - first + 1
        if (offset >= size) {
          offset -= size
          continue
        }
        for (let day = last - offset; day >= first && rows.length < limit; day--) {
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
              .map((leave) => ({
                leaveType: leave.leaveType,
                start: new Date(Math.max(leave.start, midnight)).toISOString().slice(11, 16),
                end: leave.end >= midnight + DAY_MS ? '24:00' : new Date(leave.end).toISOString().slice(11, 16),
              })),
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
    completedDays: punches.filter(
      (record) => record.date.startsWith(month ?? DEMO_MONTH) && record.clockIn !== null && record.clockOut !== null,
    ).length,
    anomalies: punches.filter((record) => record.clockIn === null || record.clockOut === null).length,
  }
}
