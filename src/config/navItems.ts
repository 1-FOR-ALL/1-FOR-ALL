import type { NavItem, Role, StandalonePage } from '../types'

const ALL: Role[] = ['admin', 'manager', 'employee']
const MANAGERS: Role[] = ['admin', 'manager']
const ADMIN: Role[] = ['admin']

/**
 * 左側導覽列的唯一設定來源：側欄與路由守衛都讀這份資料。
 * 要新增選單項目，只要在這裡多加一筆。順序即顯示順序。
 */
export const navItems: NavItem[] = [
  { group: '工作台', label: '首頁', path: '/', roles: ALL, dot: 'teal-200' },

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
