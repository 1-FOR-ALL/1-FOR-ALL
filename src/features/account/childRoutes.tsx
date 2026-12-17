import type { RouteObject } from 'react-router'
import { NotFoundPage } from '../../pages/NotFoundPage'
import { AccountHomePage } from './pages/AccountHomePage'
import { PasswordChangePage } from './pages/PasswordChangePage'
import { ProfileEditPage } from './pages/ProfileEditPage'
import { ProfilePage } from './pages/ProfilePage'
import { SecurityPage } from './pages/SecurityPage'

/** /account 底下的子路由（路徑相對於 /account）；由 AccountTabsOutlet 為每個頁籤各渲染一份 */
export const accountChildRoutes: RouteObject[] = [
  { index: true, element: <AccountHomePage /> },
  { path: 'profile', element: <ProfilePage /> },
  { path: 'profile/edit', element: <ProfileEditPage /> },
  { path: 'security', element: <SecurityPage /> },
  { path: 'security/password', element: <PasswordChangePage /> },
  { path: '*', element: <NotFoundPage /> },
]
