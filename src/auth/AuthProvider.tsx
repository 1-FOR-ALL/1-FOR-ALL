import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { readLocalPreference, removeLocalPreference, writeLocalPreference } from '../lib/localPreferences'
import { mockUsers } from '../mocks/users'
import { AuthContext } from './authContext'
import { clearSignedOut, markSignedOut } from './signOutMarker'

/** localStorage 裡存登入者 id 的鍵；舊的開發用切換鍵不再讀取 */
export const AUTH_STORAGE_KEY = 'eip.auth.v1'

function isKnownUserId(id: number): boolean {
  return mockUsers.some((user) => user.id === id)
}

/** 讀取存檔的登入者 id；沒有存檔、不是數字或對不到 mock 使用者時視為未登入 */
function readStoredUserId(): number | null {
  const stored = readLocalPreference(AUTH_STORAGE_KEY)
  if (stored === null || !/^\d+$/.test(stored)) return null
  const id = Number(stored)
  return isKnownUserId(id) ? id : null
}

/**
 * 保存登入狀態，包在整個路由外層（src/main.tsx）。
 * 瀏覽器封鎖本機儲存時，登入與登出只在目前頁面有效，不會拋錯。
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState(readStoredUserId)

  // 依存檔重新決定登入者：
  // - 同一個瀏覽器的其他分頁登入、換人或登出時（storage 事件），舊分頁不會繼續以上一位登入者顯示與操作
  // - 按上一頁從瀏覽器的往返快取還原頁面時（pageshow），頁面裡還是還原前的狀態，例如登出前的登入者
  useEffect(() => {
    const sync = () => {
      const next = readStoredUserId()
      setUserId((current) => {
        if (current === next) return current
        if (next === null) markSignedOut()
        else clearSignedOut()
        return next
      })
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === AUTH_STORAGE_KEY) sync()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', sync)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', sync)
    }
  }, [])

  const value = useMemo(
    () => ({
      userId,
      signIn: (id: number) => {
        if (!isKnownUserId(id)) return
        writeLocalPreference(AUTH_STORAGE_KEY, String(id))
        clearSignedOut()
        setUserId(id)
      },
      signOut: () => {
        removeLocalPreference(AUTH_STORAGE_KEY)
        markSignedOut()
        setUserId(null)
      },
    }),
    [userId],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
