import type { PageAccess, User } from '../types'

/**
 * 使用者能不能看到、進入這個頁面：角色在 roles 裡，或符合 departmentRoles 的任一項（角色與部門都相同）。
 * 側欄過濾與路由守衛共用這個判斷；模組要依同樣規則顯示內容時也可以用它。
 */
export function canAccessPage(page: PageAccess, user: Pick<User, 'role' | 'department'>): boolean {
  if (page.roles.includes(user.role)) return true
  return (page.departmentRoles ?? []).some((entry) => entry.role === user.role && entry.department === user.department)
}
