import { subscribeApiSession } from '../../../auth/apiSession'
import { isApiEnabled } from '../../../lib/api/client'
import { createDemoItems } from '../domain/demoData'
import type { FileItem } from '../domain/types'
import { createApiFileStore, type ApiFileStore } from './apiFileStore'

/**
 * 檔案清單的儲存方式：
 * - IndexedDB（資料庫 eip-files-meta）是唯一的真實資料。每次寫入都在同一筆 readwrite 交易裡「讀最新清單 → 驗證 → 寫回」，
 *   瀏覽器會讓不同分頁的交易排隊執行，兩個分頁同時儲存也不會互相覆蓋。
 * - localStorage 的 eip.files.v1 只是副本：IndexedDB 只能非同步讀取，開頁時先用副本顯示畫面，讀到 IndexedDB 後再換成正確資料。
 * - 每次寫入成功後，透過 BroadcastChannel（eip-files）通知其他分頁重新讀取 IndexedDB；副本更新觸發的 storage 事件是備援。
 *   localStorage 額度用完、副本寫不進去時，BroadcastChannel 仍會送出通知，已開啟的分頁（例如收件人的頁面）照樣更新。
 */
export const STORAGE_KEY = 'eip.files.v1'

interface Stored {
  version: 1
  items: FileItem[]
}

/** localStorage 的最小介面，方便測試替換 */
export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function isItem(value: unknown): value is FileItem {
  if (typeof value !== 'object' || value === null) return false
  const item = value as FileItem
  return (
    typeof item.id === 'string' &&
    (item.kind === 'file' || item.kind === 'folder' || item.kind === 'doc') &&
    typeof item.area === 'object' &&
    item.area !== null &&
    typeof item.name === 'string' &&
    typeof item.ext === 'string'
  )
}

/** 檢查儲存值；格式不對或版本不同時回傳 null */
export function validStored(value: unknown): FileItem[] | null {
  const stored = value as Partial<Stored> | null
  if (stored?.version !== 1 || !Array.isArray(stored.items) || !stored.items.every(isItem)) return null
  return stored.items
}

/** 讀取 localStorage 副本；沒有資料、格式不對或版本不同時回傳 null */
export function parseStored(raw: string | null): FileItem[] | null {
  if (raw === null) return null
  try {
    return validStored(JSON.parse(raw))
  } catch {
    return null
  }
}

/** 一次寫入的計畫：next 為 null 代表不寫入（例如驗證失敗） */
export interface Change<T> {
  next: FileItem[] | null
  result: T
}

/** 檔案清單的持久層；正式環境為 IndexedDB，測試時換成記憶體版本 */
export interface ItemsBackend {
  /**
   * 在同一筆交易裡讀取最新清單（沒有資料或格式不對時為 null）、交給 change、寫回 next。
   * 回傳交易完成後的清單；寫入失敗時 reject。
   */
  update<T>(change: (current: FileItem[] | null) => Change<T>): Promise<{ items: FileItem[] | null; result: T }>
}

const META_DB = 'eip-files-meta'
const META_STORE = 'state'
const ITEMS_KEY = 'items'

/** IndexedDB 資料庫 eip-files-meta 的 object store state，鍵 items 存 { version: 1, items } */
export function createIndexedDbItemsBackend(factory: IDBFactory): ItemsBackend {
  let db: Promise<IDBDatabase> | null = null
  function open(): Promise<IDBDatabase> {
    if (!db) {
      db = new Promise((resolve, reject) => {
        const req = factory.open(META_DB, 1)
        req.onupgradeneeded = () => req.result.createObjectStore(META_STORE)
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
    async update<T>(change: (current: FileItem[] | null) => Change<T>) {
      const database = await open()
      return new Promise<{ items: FileItem[] | null; result: T }>((resolve, reject) => {
        const transaction = database.transaction(META_STORE, 'readwrite')
        const store = transaction.objectStore(META_STORE)
        let outcome: { items: FileItem[] | null; result: T } | null = null
        const req = store.get(ITEMS_KEY)
        req.onsuccess = () => {
          const current = validStored(req.result)
          try {
            const { next, result } = change(current)
            if (next !== null) store.put({ version: 1, items: next } satisfies Stored, ITEMS_KEY)
            outcome = { items: next ?? current, result }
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
 * 記憶體版本的持久層（測試用，以及瀏覽器沒有 IndexedDB 時）：update 依呼叫順序排隊執行，和 IndexedDB 的交易一樣不會交錯。
 * failWrites 為 true 時寫入失敗。
 */
export function createMemoryItemsBackend(initial: FileItem[] | null = null): ItemsBackend & { failWrites: boolean } {
  let data = initial ? JSON.stringify(initial) : null
  let queue: Promise<unknown> = Promise.resolve()
  const backend = {
    failWrites: false,
    update<T>(change: (current: FileItem[] | null) => Change<T>) {
      const run = queue.then(() => {
        const current = data === null ? null : (JSON.parse(data) as FileItem[])
        const { next, result } = change(current)
        if (next !== null) {
          if (backend.failWrites) throw new Error('儲存空間不足')
          data = JSON.stringify(next)
        }
        return { items: next ?? current, result }
      })
      queue = run.catch(() => undefined)
      return run
    },
  }
  return backend
}

export interface FileStore {
  /** 目前的清單（畫面同步讀取用） */
  getSnapshot(): readonly FileItem[]
  subscribe(listener: () => void): () => void
  /** 第一次從持久層載入完成 */
  ready: Promise<void>
  /**
   * 寫入交易：在持久層的同一筆交易裡把最新清單交給 change 驗證並產生新清單，再寫回。
   * 其他分頁的交易會排隊，不會讀到同一份舊清單再互相覆蓋。
   * change 回傳 next 為 null 時不寫入；寫入失敗時不套用，saved 為 false。
   */
  transact<T>(change: (current: readonly FileItem[]) => Change<T>): Promise<{ saved: true; result: T } | { saved: false }>
  /** 測試與示範用：直接以新清單取代目前資料（畫面立即更新），回傳是否寫入成功 */
  commit(next: FileItem[]): Promise<boolean>
  /** 重新從持久層讀取（其他分頁寫入後） */
  reload(): Promise<void>
}

/**
 * onSaved：每次寫入 IndexedDB 成功後呼叫，用來通知其他分頁（見 getFileStore）。
 */
export function createFileStore(storage: StorageLike | null, backend: ItemsBackend, onSaved: () => void = () => {}): FileStore {
  const listeners = new Set<() => void>()

  function readMirror(): string | null {
    if (!storage) return null
    try {
      return storage.getItem(STORAGE_KEY)
    } catch {
      return null
    }
  }

  function writeMirror(next: readonly FileItem[]) {
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify({ version: 1, items: next }))
    } catch {
      // 副本寫不進去不影響資料（真實資料在 IndexedDB），只是下次開頁會先顯示舊副本
    }
  }

  // 開頁先用副本（舊版存在 localStorage 的資料也在這裡）；沒有副本時用示範資料
  let items: readonly FileItem[] = parseStored(readMirror()) ?? createDemoItems()

  function notify() {
    for (const listener of listeners) listener()
  }

  function apply(next: FileItem[] | null) {
    if (next === null || next === items) return
    const changed = JSON.stringify(next) !== JSON.stringify(items)
    items = next
    if (changed) notify()
  }

  /** 持久層沒有資料（第一次使用、格式不對）時，以目前清單（副本或示範資料）寫入，舊版 localStorage 的資料因此搬進 IndexedDB */
  const seed = (current: FileItem[] | null): FileItem[] => current ?? [...items]

  const ready = backend
    .update((current) => ({ next: current === null ? seed(current) : null, result: undefined }))
    .then(({ items: loaded }) => {
      apply(loaded)
      writeMirror(items)
    })
    .catch(() => {
      // 持久層無法使用：維持目前清單，之後的寫入會回報儲存失敗
    })

  return {
    getSnapshot: () => items,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    ready,
    async transact<T>(change: (current: readonly FileItem[]) => Change<T>) {
      try {
        const { items: latest, result: planned } = await backend.update((current) => {
          const planned = change(seed(current))
          // 持久層原本沒有資料而這次不寫入時，仍把種子資料寫進去，下次才讀得到同一份
          return { next: planned.next ?? (current === null ? seed(current) : null), result: planned }
        })
        apply(latest)
        if (planned.next !== null) {
          writeMirror(items)
          onSaved()
        }
        return { saved: true as const, result: planned.result }
      } catch {
        return { saved: false as const }
      }
    },
    async commit(next) {
      items = next
      notify()
      try {
        await backend.update(() => ({ next, result: undefined }))
        writeMirror(next)
        onSaved()
        return true
      } catch {
        return false
      }
    },
    async reload() {
      try {
        const { items: loaded } = await backend.update(() => ({ next: null, result: undefined }))
        apply(loaded)
      } catch {
        // 讀取失敗：維持目前清單
      }
    },
  }
}

/** 安全取得瀏覽器的 localStorage；瀏覽器封鎖本機儲存時，連讀取 localStorage 都會拋出例外，此時回傳 null */
export function getBrowserStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** 安全取得 IndexedDB；沒有或被封鎖時改用記憶體（只在這個分頁保存） */
export function getBrowserItemsBackend(): ItemsBackend {
  try {
    if (typeof indexedDB !== 'undefined') return createIndexedDbItemsBackend(indexedDB)
  } catch {
    // 封鎖本機儲存時讀取 indexedDB 也可能拋出例外
  }
  return createMemoryItemsBackend()
}

/** 跨分頁通知的頻道名稱 */
export const CHANNEL_NAME = 'eip-files'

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

let singleton: FileStore | null = null

/**
 * 目前的檔案清單：設定了後端網址（isApiEnabled）時是後端模式的 API store（不碰瀏覽器的儲存），否則是本機 store。
 */
export function getFileStore(): FileStore {
  if (!singleton && isApiEnabled()) {
    const store = createApiFileStore()
    singleton = store
    if (typeof document !== 'undefined') {
      // 分頁重新顯示時重讀（其他人可能改了部門或專案的檔案）；
      // 沒有畫面在用清單時不讀，等重新進入檔案管理時依當次的登入者讀取
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && singleton === store) store.onVisible()
      })
    }
    if (typeof window !== 'undefined') {
      // 登出、換人時清空清單：離開檔案頁之後才登出或換人也一樣，不必等檔案頁重新掛載
      subscribeApiSession(() => {
        if (singleton === store) store.syncSession()
      })
    }
  }
  if (!singleton) {
    const channel = typeof window === 'undefined' ? null : getBrowserChannel()
    singleton = createFileStore(getBrowserStorage(), getBrowserItemsBackend(), () => channel?.postMessage('saved'))
    if (typeof window !== 'undefined') syncAcrossTabs(singleton, window, channel)
  }
  return singleton
}

/**
 * 其他瀏覽器分頁寫入後重新讀取 IndexedDB：
 * - BroadcastChannel 的訊息（寫入成功就會送出，不受 localStorage 額度影響）
 * - 副本更新觸發的 storage 事件（備援；只發給其他分頁）
 * 回傳取消監聽的函式。
 */
export function syncAcrossTabs(
  store: FileStore,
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

/** 測試用：換成指定的 store */
export function setFileStore(store: FileStore | null) {
  singleton = store
}

/** 已經建立的 API store；還沒建立或示範模式時回傳 null，不會為了查詢而建立 store */
export function peekApiFileStore(): ApiFileStore | null {
  return singleton && 'setViewer' in singleton ? (singleton as ApiFileStore) : null
}

/** 後端模式的 API store；示範模式回傳 null */
export function getApiFileStore(): ApiFileStore | null {
  const store = getFileStore()
  return 'setViewer' in store ? (store as ApiFileStore) : null
}
