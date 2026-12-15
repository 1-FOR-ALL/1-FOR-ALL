import { departmentLabels, roleLabels } from '../../../types'
import { seedUsers } from './seed'
import type { AdminUser, StorageLike } from './types'

export const USERS_KEY = 'eip.admin.users.v1'

/**
 * 取得瀏覽器的 localStorage／sessionStorage；瀏覽器封鎖儲存時連讀取 window.localStorage 都會拋錯，這時回傳 null，
 * 後臺改成只存在記憶體。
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

/** 由存檔字串解析人員清單；缺值、不是 JSON、version 不是 1、users 不是人員陣列時回傳種子資料 */
export function parseUsers(raw: string | null): AdminUser[] {
  if (!raw) return seedUsers()
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') {
      const { version, users } = parsed as { version?: unknown; users?: unknown }
      if (version === 1 && Array.isArray(users) && users.every(isAdminUser)) {
        return users.map((user) => (user.uid ? user : { ...user, uid: `legacy-${user.id}` }))
      }
    }
  } catch {
    // 存檔壞掉時改用種子資料
  }
  return seedUsers()
}

export function loadUsers(storage: StorageLike | null): AdminUser[] {
  return parseUsers(readItem(storage, USERS_KEY))
}

/** 存檔字串 { version: 1, users } */
export function serializeUsers(users: AdminUser[]): string {
  return JSON.stringify({ version: 1, users })
}

export function saveUsers(storage: StorageLike | null, users: AdminUser[]): boolean {
  return writeItem(storage, USERS_KEY, serializeUsers(users))
}

/** 新增人員的 uid：只要不和其他人員重複（不用 crypto.randomUUID，非 https 網址沒有這個函式） */
export function newUserUid(): string {
  return `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** 新增人員的 id：目前最大 id + 1 */
export function nextUserId(users: AdminUser[]): number {
  return users.reduce((max, user) => Math.max(max, user.id), 0) + 1
}
