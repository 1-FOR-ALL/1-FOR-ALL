import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { readLocalPreference, writeLocalPreference } from '../lib/localPreferences'
import { mockUsers } from '../mocks/users'
import { AuthContext } from './authContext'
import { clearSignedOut, markSignedOut, wasSignedOutHere } from './signOutMarker'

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
 * 清除登入存檔，讓其他分頁（storage 事件）與之後新開的分頁都讀到未登入。
 * 瀏覽器拒絕刪除時改寫成空字串（readStoredUserId 視為未登入）；兩種都不行通常代表本機儲存整個被封鎖，
 * 其他分頁也讀不到舊存檔，這個分頁靠登出標記維持登出。
 */
function clearStoredUserId() {
  try {
    window.localStorage.removeItem(AUTH_STORAGE_KEY)
  } catch {
    writeLocalPreference(AUTH_STORAGE_KEY, '')
  }
}

/**
 * 這個分頁的登入者：在這個分頁登出過（有登出標記）時一律視為未登入。
 * 登出時刪除存檔可能失敗（瀏覽器拒絕寫入），存檔仍是登出前的人，重新整理不可因此恢復登入。
 */
function readUserIdForThisTab(): number | null {
  return wasSignedOutHere() ? null : readStoredUserId()
}

/**
 * 保存登入狀態，包在整個路由外層（src/main.tsx）。
 * 瀏覽器封鎖本機儲存時，登入與登出只在目前頁面有效，不會拋錯。
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState(readUserIdForThisTab)

  // 依存檔重新決定登入者：
  // - 同一個瀏覽器的其他分頁登入、換人或登出時（storage 事件），舊分頁不會繼續以上一位登入者顯示與操作；
  //   這是其他分頁真的改了登入狀態，以存檔為準
  // - 按上一頁從瀏覽器的往返快取還原頁面時（pageshow，一般載入也會觸發），頁面裡還是還原前的狀態，例如登出前的登入者；
  //   和載入時一樣，這個分頁登出過就維持未登入
  useEffect(() => {
    const sync = (next: number | null) => {
      setUserId((current) => {
        if (current === next) return current
        if (next === null) markSignedOut()
        else clearSignedOut()
        return next
      })
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === AUTH_STORAGE_KEY) sync(readStoredUserId())
    }
    const onPageShow = () => sync(readUserIdForThisTab())
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', onPageShow)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', onPageShow)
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
        clearStoredUserId()
        markSignedOut()
        setUserId(null)
      },
    }),
    [userId],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
