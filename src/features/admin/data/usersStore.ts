import type { Role } from '../../../types'
import {
  ADMIN_ONLY_TEXT,
  ADMIN_ROLE_ONLY_TEXT,
  applyDraft,
  canEnable,
  canManageUser,
  draftFromUser,
  mergeDraft,
  validateUserDraft,
  type DraftErrors,
} from './rules'
import { newUserUid, nextUserId, parseUsers, serializeUsers, USERS_KEY } from './storage'
import type { AdminUser, AdminUserStatus, StorageLike, UserDraft } from './types'

/**
 * 人員資料的寫入入口：新增、編輯、啟用、停用與第一次寫入種子資料都經過這裡。
 * 「讀取最新存檔 → 檢查規則與操作目標 → 寫入」在同一把跨分頁鎖（Web Locks）裡同步完成，
 * 兩個分頁同時送出時會排隊，後送出的一方一定讀得到先送出的一方寫入的結果。
 */

export const USERS_LOCK = 'eip.admin.users.v1'

/** navigator.locks 的最小介面，測試可換成假的鎖 */
export interface LockManagerLike {
  request: <T>(name: string, callback: () => T | Promise<T>) => Promise<T>
}

/** 瀏覽器的 Web Locks；不支援（例如非 https 網址）時回傳 null */
export function browserLocks(): LockManagerLike | null {
  try {
    const locks = (navigator as Navigator & { locks?: LockManagerLike | null }).locks
    return locks && typeof locks.request === 'function' ? locks : null
  } catch {
    return null
  }
}

let localQueue: Promise<unknown> = Promise.resolve()

/**
 * 在人員資料鎖裡執行 task。沒有 Web Locks 時退回同一分頁內排隊（各分頁之間就不保證，只有舊瀏覽器或非 https 網址會這樣）
 */
export function withUsersLock<T>(task: () => T, locks: LockManagerLike | null = browserLocks()): Promise<T> {
  if (locks) return locks.request(USERS_LOCK, () => task())
  const run = localQueue.then(task)
  localQueue = run.catch(() => undefined)
  return run
}

export const GONE_TEXT = '這位人員已不存在，或人員資料已被其他分頁重設，這次的變更沒有儲存'
export const READ_FAILED_TEXT = '無法讀取瀏覽器儲存，這次的變更沒有儲存，請稍後再試一次'

/** 寫入失敗的原因（容量已滿與其他錯誤分開說明） */
export function saveFailedText(error: unknown): string {
  return error instanceof DOMException && error.name === 'QuotaExceededError'
    ? '瀏覽器儲存空間已滿，這次的變更沒有儲存，請清出空間後再試一次'
    : '瀏覽器拒絕寫入，這次的變更沒有儲存，請稍後再試一次'
}

/** 規則或目標檢查沒通過 */
export type UpdateRefusal =
  | { ok: false; kind: 'invalid'; errors: DraftErrors }
  /** 目標已不存在，或 id 已被重設後的另一位人員使用 */
  | { ok: false; kind: 'gone'; reason: string }
  /** 沒有權限、主管衝突等 */
  | { ok: false; kind: 'blocked'; reason: string }

/** 一次更新：由最新資料算出新的清單，或拒絕 */
export type UpdateStep<T> = (latest: AdminUser[]) => { ok: true; users: AdminUser[]; value: T } | UpdateRefusal

export type UpdateOutcome<T> = (
  | { ok: true; value: T }
  | UpdateRefusal
  /** 檢查通過但沒有寫進儲存，資料維持原樣 */
  | { ok: false; kind: 'saveFailed'; reason: string }
) & {
  /** 畫面該顯示的最新資料：成功時是新清單，失敗時是儲存裡（或記憶體裡）原本的資料 */
  latest: AdminUser[]
}

/**
 * 執行一次更新（呼叫端負責放進 withUsersLock）。
 * storage 為 null 代表瀏覽器從一開始就封鎖儲存：以 memory 為底，結果只存在記憶體。
 * 有 storage 時一律以儲存裡的值為底（不使用記憶體裡可能過時的清單）；存檔被清除時回到種子資料。
 */
export function applyUpdate<T>(storage: StorageLike | null, memory: AdminUser[], step: UpdateStep<T>): UpdateOutcome<T> {
  let latest = memory
  if (storage) {
    try {
      latest = parseUsers(storage.getItem(USERS_KEY))
    } catch {
      return { ok: false, kind: 'saveFailed', reason: READ_FAILED_TEXT, latest: memory }
    }
  }
  const result = step(latest)
  if (!result.ok) return { ...result, latest }
  if (storage) {
    try {
      storage.setItem(USERS_KEY, serializeUsers(result.users))
    } catch (error) {
      return { ok: false, kind: 'saveFailed', reason: saveFailedText(error), latest }
    }
  }
  return { ok: true, value: result.value, latest: result.users }
}

/** 第一次開啟、儲存裡還沒有資料時寫入種子資料，讓其他分頁讀到同一份（同樣放進 withUsersLock） */
export function ensureSeeded(storage: StorageLike | null, memory: AdminUser[]): AdminUser[] {
  if (!storage) return memory
  try {
    const raw = storage.getItem(USERS_KEY)
    if (raw !== null) return parseUsers(raw)
    const seed = parseUsers(null)
    storage.setItem(USERS_KEY, serializeUsers(seed))
    return seed
  } catch {
    return parseUsers(null)
  }
}

/** 找出操作目標：id 相同且 uid 相同（uid 省略時只比 id）；找不到回傳 null */
export function findTarget(users: AdminUser[], id: number, uid?: string): AdminUser | null {
  const user = users.find((item) => item.id === id)
  return user && (!uid || user.uid === uid) ? user : null
}

/** 新增人員：以最新資料檢查欄位與主管規則，通過時給新的 id 與 uid */
export function addUserStep(draft: UserDraft, actorRole: Role): UpdateStep<AdminUser> {
  return (latest) => {
    const errors = validateUserDraft(draft, latest)
    if (draft.role === 'admin' && actorRole !== 'admin') errors.role = ADMIN_ROLE_ONLY_TEXT
    if (Object.keys(errors).length > 0) return { ok: false, kind: 'invalid', errors }
    const user = applyDraft(draft, { id: nextUserId(latest), uid: newUserUid(), status: 'active' })
    return { ok: true, users: [...latest, user], value: user }
  }
}

/**
 * 編輯人員：目標要仍是同一位（uid 相同）且操作者能變更；只套用 draft 與 original 不同的欄位，
 * 不能變更自己的角色與部門（人資部主管改掉就會失去後臺權限）
 */
export function updateUserStep(
  target: { id: number; uid?: string },
  draft: UserDraft,
  original: UserDraft,
  actor: { id: number; role: Role },
): UpdateStep<AdminUser> {
  return (latest) => {
    const existing = findTarget(latest, target.id, target.uid)
    if (!existing) return { ok: false, kind: 'gone', reason: GONE_TEXT }
    if (!canManageUser(actor.role, existing)) return { ok: false, kind: 'blocked', reason: ADMIN_ONLY_TEXT }
    const merged = mergeDraft(original, draft, draftFromUser(existing))
    if (existing.id === actor.id) {
      merged.role = existing.role
      merged.department = existing.department ?? ''
    }
    const errors = validateUserDraft(merged, latest, existing)
    if (merged.role === 'admin' && actor.role !== 'admin') errors.role = ADMIN_ROLE_ONLY_TEXT
    if (Object.keys(errors).length > 0) return { ok: false, kind: 'invalid', errors }
    const user = applyDraft(merged, existing)
    return { ok: true, users: latest.map((item) => (item.id === existing.id ? user : item)), value: user }
  }
}

/** 停用或啟用：目標要仍是同一位且操作者能變更；啟用時套用主管唯一規則 */
export function statusStep(target: { id: number; uid: string }, status: AdminUserStatus, actorRole: Role): UpdateStep<null> {
  return (latest) => {
    const user = findTarget(latest, target.id, target.uid)
    if (!user) return { ok: false, kind: 'gone', reason: GONE_TEXT }
    if (!canManageUser(actorRole, user)) return { ok: false, kind: 'blocked', reason: ADMIN_ONLY_TEXT }
    if (status === 'active') {
      const result = canEnable(user, latest)
      if (!result.ok) return { ok: false, kind: 'blocked', reason: `${result.reason}，請先調整後再啟用` }
    }
    return { ok: true, users: latest.map((item) => (item.id === user.id ? { ...item, status } : item)), value: null }
  }
}
