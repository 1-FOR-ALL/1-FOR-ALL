import type { RouteObject } from 'react-router'
import { ForceChangePasswordPage } from './pages/ForceChangePasswordPage'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage'
import { ResetMailPage } from './pages/ResetMailPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { ResetSentPage } from './pages/ResetSentPage'
import { SignInPage } from './pages/SignInPage'
import { loginPaths } from './paths'

/**
 * 登入相關頁面（不需登入、不在側欄版面裡）。
 * 共用外框（issue #23）提供這類頁面的註冊方式後，由它把這些路由掛在 AppLayout 之外；目前還沒有任何地方使用。
 */
export const loginRoutes: RouteObject[] = [
  { path: loginPaths.signIn, element: <SignInPage /> },
  { path: loginPaths.changePassword, element: <ForceChangePasswordPage /> },
  { path: loginPaths.forgot, element: <ForgotPasswordPage /> },
  { path: loginPaths.sent, element: <ResetSentPage /> },
  { path: loginPaths.mail, element: <ResetMailPage /> },
  { path: loginPaths.reset, element: <ResetPasswordPage /> },
]
