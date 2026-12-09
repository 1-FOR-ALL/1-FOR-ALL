import { useEffect, useState, type ReactNode } from 'react'
import { AttendanceContext } from './attendanceContext'
import { STORAGE_KEY } from './model'
import { createAttendanceStore } from './storage'

export function AttendanceProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() =>
    createAttendanceStore(
      () => window.localStorage,
      (write) =>
        navigator.locks?.request(STORAGE_KEY, write) ??
        Promise.resolve('無法安全儲存出缺勤資料，請使用支援 Web Locks 的瀏覽器並透過 HTTPS 開啟。'),
    ),
  )
  useEffect(() => {
    function syncAttendance(event: StorageEvent) {
      if (event.key === STORAGE_KEY || event.key === null) store.refresh()
    }
    window.addEventListener('storage', syncAttendance)
    store.refresh()
    return () => window.removeEventListener('storage', syncAttendance)
  }, [store])

  return <AttendanceContext.Provider value={store}>{children}</AttendanceContext.Provider>
}
