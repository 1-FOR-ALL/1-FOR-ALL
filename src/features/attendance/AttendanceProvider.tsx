import { useEffect, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { isApiEnabled } from '../../lib/api/client'
import { createApiAttendanceStore, currentDay } from './attendanceApi'
import { AttendanceContext } from './attendanceContext'
import { indexedAttendanceStorage, subscribeToAttendanceChanges } from './indexedAttendanceStorage'
import { createAttendanceStore } from './storage'

export function AttendanceProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const session = isApiEnabled() ? [currentUser.id, currentUser.role, currentUser.department].join(':') : 'demo'
  return <AttendanceSession key={session}>{children}</AttendanceSession>
}

function AttendanceSession({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const [store] = useState(() => (isApiEnabled() ? createApiAttendanceStore(currentUser) : createAttendanceStore(indexedAttendanceStorage)))
  useEffect(() => {
    const remote = isApiEnabled()
    const unsubscribe = remote ? undefined : subscribeToAttendanceChanges(store.refresh)
    let timer: number | undefined
    function scheduleNextDay() {
      const midnight = Date.parse(currentDay() + 'T00:00:00+08:00') + 86400000
      timer = window.setTimeout(
        () => {
          void store.refresh()
          scheduleNextDay()
        },
        Math.max(1, midnight - Date.now()),
      )
    }
    if (remote) scheduleNextDay()
    window.addEventListener('focus', store.refresh)
    void store.refresh()
    return () => {
      if (timer !== undefined) window.clearTimeout(timer)
      unsubscribe?.()
      window.removeEventListener('focus', store.refresh)
    }
  }, [store])

  return <AttendanceContext.Provider value={store}>{children}</AttendanceContext.Provider>
}
