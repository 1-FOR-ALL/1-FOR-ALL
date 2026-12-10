import type { AnnouncementFormValues } from './validation'

/**
 * 公告管理模組頁籤的純函式。頁籤 id：
 * main（公告管理，固定）、new（新增公告）、history（歷史公告）、detail:<公告 id>（公告詳情）。
 */
export type TabId = 'main' | 'new' | 'history' | `detail:${string}`

/** 頁籤保存的草稿：新增頁籤只有 values；詳情頁籤另外記錄檢視或編輯模式 */
export interface TabDraft {
  mode?: 'view' | 'edit'
  values?: AnnouncementFormValues
  /** 編輯草稿根據的原始值，用來判斷哪些欄位是使用者改過的 */
  base?: AnnouncementFormValues
}

export interface TabEntry {
  id: TabId
  draft?: TabDraft
  /** 表單內容是否與原始值不同（關閉時要確認） */
  dirty: boolean
}

export interface TabsState {
  /** 不含固定的 main；依開啟順序排列 */
  tabs: TabEntry[]
}

export const EMPTY_TABS: TabsState = { tabs: [] }
export const BASE_PATH = '/announcements/manage'

export function tabPath(id: TabId): string {
  if (id === 'main') return BASE_PATH
  if (id === 'new') return `${BASE_PATH}/new`
  if (id === 'history') return `${BASE_PATH}/history`
  return `${BASE_PATH}/${encodeURIComponent(id.slice('detail:'.length))}`
}

/** 由網址判斷目前頁籤；不屬於公告管理模組時回傳 null */
export function tabIdFromPath(pathname: string): TabId | null {
  const path = pathname.replace(/\/+$/, '')
  if (path === BASE_PATH) return 'main'
  if (path === `${BASE_PATH}/new`) return 'new'
  if (path === `${BASE_PATH}/history`) return 'history'
  const match = new RegExp(`^${BASE_PATH}/([^/]+)$`).exec(path)
  return match ? `detail:${decodeURIComponent(match[1])}` : null
}

export function detailId(id: TabId): string | null {
  return id.startsWith('detail:') ? id.slice('detail:'.length) : null
}

/** 詳情頁籤標籤：「公告詳情：」加標題前 6 字，較長時加「…」 */
export function detailTabLabel(title: string): string {
  const chars = [...title]
  return `公告詳情：${chars.slice(0, 6).join('')}${chars.length > 6 ? '…' : ''}`
}

/** 確保頁籤存在；已存在時不新增 */
export function ensureTab(state: TabsState, id: TabId): TabsState {
  if (id === 'main' || state.tabs.some((tab) => tab.id === id)) return state
  return { tabs: [...state.tabs, { id, dirty: false }] }
}

export function closeTab(state: TabsState, id: TabId): TabsState {
  return { tabs: state.tabs.filter((tab) => tab.id !== id) }
}

export function setTabDraft(state: TabsState, id: TabId, draft: TabDraft | undefined, dirty: boolean): TabsState {
  const base = ensureTab(state, id)
  return {
    tabs: base.tabs.map((tab) => (tab.id === id ? { ...tab, draft, dirty } : tab)),
  }
}

/**
 * 原始值被其他分頁改過後，把換好的編輯草稿存回頁籤；只在頁籤還開著、而且仍在編輯模式時才存。
 * 儲存成功剛回到詳情（或頁籤剛關閉）的瞬間收到同步時，不能把頁籤改回編輯模式。
 */
export function rebaseTabDraft(
  state: TabsState,
  id: TabId,
  values: AnnouncementFormValues,
  dirty: boolean,
  base: AnnouncementFormValues,
): TabsState {
  if (!state.tabs.some((tab) => tab.id === id && tab.draft?.mode === 'edit')) return state
  return setTabDraft(state, id, { mode: 'edit', values, base }, dirty)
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
