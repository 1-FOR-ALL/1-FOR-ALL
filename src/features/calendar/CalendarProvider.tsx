import { useEffect, useMemo, useReducer, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { CalendarEventsContext } from './calendarEventsContext'
import { calendarReducer, initializeCalendar, noticeMarksEvent } from './calendarState'
import { MOCK_CALENDAR_EVENTS } from './data/mockEvents'
import { addReadInvitation, loadReadInvitations, saveReadInvitation, subscribeToReadInvitations } from './utils/calendarInvitations'

export function CalendarProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(calendarReducer, MOCK_CALENDAR_EVENTS, initializeCalendar)
  const { currentUser } = useCurrentUser()
  const [readInvitations, setReadInvitations] = useState(loadReadInvitations)
  useEffect(
    () => subscribeToReadInvitations((userId, noticeId) => setReadInvitations((current) => addReadInvitation(current, userId, noticeId))),
    [],
  )

  const value = useMemo(() => {
    const readNoticeIds = readInvitations[currentUser.id] ?? []
    const unreadNoticesByEvent = new Map(
      state.notices
        .filter((notice) => notice.userId === currentUser.id && noticeMarksEvent(notice.kind) && !readNoticeIds.includes(notice.id))
        .map((notice) => [notice.eventId, notice.id]),
    )

    function markEventRead(eventId: string) {
      const noticeId = unreadNoticesByEvent.get(eventId)
      if (!noticeId) return
      setReadInvitations((current) => addReadInvitation(current, String(currentUser.id), noticeId))
      saveReadInvitation(currentUser.id, noticeId)
    }

    return { ...state, dispatch, unreadNoticesByEvent, markEventRead }
  }, [currentUser.id, readInvitations, state])
  return <CalendarEventsContext.Provider value={value}>{children}</CalendarEventsContext.Provider>
}
