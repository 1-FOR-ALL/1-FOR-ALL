import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { isApiEnabled } from '../lib/api/client'
import { mockUsers } from '../mocks/users'
import { readApiSession, subscribeApiSession } from './apiSession'
import { useAuth } from './authContext'
import { CurrentUserContext } from './currentUserContext'
import type { SignInRedirectState } from './signInRedirect'
import { wasSignedOutHere } from './signOutMarker'

/**
 * 需登入頁面的守衛：未登入時以 replace 導向 /login，並把原本要去的頁面放在 location state 的 from
 * （在這個分頁登出後則不記，見 signOutMarker）；
 * 已登入時提供 useCurrentUser()（setCurrentUserId 等同 signIn，開發用角色切換因此會直接以選中的人登入）。
 * 改用後端 API 時，登入者是登入憑證裡來自後端的員工，不查 mock 使用者；憑證不見或到期時登出並導向 /login。
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { userId, signIn, signOut, sessionEnded } = useAuth()
  const location = useLocation()
  const apiEnabled = isApiEnabled()
  // 登入憑證換新（例如向後端確認後角色變了）時重畫
  const session = useSyncExternalStore(subscribeApiSession, readApiSession)
  const apiUser = session?.user.id === userId ? session.user : undefined
  const currentUser = apiEnabled ? apiUser : mockUsers.find((user) => user.id === userId)
  // 登入紀錄還在、登入憑證卻不見或到期了（例如電腦休眠，到期的計時還沒觸發）：登出，登入頁才不會把人當成已登入又導回來
  const stale = apiEnabled && userId !== null && !apiUser
  useEffect(() => {
    if (stale) signOut()
  }, [stale, signOut])

  const value = useMemo(() => (currentUser ? { currentUser, setCurrentUserId: signIn } : null), [currentUser, signIn])

  if (!value) {
    // 這個分頁登出後再到需登入頁面（例如按上一頁）：那是上一位登入者的頁面，不記成原本要去的頁面
    // 登入憑證到期或被後端拒絕而登出的不算：同一位重新登入後回到原本的頁面
    if (wasSignedOutHere() && !sessionEnded) return <Navigate to="/login" replace />
    const state: SignInRedirectState = { from: location.pathname + location.search + location.hash }
    return <Navigate to="/login" replace state={state} />
  }
  return <CurrentUserContext.Provider value={value}>{children}</CurrentUserContext.Provider>
}
