/** 臺灣政府辦公日曆的唯讀查詢，日期採 YYYY-MM-DD。 */
import data from './data/taiwanHolidays.json' with { type: 'json' }

export type TaiwanHoliday = Readonly<{ date: string; name: string; type: '放假' | '補班' }>

const FIRST_DATE = '2026-01-01'
const LAST_DATE = '2027-12-31'
// 出勤模組的 leavePolicy.ts 也使用這份假日資料及下方的 resolveHoliday。
export const TAIWAN_HOLIDAY_ENTRIES = Object.freeze(
  data.map(({ date, name, type }): TaiwanHoliday =>
    Object.freeze({
      date,
      name,
      type: type === '補班' ? '補班' : '放假',
    }),
  ),
)
const byDate = new Map(TAIWAN_HOLIDAY_ENTRIES.map((entry) => [entry.date, entry]))

// 檢查日期格式與實際日曆日期，避免 JS 將 2 月 30 日自動進位。
function parseDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined
  const day = new Date(`${date}T00:00:00Z`)
  return Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date ? undefined : day
}

// 回傳指定日期的具名假日或補班標記。
export function getHolidayLabel(date: string): TaiwanHoliday | undefined {
  return byDate.get(date)
}

// 官方案例優先，補班可以覆蓋週末放假規則。
export function resolveHoliday(weekday: number, entry?: TaiwanHoliday): boolean {
  return entry ? entry.type === '放假' : weekday === 0 || weekday === 6
}

// 無效日期與資料涵蓋外回傳 undefined，讓呼叫端區分未知與工作日。
export function isHoliday(date: string): boolean | undefined {
  if (date < FIRST_DATE || date > LAST_DATE) return undefined
  const day = parseDate(date)
  return day ? resolveHoliday(day.getUTCDay(), byDate.get(date)) : undefined
}

// 含起訖日，只列具名假日及補班。超出涵蓋範圍或日期無效時回傳 undefined。
export function getHolidays(start: string, end: string): readonly TaiwanHoliday[] | undefined {
  if (start < FIRST_DATE || end > LAST_DATE || start > end || !parseDate(start) || !parseDate(end)) return undefined
  return TAIWAN_HOLIDAY_ENTRIES.filter(({ date }) => date >= start && date <= end)
}
