import { useMemo, useState, type ReactNode } from 'react'
import { readLocalPreference, removeLocalPreference, writeLocalPreference } from '../lib/localPreferences'
import { mockUsers } from '../mocks/users'
import { AuthContext } from './authContext'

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

  const value = useMemo(
    () => ({
      userId,
      signIn: (id: number) => {
        if (!isKnownUserId(id)) return
        writeLocalPreference(AUTH_STORAGE_KEY, String(id))
        setUserId(id)
      },
      signOut: () => {
        removeLocalPreference(AUTH_STORAGE_KEY)
        setUserId(null)
      },
    }),
    [userId],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
