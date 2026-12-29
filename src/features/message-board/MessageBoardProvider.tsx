import { useState, type ReactNode } from 'react'
import { isApiEnabled } from '../../lib/api/client'
import { ApiMessageBoardProvider } from './ApiMessageBoardProvider'
import { LocalMessageBoardProvider } from './LocalMessageBoardProvider'

/**
 * 留言板的資料層：設定了後端網址（VITE_API_BASE_URL）就讀寫後端，否則維持示範模式（資料存在瀏覽器）。
 * 兩者提供同一個 MessageBoardContextValue，頁面不需要知道資料從哪裡來。
 */
export function MessageBoardProvider({ children }: { children: ReactNode }) {
  // 掛載時決定一次：執行中不會切換資料來源
  const [api] = useState(isApiEnabled)
  return api ? (
    <ApiMessageBoardProvider>{children}</ApiMessageBoardProvider>
  ) : (
    <LocalMessageBoardProvider>{children}</LocalMessageBoardProvider>
  )
}
