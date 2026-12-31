/** 月曆與日期選擇器共用的本機日期計算。 */
export const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

export const WEEK_COLUMNS = [...WEEKDAYS.slice(1), WEEKDAYS[0]]

function mondayOffset(date: Date) {
  return (date.getDay() + 6) % 7
}

// 以本地日曆日期移動，跨月與跨年時保留正確日期。
export function addDays(date: Date, count: number) {
  const result = new Date(date)
  result.setDate(result.getDate() + count)
  return result
}

// 週檢視依 Penpot 從星期一開始。
export function getWeekDates(date: Date) {
  const monday = addDays(date, -mondayOffset(date))
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index))
}

// 以本機日期產生與示範行程相同的日期鍵。
export function getDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

// 從該月第一週的星期一開始，依指定列數建立日期格。
export function getCalendarCells(year: number, month: number, minimumWeeks = 0) {
  const firstWeekday = mondayOffset(new Date(year, month, 1))
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const weeks = Math.max(minimumWeeks, Math.ceil((firstWeekday + daysInMonth) / 7))

  return Array.from({ length: weeks * 7 }, (_, index) => {
    const date = new Date(year, month, index - firstWeekday + 1)
    return { date, inMonth: date.getMonth() === month }
  })
}

// 取台北時鐘的年月日時分，供本機日期欄位和公司日鍵共用。
const companyClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})
export function companyDateTime(timestamp = Date.now()) {
  const parts = companyClock.formatToParts(timestamp)
  const read = (field: string) => parts.find((p) => p.type === field)!.value
  return { timestamp, date: `${read('year')}-${read('month')}-${read('day')}`, time: `${read('hour')}:${read('minute')}` }
}
