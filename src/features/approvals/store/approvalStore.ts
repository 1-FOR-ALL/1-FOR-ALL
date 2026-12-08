import type { ApprovalRequest, WorkflowAction, WorkflowError } from '../domain/types'
import { applyAction } from '../domain/workflow'
import { buildDemoRequests } from '../mocks/demoRequests'

export const STORAGE_KEY = 'eip.approvals.v1'

export const SAVE_FAILED_MESSAGE = '儲存失敗，請稍後再試'

/** localStorage 的最小介面，方便測試替換 */
export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export type DispatchResult =
  | { ok: true; request: ApprovalRequest; /** false 代表寫入 localStorage 失敗，變更只留在記憶體 */ persisted: boolean }
  | { ok: false; error: WorkflowError }

export interface ApprovalStore {
  getSnapshot(): readonly ApprovalRequest[]
  subscribe(listener: () => void): () => void
  /** requestId 為 null 代表建立新申請 */
  dispatch(requestId: string | null, action: WorkflowAction, actorId: number): DispatchResult
  /** 重新從 storage 讀取（其他分頁修改時使用） */
  reload(): void
}

function parse(raw: string | null): ApprovalRequest[] | null {
  if (raw === null) return null
  try {
    const value: unknown = JSON.parse(raw)
    return Array.isArray(value) ? (value as ApprovalRequest[]) : null
  } catch {
    return null
  }
}

function makeId(): string {
  return crypto.randomUUID()
}

/**
 * 建立簽核資料 store。資料來源是 storage；沒有資料或資料損毀時載入 seed() 並寫回。
 * 之後換成後端 API 時，只要替換這個模組，頁面透過 hooks 取得資料的方式不變。
 */
export function createApprovalStore(storage: StorageLike | null, seed: () => ApprovalRequest[]): ApprovalStore {
  const listeners = new Set<() => void>()
  let requests: readonly ApprovalRequest[] = []

  function write(next: readonly ApprovalRequest[]): boolean {
    if (!storage) return false
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(next))
      return true
    } catch {
      return false
    }
  }

  function read(): string | null {
    if (!storage) return null
    try {
      return storage.getItem(STORAGE_KEY)
    } catch {
      return null
    }
  }

  function load() {
    const stored = parse(read())
    if (stored) {
      requests = stored
    } else {
      requests = seed()
      write(requests)
    }
  }

  function notify() {
    for (const listener of listeners) listener()
  }

  load()

  return {
    getSnapshot: () => requests,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    dispatch(requestId, action, actorId) {
      const current = requestId === null ? null : requests.find((request) => request.id === requestId)
      if (current === undefined) return { ok: false, error: { message: '找不到此申請' } }

      const result = applyAction(current, action, actorId, {
        now: new Date(),
        existingNumbers: requests.map((request) => request.number),
        makeId,
      })
      if (!result.ok) return result

      requests = current ? requests.map((request) => (request.id === current.id ? result.request : request)) : [result.request, ...requests]
      const persisted = write(requests)
      notify()
      return { ok: true, request: result.request, persisted }
    },
    reload() {
      load()
      notify()
    },
  }
}

/** 安全取得瀏覽器的 localStorage；瀏覽器封鎖本機儲存時，連讀取 localStorage 都會拋出例外，此時回傳 null 改用記憶體資料 */
export function getBrowserStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

let singleton: ApprovalStore | null = null

/** 全站共用的 store；第一次使用時才讀取 localStorage，並監聽其他分頁的修改 */
export function getApprovalStore(): ApprovalStore {
  if (!singleton) {
    const store = createApprovalStore(getBrowserStorage(), buildDemoRequests)
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event) => {
        if (event.key === STORAGE_KEY) store.reload()
      })
    }
    singleton = store
  }
  return singleton
}
