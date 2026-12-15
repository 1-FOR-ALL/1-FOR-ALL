export type Role = 'admin' | 'manager' | 'employee'

export type Department = 'hr' | 'finance' | 'sales' | 'marketing' | 'it'

export interface User {
  id: number
  name: string
  role: Role
  /** 管理員不屬於任何部門 */
  department: Department | null
}

export type NavGroup = '工作台' | '公司共用' | '個人作業' | '系統管理'

/** 圓點顏色，對應 index.css @theme 中的 Penpot tokens */
export type NavDot = 'teal-200' | 'teal-300' | 'yellow-200' | 'yellow-300'

/** 某部門的某個角色，例如人資部主管 { role: 'manager', department: 'hr' } */
export interface DepartmentRole {
  role: Role
  department: Department
}

/** 誰看得到、能進入一個頁面；判斷見 src/auth/access.ts 的 canAccessPage */
export interface PageAccess {
  /** 看得到這個頁面、也能進入這個路由的角色（不分部門） */
  roles: Role[]
  /** 選用：另外開放的特定部門角色，例如只開放人資部主管、而不是所有主管 */
  departmentRoles?: DepartmentRole[]
}

export interface NavItem extends PageAccess {
  group: NavGroup
  label: string
  path: string
  dot: NavDot
}

/** 不在側欄選單、但功能模組可以註冊的頁面（例如由個人區齒輪進入的帳號資訊） */
export interface StandalonePage extends PageAccess {
  path: string
  /** 頂部列標題，以及沒有模組註冊時建置中頁面的標題 */
  label: string
}

/** 不需登入就能開啟的頁面（例如登入、忘記密碼），顯示在共用版面之外；功能模組以 publicRoutes 註冊 */
export interface PublicPage {
  path: string
  /** 沒有模組註冊時建置中頁面的標題 */
  label: string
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
