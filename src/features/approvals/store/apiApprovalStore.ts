import type { ConvertedRequest } from '../api/approvalDto'
import * as approvalsApi from '../api/approvalsApi'
import { failureOf, NOT_FOUND_MESSAGE, type Box } from '../api/approvalsApi'
import type { ApprovalRequest, WorkflowAction } from '../domain/types'
import { applyAction } from '../domain/workflow'
import type { ApprovalStore, DispatchResult } from './approvalStore'
import { forgetNames, rememberNames } from './personNames'

/**
 * 後端模式（設定了 VITE_API_BASE_URL）的簽核資料：
 * - 以 GET /api/approvals?box=mine|pending|reviewed 讀取登入者的三份清單，依 id 合併成一份；
 *   首頁、我的申請、待簽核頁沿用 domain/selectors 從這份清單篩出各自的資料。
 * - 不讀寫 localStorage、IndexedDB，也不載入示範資料。
 * - 換人登入（setViewer）時先清空，再讀新登入者的清單；上一位的回應晚到時丟棄。
 * - 網址直接開啟、不在清單裡的申請，以 GET /api/approvals/:id 補讀（loadRequest）。
 */

/** store 用到的 API 函式；測試時換成假的 */
export type ApprovalsApi = Pick<typeof approvalsApi, 'fetchBox' | 'fetchRequest' | 'reviewRequest' | 'withdrawRequest'>

export interface ApiStoreOptions {
  /** 核准、退回、駁回、撤回成功後呼叫（重新讀取側欄紅點） */
  onReviewed?: () => void
}

/** idle：還沒有登入者；loading：第一次讀取中；ready：讀到了；error：第一次讀取失敗（之後重新讀取失敗時保留已顯示的資料） */
export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

/** 單筆補讀的結果 */
export type RequestLoad = 'found' | 'notFound' | 'error'

export interface ApiApprovalStore extends ApprovalStore {
  /** 目前登入者；null 代表登出。換人時清空清單並重新讀取 */
  setViewer(userId: number | null): void
  getStatus(): LoadStatus
  /** 讀取不在清單裡的申請；已在清單裡時直接回傳 found */
  loadRequest(id: string): Promise<RequestLoad>
  /** 單筆補讀的狀態；沒有補讀過時為 undefined */
  requestStatus(id: string): RequestLoad | 'loading' | undefined
}

const boxes: readonly Box[] = ['mine', 'pending', 'reviewed']
const EMPTY: readonly ApprovalRequest[] = []

export function createApiApprovalStore(api: ApprovalsApi = approvalsApi, options: ApiStoreOptions = {}): ApiApprovalStore {
  const listeners = new Set<() => void>()
  let viewer: number | null = null
  let requests: readonly ApprovalRequest[] = EMPTY
  let status: LoadStatus = 'idle'
  const singles = new Map<string, RequestLoad | 'loading'>()
  /** 每次換人加 1；讀取完成時登入者已換人就丟棄結果 */
  let generation = 0

  function notify() {
    for (const listener of listeners) listener()
  }

  function remember(converted: readonly ConvertedRequest[]) {
    for (const item of converted) rememberNames(item.names)
  }

  /** 把讀到的申請放進清單：同一筆以 revision 較新的為準 */
  function upsert(list: readonly ApprovalRequest[], incoming: readonly ApprovalRequest[]): ApprovalRequest[] {
    const byId = new Map(list.map((item) => [item.id, item]))
    for (const item of incoming) {
      const current = byId.get(item.id)
      if (!current || (item.revision ?? 0) >= (current.revision ?? 0)) byId.set(item.id, item)
    }
    return [...byId.values()]
  }

  async function load(): Promise<void> {
    if (viewer === null) return
    const started = generation
    try {
      const results = await Promise.all(boxes.map((box) => api.fetchBox(box)))
      if (started !== generation) return
      const converted = results.flat()
      remember(converted)
      // 清單以這次讀到的為準；先前單筆補讀、不在任何 box 裡的申請（例如未來關卡才輪到的）保留
      const listed = upsert(
        EMPTY,
        converted.map((item) => item.request),
      )
      const listedIds = new Set(listed.map((item) => item.id))
      const extras = requests.filter((item) => !listedIds.has(item.id) && singles.get(item.id) === 'found')
      requests = [...listed, ...extras]
      status = 'ready'
      notify()
    } catch {
      if (started !== generation) return
      // 第一次就讀不到：顯示錯誤與重新載入；之後重新讀取失敗時保留已顯示的資料
      if (status !== 'ready') {
        status = 'error'
        notify()
      }
    }
  }

  /** 送出一個簽核或撤回動作；草稿、送出由 saveDraft／submit 流程處理 */
  async function send(current: ApprovalRequest, action: WorkflowAction, revision: number): Promise<ConvertedRequest> {
    switch (action.type) {
      case 'approve':
        return api.reviewRequest(current.id, revision, { action: 'approve', comment: action.comment.trim(), notifyApplicant: false })
      case 'return':
      case 'reject':
        return api.reviewRequest(current.id, revision, {
          action: action.type,
          comment: action.comment.trim(),
          notifyApplicant: action.notifyApplicant,
        })
      case 'withdraw':
        return api.withdrawRequest(current.id, revision)
      default:
        throw new Error(`尚未支援的動作：${action.type}`)
    }
  }

  /** 補讀單筆最新內容並放進清單；讀不到時回傳 undefined */
  async function refresh(id: string): Promise<ApprovalRequest | undefined> {
    const started = generation
    try {
      const converted = await api.fetchRequest(id)
      if (started !== generation) return undefined
      remember([converted])
      requests = upsert(requests, [converted.request])
      notify()
      return converted.request
    } catch {
      return undefined
    }
  }

  return {
    getSnapshot: () => requests,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    ready: Promise.resolve(),
    getStatus: () => status,

    setViewer(userId) {
      if (userId === viewer) return
      generation++
      viewer = userId
      requests = EMPTY
      singles.clear()
      forgetNames()
      status = userId === null ? 'idle' : 'loading'
      notify()
      void load()
    },

    reload: load,

    async loadRequest(id) {
      if (requests.some((item) => item.id === id)) return 'found'
      if (viewer === null) return 'error'
      const started = generation
      singles.set(id, 'loading')
      notify()
      let result: RequestLoad
      try {
        const converted = await api.fetchRequest(id)
        if (started !== generation) return 'error'
        remember([converted])
        requests = upsert(requests, [converted.request])
        result = 'found'
      } catch (error) {
        if (started !== generation) return 'error'
        result = failureOf(error).kind === 'notFound' ? 'notFound' : 'error'
      }
      singles.set(id, result)
      notify()
      return result
    },

    requestStatus: (id) => singles.get(id),

    async dispatch(requestId, action, actorId, expectedVersion): Promise<DispatchResult> {
      const current = requestId === null ? null : requests.find((item) => item.id === requestId)
      if (current === undefined) return { ok: false, error: { message: NOT_FOUND_MESSAGE } }
      // 先用前端的規則檢查（必填意見、欄位上限、是不是輪到自己），訊息和示範模式一致，也不白送請求
      const checked = applyAction(current, action, actorId, { now: new Date(), existingNumbers: [], makeId: () => '' })
      if (!checked.ok) return checked
      // 畫面看到的版本（requestVersion）就是後端的 revision
      const revision = expectedVersion !== undefined ? Number(expectedVersion) : (current?.revision ?? 0)
      const started = generation
      try {
        const converted = await send(current!, action, revision)
        if (started !== generation) return { ok: false, error: { message: '' } }
        remember([converted])
        requests = upsert(requests, [converted.request])
        notify()
        options.onReviewed?.()
        return { ok: true, request: converted.request, persisted: true }
      } catch (error) {
        const failure = failureOf(error)
        if (started !== generation) return { ok: false, error: failure.error }
        // 版本不同或狀態已改變：補讀最新的申請，頁面記下新版本，使用者確認後再操作一次
        if ((failure.kind === 'stale' || failure.kind === 'changed') && requestId !== null) {
          const latest = await refresh(requestId)
          if (latest) return { ok: false, error: failure.error, latest }
        }
        return { ok: false, error: failure.error }
      }
    },
  }
}

/** 分頁從背景切回來（重新顯示）時重新讀取；回傳取消監聽的函式 */
export function reloadWhenVisible(
  store: Pick<ApprovalStore, 'reload'>,
  target: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>,
): () => void {
  const onChange = () => {
    if (target.visibilityState === 'visible') void store.reload()
  }
  target.addEventListener('visibilitychange', onChange)
  return () => target.removeEventListener('visibilitychange', onChange)
}
