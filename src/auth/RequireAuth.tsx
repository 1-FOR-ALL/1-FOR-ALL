import { useMemo, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { mockUsers } from '../mocks/users'
import { useAuth } from './authContext'
import { CurrentUserContext } from './currentUserContext'
import type { SignInRedirectState } from './signInRedirect'

/**
 * 需登入頁面的守衛：未登入時以 replace 導向 /login，並把原本要去的頁面放在 location state 的 from；
 * 已登入時提供 useCurrentUser()（setCurrentUserId 等同 signIn，開發用角色切換因此會直接以選中的人登入）。
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { userId, signIn } = useAuth()
  const location = useLocation()
  const currentUser = mockUsers.find((user) => user.id === userId)

  const value = useMemo(() => (currentUser ? { currentUser, setCurrentUserId: signIn } : null), [currentUser, signIn])

  if (!value) {
    const state: SignInRedirectState = { from: location.pathname + location.search + location.hash }
    return <Navigate to="/login" replace state={state} />
  }
  return <CurrentUserContext.Provider value={value}>{children}</CurrentUserContext.Provider>
}
