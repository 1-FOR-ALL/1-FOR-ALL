import { mockUsers } from '../../mocks/users'
import { departmentLabels } from '../../types'
import type { BoardScope } from './types'

const pad = (value: number) => String(value).padStart(2, '0')

/** 顯示用日期時間：2026/11/19 14:28（使用者電腦的當地時間） */
export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 所有 mock 使用者的姓名，用來辨認文字裡的「@姓名」 */
export const userNames: string[] = mockUsers.map((user) => user.name)

/** 使用者姓名；找不到 mock 使用者時顯示「未知使用者」 */
export function userName(userId: number): string {
  return mockUsers.find((user) => user.id === userId)?.name ?? '未知使用者'
}

/** 留言板名稱：公司留言板或部門名稱 */
export function scopeLabel(scope: BoardScope): string {
  return scope === 'company' ? '公司留言板' : departmentLabels[scope]
}

/** 留言所屬列表的網址 */
export function boardPath(scope: BoardScope): string {
  return scope === 'company' ? '/message-board' : '/message-board/dept'
}

/** 寫入前重查權限沒通過（例如開著編輯框時切換了身分）時顯示；輸入的內容會保留 */
export const NOT_SAVED = '沒有權限，這次的修改沒有儲存'

/** 後端搜尋字（q）的長度上限，超過會被拒絕（400）；和後端一樣以 UTF-16 長度計算，一個表情符號算 2 */
export const SEARCH_MAX = 100

/** 套用到列表的搜尋字：去掉頭尾空白，超過上限的部分截掉 */
export const clipSearch = (text: string) => text.trim().slice(0, SEARCH_MAX).trim()
