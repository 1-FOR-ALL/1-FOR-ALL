import { createContext, useContext, type Dispatch } from 'react'
import type { CalendarState, calendarReducer } from './calendarState'

type CalendarContextValue = CalendarState & {
  remote?: {
    inbox?: { error: string; retry: () => void }
    today: string
    home: Pick<CalendarState, 'events'> & { loading: boolean; error: string; retry: () => void }
    loading: boolean
    error: string
    retry: () => void
    refresh: () => void
    setRange: (range: string) => void
  }
  dispatch: Dispatch<Parameters<typeof calendarReducer>[1]>
  unreadNoticesByEvent: ReadonlyMap<string, string>
  markEventRead: (eventId: string) => void
}

export const CalendarEventsContext = createContext<CalendarContextValue | null>(null)

export function useCalendarEvents() {
  const value = useContext(CalendarEventsContext)
  if (!value) throw new Error('useCalendarEvents 必須在 <CalendarProvider> 裡使用')
  return value
}

export function useCalendarPendingCount() {
  const { unreadNoticesByEvent } = useCalendarEvents()
  return { '/calendar': unreadNoticesByEvent.size }
}
