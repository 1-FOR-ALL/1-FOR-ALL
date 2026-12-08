/** 以個別使用者的本機已讀紀錄判斷示範行程邀請。 */
import type { CalendarEvent } from '../calendar'
import type { User } from '../../../types'

export type ReadInvitations = Record<string, string[]>
const STORAGE_KEY = 'eip.calendar.readInvitations'

// 只有被加入的參與者會收到紅點，建立者不會看到自己的邀請。
export function isUnreadInvitation(event: CalendarEvent, user: User, read: ReadInvitations) {
  return (
    event.scope !== 'personal' &&
    event.creatorId !== user.id &&
    (event.participants?.includes(user.name) ?? false) &&
    !(read[user.id]?.includes(event.id) ?? false)
  )
}

// 無法讀取瀏覽器儲存時，從空白紀錄開始。
export function loadReadInvitations(): ReadInvitations {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {}
    return Object.fromEntries(
      Object.entries(stored).filter(
        ([id, events]) => /^\d+$/.test(id) && Array.isArray(events) && events.every((event) => typeof event === 'string'),
      ),
    )
  } catch {
    return {}
  }
}

// 已讀紀錄隨瀏覽器保留，預覽環境禁止儲存時仍能在當頁清除。
export function saveReadInvitations(read: ReadInvitations) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(read))
  } catch {
    // 當頁由 React 狀態保留。
  }
}
