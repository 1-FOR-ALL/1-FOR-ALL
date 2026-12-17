import { createContext, useContext } from 'react'
import type { User } from '../types'

export interface CurrentUserContextValue {
  currentUser: User
  setCurrentUserId: (id: number) => void
}

export const CurrentUserContext = createContext<CurrentUserContextValue | null>(null)

export function useCurrentUser(): CurrentUserContextValue {
  const value = useContext(CurrentUserContext)
  if (!value) {
    throw new Error('useCurrentUser 只能在需登入的頁面使用')
  }
  return value
}
