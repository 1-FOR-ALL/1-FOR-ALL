import { createContext, useContext, type Dispatch } from 'react'
import type { CalendarState, calendarReducer } from './calendarState'

type CalendarContextValue = CalendarState & { dispatch: Dispatch<Parameters<typeof calendarReducer>[1]> }

export const CalendarEventsContext = createContext<CalendarContextValue | null>(null)

export function useCalendarEvents() {
  const value = useContext(CalendarEventsContext)
  if (!value) throw new Error('useCalendarEvents 必須在 <CalendarProvider> 裡使用')
  return value
}
