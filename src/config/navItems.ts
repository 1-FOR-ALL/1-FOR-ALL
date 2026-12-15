import type { DepartmentRole, NavItem, PublicPage, Role, StandalonePage } from '../types'

const ALL: Role[] = ['admin', 'manager', 'employee']
const MANAGERS: Role[] = ['admin', 'manager']
const ADMIN: Role[] = ['admin']
/** 只開放人資部主管（其他部門主管不算），搭配 roles 使用 */
const HR_MANAGER: DepartmentRole[] = [{ role: 'manager', department: 'hr' }]

/**
 * 左側導覽列的唯一設定來源：側欄與路由守衛都讀這份資料。
 * 要新增選單項目，只要在這裡多加一筆。順序即顯示順序。
 */
export const navItems: NavItem[] = [
  { group: '工作台', label: '首頁', path: '/', roles: ALL, dot: 'teal-200' },

  { group: '系統管理', label: '人員帳號', path: '/admin', roles: ADMIN, departmentRoles: HR_MANAGER, dot: 'teal-300' },

  { group: '公司共用', label: '公告區', path: '/announcements', roles: ALL, dot: 'teal-200' },
  { group: '公司共用', label: '公告管理', path: '/announcements/manage', roles: MANAGERS, dot: 'teal-300' },
  { group: '公司共用', label: '廣播管理', path: '/broadcasts', roles: MANAGERS, dot: 'teal-300' },
  { group: '公司共用', label: '留言板', path: '/message-board', roles: ALL, dot: 'teal-200' },
  { group: '公司共用', label: '留言板管理', path: '/message-board/manage', roles: ADMIN, dot: 'teal-300' },
  { group: '公司共用', label: '行事曆', path: '/calendar', roles: ALL, dot: 'teal-200' },
  { group: '公司共用', label: '通訊管理', path: '/messages', roles: ALL, dot: 'teal-200' },

  { group: '個人作業', label: '出缺勤管理', path: '/attendance', roles: ALL, dot: 'yellow-200' },
  { group: '個人作業', label: '文件簽核', path: '/approvals', roles: ALL, dot: 'yellow-200' },
  { group: '個人作業', label: '任務派發', path: '/tasks', roles: ALL, dot: 'yellow-300' },
  { group: '個人作業', label: '專案管理', path: '/projects', roles: ALL, dot: 'yellow-300' },
  { group: '個人作業', label: '檔案管理', path: '/files', roles: ALL, dot: 'yellow-300' },
]

/**
 * 不在側欄選單、但功能模組可以在 module.tsx 註冊的頁面；路由守衛同樣依 roles 判斷。
 * 側欄、所在頁判斷與紅點都只讀 navItems，這裡的頁面不會出現在側欄。路徑不可與 navItems 重複。
 */
export const standalonePages: StandalonePage[] = [
  // 帳號資訊：由側欄個人區的齒輪按鈕進入
  { path: '/account', label: '帳號資訊', roles: ALL },
]

/**
 * 不需登入就能開啟的頁面：不在共用版面（側欄、頂部列）裡，也不包模組的 Provider。
 * 功能模組在 module.tsx 以 publicRoutes 註冊這些路徑（子頁面例如 /login/change-password 由模組在 children 宣告）。
 * 路徑不可與 navItems、standalonePages 重複；沒有模組註冊 /login 時顯示共用外框的備用登入頁。
 */
export const publicPages: PublicPage[] = [
  { path: '/login', label: '登入' },
  { path: '/forgot-password', label: '忘記密碼' },
  { path: '/reset-password', label: '重設密碼' },
]
