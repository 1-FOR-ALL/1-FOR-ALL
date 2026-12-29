import { useOutletContext } from 'react-router'
import { MANAGE_BASE } from './tabs'
import type { PostStatus, ScopeFilter } from './types'

/** 留言板管理的共用狀態：範圍與搜尋文字切換狀態頁籤時保留；showToast 顯示完成提示列，showError 顯示失敗提示列 */
export interface ManageContextValue {
  scope: ScopeFilter
  setScope: (scope: ScopeFilter) => void
  query: string
  setQuery: (query: string) => void
  showToast: (message: string) => void
  /** 「失敗」提示列，不會自動隱藏 */
  showError: (message: string) => void
}

export function useManage(): ManageContextValue {
  return useOutletContext<ManageContextValue>()
}

/** 各狀態頁籤的網址 */
export function manageTabPath(status: PostStatus): string {
  if (status === 'archived') return `${MANAGE_BASE}/archived`
  if (status === 'deleted') return `${MANAGE_BASE}/deleted`
  return MANAGE_BASE
}
