import { useRemoteInvitations } from './useRemoteInvitations'
import { useEffect, useMemo, useReducer, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { CalendarEventsContext } from './calendarEventsContext'
import { calendarReducer, initializeCalendar, noticeMarksEvent } from './calendarState'
import { MOCK_CALENDAR_EVENTS } from './data/mockEvents'
import { addReadInvitation, loadReadInvitations, saveReadInvitation, subscribeToReadInvitations } from './utils/calendarInvitations'

import { companyDateTime } from './utils/calendarDates'
import { isApiEnabled } from '../../lib/api/client'
import { listEvents } from './calendarApi'
import type { CalendarEvent } from './calendar'

export function CalendarProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  return isApiEnabled() ? <RemoteCalendar key={currentUser.id}>{children}</RemoteCalendar> : <DemoCalendar>{children}</DemoCalendar>
}

function readToday() {
  return companyDateTime().date
}

// 首頁與日期檢視分開載入。導覽期間保留同帳號上一批資料，由畫面依新區間展開。
function useEventQuery(range: string, today: string) {
  const [revision, retry] = useReducer((v: number) => v + 1, 0)
  const [result, setResult] = useState<{ key: object; events: CalendarEvent[]; error: string }>()
  // 即使快速返回同一天，也要等本次查詢完成才能顯示空結果。
  const key = useMemo(() => ({ today, range, revision }), [today, range, revision])
  useEffect(() => {
    if (!range) return
    const controller = new AbortController()
    const { signal } = controller
    const [from, to] = range.split('|')
    listEvents(from, to, signal).then(
      (rows) => {
        if (signal.aborted) return
        const unique = new Map(rows.map((event) => [event.id, event]))
        setResult({ key, events: [...unique.values()], error: '' })
      },
      () => {
        if (!signal.aborted) setResult({ key, events: [], error: '行事曆載入失敗' })
      },
    )
    return () => controller.abort()
  }, [key, range])
  const loading = result?.key !== key
  return { events: result?.events ?? [], loading, error: loading ? '' : result.error, retry }
}

function RemoteCalendar({ children }: { children: ReactNode }) {
  const [range, setRange] = useState('')
  const inbox = useRemoteInvitations(range)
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
  const [from, to] = range.split('|')
  const coversToday = !!range && from <= today && today <= to
  const selected = useEventQuery(range, today)
  const daily = useEventQuery(coversToday ? '' : today + '|' + today, today)
  // 今天落在檢視內時，首頁沿用檢視的結果與重試。其餘情況只查當天。
  const home = coversToday ? selected : daily
  const view = range ? selected : home
  // 表單送出後刷新所有使用中的查詢，錯誤畫面的 retry 只處理該檢視。
  function refresh() {
    view.retry()
    if (range && !coversToday) home.retry()
  }
  const value = {
    events: view.events,
    notices: [],
    dispatch: () => {},
    markEventRead: inbox.markEventRead,
    unreadNoticesByEvent: inbox.unreadNoticesByEvent,
    remote: { today, home, inbox, loading: view.loading, error: view.error, retry: view.retry, refresh, setRange },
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
