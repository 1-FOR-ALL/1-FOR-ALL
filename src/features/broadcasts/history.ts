import { creatorName } from './format'
import type { User } from '../../types'
import type { Broadcast } from './types'

export const HISTORY_PAGE_SIZE = 15

/** 歷史廣播可見範圍：管理員看全部，主管只看自己建立的 */
export function scopeHistory(list: Broadcast[], user: Pick<User, 'id' | 'role'>): Broadcast[] {
  return user.role === 'admin' ? list : list.filter((item) => item.created_by === user.id)
}

/** 搜尋廣播文字或建立者姓名（不分大小寫、包含即符合） */
export function filterHistory(list: Broadcast[], query: string): Broadcast[] {
  const keyword = query.trim().toLowerCase()
  if (!keyword) return list
  return list.filter(
    (item) => item.message.toLowerCase().includes(keyword) || creatorName(item.created_by).toLowerCase().includes(keyword),
  )
}

/** 表格用的短網址：forms.example.com/trip-2027 → forms…/trip-2027 */
export function shortUrl(url: string): string {
  try {
    const parsed = new URL(url)
    const host = parsed.hostname.split('.')[0]
    const last = parsed.pathname.split('/').filter(Boolean).pop()
    return last ? `${host}…/${last}` : parsed.hostname
  } catch {
    return url
  }
}
