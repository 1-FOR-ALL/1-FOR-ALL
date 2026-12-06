import type { User } from '../types'

/**
 * 寫死的 mock 使用者，後端提供使用者 API 後改由 API 取得。
 * 1 位管理員，加上 5 個部門各 1 位主管、2 位員工，共 16 人。
 */
export const mockUsers: User[] = [
  { id: 1, name: '張雅婷', role: 'admin', department: null },

  { id: 2, name: '李美玲', role: 'manager', department: 'hr' },
  { id: 3, name: '黃怡君', role: 'employee', department: 'hr' },
  { id: 4, name: '吳承翰', role: 'employee', department: 'hr' },

  { id: 5, name: '劉建宏', role: 'manager', department: 'finance' },
  { id: 6, name: '蔡佩珊', role: 'employee', department: 'finance' },
  { id: 7, name: '鄭宇軒', role: 'employee', department: 'finance' },

  { id: 8, name: '陳志豪', role: 'manager', department: 'sales' },
  { id: 9, name: '王小明', role: 'employee', department: 'sales' },
  { id: 10, name: '林冠宇', role: 'employee', department: 'sales' },

  { id: 11, name: '楊淑芬', role: 'manager', department: 'marketing' },
  { id: 12, name: '許家豪', role: 'employee', department: 'marketing' },
  { id: 13, name: '謝欣怡', role: 'employee', department: 'marketing' },

  { id: 14, name: '郭俊傑', role: 'manager', department: 'it' },
  { id: 15, name: '洪詩涵', role: 'employee', department: 'it' },
  { id: 16, name: '曾柏翰', role: 'employee', department: 'it' },
]

export const DEFAULT_USER_ID = 1
