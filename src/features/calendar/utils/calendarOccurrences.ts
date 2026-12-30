/** 展開目前檢視範圍內的示範行程，保留每次行程的完整起訖資料。 */
import type { CalendarEvent } from '../calendar'
import { addDays, getDateKey } from './calendarDates'

export function getOccurrenceKey({ id, date }: CalendarEvent) {
  return `${id}-${date}`
}

// 用 UTC 日期序號計算日數，避免本地時鐘調整影響週期。
function dayNumber(key: string) {
  return Date.parse(`${key}T00:00:00Z`) / 86_400_000
}

// 取出指定區間內的行程；月重複沿用原日期的第幾個星期幾。
export function getCalendarOccurrences(events: CalendarEvent[], from: string, to: string) {
  const grouped: Record<string, CalendarEvent[]> = {}
  for (const event of events) {
    const duration = dayNumber(event.endDate ?? event.date) - dayNumber(event.date)
    const start = new Date(`${event.date}T00:00`)
    const rule = event.repeat

    // 將一次行程放進這個檢視涵蓋的每個日期格。
    function addOccurrence(date: string) {
      const endDate = getDateKey(addDays(new Date(`${date}T00:00`), duration))
      if (endDate < from || date > to) return
      const entry = { ...event, date, endDate }
      const first = new Date(`${date < from ? from : date}T00:00`)
      for (let current = first; getDateKey(current) <= to && getDateKey(current) <= endDate; current = addDays(current, 1)) {
        const key = getDateKey(current)
        if (!event.allDay && key === endDate && event.endTime === '00:00') continue
        grouped[key] ??= []
        grouped[key].push(entry)
      }
    }

    if (!rule) {
      addOccurrence(event.date)
    } else if (rule.frequency === 'monthly') {
      const earliest = addDays(new Date(`${from}T00:00`), -duration)
      const offset = (earliest.getFullYear() - start.getFullYear()) * 12 + earliest.getMonth() - start.getMonth()
      const ordinal = Math.floor((start.getDate() - 1) / 7)
      for (let index = Math.max(0, Math.floor(offset / rule.interval)); ; index++) {
        const first = new Date(start.getFullYear(), start.getMonth() + index * rule.interval, 1)
        if (getDateKey(first) > to) break
        const candidate = addDays(first, ((start.getDay() - first.getDay() + 7) % 7) + ordinal * 7)
        if (candidate.getMonth() === first.getMonth()) addOccurrence(getDateKey(candidate))
      }
    } else {
      const step = rule.interval * (rule.frequency === 'weekly' ? 7 : 1)
      const first = Math.max(0, Math.ceil((dayNumber(from) - duration - dayNumber(event.date)) / step))
      for (let index = first; ; index++) {
        const key = getDateKey(addDays(start, index * step))
        if (key > to) break
        addOccurrence(key)
      }
    }
  }
  for (const [date, daily] of Object.entries(grouped)) {
    daily.sort(
      (a, b) =>
        Number(Boolean(b.allDay)) - Number(Boolean(a.allDay)) ||
        getEventDayTimes(a, date).start.localeCompare(getEventDayTimes(b, date).start),
    )
  }
  return grouped
}

// 在單日時間軸顯示跨日行程落在當天的時段。
export function getEventDayTimes(event: CalendarEvent, date: string) {
  if (event.allDay) return { start: '00:00', end: '24:00' }
  return {
    start: date === event.date ? event.time : '00:00',
    end: date === (event.endDate ?? event.date) ? event.endTime : '24:00',
  }
}
