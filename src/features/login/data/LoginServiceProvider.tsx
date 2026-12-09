import type { ReactNode } from 'react'
import type { LoginService } from './loginService'
import { LoginServiceContext } from './loginServiceContext'

/** 指定頁面要用的 LoginService（測試或共用外框接上時使用） */
export function LoginServiceProvider({ service, children }: { service: LoginService; children: ReactNode }) {
  return <LoginServiceContext.Provider value={service}>{children}</LoginServiceContext.Provider>
}
