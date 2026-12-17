import type { Department, Role } from '../../../types'
import type { AdminUser, AdminUserStatus } from './types'

export const PAGE_SIZE = 10

export type RoleFilter = Role | 'all'
export type DepartmentFilter = Department | 'all'

export interface UserFilters {
  status: AdminUserStatus
  role: RoleFilter
  department: DepartmentFilter
  /** 搜尋文字（未去空白）；比對姓名、Email、職稱，不分大小寫 */
  query: string
}

/** 依狀態、角色、部門與搜尋文字篩選，依 id 由小到大排序 */
export function filterUsers(users: AdminUser[], filters: UserFilters): AdminUser[] {
  const query = filters.query.trim().toLowerCase()
  return users
    .filter(
      (user) =>
        user.status === filters.status &&
        (filters.role === 'all' || user.role === filters.role) &&
        (filters.department === 'all' || user.department === filters.department) &&
        (!query || [user.name, user.email, user.jobTitle].some((text) => text.toLowerCase().includes(query))),
    )
    .sort((a, b) => a.id - b.id)
}

/** 取出第 page 頁（從 1 起算）；頁碼超出範圍時夾回第 1 頁或最後一頁，沒有資料時仍有 1 頁 */
export function paginate<T>(items: T[], page: number, size = PAGE_SIZE): { rows: T[]; page: number; pageCount: number } {
  const pageCount = Math.max(1, Math.ceil(items.length / size))
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount)
  return { rows: items.slice((current - 1) * size, current * size), page: current, pageCount }
}
