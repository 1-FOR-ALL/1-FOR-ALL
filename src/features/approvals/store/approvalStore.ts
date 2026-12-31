import type { ApprovalRequest, WorkflowAction, WorkflowError } from '../domain/types'
import { applyAction } from '../domain/workflow'
import { isApiEnabled } from '../../../lib/api/client'
import { buildDemoRequests } from '../mocks/demoRequests'
import { getApiApprovalStore } from './apiApprovalStore'
import { validateRequests } from './validateRequests'

/**
 * 簽核資料的儲存方式：
 * - IndexedDB（資料庫 eip-approvals）是真實資料。每次簽核都在同一筆 readwrite 交易裡「讀最新清單 → 套用動作 → 寫回」，
 *   瀏覽器會讓不同分頁的交易排隊執行，兩個分頁各核准一筆申請也不會互相覆蓋。
 * - localStorage 的 eip.approvals.v1 是副本：IndexedDB 只能非同步讀取，開頁時先用副本顯示畫面，讀到 IndexedDB 後再換成正確資料。
 * - 每次寫入成功後，透過 BroadcastChannel（eip-approvals）通知其他分頁重新讀取；副本更新觸發的 storage 事件是備援。
 *   localStorage 額度用完、副本寫不進去時，BroadcastChannel 仍會送出通知，已開啟的分頁（例如簽核人的待簽核列表）照樣更新。
 * - 瀏覽器沒有 IndexedDB（或封鎖本機儲存）時，只用 localStorage：在跨分頁鎖（navigator.locks）內讀取最新副本、套用動作、寫回；
 *   兩者都不能用時，資料只留在記憶體。
 * - 頁面送出時帶上畫面看到的申請版本（requestVersion）；存檔時申請已被其他分頁改過，就不套用，請使用者確認最新內容後再操作。
 */
export const STORAGE_KEY = 'eip.approvals.v1'

export const SAVE_FAILED_MESSAGE = '儲存失敗，請稍後再試'

/** localStorage 的最小介面，方便測試替換 */
export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/**
 * 有可用的儲存空間卻寫入失敗時回傳這個錯誤；這次的動作不會套用，畫面停在原狀態，使用者可以直接重試。
 * 只有瀏覽器完全不能儲存（封鎖本機儲存）時，變更才只留在記憶體，並以 persisted=false 提示。
 */
export const NOT_SAVED_MESSAGE = '儲存失敗，這次的操作沒有送出，請稍後再試'

/** 畫面看到的申請已被其他分頁更新時回傳這個錯誤；這次的動作不套用，使用者確認最新內容後再操作一次 */
export const STALE_MESSAGE = '這筆申請已在其他分頁更新，這次的操作沒有送出，請確認最新內容後再操作'

export type DispatchResult =
  | { ok: true; request: ApprovalRequest; /** false 代表瀏覽器不能儲存，變更只留在記憶體 */ persisted: boolean }
  | {
      ok: false
      error: WorkflowError
      /** 申請已被其他分頁更新時附上最新的申請，頁面用它記下新的版本 */
      latest?: ApprovalRequest
      /** 後端模式送出途中失敗、但草稿已存好時附上存好的申請：表單接著編輯它，重試時不會再建立第二份草稿 */
      savedDraft?: ApprovalRequest
      /** 沒有上傳成功的附件（表單上的附件 id），重試時再上傳 */
      failedAttachments?: string[]
      /** 表單仍保留、但已在其他地方刪掉的後端附件 id：這次沒有異動附件，也沒有送出，表單移除它們後請使用者確認 */
      removedElsewhereIds?: string[]
    }

/**
 * 申請的版本：每個動作都會更新 updatedAt，核准、退回等也會新增歷程；後端資料改用 revision。
 * 頁面記下使用者看到的版本，送出時交給 dispatch 比對。
 */
export function requestVersion(request: ApprovalRequest): string {
  // 後端資料的版本就是 revision（每次異動加 1），送出時原樣帶回
  if (request.revision !== undefined) return String(request.revision)
  return `${request.updatedAt}|${request.history.length}|${request.status}|${request.currentStageIndex}`
}

/** 跨分頁的互斥鎖：同一時間只有一個分頁執行 task */
export type TabLock = <T>(task: () => Promise<T>) => Promise<T>

const noLock: TabLock = (task) => task()

/** 一次寫入的計畫：next 為 null 代表不寫入（例如找不到申請、動作不允許） */
export interface Change<T> {
  next: ApprovalRequest[] | null
  result: T
}

/** 簽核清單的持久層；正式環境為 IndexedDB，測試時換成記憶體版本 */
export interface RequestsBackend {
  /**
   * 在同一筆交易裡讀取最新清單（沒有資料或格式不對時為 null）、交給 change、寫回 next。
   * 回傳交易完成後的清單；寫入失敗時 reject。
   */
  update<T>(change: (current: ApprovalRequest[] | null) => Change<T>): Promise<{ requests: ApprovalRequest[] | null; result: T }>
}

export interface ApprovalStore {
  getSnapshot(): readonly ApprovalRequest[]
  subscribe(listener: () => void): () => void
  /** IndexedDB 讀取完成（第一次開啟時把現有資料搬進去）；沒有 IndexedDB 時立即完成 */
  ready: Promise<void>
  /**
   * requestId 為 null 代表建立新申請。
   * expectedVersion：畫面看到的申請版本（requestVersion）；存檔時版本不同就不套用，回傳 STALE_MESSAGE。
   */
  dispatch(requestId: string | null, action: WorkflowAction, actorId: number, expectedVersion?: string): Promise<DispatchResult>
  /** 重新讀取最新資料（其他分頁修改時使用） */
  reload(): Promise<void>
}

function parse(raw: string | null): ApprovalRequest[] | null {
  if (raw === null) return null
  try {
    return validateRequests(JSON.parse(raw))
  } catch {
    return null
  }
}

/** 檢查 IndexedDB 讀回的值；格式不對時回傳 null */
function validStored(value: unknown): ApprovalRequest[] | null {
  const stored = value as { version?: unknown; requests?: unknown } | null | undefined
  if (stored?.version !== 1) return null
  return validateRequests(stored.requests)
}

function makeId(): string {
  return crypto.randomUUID()
}

const DB_NAME = 'eip-approvals'
const DB_STORE = 'state'
const DB_KEY = 'requests'

/** IndexedDB 資料庫 eip-approvals 的 object store state，鍵 requests 存 { version: 1, requests } */
export function createIndexedDbRequestsBackend(factory: IDBFactory): RequestsBackend {
  let db: Promise<IDBDatabase> | null = null
  function open(): Promise<IDBDatabase> {
    if (!db) {
      db = new Promise((resolve, reject) => {
        const req = factory.open(DB_NAME, 1)
        req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => {
          db = null
          reject(req.error)
        }
      })
    }
    return db
  }
  return {
    async update<T>(change: (current: ApprovalRequest[] | null) => Change<T>) {
      const database = await open()
      return new Promise<{ requests: ApprovalRequest[] | null; result: T }>((resolve, reject) => {
        const transaction = database.transaction(DB_STORE, 'readwrite')
        const store = transaction.objectStore(DB_STORE)
        let outcome: { requests: ApprovalRequest[] | null; result: T } | null = null
        const req = store.get(DB_KEY)
        req.onsuccess = () => {
          const current = validStored(req.result)
          try {
            const { next, result } = change(current)
            if (next !== null) store.put({ version: 1, requests: next }, DB_KEY)
            outcome = { requests: next ?? current, result }
          } catch (error) {
            transaction.abort()
            reject(error)
          }
        }
        // 等整筆交易完成才算寫入成功（空間不足時，請求成功後交易仍可能中止）
        transaction.oncomplete = () => resolve(outcome!)
        transaction.onabort = () => reject(transaction.error ?? new Error('寫入失敗'))
      })
    },
  }
}

/**
 * 記憶體版本的持久層（測試用）：update 依呼叫順序排隊執行，和 IndexedDB 的交易一樣不會交錯。
 * failWrites 為 true 時寫入失敗。
 */
export function createMemoryRequestsBackend(initial: ApprovalRequest[] | null = null): RequestsBackend & { failWrites: boolean } {
  let data = initial ? JSON.stringify(initial) : null
  let queue: Promise<unknown> = Promise.resolve()
  const backend = {
    failWrites: false,
    update<T>(change: (current: ApprovalRequest[] | null) => Change<T>) {
      const run = queue.then(() => {
        const current = data === null ? null : (JSON.parse(data) as ApprovalRequest[])
        const { next, result } = change(current)
        if (next !== null) {
          if (backend.failWrites) throw new Error('儲存空間不足')
          data = JSON.stringify(next)
        }
        return { requests: next ?? current, result }
      })
      queue = run.catch(() => undefined)
      return run
    },
  }
  return backend
}

type Applied = { ok: true; request: ApprovalRequest; next: ApprovalRequest[] } | Extract<DispatchResult, { ok: false }>

/** 把動作套用到 list；不改動 list 本身。expectedVersion 和最新的申請不同時不套用 */
function apply(
  list: readonly ApprovalRequest[],
  requestId: string | null,
  action: WorkflowAction,
  actorId: number,
  expectedVersion: string | undefined,
): Applied {
  const current = requestId === null ? null : list.find((request) => request.id === requestId)
  if (current === undefined) return { ok: false, error: { message: '找不到此申請' } }
  if (current && expectedVersion !== undefined && requestVersion(current) !== expectedVersion) {
    return { ok: false, error: { message: STALE_MESSAGE }, latest: current }
  }
  const result = applyAction(current, action, actorId, {
    now: new Date(),
    existingNumbers: list.map((request) => request.number),
    makeId,
  })
  if (!result.ok) return result
  const next = current ? list.map((request) => (request.id === current.id ? result.request : request)) : [result.request, ...list]
  return { ok: true, request: result.request, next }
}

/**
 * 建立簽核資料 store。開頁時先用 localStorage 副本（沒有或損毀時用 seed()），backend 讀取完成後換成 IndexedDB 的資料；
 * IndexedDB 還沒有資料時，把目前的資料寫進去（舊版只存在 localStorage 的資料會在這時搬過去）。
 * backend 為 null（瀏覽器沒有 IndexedDB）時只用 localStorage。
 * onSaved：每次寫入成功後呼叫，用來通知其他分頁（見 getApprovalStore）。
 * lock：只用 localStorage 時，讀取、套用、寫回都在這個跨分頁鎖內執行（見 getBrowserTabLock）。
 * 之後換成後端 API 時，只要替換這個模組，頁面透過 hooks 取得資料的方式不變。
 */
export function createApprovalStore(
  storage: StorageLike | null,
  seed: () => ApprovalRequest[],
  backend: RequestsBackend | null,
  onSaved: () => void = () => {},
  lock: TabLock = noLock,
): ApprovalStore {
  const listeners = new Set<() => void>()
  let requests: readonly ApprovalRequest[] = []

  function writeMirror(next: readonly ApprovalRequest[]): boolean {
    if (!storage) return false
    try {
      // 內容沒變時不寫，避免觸發其他分頁的 storage 事件
      const raw = JSON.stringify(next)
      if (storage.getItem(STORAGE_KEY) !== raw) storage.setItem(STORAGE_KEY, raw)
      return true
    } catch {
      return false
    }
  }

  function readMirror(): string | null {
    if (!storage) return null
    try {
      return storage.getItem(STORAGE_KEY)
    } catch {
      return null
    }
  }

  function notify() {
    for (const listener of listeners) listener()
  }

  /** 換成最新清單；內容有變才通知畫面 */
  function replace(next: readonly ApprovalRequest[]) {
    if (JSON.stringify(next) === JSON.stringify(requests)) return
    requests = next
    notify()
  }

  function loadMirror() {
    const stored = parse(readMirror())
    if (stored) {
      requests = stored
    } else {
      requests = seed()
      writeMirror(requests)
    }
  }

  /** IndexedDB 能否使用；開頁時第一次讀取就失敗（例如瀏覽器封鎖 IndexedDB）時改用 localStorage／記憶體 */
  let backendUsable = backend !== null

  /** 讀取 IndexedDB；還沒有資料時寫入目前的資料 */
  async function sync(initial = false): Promise<void> {
    if (!backend || !backendUsable) return
    try {
      const { requests: latest } = await backend.update((current) => ({ next: current ? null : [...requests], result: undefined }))
      if (latest) {
        replace(latest)
        writeMirror(latest)
      }
    } catch {
      // 開頁時就讀不到：IndexedDB 無法使用，之後改用 localStorage／記憶體。重新讀取時偶發失敗則繼續用目前的資料
      if (initial) backendUsable = false
    }
  }

  const notSaved: DispatchResult = { ok: false, error: { message: NOT_SAVED_MESSAGE } }

  loadMirror()
  const ready = sync(true)

  return {
    getSnapshot: () => requests,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    ready,
    async dispatch(requestId, action, actorId, expectedVersion): Promise<DispatchResult> {
      // 等開頁的讀取完成，才知道 IndexedDB 能不能用
      await ready
      if (backend && backendUsable) {
        try {
          // 在同一筆交易裡讀取最新清單、套用動作、寫回：其他分頁剛存好的變更不會被這個分頁的舊清單蓋掉
          const { requests: latest, result } = await backend.update<Applied>((current) => {
            const applied = apply(current ?? requests, requestId, action, actorId, expectedVersion)
            return applied.ok ? { next: applied.next, result: applied } : { next: current ? null : [...requests], result: applied }
          })
          if (latest) {
            replace(latest)
            writeMirror(latest)
          }
          if (!result.ok) return result
          onSaved()
          return { ok: true, request: result.request, persisted: true }
        } catch {
          // IndexedDB 寫入失敗：不套用到記憶體，畫面維持原關卡，讓使用者恢復儲存後在同一頁重試
          return notSaved
        }
      }
      // 沒有任何儲存空間（封鎖本機儲存）時，變更只留在記憶體
      if (!storage) {
        const applied = apply(requests, requestId, action, actorId, expectedVersion)
        if (!applied.ok) return applied
        replace(applied.next)
        return { ok: true, request: applied.request, persisted: false }
      }
      // 只有 localStorage：在跨分頁鎖內讀取最新副本、套用、寫回，其他分頁剛存好的變更不會被這個分頁的舊清單蓋掉
      const outcome = await lock(async () => {
        const latest = parse(readMirror()) ?? requests
        const applied = apply(latest, requestId, action, actorId, expectedVersion)
        if (!applied.ok) return { applied, latest }
        // 寫入失敗同樣不套用
        if (!writeMirror(applied.next)) return { applied: null, latest }
        return { applied, latest: applied.next }
      }).catch(() => ({ applied: null, latest: null }))
      if (outcome.latest) replace(outcome.latest)
      if (!outcome.applied) return notSaved
      if (!outcome.applied.ok) return outcome.applied
      onSaved()
      return { ok: true, request: outcome.applied.request, persisted: true }
    },
    async reload() {
      if (backend && backendUsable) return sync()
      const before = requests
      loadMirror()
      if (requests !== before) notify()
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

/** 瀏覽器的 IndexedDB；沒有或被封鎖時回傳 null */
export function getBrowserRequestsBackend(): RequestsBackend | null {
  try {
    return typeof indexedDB === 'undefined' ? null : createIndexedDbRequestsBackend(indexedDB)
  } catch {
    return null
  }
}

/**
 * 瀏覽器的跨分頁鎖（navigator.locks）。
 * 不支援時直接執行：讀取、套用、寫回 localStorage 都是同步的，同一分頁內不會和其他動作交錯。
 */
export function getBrowserTabLock(): TabLock {
  try {
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
    if (!locks) return noLock
    return (task) => locks.request('eip-approvals', task)
  } catch {
    return noLock
  }
}

/** 跨分頁通知的頻道名稱 */
export const CHANNEL_NAME = 'eip-approvals'

/** BroadcastChannel 的最小介面，方便測試替換 */
export type TabChannel = Pick<BroadcastChannel, 'postMessage' | 'addEventListener' | 'removeEventListener'>

/** 安全建立 BroadcastChannel；瀏覽器不支援時回傳 null（仍有 storage 事件備援） */
export function getBrowserChannel(): TabChannel | null {
  try {
    return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME)
  } catch {
    return null
  }
}

/**
 * 其他瀏覽器分頁寫入後重新讀取：
 * - BroadcastChannel 的訊息（寫入成功就會送出，不受 localStorage 額度影響）
 * - 副本更新觸發的 storage 事件（備援；只發給其他分頁）
 * 回傳取消監聽的函式。
 */
export function syncAcrossTabs(
  store: ApprovalStore,
  target: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  channel: TabChannel | null = null,
): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) void store.reload()
  }
  const onMessage = () => void store.reload()
  target.addEventListener('storage', onStorage)
  channel?.addEventListener('message', onMessage)
  return () => {
    target.removeEventListener('storage', onStorage)
    channel?.removeEventListener('message', onMessage)
  }
}

let singleton: ApprovalStore | null = null

/**
 * 全站共用的 store；第一次使用時才讀取資料，並監聽其他分頁的修改。
 * 設定了後端網址（isApiEnabled）時改用後端的 store（見 apiApprovalStore.ts），不讀寫本機的示範資料。
 */
export function getApprovalStore(): ApprovalStore {
  if (isApiEnabled()) return getApiApprovalStore()
  if (!singleton) {
    const channel = typeof window === 'undefined' ? null : getBrowserChannel()
    const store = createApprovalStore(
      getBrowserStorage(),
      buildDemoRequests,
      getBrowserRequestsBackend(),
      () => channel?.postMessage('saved'),
      getBrowserTabLock(),
    )
    if (typeof window !== 'undefined') syncAcrossTabs(store, window, channel)
    singleton = store
  }
  return singleton
}
