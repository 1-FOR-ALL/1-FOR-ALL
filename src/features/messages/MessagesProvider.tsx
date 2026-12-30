import { useState, type ReactNode } from 'react'
import { isApiEnabled } from '../../lib/api/client'
import { ApiMessagesProvider } from './ApiMessagesProvider'
import { LocalMessagesProvider } from './LocalMessagesProvider'

/**
 * 通訊管理的資料層：全站共用（通訊管理的頁面與側欄未讀數讀同一份）。
 * 設定了後端網址（VITE_API_BASE_URL）時讀寫後端，否則維持存在瀏覽器 IndexedDB 的示範資料；兩者提供同一個 useMessages() 介面。
 */
export function MessagesProvider({ children }: { children: ReactNode }) {
  // 掛載時決定一次：執行中不會切換資料層
  const [api] = useState(isApiEnabled)
  return api ? <ApiMessagesProvider>{children}</ApiMessagesProvider> : <LocalMessagesProvider>{children}</LocalMessagesProvider>
}
