import { useCallback, useState, useSyncExternalStore } from 'react'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { pendingFor } from '../domain/selectors'
import type { ApprovalRequest, WorkflowAction } from '../domain/types'
import { APPROVALS_PATH } from '../routes'
import { getApprovalStore, requestVersion, type DispatchResult } from './approvalStore'

/** 所有申請；任何頁面 dispatch 後都會重新渲染 */
export function useApprovals(): readonly ApprovalRequest[] {
  const store = getApprovalStore()
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
}

export function useApprovalRequest(id: string | undefined): ApprovalRequest | undefined {
  const requests = useApprovals()
  return id ? requests.find((request) => request.id === id) : undefined
}

/** 以目前使用者身分執行動作；expectedVersion 是畫面看到的申請版本（useSeenVersion），申請已被其他分頁更新時不套用 */
export function useApprovalActions() {
  const { currentUser } = useCurrentUser()
  const dispatch = useCallback(
    (requestId: string | null, action: WorkflowAction, expectedVersion?: string): Promise<DispatchResult> =>
      getApprovalStore().dispatch(requestId, action, currentUser.id, expectedVersion),
    [currentUser.id],
  )
  return { dispatch }
}

/**
 * 使用者在這個頁面看到、據以操作的申請版本：進入頁面時記下，之後其他分頁的更新不會自動改掉它。
 * 送出時把 version 交給 dispatch；申請已被其他分頁更新時 dispatch 不套用，track 會改記最新版本，
 * 使用者確認最新內容後再按一次才會送出。動作成功後也改記新版本（例如表單存草稿後繼續編輯）。
 */
export function useSeenVersion(
  request: ApprovalRequest | undefined,
): [version: string | undefined, track: (result: DispatchResult) => void] {
  const [seen, setSeen] = useState<string | null>(() => (request ? requestVersion(request) : null))
  const track = useCallback((result: DispatchResult) => {
    if (result.ok) setSeen(requestVersion(result.request))
    else if (result.latest) setSeen(requestVersion(result.latest))
  }, [])
  return [seen ?? (request ? requestVersion(request) : undefined), track]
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
