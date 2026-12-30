import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { pendingFor } from '../domain/selectors'
import type { ApprovalRequest, WorkflowAction } from '../domain/types'
import { APPROVALS_PATH } from '../routes'
import { isApiEnabled } from '../../../lib/api/client'
import { isApiApprovalStore, peekApiApprovalStore, type LoadStatus } from './apiApprovalStore'
import { getPendingCountStore } from './pendingCount'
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

/** 後端模式：上次讀到的清單裡有格式不正確、略過沒顯示的申請；示範模式一律 false */
export function useApprovalsSkipped(): boolean {
  const store = getApprovalStore()
  const viewer = useViewer()
  const get = useCallback(() => isApiApprovalStore(store) && store.getViewer() === viewer && store.hasSkipped(), [store, viewer])
  return useSyncExternalStore(store.subscribe, get, get)
}

export function useApprovalRequest(id: string | undefined): ApprovalRequest | undefined {
  const requests = useApprovals()
  return id ? requests.find((request) => request.id === id) : undefined
}

/** 申請不在清單裡時的狀態：loading 補讀中、error 讀不到（可重試）、notFound 不存在或看不到 */
export type MissingRequest = 'loading' | 'error' | 'notFound'

/**
 * 單筆申請與它不在清單裡時的狀態。後端模式下，網址直接開啟、不在清單裡的申請會以 GET /api/approvals/:id 補讀；
 * 示範模式不在清單裡就是找不到。
 */
export function useApprovalRequestState(id: string | undefined): {
  request: ApprovalRequest | undefined
  missing: MissingRequest
  retry: () => void
} {
  const store = getApprovalStore()
  const request = useApprovalRequest(id)
  const status = useApprovalsStatus()
  const getSingle = useCallback(() => (isApiApprovalStore(store) && id ? store.requestStatus(id) : undefined), [store, id])
  const single = useSyncExternalStore(store.subscribe, getSingle, getSingle)
  const api = isApiApprovalStore(store)

  useEffect(() => {
    if (api && id && !request && status === 'ready' && single === undefined) void store.loadRequest(id)
  }, [api, store, id, request, status, single])

  const retry = useCallback(() => {
    if (isApiApprovalStore(store) && id) void store.loadRequest(id)
  }, [store, id])

  let missing: MissingRequest = 'notFound'
  if (api) missing = status !== 'ready' || single === undefined || single === 'loading' || single === 'found' ? 'loading' : single
  return { request, missing, retry }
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
    // 送出途中失敗但草稿已存好時，記下存好的版本，重試時用它
    const shown = result.ok ? result.request : (result.savedDraft ?? result.latest)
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
  // 用哪一種模式在整個執行期間固定不變，每次 render 呼叫的 hook 都相同。
  // 後端模式不讀三份清單（側欄在每一頁都會顯示），只讀 pending-count
  const useCount = isApiEnabled() ? useBackendPendingCount : usePendingApprovalCount
  return { [APPROVALS_PATH]: useCount(currentUser.id) }
}

/**
 * 後端模式的 pending-count；登入者換人時重新讀取。還沒讀到或讀不到時是 0（不顯示紅點，也不沿用 mock 的數字）。
 * 側欄在每一頁都會執行：換人時也清空簽核清單（不讀取），沒進簽核頁面就換人時，上一位的清單不會留著，
 * 分頁重新顯示時也不會用新登入者的憑證讀進標成上一位的清單
 */
function useBackendPendingCount(userId: number): number {
  const store = getPendingCountStore()
  useEffect(() => {
    store.setViewer(userId)
    peekApiApprovalStore()?.forgetUnless(userId)
  }, [store, userId])
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot) ?? 0
}
