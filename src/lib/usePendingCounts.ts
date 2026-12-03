import { useCurrentUser } from '../auth/currentUserContext'
import { APPROVALS_PATH } from '../features/approvals/routes'
import { usePendingApprovalCount } from '../features/approvals/store/hooks'
import { mockPendingCounts } from '../mocks/pendingCounts'

/**
 * 側欄各項目的待處理數量（以路由路徑為 key）。
 * 文件簽核依目前身分即時計算；其他項目仍讀 mockPendingCounts。
 */
export function usePendingCounts(): Record<string, number> {
  const { currentUser } = useCurrentUser()
  const pendingApprovals = usePendingApprovalCount(currentUser.id)
  return { ...mockPendingCounts, [APPROVALS_PATH]: pendingApprovals }
}
