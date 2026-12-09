import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router'
import {
  EMPTY_TABS,
  FILES_TABS_STORAGE_KEY,
  activeKeyOf,
  closeTab,
  parseOpenTabs,
  visitTab,
  type FilesTabsState,
  type OpenTab,
} from './openTabs'

/** sessionStorage 的最小介面，方便測試替換 */
export interface SessionStorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

interface Snapshot {
  state: FilesTabsState
  /** 正在關閉、還沒換頁完成的頁籤 key（只存在記憶體） */
  closingKey: string | null
}

export interface FilesTabsStore {
  getSnapshot(): Snapshot
  subscribe(listener: () => void): () => void
  set(state: FilesTabsState, closingKey: string | null): void
}

/** 已開頁籤 store：讀不到或格式不對時以空狀態覆寫；寫入失敗時只留在記憶體 */
export function createFilesTabsStore(storage: SessionStorageLike | null): FilesTabsStore {
  const listeners = new Set<() => void>()
  let raw: string | null = null
  try {
    raw = storage?.getItem(FILES_TABS_STORAGE_KEY) ?? null
  } catch {
    // 瀏覽器封鎖本機儲存：從空的頁籤開始
  }
  const parsed = parseOpenTabs(raw)
  let snapshot: Snapshot = { state: parsed ?? EMPTY_TABS, closingKey: null }

  function write() {
    try {
      storage?.setItem(FILES_TABS_STORAGE_KEY, JSON.stringify(snapshot.state))
    } catch {
      // sessionStorage 已滿或停用：頁籤仍可在本次瀏覽中使用
    }
  }
  if (raw !== null && parsed === null) write()

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set(state, closingKey) {
      if (state === snapshot.state && closingKey === snapshot.closingKey) return
      const changed = state !== snapshot.state
      snapshot = { state, closingKey }
      if (changed) write()
      for (const listener of listeners) listener()
    },
  }
}

/** 安全取得 sessionStorage；瀏覽器封鎖本機儲存時，連讀取 sessionStorage 都會拋出例外，此時回傳 null 只在記憶體保存頁籤 */
export function getBrowserSessionStorage(): SessionStorageLike | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

let singleton: FilesTabsStore | null = null

export function getFilesTabsStore(): FilesTabsStore {
  if (!singleton) singleton = createFilesTabsStore(getBrowserSessionStorage())
  return singleton
}

/** 測試用：換一份 store */
export function setFilesTabsStore(store: FilesTabsStore) {
  singleton = store
}

export interface FilesTabs {
  /** 首頁頁籤上次的位置（含查詢參數） */
  home: string
  /** 已開的子頁頁籤（含目前網址），依開啟順序 */
  tabs: OpenTab[]
  /** 目前頁籤的 key；在首頁時為 null */
  activeKey: string | null
  /** 關閉頁籤；關閉目前頁籤時回到左邊的頁籤 */
  close(key: string): void
  /** 子頁流程結束（完成或取消）：關閉目前頁籤並前往指定網址 */
  leave(to: string, options?: { replace?: boolean }): void
}

/**
 * 檔案管理的已開頁籤（比照文件簽核）：網址改變時記錄造訪，畫面上的頁籤在 render 時就包含目前網址。
 * 只有 FilesLayout 記錄造訪（track）；其他地方以 track: false 讀取同一份頁籤。
 */
export function useFilesTabs({ track = false }: { track?: boolean } = {}): FilesTabs {
  const store = getFilesTabsStore()
  const { state, closingKey } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const activeKey = activeKeyOf(pathname)
  const visited = visitTab(state, pathname, search, closingKey)

  // 換頁完成（已離開正在關閉的頁籤）後清掉 closingKey
  const stillClosing = closingKey !== null && closingKey === activeKey ? closingKey : null
  useEffect(() => {
    if (track) store.set(visited, stillClosing)
  }, [track, store, visited, stillClosing])

  const close = useCallback(
    (key: string) => {
      const result = closeTab(store.getSnapshot().state, key, activeKey)
      // 換頁晚於這次 set 才生效：記下 closingKey，避免換頁前的重新渲染把頁籤加回來
      store.set(result.state, result.navigateTo ? key : null)
      if (result.navigateTo) navigate(result.navigateTo)
    },
    [store, activeKey, navigate],
  )

  const leave = useCallback(
    (to: string, options?: { replace?: boolean }) => {
      if (activeKey !== null) store.set(closeTab(store.getSnapshot().state, activeKey, null).state, activeKey)
      navigate(to, options)
    },
    [store, activeKey, navigate],
  )

  return { home: visited.home, tabs: visited.tabs, activeKey, close, leave }
}
