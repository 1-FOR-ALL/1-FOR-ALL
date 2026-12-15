import type { ReactNode } from 'react'
import { ForbiddenPage } from '../pages/ForbiddenPage'
import type { PageAccess } from '../types'
import { canAccessPage } from './access'
import { useCurrentUser } from './currentUserContext'

/**
 * 路由守衛：目前使用者的角色不在 roles 裡、也不符合 departmentRoles 時顯示「沒有權限」頁，不渲染 children。
 * 這只是前端體驗上的保護，真正的權限檢查仍由後端 API 負責。
 */
export function RequireRole({ roles, departmentRoles, children }: PageAccess & { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  if (!canAccessPage({ roles, departmentRoles }, currentUser)) {
    return <ForbiddenPage />
  }
  return children
}
