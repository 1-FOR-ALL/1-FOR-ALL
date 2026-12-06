import { useMemo } from 'react'
import type { FeatureModule } from '../../app/featureModules'
import { useCurrentUser } from '../../auth/currentUserContext'
import { AttendancePage } from './AttendancePage'
import { AttendanceProvider } from './AttendanceProvider'
import { useAttendance } from './attendanceContext'
import { attendanceNotificationsForUser } from './notifications'

function useAttendanceNotifications() {
  const { currentUser } = useCurrentUser()
  const { snapshot } = useAttendance()
  return useMemo(() => attendanceNotificationsForUser(snapshot, currentUser.id), [snapshot, currentUser.id])
}

export const featureModule = {
  routes: { '/attendance': { element: <AttendancePage /> } },
  Provider: AttendanceProvider,
  useNotifications: useAttendanceNotifications,
} satisfies FeatureModule & { useNotifications: typeof useAttendanceNotifications }
