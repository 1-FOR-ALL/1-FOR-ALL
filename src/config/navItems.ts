import type { NavItem, Role } from '../types'

const ALL: Role[] = ['admin', 'manager', 'employee']
const MANAGERS: Role[] = ['admin', 'manager']
const ADMIN: Role[] = ['admin']
/** 公告區：主管改從公告管理看公告，所以沒有公告區 */
const BOARD_READERS: Role[] = ['admin', 'employee']

/**
 * 左側導覽列的唯一設定來源：側欄與路由守衛都讀這份資料。
 * 要新增選單項目，只要在這裡多加一筆。順序即顯示順序。
 */
export const navItems: NavItem[] = [
  { group: '工作台', label: '首頁', path: '/', roles: ALL, dot: 'teal-200' },

  { group: '公司共用', label: '公告區', path: '/announcements', roles: BOARD_READERS, dot: 'teal-200' },
  { group: '公司共用', label: '公告管理', path: '/announcements/manage', roles: MANAGERS, dot: 'teal-300', matchNested: true },
  { group: '公司共用', label: '廣播管理', path: '/broadcasts', roles: MANAGERS, dot: 'teal-300', matchNested: true },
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
