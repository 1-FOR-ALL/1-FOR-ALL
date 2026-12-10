import type { BroadcastFormValues } from './validation'

/**
 * 廣播模組頁籤的純函式。頁籤 id：
 * main（廣播管理，固定）、new（建立廣播）、history（歷史廣播）、edit:<廣播 id>（編輯廣播）。
 */
export type TabId = 'main' | 'new' | 'history' | `edit:${string}`

export interface TabEntry {
  id: TabId
  /** 表單頁籤未送出的內容 */
  draft?: BroadcastFormValues
  /** 編輯頁籤：草稿根據的原始值，用來判斷哪些欄位是使用者改過的 */
  draftBase?: BroadcastFormValues
  /** 表單內容是否與原始值不同（關閉時要確認） */
  dirty: boolean
}

export interface TabsState {
  /** 不含固定的 main；依開啟順序排列 */
  tabs: TabEntry[]
}

export const EMPTY_TABS: TabsState = { tabs: [] }

export function tabPath(id: TabId): string {
  if (id === 'main') return '/broadcasts'
  if (id === 'new') return '/broadcasts/new'
  if (id === 'history') return '/broadcasts/history'
  return `/broadcasts/${encodeURIComponent(id.slice('edit:'.length))}/edit`
}

/** 由網址判斷目前頁籤；不屬於廣播模組時回傳 null */
export function tabIdFromPath(pathname: string): TabId | null {
  const path = pathname.replace(/\/+$/, '')
  if (path === '/broadcasts') return 'main'
  if (path === '/broadcasts/new') return 'new'
  if (path === '/broadcasts/history') return 'history'
  const match = /^\/broadcasts\/([^/]+)\/edit$/.exec(path)
  return match ? `edit:${decodeURIComponent(match[1])}` : null
}

/** 編輯頁籤標籤：「編輯廣播：」加廣播文字前 6 字，較長時加「…」 */
export function editTabLabel(message: string): string {
  const chars = [...message]
  return `編輯廣播：${chars.slice(0, 6).join('')}${chars.length > 6 ? '…' : ''}`
}

/** 確保頁籤存在；已存在時不新增（建立、歷史各一個，編輯每則一個） */
export function ensureTab(state: TabsState, id: TabId): TabsState {
  if (id === 'main' || state.tabs.some((tab) => tab.id === id)) return state
  return { tabs: [...state.tabs, { id, dirty: false }] }
}

export function closeTab(state: TabsState, id: TabId): TabsState {
  return { tabs: state.tabs.filter((tab) => tab.id !== id) }
}

export function setTabDraft(
  state: TabsState,
  id: TabId,
  draft: BroadcastFormValues | undefined,
  dirty: boolean,
  draftBase?: BroadcastFormValues,
): TabsState {
  const base = ensureTab(state, id)
  return { tabs: base.tabs.map((tab) => (tab.id === id ? { ...tab, draft, draftBase, dirty } : tab)) }
}

/**
 * 原始值被其他分頁改過後，把換好的草稿存回頁籤；頁籤已關閉時不動
 *（關閉頁籤的瞬間剛好收到同步時，不能把頁籤加回來）。
 */
export function rebaseTabDraft(
  state: TabsState,
  id: TabId,
  draft: BroadcastFormValues,
  dirty: boolean,
  draftBase: BroadcastFormValues,
): TabsState {
  if (!state.tabs.some((tab) => tab.id === id)) return state
  return setTabDraft(state, id, draft, dirty, draftBase)
}

/** 讀取 sessionStorage 的存檔；格式不符時回傳空清單 */
export function parseTabsState(raw: string | null): TabsState {
  if (!raw) return EMPTY_TABS
  try {
    const parsed: unknown = JSON.parse(raw)
    if (
      parsed &&
      typeof parsed === 'object' &&
      Array.isArray((parsed as TabsState).tabs) &&
      (parsed as TabsState).tabs.every((tab) => tab && typeof tab.id === 'string' && tabIdFromPath(tabPath(tab.id)) === tab.id)
    ) {
      return parsed as TabsState
    }
  } catch {
    // 存檔壞掉時忽略
  }
  return EMPTY_TABS
}
