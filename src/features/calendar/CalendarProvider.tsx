import { useEffect, useMemo, useReducer, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { CalendarEventsContext } from './calendarEventsContext'
import { calendarReducer, initializeCalendar, noticeMarksEvent } from './calendarState'
import { MOCK_CALENDAR_EVENTS } from './data/mockEvents'
import { addReadInvitation, loadReadInvitations, saveReadInvitation, subscribeToReadInvitations } from './utils/calendarInvitations'

import { isApiEnabled } from '../../lib/api/client'
import { listEvents } from './calendarApi'
import type { CalendarEvent } from './calendar'

export function CalendarProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  return isApiEnabled() ? <RemoteCalendar key={currentUser.id}>{children}</RemoteCalendar> : <DemoCalendar>{children}</DemoCalendar>
}

const companyDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' })
function readToday() {
  return companyDate.format(new Date())
}

function RemoteCalendar({ children }: { children: ReactNode }) {
  const [range, setRange] = useState('')
  const [revision, retry] = useReducer((v: number) => v + 1, 0)
  const [today, setToday] = useState(readToday)
  useEffect(() => {
    let timer: number
    function updateDay() {
      clearTimeout(timer)
      const date = readToday()
      setToday(date)
      timer = window.setTimeout(updateDay, Date.parse(date + 'T00:00:00+08:00') + 86400000 - Date.now())
    }
    updateDay()
    window.addEventListener('focus', updateDay)
    document.addEventListener('visibilitychange', updateDay)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', updateDay)
      document.removeEventListener('visibilitychange', updateDay)
    }
  }, [])
  const key = today + '|' + range + '|' + revision
  const [result, setResult] = useState<{ key: string; events: CalendarEvent[]; error: string }>()
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const [from, to] = range.split('|')
    const requests = []
    if (!range || today < from || today > to) requests.push(listEvents(today, today, signal))
    if (range) requests.push(listEvents(from, to, signal))
    Promise.all(requests)
      .then((groups) => {
        if (signal.aborted) return
        const unique = new Map(groups.flat().map((e) => [e.id, e]))
        setResult({ key, events: [...unique.values()], error: '' })
      })
      .catch(() => {
        if (!signal.aborted) setResult({ key, events: [], error: '行事曆載入失敗' })
      })
    return () => controller.abort()
  }, [key, range, today])
  const active = result?.key === key ? result : undefined
  const value = {
    events: active?.events ?? [],
    notices: [],
    dispatch: () => {},
    markEventRead: () => {},
    unreadNoticesByEvent: new Map<string, string>(),
    remote: { today, loading: !active, error: active?.error ?? '', retry, setRange },
  }
  return <CalendarEventsContext.Provider value={value}>{children}</CalendarEventsContext.Provider>
}

function DemoCalendar({ children }: { children: ReactNode }) {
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
