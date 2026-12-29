import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { pendingFor } from '../domain/selectors'
import type { ApprovalRequest, WorkflowAction } from '../domain/types'
import { APPROVALS_PATH } from '../routes'
import { isApiApprovalStore, type LoadStatus } from './apiApprovalStore'
import { getApprovalStore, requestVersion, type DispatchResult } from './approvalStore'
import { nextSeenVersion, type SeenVersion } from './seenVersion'

const EMPTY: readonly ApprovalRequest[] = []

/** 後端模式：讓 store 讀取目前登入者的清單；換人時 store 先清空再讀新的 */
function useViewer(): number {
  const store = getApprovalStore()
  const { currentUser } = useCurrentUser()
  useEffect(() => {
    if (isApiApprovalStore(store)) store.setViewer(currentUser.id)
  }, [store, currentUser.id])
  return currentUser.id
}

/** 所有申請；任何頁面 dispatch 後都會重新渲染 */
export function useApprovals(): readonly ApprovalRequest[] {
  const store = getApprovalStore()
  const viewer = useViewer()
  // 換人後、store 還沒換成新登入者之前，不顯示上一位的清單
  const getSnapshot = useCallback(
    () => (isApiApprovalStore(store) && store.getViewer() !== viewer ? EMPTY : store.getSnapshot()),
    [store, viewer],
  )
  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot)
}

/** 清單的載入狀態；示範模式一律是 ready */
export function useApprovalsStatus(): LoadStatus {
  const store = getApprovalStore()
  const viewer = useViewer()
  const getStatus = useCallback(
    (): LoadStatus => (!isApiApprovalStore(store) ? 'ready' : store.getViewer() !== viewer ? 'loading' : store.getStatus()),
    [store, viewer],
  )
  return useSyncExternalStore(store.subscribe, getStatus, getStatus)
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
 * 使用者在這個頁面看到、據以操作的申請版本：第一次看到申請時記下（申請在開頁後才載入也一樣），之後其他分頁的更新不會自動改掉它。
 * 送出時把 version 交給 dispatch；申請已被其他分頁更新時 dispatch 不套用，track 會改記最新版本，
 * 使用者確認最新內容後再按一次才會送出。動作成功後也改記新版本（例如表單存草稿後繼續編輯）。
 */
export function useSeenVersion(
  request: ApprovalRequest | undefined,
): [version: string | undefined, track: (result: DispatchResult) => void] {
  const [seen, setSeen] = useState<SeenVersion | null>(() => nextSeenVersion(null, request))
  // 申請在開頁後才載入時，第一次看到它就記下版本；之後不跟著其他分頁的更新改變
  const current = nextSeenVersion(seen, request)
  if (current !== seen) setSeen(current)
  const track = useCallback((result: DispatchResult) => {
    const shown = result.ok ? result.request : result.latest
    if (shown) setSeen({ id: shown.id, version: requestVersion(shown) })
  }, [])
  return [request && current?.id === request.id ? current.version : undefined, track]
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
