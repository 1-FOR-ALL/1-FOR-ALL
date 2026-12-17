import { FILES_PATH, isFilesSubpage } from '../routes'

/** 一個已開的子頁頁籤：key 為路徑（不含查詢參數），path 為最後造訪的路徑（含查詢參數） */
export interface OpenTab {
  key: string
  path: string
}

/** 首頁頁籤最後的位置（含查詢參數）與依開啟順序的子頁頁籤 */
export interface FilesTabsState {
  home: string
  tabs: OpenTab[]
}

export const FILES_TABS_STORAGE_KEY = 'eip.files.openTabs.v1'

export const EMPTY_TABS: FilesTabsState = { home: FILES_PATH, tabs: [] }

/** 去掉結尾斜線 */
export function normalizePath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
}

/** 目前頁籤的 key；在首頁、不在模組內或網址不是存在的子頁時為 null */
export function activeKeyOf(pathname: string): string | null {
  const path = normalizePath(pathname)
  return isFilesSubpage(path) ? path : null
}

/**
 * 造訪一個網址：首頁記下查詢參數；子頁已開則更新最後路徑，沒開就加在最右邊。
 * closingKey 為正在關閉、還沒換頁完成的頁籤，不可把它加回來。
 */
export function visitTab(state: FilesTabsState, pathname: string, search: string, closingKey: string | null = null): FilesTabsState {
  const path = normalizePath(pathname)
  const full = path + search
  if (path === FILES_PATH) return state.home === full ? state : { ...state, home: full }
  const key = activeKeyOf(path)
  if (key === null || key === closingKey) return state
  const index = state.tabs.findIndex((tab) => tab.key === key)
  if (index < 0) return { ...state, tabs: [...state.tabs, { key, path: full }] }
  if (state.tabs[index].path === full) return state
  return { ...state, tabs: state.tabs.map((tab, tabIndex) => (tabIndex === index ? { key, path: full } : tab)) }
}

/**
 * 關閉頁籤。關閉的是目前頁籤時，navigateTo 為左邊頁籤的路徑（沒有則回首頁上次的位置）；
 * 關閉其他頁籤時 navigateTo 為 null，畫面不變。
 */
export function closeTab(
  state: FilesTabsState,
  key: string,
  activeKey: string | null,
): { state: FilesTabsState; navigateTo: string | null } {
  const index = state.tabs.findIndex((tab) => tab.key === key)
  if (index < 0) return { state, navigateTo: null }
  const tabs = state.tabs.filter((_, tabIndex) => tabIndex !== index)
  const navigateTo = key === activeKey ? (index > 0 ? state.tabs[index - 1].path : state.home) : null
  return { state: { ...state, tabs }, navigateTo }
}

const isTab = (value: unknown): value is OpenTab =>
  typeof value === 'object' && value !== null && typeof (value as OpenTab).key === 'string' && typeof (value as OpenTab).path === 'string'

/** 讀取儲存的頁籤；沒有資料或格式不對時回傳 null（呼叫端以空狀態覆寫） */
export function parseOpenTabs(raw: string | null): FilesTabsState | null {
  if (raw === null) return null
  try {
    const value = JSON.parse(raw) as Partial<FilesTabsState>
    if (typeof value !== 'object' || value === null || typeof value.home !== 'string') return null
    if (!Array.isArray(value.tabs) || !value.tabs.every(isTab)) return null
    // 之前存下的不存在子頁（例如舊版開過的錯誤網址）直接略過
    return { home: value.home, tabs: value.tabs.filter((tab) => isFilesSubpage(tab.key)) }
  } catch {
    return null
  }
}
