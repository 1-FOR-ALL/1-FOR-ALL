import { useCallback, useSyncExternalStore } from 'react'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { pendingFor } from '../domain/selectors'
import type { ApprovalRequest, WorkflowAction } from '../domain/types'
import { APPROVALS_PATH } from '../routes'
import { getApprovalStore, type DispatchResult } from './approvalStore'

/** 所有申請；任何頁面 dispatch 後都會重新渲染 */
export function useApprovals(): readonly ApprovalRequest[] {
  const store = getApprovalStore()
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
}

export function useApprovalRequest(id: string | undefined): ApprovalRequest | undefined {
  const requests = useApprovals()
  return id ? requests.find((request) => request.id === id) : undefined
}

/** 以目前使用者身分執行動作 */
export function useApprovalActions() {
  const { currentUser } = useCurrentUser()
  const dispatch = useCallback(
    (requestId: string | null, action: WorkflowAction): Promise<DispatchResult> =>
      getApprovalStore().dispatch(requestId, action, currentUser.id),
    [currentUser.id],
  )
  return { dispatch }
}

export function usePendingApprovalCount(userId: number): number {
  return pendingFor(useApprovals(), userId).length
}

/**
 * 側欄紅點：等待目前使用者簽核的筆數（featureModule.usePendingCount）。
 * 在 RouterProvider 外執行，不可使用 react-router 的 hook。
 */
export function useApprovalsPendingCount(): Record<string, number> {
  const { currentUser } = useCurrentUser()
  return { [APPROVALS_PATH]: usePendingApprovalCount(currentUser.id) }
}
