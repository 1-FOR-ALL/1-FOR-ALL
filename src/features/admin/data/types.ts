import type { Department, Role } from '../../../types'

export type AdminUserStatus = 'active' | 'disabled'

/** 後臺管理的人員資料；只存在本模組，不影響共用的 mockUsers */
export interface AdminUser {
  id: number
  /**
   * 不會重複使用的身分識別：存檔被清除後 id 會從 17 重新編號，比對 uid 才能確認操作的還是同一位人員。
   * 種子人員固定為 `seed-<id>`（重設後仍是同一位），新增的人員為隨機值，舊存檔沒有時補 `legacy-<id>`
   */
  uid: string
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
  /** 員工編號：只有後端模式新增時、從表單帶到送出的請求；列表與示範模式不使用 */
  employeeNo?: string
}

/** 新增／編輯表單的內容；下拉未選時為空字串 */
export interface UserDraft {
  name: string
  email: string
  role: Role | ''
  department: Department | ''
  jobTitle: string
  phone: string
  /** 員工編號：只有後端模式的新增表單會填，其他情況一律空字串（既有人員的員工編號不在表單裡修改） */
  employeeNo: string
}

/** localStorage／sessionStorage 的最小介面，測試可換成記憶體版 */
export interface StorageLike {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}
