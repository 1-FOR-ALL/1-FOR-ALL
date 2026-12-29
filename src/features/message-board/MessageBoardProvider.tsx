import type { ReactNode } from 'react'
import { LocalMessageBoardProvider } from './LocalMessageBoardProvider'

/**
 * 留言板的資料層：依有沒有設定後端網址（VITE_API_BASE_URL）選擇後端或示範的資料層。
 * 兩者提供同一個 MessageBoardContextValue，頁面不需要知道是哪一種。
 */
export function MessageBoardProvider({ children }: { children: ReactNode }) {
  return <LocalMessageBoardProvider>{children}</LocalMessageBoardProvider>
}
