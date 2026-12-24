import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router'
import { navItems } from '../../../config/navItems'
import { getActiveNavPath } from '../../../lib/navigation'
import {
  OPEN_TABS_STORAGE_KEY,
  closeTab,
  normalizePath,
  parseOpenTabs,
  tabKeyOf,
  visitTab,
  type OpenTab,
  type OpenTabsState,
} from './openTabs'

/** sessionStorage 的最小介面，方便測試替換 */
export interface SessionStorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface OpenTabsSnapshot {
  tabs: OpenTabsState
  /** 上一次造訪的頁籤 key（只存在記憶體），瀏覽紀錄被取代時用來決定要被取代的頁籤 */
  lastKey: string | null
  /** 正在關閉、還沒換頁完成的頁籤 key（只存在記憶體） */
  closingKey: string | null
}

export interface OpenTabsStore {
  getSnapshot(): OpenTabsSnapshot
  subscribe(listener: () => void): () => void
  set(tabs: OpenTabsState, lastKey?: string | null, closingKey?: string | null): void
}

/** 已開頁籤 store：讀不到或格式不對時以空狀態覆寫儲存值；寫入失敗時只留在記憶體 */
export function createOpenTabsStore(storage: SessionStorageLike | null): OpenTabsStore {
  const listeners = new Set<() => void>()
  let raw: string | null = null
  try {
    raw = storage?.getItem(OPEN_TABS_STORAGE_KEY) ?? null
  } catch {
    // 瀏覽器封鎖本機儲存：從空的頁籤開始
  }
  let snapshot: OpenTabsSnapshot = { tabs: parseOpenTabs(raw) ?? {}, lastKey: null, closingKey: null }

  function write() {
    try {
      storage?.setItem(OPEN_TABS_STORAGE_KEY, JSON.stringify(snapshot.tabs))
    } catch {
      // sessionStorage 已滿或停用：頁籤仍可在本次瀏覽中使用
    }
  }

  if (raw !== null && parseOpenTabs(raw) === null) write()

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set(tabs, lastKey = snapshot.lastKey, closingKey = snapshot.closingKey) {
      if (tabs === snapshot.tabs && lastKey === snapshot.lastKey && closingKey === snapshot.closingKey) return
      const tabsChanged = tabs !== snapshot.tabs
      snapshot = { tabs, lastKey, closingKey }
      if (tabsChanged) write()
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

let singleton: OpenTabsStore | null = null

export function getOpenTabsStore(): OpenTabsStore {
  if (!singleton) {
    singleton = createOpenTabsStore(getBrowserSessionStorage())
  }
  return singleton
}

/**
 * 沒有頁籤時固定回傳同一個空陣列：每次 render 都給新的 [] 會讓頂部列頁籤（useTopBarTabs）每次都重設，
 * 版面不停重新渲染，換頁一直被打斷（網址變了畫面卻停在原頁）。不可修改這個陣列。
 */
const NO_TABS: OpenTab[] = []

export interface ModuleTabs {
  /** 目前路徑所屬的模組路徑（NavItem.path）；不屬於任何模組時為 null */
  modulePath: string | null
  /** 目前模組已開的子頁面頁籤（含目前路徑），依開啟順序 */
  tabs: OpenTab[]
  /** 目前頁籤的 key；在模組首頁時為 null */
  activeKey: string | null
  /** 關閉頁籤；關閉的是目前頁籤時換到 destination（沒給時換到左邊的頁籤，沒有則回模組首頁） */
  close(key: string, destination?: string): void
}

/**
 * 頂部列的已開頁籤：路徑改變時記錄造訪；瀏覽紀錄被取代（REPLACE）時，新頁籤取代上一個頁籤的位置。
 * 畫面上的頁籤在 render 時就包含目前路徑，不必等 effect 寫回。
 * 只有 ApprovalsLayout 記錄造訪（track）；頁面容器 ApprovalTabsOutlet 以 track: false 讀取同一份頁籤。
 */
export function useOpenTabs({ track = true }: { track?: boolean } = {}): ModuleTabs {
  const store = getOpenTabsStore()
  const { tabs: state, lastKey, closingKey } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const { pathname } = useLocation()
  const navigationType = useNavigationType()
  const navigate = useNavigate()

  const path = normalizePath(pathname)
  const modulePath = getActiveNavPath(navItems, path)
  const activeKey = modulePath === null || path === modulePath ? null : tabKeyOf(path)

  const visited =
    modulePath === null
      ? state
      : visitTab(state, modulePath, path, {
          replace: navigationType === 'REPLACE',
          replacedKey: lastKey,
          closingKey,
        })

  // 換頁完成（已離開正在關閉的頁籤）後清掉 closingKey
  const stillClosing = closingKey !== null && closingKey === activeKey ? closingKey : null
  useEffect(() => {
    if (track) store.set(visited, activeKey, stillClosing)
  }, [track, store, visited, activeKey, stillClosing])

  const close = useCallback(
    (key: string, destination?: string) => {
      if (modulePath === null) return
      const result = closeTab(store.getSnapshot().tabs, modulePath, key, activeKey)
      const navigateTo = result.navigateTo === null ? null : (destination ?? result.navigateTo)
      // 關閉目前頁籤時，換頁是較低優先的更新，會晚於這次 set 才生效；
      // 記下 closingKey，避免換頁前的重新渲染把這個頁籤加回來
      store.set(result.state, undefined, navigateTo ? key : null)
      if (navigateTo) navigate(navigateTo)
    },
    [store, modulePath, activeKey, navigate],
  )

  return { modulePath, tabs: modulePath === null ? NO_TABS : (visited[modulePath] ?? NO_TABS), activeKey, close }
}
