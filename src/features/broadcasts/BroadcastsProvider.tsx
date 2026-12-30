import { useState, type ReactNode } from 'react'
import { isApiEnabled } from '../../lib/api/client'
import { ApiBroadcastsProvider } from './ApiBroadcastsProvider'
import { LocalBroadcastsProvider } from './LocalBroadcastsProvider'

/**
 * 廣播資料層：全站共用（廣播列與管理頁讀同一份）。
 * 設定了後端網址（VITE_API_BASE_URL）時讀寫後端，否則維持存在瀏覽器的示範資料；兩者提供同一個 useBroadcasts() 介面。
 */
export function BroadcastsProvider({ children }: { children: ReactNode }) {
  // 掛載時決定一次：執行中不會切換資料層
  const [api] = useState(isApiEnabled)
  return api ? <ApiBroadcastsProvider>{children}</ApiBroadcastsProvider> : <LocalBroadcastsProvider>{children}</LocalBroadcastsProvider>
}
