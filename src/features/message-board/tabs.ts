/**
 * 留言板頂部列頁籤的純函式：固定的「留言板」頁籤之後，每則打開的留言各有一個可關閉的頁籤。
 * 狀態存在 sessionStorage，重新整理與離開留言板再回來都保留。
 */

export const BASE_PATH = '/message-board'

export type ListPath = '/message-board' | '/message-board/dept'

export interface TabsState {
  /** 打開中的留言 id，依開啟順序 */
  postIds: string[]
  /** 最後顯示的列表頁，「留言板」頁籤與關閉頁籤時回到這裡 */
  lastList: ListPath
  /** 留言 id → 最近一次讀到的標題；資料還沒讀到（後端模式重新整理後）時先用它顯示頁籤 */
  titles?: Record<string, string>
  /** 這份頁籤是誰開的（資料層的 identity）；換了人就不採用 */
  owner?: string
}

export const EMPTY_TABS: TabsState = { postIds: [], lastList: BASE_PATH }

/** 子路徑中不是留言 id 的固定段落 */
const RESERVED = new Set(['dept', 'new', 'manage'])

/** /message-board/:id 與 /message-board/:id/edit 回傳留言 id，其他網址（含編碼錯誤的網址，例如「%E0」）回傳 null */
export function postIdFromPath(pathname: string): string | null {
  const match = /^\/message-board\/([^/]+)(?:\/edit)?\/?$/.exec(pathname)
  if (!match || RESERVED.has(match[1])) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}

/** 列表頁網址回傳對應的 ListPath，其他網址回傳 null */
export function listPathFromPath(pathname: string): ListPath | null {
  const path = pathname.replace(/\/+$/, '')
  if (path === BASE_PATH) return BASE_PATH
  if (path === `${BASE_PATH}/dept`) return `${BASE_PATH}/dept`
  return null
}

/** 頁籤文字：標題前 6 個字，較長時加「…」 */
export function postTabLabel(title: string): string {
  const chars = [...title]
  return chars.length > 6 ? `${chars.slice(0, 6).join('')}…` : title
}

/** 同時最多開幾個留言頁籤（不含固定的「留言板」）；共用頂部列沒有處理溢出，超過約 8 個會超出版面 */
export const MAX_POST_TABS = 6

/**
 * 加入留言頁籤；已存在時不重複加入，added 表示是否為新開的頁籤。
 * 新增時先移除已刪除留言（exists 回傳 false）的頁籤，超過上限再從最早開啟的開始關閉。
 */
export function openTab<S extends TabList>(
  state: S,
  postId: string,
  exists: (postId: string) => boolean = () => true,
): { state: S; added: boolean } {
  if (state.postIds.includes(postId)) return { state, added: false }
  const kept = state.postIds.filter(exists)
  const postIds = [...kept, postId].slice(-MAX_POST_TABS)
  return { state: { ...state, postIds, titles: keepTitles(state.titles, postIds) }, added: true }
}

export function closeTab<S extends TabList>(state: S, postId: string): S {
  const postIds = state.postIds.filter((id) => id !== postId)
  return { ...state, postIds, titles: keepTitles(state.titles, postIds) }
}

/** 兩種頁籤狀態共用的部分 */
interface TabList {
  postIds: string[]
  titles?: Record<string, string>
  owner?: string
}

const ownerOf = (raw: unknown): { owner?: string } => (typeof raw === 'string' ? { owner: raw } : {})

/**
 * 存檔是不是目前這位（identity）開的：是才採用，並標上 owner；不是就回傳 empty。
 * 登出後換另一個人在同一個瀏覽器分頁登入時，不能讓他看到前一位開過的留言頁籤與標題。
 * 沒有記錄 owner 的舊存檔只有示範模式（identity 為 local）採用。
 */
export function ownedTabs<S extends TabList>(state: S, identity: string, empty: S): S {
  const mine = state.owner === identity || (state.owner === undefined && identity === 'local')
  return { ...(mine ? state : empty), owner: identity }
}

/** 關掉確定已經看不到的留言的頁籤（gone 回傳 true）；沒有要關的時回傳原本的 state */
export function closeGoneTabs<S extends TabList>(state: S, gone: (postId: string) => boolean): S {
  const postIds = state.postIds.filter((id) => !gone(id))
  return postIds.length === state.postIds.length ? state : { ...state, postIds, titles: keepTitles(state.titles, postIds) }
}

/** 只留下還開著的頁籤的標題 */
function keepTitles(titles: Record<string, string> | undefined, postIds: string[]): Record<string, string> | undefined {
  if (!titles) return undefined
  return Object.fromEntries(Object.entries(titles).filter(([id]) => postIds.includes(id)))
}

/**
 * 記下開著的頁籤目前讀到的標題（titleOf 回傳 undefined 表示還沒讀到，保留原本記下的）。
 * 沒有任何標題改變時回傳原本的 state，可以在渲染期間安全地比對。
 */
export function rememberTitles<S extends TabList>(state: S, titleOf: (postId: string) => string | undefined): S {
  let titles = state.titles
  for (const id of state.postIds) {
    const title = titleOf(id)
    if (title !== undefined && titles?.[id] !== title) titles = { ...titles, [id]: title }
  }
  return titles === state.titles ? state : { ...state, titles }
}

/** 存檔裡的標題對照；格式不符時回傳 undefined */
function parseTitles(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  return Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
}

export function setLastList<S extends { lastList: string }>(state: S, lastList: S['lastList']): S {
  return state.lastList === lastList ? state : { ...state, lastList }
}

/** 讀取 sessionStorage 的存檔；沒有或格式不符時回傳沒有留言頁籤的狀態 */
export function parseTabsState(raw: string | null): TabsState {
  if (!raw) return EMPTY_TABS
  try {
    const parsed = JSON.parse(raw) as Partial<TabsState> | null
    if (parsed && Array.isArray(parsed.postIds) && parsed.postIds.every((id) => typeof id === 'string')) {
      const lastList = parsed.lastList === `${BASE_PATH}/dept` ? `${BASE_PATH}/dept` : BASE_PATH
      return { postIds: parsed.postIds, lastList, titles: keepTitles(parseTitles(parsed.titles), parsed.postIds), ...ownerOf(parsed.owner) }
    }
  } catch {
    // 存檔壞掉時忽略
  }
  return EMPTY_TABS
}

// ---- 留言板管理（/message-board/manage）的頁籤：固定「留言板管理」＋每則打開的留言 ----

export const MANAGE_BASE = '/message-board/manage'

export type ManageListPath = '/message-board/manage' | '/message-board/manage/archived' | '/message-board/manage/deleted'

export interface ManageTabsState {
  /** 打開中的留言 id，依開啟順序 */
  postIds: string[]
  /** 最後顯示的管理列表頁 */
  lastList: ManageListPath
  /** 留言 id → 最近一次讀到的標題（同 TabsState） */
  titles?: Record<string, string>
  /** 這份頁籤是誰開的（同 TabsState） */
  owner?: string
}

export const EMPTY_MANAGE_TABS: ManageTabsState = { postIds: [], lastList: MANAGE_BASE }

const MANAGE_LISTS: ManageListPath[] = [MANAGE_BASE, `${MANAGE_BASE}/archived`, `${MANAGE_BASE}/deleted`]

/** /message-board/manage/:id 回傳留言 id；列表頁與其他網址（含編碼錯誤的網址）回傳 null */
export function managePostIdFromPath(pathname: string): string | null {
  const match = /^\/message-board\/manage\/([^/]+)\/?$/.exec(pathname)
  if (!match || match[1] === 'archived' || match[1] === 'deleted') return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    // 編碼錯誤的網址（例如「%E0」）當成找不到留言
    return null
  }
}

/** 管理列表頁網址回傳對應的 ManageListPath，其他網址回傳 null */
export function manageListPathFromPath(pathname: string): ManageListPath | null {
  const path = pathname.replace(/\/+$/, '')
  return MANAGE_LISTS.find((list) => list === path) ?? null
}

/** 讀取管理頁頁籤的存檔；沒有或格式不符時回傳沒有留言頁籤的狀態 */
export function parseManageTabsState(raw: string | null): ManageTabsState {
  if (!raw) return EMPTY_MANAGE_TABS
  try {
    const parsed = JSON.parse(raw) as Partial<ManageTabsState> | null
    if (parsed && Array.isArray(parsed.postIds) && parsed.postIds.every((id) => typeof id === 'string')) {
      const lastList = MANAGE_LISTS.find((list) => list === parsed.lastList) ?? MANAGE_BASE
      return { postIds: parsed.postIds, lastList, titles: keepTitles(parseTitles(parsed.titles), parsed.postIds), ...ownerOf(parsed.owner) }
    }
  } catch {
    // 存檔壞掉時忽略
  }
  return EMPTY_MANAGE_TABS
}
