import { departmentLabels } from '../../types'
import type { Announcement } from './types'

export { creatorName, formatDateTime, toLocalInputValue } from '../broadcasts/format'

const pad = (value: number) => String(value).padStart(2, '0')

/** 顯示用日期：2026/12/01（使用者電腦的當地時間） */
export function formatDate(iso: string): string {
  const date = new Date(iso)
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())}`
}

/** 範圍標籤：全公司或部門名稱 */
export function scopeLabel(announcement: Pick<Announcement, 'scope' | 'department_id'>): string {
  return announcement.scope === 'company' || !announcement.department_id ? '全公司' : departmentLabels[announcement.department_id]
}

/** 標題前面加 📌（置頂時） */
export function displayTitle(announcement: Pick<Announcement, 'title' | 'is_pinned'>): string {
  return announcement.is_pinned ? `📌 ${announcement.title}` : announcement.title
}
