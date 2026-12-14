import { Navigate } from 'react-router'
import type { FeatureModule } from '../../app/featureModules'
import { AdminLayout } from './AdminLayout'
import { CreateUserPage, EditUserPage } from './pages/UserFormPage'
import { UserListPage } from './pages/UserListPage'

/** 後臺管理：/admin（側欄「系統管理／人員帳號」）只有管理員能進，角色沿用 navItems；第一版只有人員帳號管理 */
export const featureModule: FeatureModule = {
  routes: {
    '/admin': {
      element: <AdminLayout />,
      children: [
        { index: true, element: <Navigate to="/admin/users" replace /> },
        { path: 'users', element: <UserListPage /> },
        { path: 'users/new', element: <CreateUserPage /> },
        { path: 'users/:id', element: <EditUserPage /> },
        { path: '*', element: <Navigate to="/admin/users" replace /> },
      ],
    },
  },
}
