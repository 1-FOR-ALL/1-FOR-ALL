import type { ReactNode } from 'react'
import { isApiEnabled } from '../../../lib/api/client'
import { ApiChangePasswordPage } from './ApiChangePasswordPage'
import { ApiForgotPasswordPage } from './ApiForgotPasswordPage'
import { ApiSignInPage } from './ApiSignInPage'
import { ForceChangePasswordPage } from './ForceChangePasswordPage'
import { SignInPage } from './SignInPage'

/*
 * /login 與 /login/change-password 實際顯示的頁面：設定了後端網址（VITE_API_BASE_URL）時用後端 API 登入，
 * 沒有設定時維持瀏覽器本機的示範登入（mock 使用者、帳號 user001～user016）。
 * 忘記密碼、重設密碼的幾頁（DemoOnlyRoute）只有示範模式才有：改用後端時一律顯示「請聯絡管理員」。
 */

export function SignInRoute() {
  return isApiEnabled() ? <ApiSignInPage /> : <SignInPage />
}

export function ChangePasswordRoute() {
  return isApiEnabled() ? <ApiChangePasswordPage /> : <ForceChangePasswordPage />
}

export function DemoOnlyRoute({ children }: { children: ReactNode }) {
  return isApiEnabled() ? <ApiForgotPasswordPage /> : children
}
