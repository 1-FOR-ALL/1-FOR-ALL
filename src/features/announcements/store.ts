import { parseLocalDateTime } from './validation'
import { getAnnouncementStatus } from './logic'
import type { Announcement } from './types'
import type { AnnouncementFormValues } from './validation'
import { announcementToForm } from './useAnnouncementForm'

interface WriteContext {
  now: Date
  userId: number
}

function newId(now: Date): string {
  return `a-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

/** 表單值轉成資料欄位；立即發布時發布時間為現在 */
export function formToFields(values: AnnouncementFormValues, now: Date) {
  const publish = values.publish_mode === 'now' ? now : (parseLocalDateTime(values.publish_at) ?? now)
  const expire = parseLocalDateTime(values.expire_at) ?? now
  const publish_at = publish.toISOString()
  const expire_at = expire.toISOString()
  return {
    title: values.title.trim(),
    content: values.content.trim(),
    scope: values.scope,
    department_id: values.scope === 'department' && values.department_id ? values.department_id : null,
    publish_at,
    expire_at,
    is_pinned: values.is_pinned,
    status: getAnnouncementStatus({ publish_at, expire_at }, now),
  }
}

/** 新增或重新發布：建立一筆新公告 */
export function createAnnouncement(list: Announcement[], values: AnnouncementFormValues, { now, userId }: WriteContext) {
  const created: Announcement = {
    id: newId(now),
    ...formToFields(values, now),
    created_by: userId,
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
  }
  return { list: [...list, created], created }
}

/**
 * 編輯：已發布的公告只更新下架時間與內文（其他欄位鎖定），排程中的全部更新。
 */
export function updateAnnouncement(list: Announcement[], id: string, values: AnnouncementFormValues, now: Date): Announcement[] {
  return list.map((item) => {
    if (item.id !== id) return item
    const fields = formToFields(values, now)
    if (getAnnouncementStatus(item, now) === 'published') {
      return {
        ...item,
        expire_at: fields.expire_at,
        content: fields.content,
        status: getAnnouncementStatus({ publish_at: item.publish_at, expire_at: fields.expire_at, status: item.status }, now),
        updated_at: now.toISOString(),
      }
    }
    return { ...item, ...fields, updated_at: now.toISOString() }
  })
}

/** 已發布後鎖定、不能再修改的欄位 */
const LOCKED_FIELDS = ['title', 'scope', 'department_id', 'publish_at', 'is_pinned'] as const

/**
 * 草稿是否改動了已發布後鎖定的欄位（標題、範圍、部門、發布時間、置頂）。
 * 與公告目前的值比較：發布時間以表單的分鐘精度比較；範圍為全公司時不比較部門。
 */
export function lockedFieldsChanged(item: Announcement, values: AnnouncementFormValues): boolean {
  const current = announcementToForm(item)
  return LOCKED_FIELDS.some((key) => {
    switch (key) {
      case 'title':
        return values.title.trim() !== current.title
      case 'department_id':
        return values.scope === 'department' && values.department_id !== current.department_id
      case 'publish_at':
        return values.publish_mode !== 'scheduled' || values.publish_at !== current.publish_at
      default:
        return values[key] !== current[key]
    }
  })
}

/** 提前下架：下架時間設為現在 */
export function unpublishAnnouncement(list: Announcement[], id: string, now: Date): Announcement[] {
  return list.map((item) =>
    item.id === id
      ? {
          ...item,
          expire_at: now.toISOString(),
          status: 'expired',
          updated_at: now.toISOString(),
        }
      : item,
  )
}

/** 刪除：從資料移除 */
export function deleteAnnouncement(list: Announcement[], id: string): Announcement[] {
  return list.filter((item) => item.id !== id)
}
