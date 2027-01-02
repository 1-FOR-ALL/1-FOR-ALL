import type { UserDraft } from '../data/types'

/**
 * 後臺頂部列可關閉頁籤的純函式。固定的「人員帳號」頁籤不在清單裡；
 * 清單只有「新增人員」（new，最多一個）與每位人員一個編輯頁籤（edit:<id>），依開啟順序排列。
 */
export type AdminTabId = 'new' | `edit:${number}`

export interface AdminTabEntry {
  id: AdminTabId
  /** 表單尚未儲存的內容；沒有時表單用人員目前資料（或空白） */
  draft?: UserDraft
  /** 編輯頁籤：開始修改時的人員資料，儲存時只套用與它不同的欄位 */
  base?: UserDraft
  /** 草稿與原始資料不同（關閉時要確認） */
  dirty: boolean
  /** 編輯頁籤：開啟時人員的 uid。存檔被重設、同一個 id 換成另一位人員時，舊頁籤與草稿不再套用 */
  uid?: string
}

export interface AdminTabsState {
  version: 1
  tabs: AdminTabEntry[]
}

export const TABS_KEY = 'eip.admin.tabs.v1'
export const LIST_PATH = '/admin/users'
export const EMPTY_TABS: AdminTabsState = { version: 1, tabs: [] }

export function tabPath(id: AdminTabId): string {
  return id === 'new' ? `${LIST_PATH}/new` : `${LIST_PATH}/${id.slice('edit:'.length)}`
}

/** 網址對應的頁面：人員列表為 'list'，新增／編輯為頁籤 id，其他（含不是數字的人員 id）為 null */
export function tabIdFromPath(pathname: string): AdminTabId | 'list' | null {
  const path = pathname.replace(/\/+$/, '')
  if (path === LIST_PATH) return 'list'
  if (path === `${LIST_PATH}/new`) return 'new'
  const match = /^\/admin\/users\/([1-9]\d*)$/.exec(path)
  return match ? `edit:${Number(match[1])}` : null
}

export function userIdOfTab(id: AdminTabId): number | null {
  return id === 'new' ? null : Number(id.slice('edit:'.length))
}

/** 開啟頁籤（編輯頁籤記住人員的 uid）；已開啟時不重複新增，也不改變順序 */
export function openTab(state: AdminTabsState, id: AdminTabId, uid?: string): AdminTabsState {
  if (state.tabs.some((tab) => tab.id === id)) return state
  return { version: 1, tabs: [...state.tabs, uid ? { id, dirty: false, uid } : { id, dirty: false }] }
}

export function closeTab(state: AdminTabsState, id: AdminTabId): AdminTabsState {
  if (!state.tabs.some((tab) => tab.id === id)) return state
  return { version: 1, tabs: state.tabs.filter((tab) => tab.id !== id) }
}

/**
 * 保存頁籤的草稿、草稿根據的原始資料與未儲存旗標；沒有未儲存修改時清掉草稿（表單改回顯示最新資料）。
 * 頁籤已關閉時不動（不會把關掉的頁籤加回來）
 */
export function setTabDraft(state: AdminTabsState, id: AdminTabId, draft: UserDraft, dirty: boolean, base?: UserDraft): AdminTabsState {
  if (!state.tabs.some((tab) => tab.id === id)) return state
  return {
    version: 1,
    tabs: state.tabs.map((tab) => {
      if (tab.id !== id) return tab
      const entry: AdminTabEntry = dirty ? { id, draft, base, dirty } : { id, dirty: false }
      return tab.uid ? { ...entry, uid: tab.uid } : entry
    }),
  }
}

const DRAFT_KEYS: (keyof UserDraft)[] = ['name', 'email', 'role', 'department', 'jobTitle', 'phone']

/** 草稿格式：員工編號是後來才加的欄位，舊草稿沒有時視為空字串；有的話必須是字串 */
function isDraft(value: unknown): value is UserDraft {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    DRAFT_KEYS.every((key) => typeof record[key] === 'string') && (record.employeeNo === undefined || typeof record.employeeNo === 'string')
  )
}

/** 舊草稿補上員工編號（沒有草稿的頁籤原樣保留） */
function withEmployeeNo(tab: AdminTabEntry): AdminTabEntry {
  const next = { ...tab }
  if (tab.draft) next.draft = { ...tab.draft, employeeNo: tab.draft.employeeNo ?? '' }
  if (tab.base) next.base = { ...tab.base, employeeNo: tab.base.employeeNo ?? '' }
  return next
}

function isEntry(value: unknown): value is AdminTabEntry {
  if (!value || typeof value !== 'object') return false
  const entry = value as Partial<AdminTabEntry>
  if (typeof entry.id !== 'string' || tabIdFromPath(tabPath(entry.id)) !== entry.id || typeof entry.dirty !== 'boolean') return false
  return (
    (entry.draft === undefined || isDraft(entry.draft)) &&
    (entry.base === undefined || isDraft(entry.base)) &&
    (entry.uid === undefined || typeof entry.uid === 'string')
  )
}

/**
 * 讀取 sessionStorage 的存檔；格式不符、頁籤重複，或存檔不是 owner（目前登入者的 id）開的時，回到沒有開啟任何頁籤。
 * 沒有記錄登入者的舊存檔不屬於任何人：換帳號登入的人不會看到前一位留下的頁籤與草稿
 */
export function parseTabsState(raw: string | null, owner: number): AdminTabsState {
  if (!raw) return EMPTY_TABS
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') {
      const { version, tabs, owner: storedOwner } = parsed as { version?: unknown; tabs?: unknown; owner?: unknown }
      if (storedOwner !== owner) return EMPTY_TABS
      if (version === 1 && Array.isArray(tabs) && tabs.every(isEntry) && new Set(tabs.map((tab) => tab.id)).size === tabs.length) {
        return { version: 1, tabs: tabs.map(withEmployeeNo) }
      }
    }
  } catch {
    // 存檔壞掉時忽略
  }
  return EMPTY_TABS
}

/** 寫入 sessionStorage 的內容：記錄開啟頁籤的登入者 */
export function serializeTabsState(state: AdminTabsState, owner: number): string {
  return JSON.stringify({ ...state, owner })
}
