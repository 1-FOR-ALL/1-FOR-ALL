import { useMemo, useState, type ReactNode } from 'react'
import { readLocalPreference, writeLocalPreference } from '../lib/localPreferences'
import { DEFAULT_USER_ID, mockUsers } from '../mocks/users'
import { CurrentUserContext } from './currentUserContext'

const STORAGE_KEY = 'eip.devUserId'

function findUser(id: number) {
  return mockUsers.find((user) => user.id === id)
}

/** 讀取存檔的使用者 id；沒有存檔或對不到 mock 使用者時，回到管理員 */
function readStoredUserId(): number {
  const stored = Number(readLocalPreference(STORAGE_KEY))
  return findUser(stored) ? stored : DEFAULT_USER_ID
}

export function CurrentUserProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState(readStoredUserId)

  const value = useMemo(() => {
    const currentUser = findUser(userId) ?? findUser(DEFAULT_USER_ID)!
    const setCurrentUserId = (id: number) => {
      if (!findUser(id)) return
      writeLocalPreference(STORAGE_KEY, String(id))
      setUserId(id)
    }
    return { currentUser, setCurrentUserId }
  }, [userId])

  return <CurrentUserContext.Provider value={value}>{children}</CurrentUserContext.Provider>
}
