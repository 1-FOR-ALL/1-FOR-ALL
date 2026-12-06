/** 去掉結尾斜線（根路徑 / 保留） */
export function normalizePath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
}

/** 一個已開的子頁面頁籤；key 由 tabKeyOf 產生，path 為該頁籤最後造訪的路徑 */
export interface OpenTab {
  key: string
  path: string
}

/** 以模組（NavItem.path）分開的已開頁籤；模組本身的頁籤不存入 */
export type OpenTabsState = Record<string, OpenTab[]>

export const OPEN_TABS_STORAGE_KEY = 'eip.openTabs.v1'

/** 修改頁與申請詳情共用同一個頁籤：/approvals/requests/:id/edit → /approvals/requests/:id */
export function tabKeyOf(path: string): string {
  const normalized = normalizePath(path)
  const edit = normalized.match(/^(\/approvals\/requests\/[^/]+)\/edit$/)
  return edit ? edit[1] : normalized
}

/**
 * 造訪一個路徑：已開的頁籤更新最後路徑；沒開的加在最右邊。
 * replace 為 true（瀏覽紀錄被取代，例如新申請存草稿後換到修改網址）時，
 * 新頁籤取代 replacedKey 那個頁籤的位置，而不是另外新增。
 * closingKey 為正在關閉的頁籤：關閉後到換頁完成前，仍停在這個路徑，不可把它加回來。
 */
export function visitTab(
  state: OpenTabsState,
  modulePath: string,
  path: string,
  options: { replace?: boolean; replacedKey?: string | null; closingKey?: string | null } = {},
): OpenTabsState {
  const normalized = normalizePath(path)
  if (normalized === modulePath) return state

  const key = tabKeyOf(normalized)
  if (key === options.closingKey) return state
  const tabs = state[modulePath] ?? []
  const tab = { key, path: normalized }
  const existing = tabs.findIndex((item) => item.key === key)
  const replacedIndex =
    options.replace && options.replacedKey && options.replacedKey !== key
      ? tabs.findIndex((item) => item.key === options.replacedKey)
      : -1

  let next: OpenTab[]
  if (existing >= 0) {
    if (tabs[existing].path === normalized && replacedIndex < 0) return state
    next = tabs.map((item, index) => (index === existing ? tab : item))
    if (replacedIndex >= 0) next = next.filter((_, index) => index !== replacedIndex)
  } else if (replacedIndex >= 0) {
    next = tabs.map((item, index) => (index === replacedIndex ? tab : item))
  } else {
    next = [...tabs, tab]
  }
  return { ...state, [modulePath]: next }
}

/**
 * 關閉頁籤。關閉的是目前頁籤時，navigateTo 為左邊頁籤的路徑（沒有則回模組首頁）；
 * 關閉其他頁籤時 navigateTo 為 null，畫面不變。
 */
export function closeTab(
  state: OpenTabsState,
  modulePath: string,
  key: string,
  activeKey: string | null,
): { state: OpenTabsState; navigateTo: string | null } {
  const tabs = state[modulePath] ?? []
  const index = tabs.findIndex((item) => item.key === key)
  if (index < 0) return { state, navigateTo: null }

  const next = tabs.filter((_, itemIndex) => itemIndex !== index)
  const navigateTo = key === activeKey ? (index > 0 ? tabs[index - 1].path : modulePath) : null
  return { state: { ...state, [modulePath]: next }, navigateTo }
}

function isOpenTab(value: unknown): value is OpenTab {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as OpenTab).key === 'string' &&
    typeof (value as OpenTab).path === 'string'
  )
}

/** 讀取儲存的頁籤；沒有資料或格式不對時回傳 null（呼叫端以空狀態覆寫） */
export function parseOpenTabs(raw: string | null): OpenTabsState | null {
  if (raw === null) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
    const entries = Object.entries(value as Record<string, unknown>)
    if (!entries.every(([, tabs]) => Array.isArray(tabs) && tabs.every(isOpenTab))) return null
    return value as OpenTabsState
  } catch {
    return null
  }
}
