import type { ConvertedRequest } from '../api/approvalDto'
import * as approvalsApi from '../api/approvalsApi'
import { failureOf, FAILED_MESSAGE, type Box } from '../api/approvalsApi'
import type { ApprovalRequest } from '../domain/types'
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
export type ApprovalsApi = Pick<typeof approvalsApi, 'fetchBox' | 'fetchRequest'>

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

export function createApiApprovalStore(api: ApprovalsApi = approvalsApi): ApiApprovalStore {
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

    async dispatch(): Promise<DispatchResult> {
      return { ok: false, error: { message: FAILED_MESSAGE } }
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
