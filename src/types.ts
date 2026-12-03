export type Role = 'admin' | 'manager' | 'employee'

export type Department = 'hr' | 'finance' | 'sales' | 'marketing' | 'it'

export interface User {
  id: number
  name: string
  role: Role
  /** 管理員不屬於任何部門 */
  department: Department | null
}

export type NavGroup = '工作台' | '公司共用' | '個人作業'

/** 圓點顏色，對應 index.css @theme 中的 Penpot tokens */
export type NavDot = 'teal-200' | 'teal-300' | 'yellow-200' | 'yellow-300'

export interface NavItem {
  group: NavGroup
  label: string
  path: string
  /** 看得到這個選單項目、也能進入這個路由的角色 */
  roles: Role[]
  dot: NavDot
  /** 為 true 時，路徑底下的子頁面（例如 /broadcasts/new）也標示這個項目為所在頁 */
  matchNested?: boolean
}

export interface Notification {
  id: number
  title: string
  /** ISO 8601 時間字串 */
  time: string
  read: boolean
}

export const roleLabels: Record<Role, string> = {
  admin: '管理員',
  manager: '主管',
  employee: '員工',
}

export const departmentLabels: Record<Department, string> = {
  hr: '人資部',
  finance: '財務部',
  sales: '業務部',
  marketing: '行銷部',
  it: '資訊部',
}
