import { resolveHoliday, TAIWAN_HOLIDAY_ENTRIES } from '../calendar/holidays.ts'
import { CARE_PERSONAL_LEAVE, isPendingOrApproved, type Application, type AttendanceSnapshot, type LeaveType } from './model.ts'

// 原型起日採勞動部預告的規劃日期，正式施行日期由行政院定之。
// https://www.mol.gov.tw/1607/1632/1633/102456/post
export const CHILDCARE_POLICY_START = '2027-01-01'
const MINUTE_MS = 60_000
export const DAY_MS = 24 * 60 * MINUTE_MS
const WORKDAYS_PER_WEEK = 5
const workdayOverrides = new Map(
  TAIWAN_HOLIDAY_ENTRIES.map((entry) => {
    const date = new Date(`${entry.date}T00:00:00Z`)
    return [date.getTime() / DAY_MS, !resolveHoliday(date.getUTCDay(), entry)] as const
  }),
)
const DEMO_WORK_INTERVALS = [
  [9, 12],
  [13, 18],
] as const
const WORKDAY_HOURS = DEMO_WORK_INTERVALS.reduce((hours, [from, to]) => hours + to - from, 0)
export const PERSONAL_LEAVE_HOURS = 14 * WORKDAY_HOURS
export const FAMILY_CARE_HOURS = 7 * WORKDAY_HOURS

type LeaveApplication = Extract<Application, { type: 'leave' }>

// 婚假見《勞工請假規則》第 2 條及勞動部《婚假新制 QA》。
// https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0030006&flno=2
// https://www.mol.gov.tw/1607/28162/28166/90735/99106/
// 產假、陪產檢及陪產假見 2026/12/02 修正公布的《性別平等工作法》第 15 條，育兒假見同法第 16 條之 1。
// https://law.moj.gov.tw/News/NewsDetail.aspx?msgid=200813
// 新舊制銜接見勞動部新制 Q&A，育兒假的申請單位見預告版實施辦法 Q&A。
// https://www.mol.gov.tw/1607/28162/28166/90735/100097/
// https://www.mol.gov.tw/1607/28162/28166/90735/102471/
export function leavePolicyNote(leaveType: LeaveType | '') {
  switch (leaveType) {
    case '家庭照顧假':
      return '按整小時申請，使用時數併入事假額度。'
    case CARE_PERSONAL_LEAVE:
      return '親自照顧家庭成員時可按整小時申請，使用時數計入事假額度。依法不得因此影響全勤獎金。'
    case '補休':
      return '請向人資確認可用的加班補休時數。'
    case '婚假':
      return '婚假自 2026/10/01 起由 8 日調整為 14 日，工資照給。跨新制案件請由人資依結婚登記日及已休日數確認。'
    case '產假':
      return '分娩產假預計自 2027/01/01 起由 8 週延長為 14 週。流產或跨新制的申請由人資確認適用規則。'
    case '陪產檢及陪產假':
      return '陪產檢及陪產合計預計自 2027/01/01 起由 7 日延長為 14 日，工資照給。跨新制的申請由人資確認適用規則。'
    case '育兒假':
      return '預計自 2027/01/01 起以日為單位申請，申請資格由人資確認。'
    default:
      return ''
  }
}

export function usesPersonalLeaveQuota(leaveType: string) {
  return leaveType === '事假' || leaveType === '家庭照顧假' || leaveType === CARE_PERSONAL_LEAVE
}

function localInstant(value: string) {
  // 申請使用不含時區的本地日期時間。以 UTC 做純日曆運算，避免測試或瀏覽器時區影響時數。
  return Date.parse(`${value}Z`)
}

function isWeekday(day: number) {
  const weekday = new Date(day * DAY_MS).getUTCDay()
  return weekday >= 1 && weekday <= 5
}

export function isDemoWorkday(day: number) {
  return workdayOverrides.get(day) ?? isWeekday(day)
}

export function countDemoWorkdays(first: number, last: number) {
  if (last < first) return 0
  const days = last - first + 1
  let count = Math.floor(days / 7) * WORKDAYS_PER_WEEK
  for (let day = first; day < first + (days % 7); day++) {
    if (isWeekday(day)) count++
  }
  for (const [day, workday] of workdayOverrides) {
    if (day >= first && day <= last) count += Number(workday) - Number(isWeekday(day))
  }
  return count
}

export function demoWorkPeriods(day: number, start: number, end: number) {
  if (!isDemoWorkday(day)) return []

  const midnight = day * DAY_MS
  return DEMO_WORK_INTERVALS.flatMap(([from, to]) => {
    const periodStart = Math.max(start, midnight + from * 60 * MINUTE_MS)
    const periodEnd = Math.min(end, midnight + to * 60 * MINUTE_MS)
    return periodStart < periodEnd ? [{ start: periodStart, end: periodEnd }] : []
  })
}

function workMinutesOnDay(day: number, start: number, end: number) {
  return demoWorkPeriods(day, start, end).reduce((minutes, period) => minutes + (period.end - period.start) / MINUTE_MS, 0)
}

function demoWorkMinutes(start: string, end: string, year?: number) {
  const yearBoundary = (value: number) => Date.parse(`${String(value).padStart(4, '0')}-01-01T00:00Z`)
  const startMs = year === undefined ? localInstant(start) : Math.max(localInstant(start), yearBoundary(year))
  const endMs = year === undefined || year === 9999 ? localInstant(end) : Math.min(localInstant(end), yearBoundary(year + 1))
  if (startMs >= endMs) return 0

  const firstDay = Math.floor(startMs / DAY_MS)
  const fullDaysStart = firstDay + 1
  const fullWeeks = Math.max(0, Math.floor((endMs - fullDaysStart * DAY_MS) / (7 * DAY_MS)))
  const remainingDaysStart = fullDaysStart + fullWeeks * 7
  let minutes = workMinutesOnDay(firstDay, startMs, endMs) + countDemoWorkdays(fullDaysStart, remainingDaysStart - 1) * WORKDAY_HOURS * 60
  for (let day = remainingDaysStart; day * DAY_MS < endMs; day++) {
    minutes += workMinutesOnDay(day, startMs, endMs)
  }
  return minutes
}

export function demoWorkHours(start: string, end: string) {
  return demoWorkMinutes(start, end) / 60
}

function usesWorkHoursForPeriod(application: LeaveApplication) {
  // 舊版事假沒有這個標記，沿用原申請時段。後來新增的照顧假別一律依班表。
  return application.leaveType === '事假' ? application.workHoursOnly === true : usesPersonalLeaveQuota(application.leaveType)
}

export function leavePeriodsOverlap(left: LeaveApplication, right: LeaveApplication) {
  const start = left.start > right.start ? left.start : right.start
  const end = left.end < right.end ? left.end : right.end
  if (start >= end) return false
  const workHoursOnly = usesWorkHoursForPeriod(left) || usesWorkHoursForPeriod(right)
  return !workHoursOnly || demoWorkMinutes(start, end) > 0
}

export function leaveCoverage(application: LeaveApplication) {
  const start = localInstant(application.start)
  const end = localInstant(application.end)
  const weekdaysOnly = usesWorkHoursForPeriod(application)
  let first = Math.floor(start / DAY_MS)
  let last = Math.floor((end - 1) / DAY_MS)
  if (weekdaysOnly) {
    while (first <= last && demoWorkPeriods(first, start, end).length === 0) first++
    while (last >= first && demoWorkPeriods(last, start, end).length === 0) last--
  }
  if (first <= last) return { first, last, start, end, weekdaysOnly }
}

export function firstLeaveDate(application: LeaveApplication) {
  const coverage = leaveCoverage(application)
  return coverage && new Date(coverage.first * DAY_MS).toISOString().slice(0, 10)
}

function* workingMinutesByYear(start: string, end: string) {
  const firstYear = Number(start.slice(0, 4))
  const lastYear = Number(end.slice(0, 4))
  for (let year = firstYear; year <= lastYear; year++) {
    const minutes = demoWorkMinutes(start, end, year)
    if (minutes > 0) yield { year, minutes }
  }
}

export function validateLeaveWorkTime(leaveType: LeaveType, start: string, end: string) {
  if (!usesPersonalLeaveQuota(leaveType)) return ''
  if (demoWorkMinutes(start, end) === 0) return '這段時間沒有示範班表的工時，請調整請假時段。'

  if (leaveType === '家庭照顧假' || leaveType === CARE_PERSONAL_LEAVE) {
    for (const { year, minutes } of workingMinutesByYear(start, end)) {
      if (minutes % 60 !== 0) return `${leaveType}在 ${year} 年的請假工時須為整小時。`
    }
  }
  return ''
}

export function validateLeaveQuota(snapshot: AttendanceSnapshot, employeeId: number, application: LeaveApplication) {
  if (!usesPersonalLeaveQuota(application.leaveType)) return ''

  for (const { year, minutes: requested } of workingMinutesByYear(application.start, application.end)) {
    const requestedFamilyCare = application.leaveType === '家庭照顧假' ? requested : 0
    let personalUsed = 0
    let familyCareUsed = 0
    for (const request of snapshot.requests) {
      const leave = request.application
      if (request.employeeId !== employeeId || !isPendingOrApproved(request.decision) || leave.type !== 'leave') continue
      if (!usesPersonalLeaveQuota(leave.leaveType)) continue
      const minutes = demoWorkMinutes(leave.start, leave.end, year)
      personalUsed += minutes
      if (leave.leaveType === '家庭照顧假') familyCareUsed += minutes
    }

    if (requestedFamilyCare > 0 && familyCareUsed + requestedFamilyCare > FAMILY_CARE_HOURS * 60) {
      return `${year} 年的家庭照顧假時數超過示範額度。仍需親自照顧家人時，可選「${CARE_PERSONAL_LEAVE}」或洽人資。`
    }
    if (personalUsed + requested > PERSONAL_LEAVE_HOURS * 60) {
      return `${year} 年的事假與家庭照顧假合計時數超過示範額度。`
    }
  }
  return ''
}
