import { useSearchParams } from 'react-router'
import { CalendarPage } from './CalendarPage'
import { getDateKey } from './utils/calendarDates'

export function CalendarRoute() {
  const [params] = useSearchParams()
  const day = params.get('day')
  const date = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T00:00:00`) : undefined
  const initialDay = day && date && !Number.isNaN(date.getTime()) && getDateKey(date) === day ? day : undefined
  return <CalendarPage key={initialDay ?? 'month'} initialDay={initialDay} />
}
