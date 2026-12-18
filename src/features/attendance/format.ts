import { demoWorkHours, leaveQuotaHours } from './leavePolicy.ts'
import { PUNCH_LABELS, offsetDate, type Application, type Decision } from './model.ts'

export const DECISION_LABELS: Record<Decision['status'], string> = { approved: '已核准', rejected: '已駁回', withdrawn: '已撤回' }

export function formatDate(date: string) {
  return date.replaceAll('-', '/')
}

const weekdays = ['日', '一', '二', '三', '四', '五', '六']
const hoursFormatter = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 })

export function formatDemoWorkHours(start: string, end: string) {
  return `${hoursFormatter.format(demoWorkHours(start, end))} 小時`
}

export function formatLeaveQuotaHours(application: Extract<Application, { type: 'leave' }>) {
  return `${hoursFormatter.format(leaveQuotaHours(application))} 小時`
}

export function formatShortDate(date: string) {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
  return `${formatDate(date.slice(5))}（${weekdays[weekday]}）`
}

export function formatFullDate(date: string) {
  return `${date.slice(0, 4)}/${formatShortDate(date)}`
}

export function applicationTitle(application: Application) {
  return application.type === 'leave' ? `請假｜${application.leaveType}` : `補登｜缺${PUNCH_LABELS[application.punch]}打卡`
}

export function applicationPeriod(application: Application, short = false) {
  const dateText = (date: string) => formatDate(short ? date.slice(5) : date)
  if (application.type === 'correction') return `${dateText(application.date)} ${application.time}`
  const [startDate, startTime] = application.start.split('T')
  const [endDate, endTime] = application.end.split('T')
  if (application.leaveType === '育兒假' && startTime === '00:00' && endTime === '00:00') {
    const lastDay = offsetDate(endDate, -1)
    return startDate === lastDay ? dateText(startDate) : `${dateText(startDate)}–${dateText(lastDay)}`
  }
  return startDate === endDate
    ? `${dateText(startDate)} ${startTime}–${endTime}`
    : `${dateText(startDate)} ${startTime}–${dateText(endDate)} ${endTime}`
}

export function formatSubmittedDate(instant: string, short = false) {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: short ? undefined : 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(instant))
}

export function formatTaipeiMonth(date: Date) {
  const parts = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit' }).formatToParts(date)
  const year = parts.find((part) => part.type === 'year')!.value
  const month = parts.find((part) => part.type === 'month')!.value
  return `${year}-${month}`
}
