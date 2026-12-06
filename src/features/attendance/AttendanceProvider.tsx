import { useState, type ReactNode } from 'react'
import { AttendanceContext } from './attendanceContext'
import { createAttendanceStore } from './storage'

export function AttendanceProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => createAttendanceStore(() => window.localStorage))
  return <AttendanceContext.Provider value={store}>{children}</AttendanceContext.Provider>
}
