import { useMemo, useReducer, type ReactNode } from 'react'
import { CalendarEventsContext } from './calendarEventsContext'
import { calendarReducer, initializeCalendar } from './calendarState'
import { MOCK_CALENDAR_EVENTS } from './data/mockEvents'

export function CalendarProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(calendarReducer, MOCK_CALENDAR_EVENTS, initializeCalendar)
  const value = useMemo(() => ({ ...state, dispatch }), [state])
  return <CalendarEventsContext.Provider value={value}>{children}</CalendarEventsContext.Provider>
}
