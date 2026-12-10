/** 月、週、日檢視共用的假日標記。 */
import { getHolidayLabel } from '../holidays'

// 一般週末沿用日期本身，具名假日與補班才顯示標記。
export function CalendarHolidayLabel({ date }: { date: string }) {
  const entry = getHolidayLabel(date)
  if (!entry) return null

  return (
    <span className="calendar-holiday-label" data-workday={entry.type === '補班'}>
      {entry.type === '補班' && entry.name !== '補班' ? `補班｜${entry.name}` : entry.name}
    </span>
  )
}
