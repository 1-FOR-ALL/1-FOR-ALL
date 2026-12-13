import { INITIAL_PASSWORD, profileSeedOf } from './accountMock'

export const ACCOUNT_STORAGE_KEY = 'eip.account.v1'

/** 一位使用者存在 localStorage 的修改；沒有的欄位沿用 mock */
export interface StoredAccount {
  email?: string
  phone?: string
  /** 頭像 data URL；null 表示使用者移除了頭像 */
  avatar?: string | null
  /** 第一個為目前密碼，最多 3 個 */
  passwords?: string[]
  /** 本地時間 ISO，不含時區 */
  passwordChangedAt?: string
}

/** 頁面用的帳號資料：mock 為底、localStorage 覆蓋 */
export interface AccountData {
  employeeNo: string
  jobTitle: string
  email: string
  phone: string
  hireDate: string
  avatar: string | null
  passwords: string[]
  passwordChangedAt: string
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** 寫入失敗的原因：full＝儲存空間不足，blocked＝瀏覽器封鎖本機儲存（或其他無法寫入的情況） */
export type StorageFailure = 'full' | 'blocked'

const STORAGE_FAILURE_MESSAGES: Record<StorageFailure, string> = {
  full: '無法儲存，瀏覽器儲存空間不足',
  blocked: '無法儲存，瀏覽器已封鎖本機儲存',
}

/** localStorage 無法寫入；message 是給使用者看的提示 */
export class AccountStorageError extends Error {
  readonly reason: StorageFailure

  constructor(reason: StorageFailure) {
    super(STORAGE_FAILURE_MESSAGES[reason])
    this.name = 'AccountStorageError'
    this.reason = reason
  }
}

/** 各瀏覽器表示容量不足的例外名稱 */
function isQuotaError(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
}

const PASSWORD_HISTORY = 3

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

/** 只保留型別正確的欄位，其餘忽略 */
function sanitize(value: unknown): StoredAccount | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  const result: StoredAccount = {}
  if (typeof raw.email === 'string') result.email = raw.email
  if (typeof raw.phone === 'string') result.phone = raw.phone
  if (typeof raw.avatar === 'string' || raw.avatar === null) result.avatar = raw.avatar
  if (isStringArray(raw.passwords) && raw.passwords.length > 0) result.passwords = raw.passwords.slice(0, PASSWORD_HISTORY)
  if (typeof raw.passwordChangedAt === 'string') result.passwordChangedAt = raw.passwordChangedAt
  return result
}

/** 解析整份 localStorage 字串；JSON 壞掉或格式不符時回傳空物件 */
export function parseStoredAccounts(raw: string | null): Record<string, StoredAccount> {
  if (raw === null) return {}
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
    const result: Record<string, StoredAccount> = {}
    for (const [id, entry] of Object.entries(value)) {
      const clean = sanitize(entry)
      if (clean) result[id] = clean
    }
    return result
  } catch {
    return {}
  }
}

export function mergeAccount(userId: number, stored: StoredAccount | undefined): AccountData {
  const seed = profileSeedOf(userId)
  return {
    employeeNo: seed.employeeNo,
    jobTitle: seed.jobTitle,
    hireDate: seed.hireDate,
    email: stored?.email ?? seed.email,
    phone: stored?.phone ?? seed.phone,
    avatar: stored?.avatar ?? null,
    passwords: stored?.passwords ?? [INITIAL_PASSWORD],
    passwordChangedAt: stored?.passwordChangedAt ?? seed.passwordChangedAt,
  }
}

export interface AccountStore {
  /** 同一位使用者在資料沒變時回傳同一個物件（給 useSyncExternalStore 用） */
  get(userId: number): AccountData
  /**
   * 合併寫入一位使用者的修改；patch 沒有任何欄位時不寫入。
   * 沒有可用的儲存或寫入失敗時丟出 AccountStorageError，記憶體與畫面不變（不能只改記憶體，否則重新整理後修改就不見了）。
   */
  update(userId: number, patch: StoredAccount): void
  subscribe(listener: () => void): () => void
}

export function createAccountStore(storage: StorageLike | null): AccountStore {
  const listeners = new Set<() => void>()

  /** 讀取儲存內容；沒有可用的儲存或讀取失敗（例如瀏覽器封鎖本機儲存）時回傳 undefined */
  function read(): string | null | undefined {
    // 沒有可用的儲存時只用記憶體資料，不能把讀到的 null 當成其他分頁清空了資料
    if (!storage) return undefined
    try {
      return storage.getItem(ACCOUNT_STORAGE_KEY)
    } catch {
      return undefined
    }
  }

  // 一開始就讀不到：當作沒有存過資料，使用 mock
  let raw = read() ?? null
  let stored = parseStoredAccounts(raw)
  let cache = new Map<number, AccountData>()

  function emit() {
    for (const listener of listeners) listener()
  }

  /** 重新讀取 localStorage（其他分頁可能改過）；內容有變時清掉快取並回傳 true */
  function refresh(): boolean {
    const latest = read()
    // 讀取失敗時保留記憶體中的資料，不當作「被清空」
    if (latest === undefined || latest === raw) return false
    raw = latest
    stored = parseStoredAccounts(latest)
    cache = new Map()
    return true
  }

  // 同一瀏覽器其他分頁改了資料：整個 store 只掛一個監聽，有頁面在讀取時才掛
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== ACCOUNT_STORAGE_KEY) return
    if (refresh()) emit()
  }

  return {
    get(userId) {
      let data = cache.get(userId)
      if (!data) {
        data = mergeAccount(userId, stored[String(userId)])
        cache.set(userId, data)
      }
      return data
    },
    update(userId, patch) {
      if (Object.keys(patch).length === 0) return
      if (!storage) throw new AccountStorageError('blocked')
      // 先合併其他分頁的最新資料，避免用舊資料蓋掉它們剛存的修改
      const changedElsewhere = refresh()
      const key = String(userId)
      const next = { ...stored, [key]: { ...stored[key], ...patch } }
      const text = JSON.stringify(next)
      try {
        storage.setItem(ACCOUNT_STORAGE_KEY, text)
      } catch (error) {
        if (changedElsewhere) emit()
        throw new AccountStorageError(isQuotaError(error) ? 'full' : 'blocked')
      }
      raw = text
      stored = next
      cache.delete(userId)
      emit()
    },
    subscribe(listener) {
      if (listeners.size === 0) {
        // 沒有頁面在讀取的期間可能錯過了其他分頁的修改
        if (refresh()) emit()
        if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)
      }
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0 && typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
      }
    },
  }
}

/** 新密碼放在最前面，保留最近 3 個 */
export function pushPassword(history: string[], password: string): string[] {
  return [password, ...history].slice(0, PASSWORD_HISTORY)
}

let singleton: AccountStore | null = null

/** 安全取得瀏覽器的 localStorage；瀏覽器封鎖本機儲存時，連讀取 localStorage 都會拋出例外，此時回傳 null：畫面顯示 mock 資料，儲存時提示無法儲存 */
export function getBrowserStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function getAccountStore(): AccountStore {
  if (!singleton) singleton = createAccountStore(getBrowserStorage())
  return singleton
}

/** 測試用：換一份 store */
export function setAccountStore(store: AccountStore) {
  singleton = store
}
