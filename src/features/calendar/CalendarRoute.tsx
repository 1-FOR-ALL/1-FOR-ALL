import { useEffect } from 'react'
import { useSearchParams } from 'react-router'
import { CalendarPage } from './CalendarPage'
import { getDateKey } from './utils/calendarDates'

export function CalendarRoute() {
  const [params, setParams] = useSearchParams()
  const day = params.get('day')
  const date = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T00:00:00`) : undefined
  const requestedDay = day && date && !Number.isNaN(date.getTime()) && getDateKey(date) === day ? day : undefined

  useEffect(() => {
    if (day === null) return
    const next = new URLSearchParams(params)
    next.delete('day')
    setParams(next, { replace: true })
  }, [day, params, setParams])

  return <CalendarPage requestedDay={requestedDay} />
}
