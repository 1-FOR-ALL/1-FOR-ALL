import { useContext, useMemo, useSyncExternalStore } from 'react'
import type { FeatureModule } from '../../app/featureModules'
import { useCurrentUser } from '../../auth/currentUserContext'
import { AttendancePage } from './AttendancePage'
import { AttendanceProvider } from './AttendanceProvider'
import { isAttendanceReviewer, pendingLeaveRequests } from './queries'
import { AttendanceContext } from './attendanceContext'
import { attendanceNotificationsForUser } from './notifications'

const subscribeWithoutStore = () => () => {}
const getEmptyState = () => null

function useAttendanceState() {
  const store = useContext(AttendanceContext)
  const getState = store?.getState ?? getEmptyState
  return useSyncExternalStore(store?.subscribe ?? subscribeWithoutStore, getState, getState)
}

function usePendingCount() {
  const { currentUser } = useCurrentUser()
  const state = useAttendanceState()
  if (!state || state.loading || state.error || state.issues?.pendingLeaves || !isAttendanceReviewer(currentUser)) {
    return { '/attendance': 0 }
  }
  return { '/attendance': pendingLeaveRequests(state.snapshot, currentUser).length }
}

function useAttendanceNotifications() {
  const { currentUser } = useCurrentUser()
  const state = useAttendanceState()
  const snapshot = state?.loading ? undefined : state?.snapshot
  return useMemo(() => (snapshot ? attendanceNotificationsForUser(snapshot, currentUser.id) : []), [snapshot, currentUser.id])
}

export const featureModule = {
  routes: { '/attendance': { element: <AttendancePage /> } },
  Provider: AttendanceProvider,
  usePendingCount,
  useNotifications: useAttendanceNotifications,
} satisfies FeatureModule & { useNotifications: typeof useAttendanceNotifications }
