import { ACCOUNT_PATH, sectionRoots, type SectionKey } from '../routes'

/** 一個已開的區段頁籤：path 為這個區段最後造訪的路徑 */
export interface OpenTab {
  key: SectionKey
  path: string
}

export interface AccountTabsState {
  tabs: OpenTab[]
}

export const ACCOUNT_TABS_STORAGE_KEY = 'eip.account.openTabs.v1'

export const EMPTY_TABS: AccountTabsState = { tabs: [] }

/** 去掉結尾斜線 */
export function normalizePath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
}

/** 網址所屬的區段；在帳號資訊首頁或模組外時為 null */
export function sectionOf(pathname: string): SectionKey | null {
  const path = normalizePath(pathname)
  for (const key of Object.keys(sectionRoots) as SectionKey[]) {
    const root = sectionRoots[key]
    if (path === root || path.startsWith(`${root}/`)) return key
  }
  return null
}

/**
 * 造訪一個網址：區段已開就更新它最後的路徑，沒開就加在最右邊。
 * closingKey 為正在關閉、還沒換頁完成的頁籤，不可把它加回來。
 */
export function visitTab(state: AccountTabsState, pathname: string, closingKey: SectionKey | null = null): AccountTabsState {
  const path = normalizePath(pathname)
  const key = sectionOf(path)
  if (key === null || key === closingKey) return state
  const index = state.tabs.findIndex((tab) => tab.key === key)
  if (index < 0) return { tabs: [...state.tabs, { key, path }] }
  if (state.tabs[index].path === path) return state
  return { tabs: state.tabs.map((tab, tabIndex) => (tabIndex === index ? { key, path } : tab)) }
}

/**
 * 關閉頁籤。關閉的是目前頁籤時，navigateTo 為左邊頁籤的路徑（沒有則回帳號資訊首頁）；
 * 關閉其他頁籤時 navigateTo 為 null，畫面不變。
 */
export function closeTab(
  state: AccountTabsState,
  key: SectionKey,
  activeKey: SectionKey | null,
): { state: AccountTabsState; navigateTo: string | null } {
  const index = state.tabs.findIndex((tab) => tab.key === key)
  if (index < 0) return { state, navigateTo: null }
  const tabs = state.tabs.filter((_, tabIndex) => tabIndex !== index)
  const navigateTo = key === activeKey ? (index > 0 ? state.tabs[index - 1].path : ACCOUNT_PATH) : null
  return { state: { tabs }, navigateTo }
}

/** 入口卡片的目的地：區段已開時回到它記住的路徑，否則前往區段首頁 */
export function sectionTarget(state: AccountTabsState, key: SectionKey): string {
  return state.tabs.find((tab) => tab.key === key)?.path ?? sectionRoots[key]
}

/** 讀取 sessionStorage 的字串；格式不對時回傳 null */
export function parseOpenTabs(raw: string | null): AccountTabsState | null {
  if (raw === null) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null || !Array.isArray((value as AccountTabsState).tabs)) return null
    const tabs: OpenTab[] = []
    for (const tab of (value as AccountTabsState).tabs) {
      if (typeof tab !== 'object' || tab === null || typeof tab.path !== 'string') return null
      const key = sectionOf(tab.path)
      if (key === null || key !== tab.key || tabs.some((existing) => existing.key === key)) return null
      tabs.push({ key, path: normalizePath(tab.path) })
    }
    return { tabs }
  } catch {
    return null
  }
}
