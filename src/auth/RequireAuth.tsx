import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { isApiEnabled } from '../lib/api/client'
import { mockUsers } from '../mocks/users'
import { readApiSession, requestApiSessionCheck, subscribeApiSession } from './apiSession'
import { useAuth } from './authContext'
import { CurrentUserContext } from './currentUserContext'
import { unconfirmedRedirectId, type SignInRedirectState } from './signInRedirect'
import { wasSignedOutHere } from './signOutMarker'

/**
 * 需登入頁面的守衛：未登入時以 replace 導向 /login，並把原本要去的頁面放在 location state 的 from
 * （在這個分頁登出後則不記，見 signOutMarker）；
 * 已登入時提供 useCurrentUser()（setCurrentUserId 等同 signIn，開發用角色切換因此會直接以選中的人登入）。
 * 改用後端 API 時，登入者是登入憑證裡來自後端的員工，不查 mock 使用者。
 * 頁面還原後還沒確認登出狀態時（checking 而登入者還在）也先不顯示頁面。
 * 目前的登入者和登入憑證對不起來時（憑證到期、暫時讀不到、其他分頁換人登入或登出），這裡不自己登出
 * （登出會清掉共用的憑證，可能是另一個分頁剛寫入的），只暫停顯示頁面並請 AuthProvider 重新檢查，由它決定登出、換人或繼續。
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { userId, signIn, sessionEnded, checking } = useAuth()
  const location = useLocation()
  const apiEnabled = isApiEnabled()
  // 登入憑證換新（例如向後端確認後角色變了）時重畫
  const session = useSyncExternalStore(subscribeApiSession, readApiSession)
  const apiUser = session?.user.id === userId ? session.user : undefined
  const currentUser = apiEnabled ? apiUser : mockUsers.find((user) => user.id === userId)
  // 目前的登入者還在、登入憑證卻不是這位的（到期了而計時還沒觸發，例如電腦休眠；暫時讀不到；或其他分頁換人登入、登出）
  const waiting = apiEnabled && userId !== null && !apiUser
  useEffect(() => {
    if (waiting) requestApiSessionCheck()
  }, [waiting, session])

  const value = useMemo(() => (currentUser ? { currentUser, setCurrentUserId: signIn } : null), [currentUser, signIn])

  if (!value) {
    // checking：載入時讀不到登入憑證，還在補讀。留在原本的網址，讀到之後直接顯示頁面或導向登入頁
    if (waiting || checking) return null
    // 這個分頁登出後再到需登入頁面（例如按上一頁）：那是上一位登入者的頁面，不記成原本要去的頁面
    // 登入憑證到期或被後端拒絕而登出的不算：同一位重新登入後回到原本的頁面
    if (wasSignedOutHere() && !sessionEnded) return <Navigate to="/login" replace />
    const path = location.pathname + location.search + location.hash
    // 登入逾時還沒確認（頁面還原後還沒對過登出標記）：識別值和路徑放在一起，之後確認其實是較新的登出時這個 from 不再採用
    const pendingTimeout = unconfirmedRedirectId()
    const state: SignInRedirectState = { from: pendingTimeout === undefined ? path : { path, pendingTimeout } }
    return <Navigate to="/login" replace state={state} />
  }
  // 頁面還原（例如從往返快取）後還沒對過登出標記：同分頁較新的頁面可能已經登出或換人登入，確認前先不顯示頁面
  if (checking) return null
  return <CurrentUserContext.Provider value={value}>{children}</CurrentUserContext.Provider>
}
