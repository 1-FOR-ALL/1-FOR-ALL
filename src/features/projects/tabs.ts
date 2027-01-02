import { isRemoteMode } from './mode.ts'
import { readStorage, writeStorage } from './safeStorage.ts'

/**
 * 頂部列的專案頁籤：固定的「專案工作台」之外，每個打開的專案各一個可關閉頁籤。
 * 這裡只有純函式和存取 sessionStorage；頁籤的顯示在 ProjectsLayout。
 */

export const TABS_STORAGE_KEY = 'eip.projectTabs'
export const MAX_PROJECT_TABS = 6
const LABEL_LENGTH = 6

/** 頁籤文字：專案名稱前 6 個字，較長時加「…」 */
export function tabLabel(name: string): string {
  const chars = [...name]
  return chars.length > LABEL_LENGTH ? `${chars.slice(0, LABEL_LENGTH).join('')}…` : name
}

/** 打開專案：已經開著就不變（回傳同一個陣列）；超過 6 個時關掉最早打開的 */
export function openTab(ids: readonly string[], id: string): readonly string[] {
  if (ids.includes(id)) return ids
  return [...ids, id].slice(-MAX_PROJECT_TABS)
}

export function closeTab(ids: readonly string[], id: string): readonly string[] {
  return ids.includes(id) ? ids.filter((other) => other !== id) : ids
}

/** 只留下還看得到的專案；沒有變動時回傳同一個陣列 */
export function keepTabs(ids: readonly string[], visibleIds: ReadonlySet<string>): readonly string[] {
  return ids.every((id) => visibleIds.has(id)) ? ids : ids.filter((id) => visibleIds.has(id))
}

/** 解析 sessionStorage 的值 `{ projectIds: string[] }`；格式不符時回傳空陣列 */
export function parseTabs(raw: string | null): string[] {
  if (raw === null) return []
  try {
    const value: unknown = JSON.parse(raw)
    const ids = typeof value === 'object' && value !== null ? (value as { projectIds?: unknown }).projectIds : undefined
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) return []
    return [...new Set(ids as string[])].slice(-MAX_PROJECT_TABS)
  } catch {
    return []
  }
}

/**
 * 存檔的鍵。示範模式所有帳號共用 eip.projectTabs（原本的行為）；
 * 後端模式依登入者分開（eip.projectTabs.<使用者 id>），同一個瀏覽器分頁換人登入時看不到前一位打開過的頁籤。
 */
export function tabsStorageKey(userId: number): string {
  return isRemoteMode() ? `${TABS_STORAGE_KEY}.${userId}` : TABS_STORAGE_KEY
}

/** sessionStorage 被封鎖時，頁籤只存在這個分頁的記憶體；key 記住這份是哪個鍵的 */
let memory: { key: string; ids: readonly string[] } | undefined

export function loadTabs(userId: number): readonly string[] {
  const key = tabsStorageKey(userId)
  if (memory?.key !== key) memory = { key, ids: parseTabs(readStorage('sessionStorage', key)) }
  return memory.ids
}

export function saveTabs(userId: number, ids: readonly string[]) {
  const key = tabsStorageKey(userId)
  memory = { key, ids }
  writeStorage('sessionStorage', key, JSON.stringify({ projectIds: ids }))
}

/** 登入者換人時忘掉記憶體裡的頁籤 */
export function forgetTabs() {
  memory = undefined
}

/** 網址目前在哪個專案頁；工作台和歷史專案回傳 null */
export function currentProjectId(pathname: string): string | null {
  const [, root, id] = pathname.split('/')
  if (root !== 'projects' || !id || id === 'history') return null
  try {
    return decodeURIComponent(id)
  } catch {
    return null
  }
}
