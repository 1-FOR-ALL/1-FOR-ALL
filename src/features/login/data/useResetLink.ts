import { useEffect, useReducer } from 'react'
import { parseLocal } from '../dates'
import { LOGIN_STORAGE_KEY, type LoginService } from './loginService'
import { useLoginService } from './loginServiceContext'

export type ResetLinkInfo = ReturnType<LoginService['resetInfo']>

/**
 * 重設連結的目前狀態，每次顯示都重新檢查。停在頁面上時，下列情況會重新顯示：
 * - 連結到期
 * - 其他分頁改了登入資料（storage 事件），例如重新寄送讓這個連結被取代、或已用這個連結重設密碼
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

  useEffect(() => {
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
