import { departmentLabels, type User } from '../../types'

/** 部門名稱；管理員沒有部門時顯示 — */
export function departmentText(user: User): string {
  return user.department ? departmentLabels[user.department] : '—'
}

/** 「部門｜職稱」 */
export function subtitleOf(user: User, jobTitle: string): string {
  return `${departmentText(user)}｜${jobTitle || '—'}`
}
