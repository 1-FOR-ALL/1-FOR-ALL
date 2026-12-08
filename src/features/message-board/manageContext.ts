import { useOutletContext } from 'react-router'
import type { PostStatus, ScopeFilter } from './types'

/** 留言板管理的共用狀態：範圍與搜尋文字切換狀態頁籤時保留；showToast 顯示完成提示列 */
export interface ManageContextValue {
  scope: ScopeFilter
  setScope: (scope: ScopeFilter) => void
  query: string
  setQuery: (query: string) => void
  showToast: (message: string) => void
}

export function useManage(): ManageContextValue {
  return useOutletContext<ManageContextValue>()
}

export const MANAGE_PATH = '/message-board/manage'

/** 各狀態頁籤的網址 */
export function manageTabPath(status: PostStatus): string {
  if (status === 'archived') return `${MANAGE_PATH}/archived`
  if (status === 'deleted') return `${MANAGE_PATH}/deleted`
  return MANAGE_PATH
}
