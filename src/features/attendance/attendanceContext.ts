import { createContext, useContext, useSyncExternalStore } from 'react'
import type { createAttendanceStore } from './storage'

export const AttendanceContext = createContext<ReturnType<typeof createAttendanceStore> | null>(null)

export function useAttendance() {
  const store = useContext(AttendanceContext)
  if (!store) throw new Error('useAttendance 必須在 <AttendanceProvider> 裡使用')
  const state = useSyncExternalStore(store.subscribe, store.getState)
  return { ...state, store }
}
