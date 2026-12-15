import { departmentLabels, roleLabels } from '../../../types'
import { seedUsers } from './seed'
import type { AdminUser, StorageLike } from './types'

/**
 * 取得瀏覽器的 localStorage／sessionStorage（後臺只用 sessionStorage 保存頁籤與草稿）；瀏覽器封鎖儲存時連讀取
 * window.sessionStorage 都會拋錯，這時回傳 null，頁籤改成只存在記憶體。
 */
export function browserStorage(kind: 'localStorage' | 'sessionStorage'): StorageLike | null {
  try {
    return window[kind]
  } catch {
    return null
  }
}

/** 讀取失敗時回傳 null（不拋錯） */
export function readItem(storage: StorageLike | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null
  } catch {
    return null
  }
}

/** 寫入成功回傳 true；沒有 storage、封鎖或容量已滿時回傳 false */
export function writeItem(storage: StorageLike | null, key: string, value: string): boolean {
  if (!storage) return false
  try {
    storage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

function isAdminUser(value: unknown): value is AdminUser {
  if (!value || typeof value !== 'object') return false
  const user = value as Record<string, unknown>
  const text = (key: string) => typeof user[key] === 'string'
  return (
    Number.isInteger(user.id) &&
    (user.uid === undefined || (typeof user.uid === 'string' && user.uid !== '')) &&
    text('name') &&
    typeof user.role === 'string' &&
    user.role in roleLabels &&
    (user.role === 'admin' ? user.department === null : typeof user.department === 'string' && user.department in departmentLabels) &&
    text('jobTitle') &&
    text('email') &&
    text('phone') &&
    (user.status === 'active' || user.status === 'disabled')
  )
}

/** 存檔的格式 { version: 1, users } */
export interface UsersRecord {
  version: 1
  users: AdminUser[]
}

/**
 * 由存檔取出人員清單；沒有存檔、格式不符（不是物件、version 不是 1、users 不是人員陣列）時回傳種子資料。
 * 沒有 uid 的人員補上 `legacy-<id>`
 */
export function usersFromRecord(record: unknown): AdminUser[] {
  if (record && typeof record === 'object') {
    const { version, users } = record as { version?: unknown; users?: unknown }
    if (version === 1 && Array.isArray(users) && users.every(isAdminUser)) {
      return users.map((user) => (user.uid ? user : { ...user, uid: `legacy-${user.id}` }))
    }
  }
  return seedUsers()
}

export function toRecord(users: AdminUser[]): UsersRecord {
  return { version: 1, users }
}

/** 新增人員的 uid：只要不和其他人員重複（不用 crypto.randomUUID，非 https 網址沒有這個函式） */
export function newUserUid(): string {
  return `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** 新增人員的 id：目前最大 id + 1 */
export function nextUserId(users: AdminUser[]): number {
  return users.reduce((max, user) => Math.max(max, user.id), 0) + 1
}
