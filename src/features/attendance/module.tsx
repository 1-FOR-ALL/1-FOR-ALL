import { useContext, useMemo, useSyncExternalStore } from 'react'
import type { FeatureModule, NotificationFormatter } from '../../app/featureModules'
import { useCurrentUser } from '../../auth/currentUserContext'
import { AttendancePage } from './AttendancePage'
import { AttendanceProvider } from './AttendanceProvider'
import { isAttendanceReviewer, pendingLeaveRequests } from './queries'
import { AttendanceContext } from './attendanceContext'
import { attendanceNotificationsForUser } from './notifications'

const subscribeWithoutStore = () => () => {}
const getEmptyState = () => null

function useAttendanceState({ includeRemote }: { includeRemote: boolean }) {
  const context = useContext(AttendanceContext)
  const store = context?.remote && !includeRemote ? null : context
  const getState = store?.getState ?? getEmptyState
  return useSyncExternalStore(store?.subscribe ?? subscribeWithoutStore, getState, getState)
}

function usePendingCount() {
  const { currentUser } = useCurrentUser()
  const state = useAttendanceState({ includeRemote: true })
  if (!state || state.loading || state.error || state.issues?.pendingLeaves || !isAttendanceReviewer(currentUser)) {
    return { '/attendance': 0 }
  }
  return { '/attendance': pendingLeaveRequests(state.snapshot, currentUser).length }
}

function useAttendanceNotifications() {
  const { currentUser } = useCurrentUser()
  // 後端模式的審核通知由鈴鐺依 is_read 管理，避免申請清單晚到或重整時重複產生未讀。
  const state = useAttendanceState({ includeRemote: false })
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
  usePendingCount,
  useNotifications: useAttendanceNotifications,
  notificationTypes: {
    leave_approved: formatDecision,
    leave_rejected: formatDecision,
    correction_approved: formatDecision,
    correction_rejected: formatDecision,
  },
} satisfies FeatureModule & { useNotifications: typeof useAttendanceNotifications }
