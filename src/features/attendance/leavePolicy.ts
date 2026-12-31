import { resolveHoliday, TAIWAN_HOLIDAY_ENTRIES } from '../calendar/holidays.ts'
import { CARE_PERSONAL_LEAVE, isPendingOrApproved, type Application, type AttendanceSnapshot, type LeaveType } from './model.ts'

// 原型起日採勞動部預告的規劃日期，正式施行日期由行政院定之。
// https://www.mol.gov.tw/1607/1632/1633/102456/post
export const CHILDCARE_POLICY_START = '2027-01-01'
const MINUTE_MS = 60_000
export const DAY_MS = 24 * 60 * MINUTE_MS
export const LEAVE_DAYS = { calendar: 1, weekdays: 2, workdays: 4, exceptHolidays: 8 } as const
const workdayOverrides: ReadonlyMap<number, boolean> = new Map(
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

function allowedDayRules(weekday: boolean, override?: boolean) {
  return (
    LEAVE_DAYS.calendar |
    (weekday ? LEAVE_DAYS.weekdays : 0) |
    ((override ?? weekday) ? LEAVE_DAYS.workdays : 0) |
    (override === false ? 0 : LEAVE_DAYS.exceptHolidays)
  )
}

export function matchesLeaveDay(day: number, rules: number, overrides = workdayOverrides) {
  return (allowedDayRules(isWeekday(day), overrides.get(day)) & rules) !== 0
}

export function countLeaveDays(first: number, last: number, rules: number, requireAll = false, overrides = workdayOverrides) {
  if (last < first) return 0
  if (rules === LEAVE_DAYS.calendar || (!requireAll && rules & LEAVE_DAYS.calendar)) return last - first + 1
  const matches = (weekday: boolean, override?: boolean) => {
    const allowed = allowedDayRules(weekday, override) & rules
    return Number(requireAll ? allowed === rules : allowed !== 0)
  }
  const days = last - first + 1
  let count = Math.floor(days / 7) * (5 * matches(true) + 2 * matches(false))
  for (let day = first; day < first + (days % 7); day++) {
    count += matches(isWeekday(day))
  }
  for (const [day, workday] of overrides) {
    if (day < first || day > last) continue
    const weekday = isWeekday(day)
    count += matches(weekday, workday) - matches(weekday)
  }
  return count
}

export function countDemoWorkdays(first: number, last: number) {
  return countLeaveDays(first, last, LEAVE_DAYS.workdays)
}

export function leavePeriodsOnDay(
  day: number,
  start: number,
  end: number,
  rules: number,
  workHours: boolean,
  overrides = workdayOverrides,
) {
  if ((allowedDayRules(isWeekday(day), overrides.get(day)) & rules) !== rules) return []

  const midnight = day * DAY_MS
  const intervals = workHours ? DEMO_WORK_INTERVALS : [[0, 24]]
  return intervals.flatMap(([from, to]) => {
    const periodStart = Math.max(start, midnight + from * 60 * MINUTE_MS)
    const periodEnd = Math.min(end, midnight + to * 60 * MINUTE_MS)
    return periodStart < periodEnd ? [{ start: periodStart, end: periodEnd }] : []
  })
}

// 假單可能分上午、下午送出。只要所有工作時段均已覆蓋，即不必為當日補登。
export function coversFullWorkday(day: number, periods: { start: number; end: number }[]) {
  const midnight = day * DAY_MS
  const ordered = [...periods].sort((a, b) => a.start - b.start)
  return DEMO_WORK_INTERVALS.every(([from, to]) => {
    let covered = midnight + from * 60 * MINUTE_MS
    const end = midnight + to * 60 * MINUTE_MS
    for (const period of ordered) {
      if (period.start > covered) break
      covered = Math.max(covered, period.end)
      if (covered >= end) return true
    }
    return false
  })
}

function leaveMinutes(start: number, end: number, rules: number, workHours: boolean) {
  if (start >= end) return 0
  const first = Math.floor(start / DAY_MS)
  const last = Math.floor((end - 1) / DAY_MS)
  const minutesOnDay = (day: number) =>
    leavePeriodsOnDay(day, start, end, rules, workHours).reduce((minutes, period) => minutes + (period.end - period.start) / MINUTE_MS, 0)
  const firstMinutes = minutesOnDay(first)
  if (first === last) return firstMinutes
  return firstMinutes + countLeaveDays(first + 1, last - 1, rules, true) * (workHours ? WORKDAY_HOURS : 24) * 60 + minutesOnDay(last)
}

function demoWorkMinutes(start: string, end: string, rules: number, year?: number) {
  const yearBoundary = (value: number) => Date.parse(`${String(value).padStart(4, '0')}-01-01T00:00Z`)
  const startMs = year === undefined ? localInstant(start) : Math.max(localInstant(start), yearBoundary(year))
  const endMs = year === undefined || year === 9999 ? localInstant(end) : Math.min(localInstant(end), yearBoundary(year + 1))
  return leaveMinutes(startMs, endMs, rules, true)
}

export function demoWorkHours(start: string, end: string) {
  return demoWorkMinutes(start, end, LEAVE_DAYS.workdays) / 60
}

export function usesCalendarDays(leaveType: LeaveType) {
  return leaveType === '育兒假' || leaveType === '產假'
}

function quotaDays(application: LeaveApplication) {
  return application.scheduleVersion ? LEAVE_DAYS.workdays : LEAVE_DAYS.weekdays
}

export function leaveQuotaHours(application: LeaveApplication) {
  return demoWorkMinutes(application.start, application.end, quotaDays(application)) / 60
}

function leaveSchedule(application: LeaveApplication) {
  const { leaveType, scheduleVersion, workHoursOnly } = application
  if (usesPersonalLeaveQuota(leaveType) && (leaveType !== '事假' || scheduleVersion || workHoursOnly)) {
    return { rules: quotaDays(application), workHours: true }
  }
  // 舊假單保留原申請時段，產假與育兒假保留曆日規則。
  const rules = scheduleVersion && !usesCalendarDays(leaveType) ? LEAVE_DAYS.exceptHolidays : LEAVE_DAYS.calendar
  return { rules, workHours: false }
}

export function leavePeriodsOverlap(left: LeaveApplication, right: LeaveApplication) {
  const start = left.start > right.start ? left.start : right.start
  const end = left.end < right.end ? left.end : right.end
  if (start >= end) return false
  const leftSchedule = leaveSchedule(left)
  const rightSchedule = leaveSchedule(right)
  return (
    leaveMinutes(
      localInstant(start),
      localInstant(end),
      leftSchedule.rules | rightSchedule.rules,
      leftSchedule.workHours || rightSchedule.workHours,
    ) > 0
  )
}

export function leaveCoverage(application: LeaveApplication, overrides = workdayOverrides, calendarDays?: boolean) {
  const start = localInstant(application.start)
  const end = localInstant(application.end)
  const { rules, workHours } =
    calendarDays === undefined
      ? leaveSchedule(application)
      : { rules: calendarDays ? LEAVE_DAYS.calendar : LEAVE_DAYS.workdays, workHours: !calendarDays }
  let first = Math.floor(start / DAY_MS)
  let last = Math.floor((end - 1) / DAY_MS)
  while (first <= last && leavePeriodsOnDay(first, start, end, rules, workHours, overrides).length === 0) first++
  while (last >= first && leavePeriodsOnDay(last, start, end, rules, workHours, overrides).length === 0) last--
  if (first <= last) return { first, last, start, end, rules, workHours }
}

export function firstLeaveDate(application: LeaveApplication) {
  const coverage = leaveCoverage(application)
  return coverage && new Date(coverage.first * DAY_MS).toISOString().slice(0, 10)
}

function* workingMinutesByYear(start: string, end: string, rules: number) {
  const firstYear = Number(start.slice(0, 4))
  const lastYear = Number(end.slice(0, 4))
  for (let year = firstYear; year <= lastYear; year++) {
    const minutes = demoWorkMinutes(start, end, rules, year)
    if (minutes > 0) yield { year, minutes }
  }
}

export function validateLeaveWorkTime(leaveType: LeaveType, start: string, end: string) {
  if (usesCalendarDays(leaveType)) return ''
  if (!usesPersonalLeaveQuota(leaveType)) {
    return leaveMinutes(localInstant(start), localInstant(end), LEAVE_DAYS.exceptHolidays, false) > 0
      ? ''
      : '所選時段皆為公告放假日，請調整請假時段。'
  }
  if (demoWorkHours(start, end) === 0) return '這段時間沒有示範班表的工時，請調整請假時段。'

  if (leaveType === '家庭照顧假' || leaveType === CARE_PERSONAL_LEAVE) {
    for (const { year, minutes } of workingMinutesByYear(start, end, LEAVE_DAYS.workdays)) {
      if (minutes % 60 !== 0) return `${leaveType}在 ${year} 年的請假工時須為整小時。`
    }
  }
  return ''
}

export function validateLeaveQuota(snapshot: AttendanceSnapshot, employeeId: number, application: LeaveApplication) {
  if (!usesPersonalLeaveQuota(application.leaveType)) return ''

  for (const { year, minutes: requested } of workingMinutesByYear(application.start, application.end, quotaDays(application))) {
    const requestedFamilyCare = application.leaveType === '家庭照顧假' ? requested : 0
    let personalUsed = 0
    let familyCareUsed = 0
    for (const request of snapshot.requests) {
      const leave = request.application
      if (request.employeeId !== employeeId || !isPendingOrApproved(request.decision) || leave.type !== 'leave') continue
      if (!usesPersonalLeaveQuota(leave.leaveType)) continue
      const minutes = demoWorkMinutes(leave.start, leave.end, quotaDays(leave), year)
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
