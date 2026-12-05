import type { ReactNode } from 'react'
import { ForbiddenPage } from '../pages/ForbiddenPage'
import type { Role } from '../types'
import { useCurrentUser } from './currentUserContext'

/**
 * 路由守衛：目前角色不在 roles 裡時顯示「沒有權限」頁，不渲染 children。
 * 這只是前端體驗上的保護，真正的權限檢查仍由後端 API 負責。
 */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  if (!roles.includes(currentUser.role)) {
    return <ForbiddenPage />
  }
  return children
}
