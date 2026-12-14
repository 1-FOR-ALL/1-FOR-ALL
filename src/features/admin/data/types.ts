import type { Department, Role } from '../../../types'

export type AdminUserStatus = 'active' | 'disabled'

/** 後臺管理的人員資料；只存在本模組，不影響共用的 mockUsers */
export interface AdminUser {
  id: number
  name: string
  role: Role
  /** 管理員一定是 null，其他角色一定有部門 */
  department: Department | null
  /** 可為空字串 */
  jobTitle: string
  email: string
  /** 可為空字串 */
  phone: string
  status: AdminUserStatus
}

/** 新增／編輯表單的內容；下拉未選時為空字串 */
export interface UserDraft {
  name: string
  email: string
  role: Role | ''
  department: Department | ''
  jobTitle: string
  phone: string
}

/** localStorage／sessionStorage 的最小介面，測試可換成記憶體版 */
export interface StorageLike {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}
