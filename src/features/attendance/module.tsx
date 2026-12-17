import { useContext, useMemo, useSyncExternalStore } from 'react'
import type { FeatureModule } from '../../app/featureModules'
import { useCurrentUser } from '../../auth/currentUserContext'
import { AttendancePage } from './AttendancePage'
import { AttendanceProvider } from './AttendanceProvider'
import { AttendanceContext } from './attendanceContext'
import { attendanceNotificationsForUser } from './notifications'

const subscribeWithoutStore = () => () => {}
const getEmptyState = () => null

function useAttendanceNotifications() {
  const { currentUser } = useCurrentUser()
  const store = useContext(AttendanceContext)
  const getState = store?.getState ?? getEmptyState
  const state = useSyncExternalStore(store?.subscribe ?? subscribeWithoutStore, getState, getState)
  const snapshot = state?.loading ? undefined : state?.snapshot
  return useMemo(() => (snapshot ? attendanceNotificationsForUser(snapshot, currentUser.id) : []), [snapshot, currentUser.id])
}

export const featureModule = {
  routes: { '/attendance': { element: <AttendancePage /> } },
  Provider: AttendanceProvider,
  useNotifications: useAttendanceNotifications,
} satisfies FeatureModule & { useNotifications: typeof useAttendanceNotifications }
