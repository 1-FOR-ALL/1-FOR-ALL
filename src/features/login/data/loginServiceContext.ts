import { createContext, useContext } from 'react'
import { createLoginService, type LoginService, type StorageLike } from './loginService'

export const LoginServiceContext = createContext<LoginService | null>(null)

/** 瀏覽器封鎖儲存空間時改用記憶體 */
function browserStorage(kind: 'localStorage' | 'sessionStorage'): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window[kind]
  } catch {
    return null
  }
}

let defaultService: LoginService | null = null

/** 沒有 LoginServiceProvider 時使用瀏覽器儲存空間的示範實作 */
export function defaultLoginService(): LoginService {
  defaultService ??= createLoginService({ storage: browserStorage('localStorage'), session: browserStorage('sessionStorage') })
  return defaultService
}

export function useLoginService(): LoginService {
  return useContext(LoginServiceContext) ?? defaultLoginService()
}
