import { Navigate } from 'react-router'
import type { FeatureModule } from '../../app/featureModules'
import { AdminLayout } from './AdminLayout'
import { CreateUserPage, EditUserPage } from './pages/UserFormPage'
import { UserListPage } from './pages/UserListPage'

/**
 * 後臺管理：/admin（側欄「系統管理／人員帳號」），權限沿用 navItems：管理員與人資部主管能進（#50 的 departmentRoles）。
 * 人資部主管不能變更管理員帳號、不能指定管理員角色、不能改自己的角色與部門。第一版只有人員帳號管理。
 */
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
