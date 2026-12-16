import { useEffect, useReducer } from 'react'
import { parseLocal } from '../dates'
import { LOGIN_STORAGE_KEY, type LoginService } from './loginService'
import { useLoginService } from './loginServiceContext'

export type ResetLinkInfo = ReturnType<LoginService['resetInfo']>

/**
 * 重設連結的目前狀態，每次顯示都重新檢查。這次讀不到登入資料時是 { status: 'unreadable' }（還不知道連結是否有效）。
 * 停在頁面上時，下列情況會重新顯示：
 * - 連結到期
 * - 登入資料改變：這個頁面寫入、其他分頁改了登入資料（例如重新寄送讓這個連結被取代、或已用這個連結重設密碼），
 *   以及讀不到時登入服務定時送出的重讀通知（讀取恢復後換成實際的連結狀態）
 * - 按上一頁從瀏覽器的往返快取還原頁面（pageshow）
 */
export function useResetLink(token: string | null): ResetLinkInfo {
  const service = useLoginService()
  const [, refresh] = useReducer((count: number) => count + 1, 0)
  const info = token === null ? null : service.resetInfo(token, new Date())
  const expiresAt = info?.status === 'valid' ? info.expiresAt : null

  useEffect(() => {
    if (!expiresAt) return
    // 多等 100 毫秒：計時器偶爾會比預定時間早一點觸發，那時連結仍有效，就不會再更新
    const delay = Math.max(0, parseLocal(expiresAt).getTime() - Date.now()) + 100
    const timer = setTimeout(refresh, delay)
    return () => clearTimeout(timer)
  }, [expiresAt])

  // 登入服務的更新：讀不到時的定時重讀通知只送給訂閱者
  useEffect(() => service.subscribe(refresh), [service])

  useEffect(() => {
    // 登入服務也會轉送 storage 事件，但測試或其他實作可能沒有接收來源，這裡另外聽一次（重複更新沒有影響）
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === LOGIN_STORAGE_KEY) refresh()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', refresh)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])

  return info
}
