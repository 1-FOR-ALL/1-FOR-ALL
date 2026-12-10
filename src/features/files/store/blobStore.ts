import type { FileItem } from '../domain/types'

/** 存放檔案內容的後端；正式環境為 IndexedDB，測試時換成記憶體版本 */
export interface BlobBackend {
  put(key: string, blob: Blob): Promise<void>
  get(key: string): Promise<Blob | undefined>
  delete(key: string): Promise<void>
}

export type BlobResult<T> = { ok: true; value: T } | { ok: false; error: string }

const DB_NAME = 'eip-files'
const STORE = 'blobs'

/**
 * 等整筆交易完成才回報結果：IndexedDB 的請求成功（onsuccess）不代表已寫入，
 * 空間不足（QuotaExceededError）常在請求成功之後才讓交易中止，這時要回報失敗。
 */
function completed<T>(transaction: IDBTransaction, req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve(req.result)
    // 請求失敗也會讓交易中止，統一在 onabort 回報
    transaction.onabort = () => reject(transaction.error ?? req.error ?? new Error('寫入失敗'))
  })
}

/** IndexedDB 資料庫 eip-files 的 object store blobs */
export function createIndexedDbBackend(factory: IDBFactory): BlobBackend {
  let db: Promise<IDBDatabase> | null = null
  function open(): Promise<IDBDatabase> {
    if (!db) {
      db = new Promise((resolve, reject) => {
        const req = factory.open(DB_NAME, 1)
        req.onupgradeneeded = () => req.result.createObjectStore(STORE)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => {
          db = null
          reject(req.error)
        }
      })
    }
    return db
  }
  async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const database = await open()
    const transaction = database.transaction(STORE, mode)
    return completed(transaction, action(transaction.objectStore(STORE)))
  }
  return {
    async put(key, blob) {
      await run('readwrite', (store) => store.put(blob, key))
    },
    async get(key) {
      return (await run('readonly', (store) => store.get(key))) as Blob | undefined
    },
    async delete(key) {
      await run('readwrite', (store) => store.delete(key))
    },
  }
}

/** 沒有 IndexedDB（例如伺服器端渲染）時，每個操作都回報失敗 */
const unavailable: BlobBackend = {
  put: () => Promise.reject(new Error('IndexedDB 無法使用')),
  get: () => Promise.reject(new Error('IndexedDB 無法使用')),
  delete: () => Promise.resolve(),
}

let backend: BlobBackend | null = null

function getBackend(): BlobBackend {
  if (!backend) backend = typeof indexedDB === 'undefined' ? unavailable : createIndexedDbBackend(indexedDB)
  return backend
}

/** 測試用：換成指定的後端 */
export function setBlobBackend(next: BlobBackend | null) {
  backend = next
}

let counter = 0
export function newBlobKey(): string {
  counter += 1
  return `blob-${Date.now().toString(36)}-${counter}-${Math.random().toString(36).slice(2, 8)}`
}

/** 寫入檔案內容；失敗時回傳錯誤訊息，不拋錯 */
export async function saveBlob(key: string, blob: Blob): Promise<BlobResult<void>> {
  try {
    await getBackend().put(key, blob)
    return { ok: true, value: undefined }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '寫入失敗' }
  }
}

/** 讀取檔案內容；讀不到或失敗時回傳錯誤訊息 */
export async function loadBlob(key: string): Promise<BlobResult<Blob>> {
  try {
    const blob = await getBackend().get(key)
    return blob ? { ok: true, value: blob } : { ok: false, error: '找不到檔案內容' }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '讀取失敗' }
  }
}

/** 刪除項目後呼叫：remaining 中已沒有任何項目引用 key 時才刪除內容 */
export async function releaseBlob(key: string, remaining: readonly FileItem[]): Promise<void> {
  if (remaining.some((item) => item.blobKey === key)) return
  try {
    await getBackend().delete(key)
  } catch {
    // 刪除失敗只會留下用不到的內容，不影響畫面
  }
}

/** 測試用的記憶體後端；failKeys 中的 key 寫入時失敗 */
export function createMemoryBackend(failKeys: ReadonlySet<string> = new Set()): BlobBackend & { data: Map<string, Blob> } {
  const data = new Map<string, Blob>()
  return {
    data,
    async put(key, blob) {
      if (failKeys.has(key)) throw new Error('儲存空間不足')
      data.set(key, blob)
    },
    async get(key) {
      return data.get(key)
    },
    async delete(key) {
      data.delete(key)
    },
  }
}
