/** 以個別使用者的本機已讀紀錄判斷示範行程通知。 */
import type { CalendarEvent } from '../calendar'
import type { User } from '../../../types'

export type ReadInvitations = Record<string, string[]>
const LEGACY_KEY = 'eip.calendar.readInvitations'
const ENTRY_PREFIX = 'eip.calendar.readInvitation:'

// 全公司行程通知所有同事，部門行程只通知受邀者，建立者不會收到自己的通知。
export function isUnreadInvitation(event: CalendarEvent, user: User, read: ReadInvitations) {
  return (
    (event.scope === 'company' || (event.scope === 'department' && (event.participants?.includes(user.name) ?? false))) &&
    event.creatorId !== user.id &&
    !(read[user.id]?.includes(event.id) ?? false)
  )
}

// 讀取舊版的整份紀錄，保留更新前的已讀狀態。
function loadLegacyReadInvitations(): ReadInvitations {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? '{}')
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

// 從儲存鍵讀出使用者與行程，其他功能的鍵不參與行事曆同步。
function parseReadKey(key: string) {
  if (!key.startsWith(ENTRY_PREFIX)) return undefined
  const match = /^(\d+):(.+)$/.exec(key.slice(ENTRY_PREFIX.length))
  return match ? { userId: match[1], eventId: match[2] } : undefined
}

// 新增一筆已讀，同一筆已存在時保留原狀態。
export function addReadInvitation(read: ReadInvitations, userId: string, eventId: string): ReadInvitations {
  const entries = read[userId] ?? []
  return entries.includes(eventId) ? read : { ...read, [userId]: [...entries, eventId] }
}

// 讀取單筆紀錄並與舊格式合併，舊格式損壞時仍可讀取新紀錄。
export function loadReadInvitations(): ReadInvitations {
  let read = loadLegacyReadInvitations()
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index)
      if (!key) continue
      const entry = parseReadKey(key)
      if (entry && localStorage.getItem(key) === '1') read = addReadInvitation(read, entry.userId, entry.eventId)
    }
  } catch {
    // 瀏覽器限制儲存時，當頁仍可使用已載入的狀態。
  }
  return read
}

// 每筆邀請獨立寫入，避免另一個分頁的舊狀態覆寫其他已讀。
export function saveReadInvitation(userId: number, eventId: string) {
  try {
    localStorage.setItem(`${ENTRY_PREFIX}${userId}:${eventId}`, '1')
  } catch {
    // 當頁由 React 狀態保留。
  }
}

// 收到其他分頁新增的已讀時，只更新對應的使用者與行程。
export function subscribeToReadInvitations(onRead: (userId: string, eventId: string) => void) {
  const onStorage = ({ key, newValue, storageArea }: StorageEvent) => {
    if (newValue !== '1' || !key || storageArea !== localStorage) return
    const entry = parseReadKey(key)
    if (entry) onRead(entry.userId, entry.eventId)
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}
