import { useOutletContext } from 'react-router'

/** 列表套用中的搜尋文字，放在 MessageBoardLayout，切換公司／部門頁籤時保留 */
export interface ListSearch {
  query: string
  setQuery: (query: string) => void
}

export function useListSearch(): ListSearch {
  return useOutletContext<ListSearch>()
}
