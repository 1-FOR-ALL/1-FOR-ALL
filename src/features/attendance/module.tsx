import { useContext, useMemo, useSyncExternalStore } from 'react'
import type { FeatureModule, NotificationFormatter } from '../../app/featureModules'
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
  // 後端通知由鈴鐺依 is_read 管理，避免申請清單晚到或重整時再產生一份未讀。
  const demoStore = store?.remote ? null : store
  const getState = demoStore?.getState ?? getEmptyState
  const state = useSyncExternalStore(demoStore?.subscribe ?? subscribeWithoutStore, getState, getState)
  const snapshot = state?.loading ? undefined : state?.snapshot
  return useMemo(() => (snapshot ? attendanceNotificationsForUser(snapshot, currentUser.id) : []), [snapshot, currentUser.id])
}

const formatDecision: NotificationFormatter = ({ title, type, data }) => {
  const reason = typeof data.review_comment === 'string' ? data.review_comment.trim() : ''
  return {
    title,
    detail: typeof data.period === 'string' ? data.period : undefined,
    message: type.endsWith('_rejected') && reason ? `駁回原因：${reason}` : undefined,
  }
}

export const featureModule = {
  routes: { '/attendance': { element: <AttendancePage /> } },
  Provider: AttendanceProvider,
  useNotifications: useAttendanceNotifications,
  notificationTypes: {
    leave_approved: formatDecision,
    leave_rejected: formatDecision,
    correction_approved: formatDecision,
    correction_rejected: formatDecision,
  },
} satisfies FeatureModule & { useNotifications: typeof useAttendanceNotifications }
