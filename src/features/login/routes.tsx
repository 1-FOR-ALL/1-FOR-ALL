import { Outlet } from 'react-router'
import type { FeatureModule } from '../../app/featureModules'
import { ForceChangePasswordPage } from './pages/ForceChangePasswordPage'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage'
import { ResetMailPage } from './pages/ResetMailPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { ResetSentPage } from './pages/ResetSentPage'
import { SignInPage } from './pages/SignInPage'

/**
 * 登入相關頁面（不需登入、不在共用版面裡），由 module.tsx 以 publicRoutes 註冊。
 * key 必須是 src/config/navItems.ts 的 publicPages 路徑；網址與 paths.ts 的 loginPaths 相同。
 */
export const loginPublicRoutes: NonNullable<FeatureModule['publicRoutes']> = {
  '/login': {
    element: <Outlet />,
    children: [
      { index: true, element: <SignInPage /> },
      { path: 'change-password', element: <ForceChangePasswordPage /> },
    ],
  },
  '/forgot-password': {
    element: <Outlet />,
    children: [
      { index: true, element: <ForgotPasswordPage /> },
      { path: 'sent', element: <ResetSentPage /> },
      { path: 'mail', element: <ResetMailPage /> },
    ],
  },
  '/reset-password': { element: <ResetPasswordPage /> },
}
