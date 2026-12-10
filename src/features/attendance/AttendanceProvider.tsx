import { useEffect, useState, type ReactNode } from 'react'
import { AttendanceContext } from './attendanceContext'
import { indexedAttendanceStorage, subscribeToAttendanceChanges } from './indexedAttendanceStorage'
import { createAttendanceStore } from './storage'

export function AttendanceProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => createAttendanceStore(indexedAttendanceStorage))
  useEffect(() => {
    const unsubscribe = subscribeToAttendanceChanges(store.refresh)
    window.addEventListener('focus', store.refresh)
    void store.refresh()
    return () => {
      unsubscribe?.()
      window.removeEventListener('focus', store.refresh)
    }
  }, [store])

  return <AttendanceContext.Provider value={store}>{children}</AttendanceContext.Provider>
}
