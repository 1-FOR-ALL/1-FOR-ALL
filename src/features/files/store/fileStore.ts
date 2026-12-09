import { createDemoItems } from '../domain/demoData'
import type { FileItem } from '../domain/types'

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

/** 讀取儲存值；沒有資料、格式不對或版本不同時回傳 null */
export function parseStored(raw: string | null): FileItem[] | null {
  if (raw === null) return null
  try {
    const value = JSON.parse(raw) as Partial<Stored>
    if (value?.version !== 1 || !Array.isArray(value.items) || !value.items.every(isItem)) return null
    return value.items
  } catch {
    return null
  }
}

export interface FileStore {
  getSnapshot(): readonly FileItem[]
  subscribe(listener: () => void): () => void
  /**
   * 以新的項目清單取代目前資料並寫入 localStorage。
   * 寫入失敗時不套用（畫面維持原狀），回傳 false，呼叫端顯示儲存失敗。
   */
  commit(next: FileItem[]): boolean
  /**
   * 寫入交易：先重新讀取 localStorage 的最新資料（其他分頁可能剛寫入、storage 事件還沒送到），
   * 再把最新清單交給 change 驗證並產生新清單，最後寫入。整個過程是同步的，中間不會插入其他分頁的寫入事件，
   * 所以不會用這個分頁記憶體裡的舊清單覆蓋其他分頁剛存的資料。
   * change 回傳 next 為 null 時不寫入（例如驗證失敗）；寫入失敗時不套用，saved 為 false。
   */
  transact<T>(change: (current: readonly FileItem[]) => { next: FileItem[] | null; result: T }): { saved: boolean; result: T }
  /** 重新從 storage 讀取（測試與跨分頁同步用） */
  reload(): void
}

export function createFileStore(storage: StorageLike | null): FileStore {
  const listeners = new Set<() => void>()
  let items: FileItem[] = []

  function write(next: FileItem[]): boolean {
    if (!storage) return true
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, items: next } satisfies Stored))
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
    const stored = parseStored(read())
    if (stored) {
      items = stored
    } else {
      items = createDemoItems()
      write(items)
    }
  }

  load()

  function notify() {
    for (const listener of listeners) listener()
  }

  /** 讀取最新的儲存值；讀不到或格式不對時沿用記憶體資料（不在交易中改載示範資料）。回傳資料是否有變 */
  function refresh(): boolean {
    const raw = read()
    if (raw === null) return false
    const stored = parseStored(raw)
    if (!stored || JSON.stringify(stored) === JSON.stringify(items)) return false
    items = stored
    return true
  }

  return {
    getSnapshot: () => items,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    commit(next) {
      if (!write(next)) return false
      items = next
      notify()
      return true
    },
    transact(change) {
      const refreshed = refresh()
      const { next, result } = change(items)
      const saved = next === null || write(next)
      if (next !== null && saved) items = next
      if (refreshed || (next !== null && saved)) notify()
      return { saved, result }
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

let singleton: FileStore | null = null

export function getFileStore(): FileStore {
  if (!singleton) {
    singleton = createFileStore(getBrowserStorage())
    if (typeof window !== 'undefined') syncAcrossTabs(singleton, window)
  }
  return singleton
}

/**
 * 其他瀏覽器分頁寫入 localStorage 時（storage 事件只發給其他分頁）重新讀取，
 * 避免這個分頁用舊清單整份覆蓋、把對方剛上傳或修改的資料蓋掉。回傳取消監聽的函式。
 */
export function syncAcrossTabs(store: FileStore, target: Pick<Window, 'addEventListener' | 'removeEventListener'>): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) store.reload()
  }
  target.addEventListener('storage', onStorage)
  return () => target.removeEventListener('storage', onStorage)
}

/** 測試用：換成指定的 store */
export function setFileStore(store: FileStore | null) {
  singleton = store
}
