import { useOutletContext } from 'react-router'

/** MessageBoardLayout 提供給子頁面的狀態：列表套用中的搜尋文字（切換頁籤時保留）與提示列 */
export interface ListSearch {
  query: string
  setQuery: (query: string) => void
  /** 「完成」提示列，2 秒後隱藏 */
  showToast: (message: string) => void
  /** 「失敗」提示列，不會自動隱藏 */
  showError: (message: string) => void
}

export function useListSearch(): ListSearch {
  return useOutletContext<ListSearch>()
}
