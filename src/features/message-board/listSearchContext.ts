import { useOutletContext } from 'react-router'

/** MessageBoardLayout 提供給子頁面的狀態：列表套用中的搜尋文字（切換頁籤時保留）與完成提示列 */
export interface ListSearch {
  query: string
  setQuery: (query: string) => void
  showToast: (message: string) => void
}

export function useListSearch(): ListSearch {
  return useOutletContext<ListSearch>()
}
