import { readApiSession, subscribeApiSession, tokenFingerprint } from '../../../auth/apiSession'
import { authorizedRequest } from '../../../auth/authApi'
import { ApiError } from '../../../lib/api/client'
import { toLocalIso } from '../../login/dates'

/*
 * 後端模式（設定了 VITE_API_BASE_URL）的密碼資料：上次變更時間來自 GET /api/auth/me 的 password_changed_at，
 * 變更密碼送到 PUT /api/auth/password。後端沒有「密碼每 3 個月須變更」的規則，後端模式不顯示到期日。
 */

/** 後端接受的密碼長度上限 */
export const API_PASSWORD_MAX_LENGTH = 128

/**
 * 上次變更時間（本地時間 ISO，到秒；只用來顯示，不用來判斷某次送出有沒有成功）：
 * - string：上次變更時間
 * - null：從來沒有改過密碼
 * - undefined：後端沒有提供這個欄位（或格式不正確），不顯示
 */
export type ApiPasswordChangedAt = string | null | undefined

/** 取得登入者自己的上次變更密碼時間 */
export async function fetchPasswordChangedAt(signal?: AbortSignal): Promise<ApiPasswordChangedAt> {
  const me = await authorizedRequest<unknown>('/api/auth/me', { signal })
  if (typeof me !== 'object' || me === null || !('password_changed_at' in me)) return undefined
  const value = (me as { password_changed_at: unknown }).password_changed_at
  if (value === null) return null
  if (typeof value !== 'string') return undefined
  const time = new Date(value)
  return Number.isNaN(time.getTime()) ? undefined : toLocalIso(time, true)
}

/** 變更自己的密碼；目前密碼不正確時後端回 400（不附欄位明細），新密碼未通過驗證時 400 並附上 errors */
function changePasswordViaApi(currentPassword: string, newPassword: string): Promise<void> {
  return authorizedRequest<void>('/api/auth/password', {
    method: 'PUT',
    body: { current_password: currentPassword, new_password: newPassword },
  })
}

/** 後端明確表示目前密碼不正確（400、沒有欄位明細） */
export function isWrongCurrentPassword(error: unknown): boolean {
  return error instanceof ApiError && error.status === 400 && error.errors.length === 0
}

/**
 * 請求失敗、卻無法確定後端有沒有存下新密碼：連不上或回應中斷（狀態 0），以及伺服器或閘道錯誤（5xx）。
 * 後端只提供帳號的上次變更時間，查不到「這一次」送出的結果（其他裝置可能剛好也改過，請求也可能還在後端處理），
 * 所以一律視為結果不明，不用時間判斷成功或失敗
 */
export function isOutcomeUnknown(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status === 0 || error.status >= 500
}

/** 後端模式：舊密碼錯誤的提示；後端把輸錯舊密碼算進登入失敗次數，連續輸錯會暫時鎖定帳號 */
export const API_OLD_PASSWORD_BANNER = {
  title: '舊密碼錯誤',
  message: '請確認舊密碼後重新輸入；連續輸錯多次，帳號會暫時鎖定',
  field: 'current' as const,
}

/** 後端模式：送出後無法確認結果時的提示；新密碼若已生效，用原本的舊密碼重送會被算成輸錯，連續輸錯會鎖定帳號 */
export const API_OUTCOME_UNKNOWN = {
  title: '無法確認密碼是否已變更',
  message: '伺服器未能確認結果，新密碼可能已經生效，請不要再用原本的舊密碼送出。可以登出後先用新密碼登入，登不進去時再用原本的密碼。',
}

/** 送出中的變更密碼請求（依使用者）：離開變更密碼頁再進來，仍等同一個請求，不會再送一次 */
const pendingChanges = new Map<number, Promise<void>>()

/**
 * 已完成、使用者還沒看過的結果（依使用者；failure 為 null 表示成功）。請求完成時先記在這裡，
 * 變更密碼頁顯示了、或使用者在「密碼與隱私」按「知道了」才移除，送出後離開也看得到結果。
 * 只記錯誤物件（狀態碼、訊息），不記輸入的密碼。
 */
export interface PasswordChangeResult {
  failure: { error: unknown } | null
}
const unseenResults = new Map<number, PasswordChangeResult>()

/*
 * 結果不明的鎖：依使用者記下送出時登入憑證的雜湊值（tokenFingerprint，推不回 token）。
 * 這份憑證還在用時，這位使用者的變更密碼頁都鎖住送出；重新整理、其他分頁也一樣（存在 localStorage）。
 * 重新登入（換了一份憑證）表示已經用其中一組密碼登入確認過，鎖自動失效。
 * 寫不進 localStorage 時只鎖目前頁面（記憶體）。
 */
export const OUTCOME_UNKNOWN_KEY = 'eip.account.passwordOutcomeUnknown.v1'
const lockedInPage = new Map<number, string>()

function readStoredLocks(): Record<string, unknown> {
  try {
    const raw = window.localStorage.getItem(OUTCOME_UNKNOWN_KEY)
    const data: unknown = raw ? JSON.parse(raw) : {}
    return typeof data === 'object' && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function writeStoredLocks(locks: Record<string, unknown>) {
  try {
    if (Object.keys(locks).length === 0) window.localStorage.removeItem(OUTCOME_UNKNOWN_KEY)
    else window.localStorage.setItem(OUTCOME_UNKNOWN_KEY, JSON.stringify(locks))
  } catch {
    // 寫不進去：只靠目前頁面的記憶體鎖住
  }
}

/** 這個頁面目前用的登入憑證的雜湊值；沒有可用的憑證時為空字串 */
function currentFingerprint(): string {
  const session = readApiSession()
  return session ? tokenFingerprint(session.token) : ''
}

/**
 * 這位使用者有沒有結果不明、還沒重新登入確認的變更密碼請求。
 * 記下的憑證已經不是目前這一份（重新登入過）時清掉，不再鎖住；暫時讀不到憑證時照樣鎖住
 */
export function isPasswordChangeLocked(userId: number): boolean {
  const stored = readStoredLocks()[userId]
  const locked = [lockedInPage.get(userId), typeof stored === 'string' ? stored : undefined].filter((value) => value !== undefined)
  if (locked.length === 0) return false
  const current = currentFingerprint()
  if (current === '' || locked.includes(current)) return true
  lockedInPage.delete(userId)
  if (stored !== undefined) {
    const rest = { ...readStoredLocks() }
    delete rest[userId]
    writeStoredLocks(rest)
  }
  return false
}

const resultListeners = new Set<() => void>()
const emitResult = () => {
  for (const listener of [...resultListeners]) listener()
}

/** 送出狀態、結果或鎖有變化（含其他分頁鎖住、重新登入）時通知；回傳取消訂閱的函式 */
export function subscribePasswordChange(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === OUTCOME_UNKNOWN_KEY) listener()
  }
  // 登入憑證換了（重新登入）時鎖可能失效：subscribeApiSession 也會收到其他分頁的變更
  resultListeners.add(listener)
  const unsubscribeSession = subscribeApiSession(listener)
  window.addEventListener('storage', onStorage)
  return () => {
    resultListeners.delete(listener)
    unsubscribeSession()
    window.removeEventListener('storage', onStorage)
  }
}

/**
 * 送出變更密碼。請求完成前同一位使用者的變更密碼頁都鎖住送出（見 pendingPasswordChange）。
 * 完成時記下結果等使用者看過（見 unseenPasswordChange）；結果不明時鎖住、直到重新登入（見 isPasswordChangeLocked）；
 * 成功時通知「密碼與隱私」重新取得上次變更時間。使用者已離開變更密碼頁也一樣。
 */
export function sendPasswordChange(userId: number, currentPassword: string, newPassword: string): Promise<void> {
  const fingerprint = currentFingerprint()
  const settle = (failure: { error: unknown } | null) => {
    if (failure && isOutcomeUnknown(failure.error) && fingerprint !== '') {
      // 結果不明：由鎖住時的提示告知（重新登入後鎖失效，也不再需要提示），不另外記成還沒看過的結果
      lockedInPage.set(userId, fingerprint)
      writeStoredLocks({ ...readStoredLocks(), [userId]: fingerprint })
      unseenResults.delete(userId)
    } else unseenResults.set(userId, { failure })
    if (pendingChanges.get(userId) === request) pendingChanges.delete(userId)
    emitResult()
  }
  const request: Promise<void> = changePasswordViaApi(currentPassword, newPassword).then(
    () => {
      settle(null)
      notifyPasswordChanged()
    },
    (error: unknown) => {
      settle({ error })
      throw error
    },
  )
  pendingChanges.set(userId, request)
  emitResult()
  // 頁面已經離開、沒有人等結果時，失敗不算未處理的錯誤；結果留在 unseenResults
  request.catch(() => {})
  return request
}

/** 這位使用者還沒完成的變更密碼請求；沒有時為 undefined */
export function pendingPasswordChange(userId: number): Promise<void> | undefined {
  return pendingChanges.get(userId)
}

/** 已完成、使用者還沒看過的結果；沒有時為 undefined */
export function unseenPasswordChange(userId: number): PasswordChangeResult | undefined {
  return unseenResults.get(userId)
}

/** 使用者已看過這個結果（變更密碼頁顯示了，或在密碼與隱私按了知道了） */
export function markPasswordChangeSeen(userId: number, result: PasswordChangeResult) {
  if (unseenResults.get(userId) !== result) return
  unseenResults.delete(userId)
  emitResult()
}

/** 測試用：清掉只存在目前頁面的送出狀態，模擬重新整理（localStorage 裡的鎖保留） */
export function forgetPasswordChangesInPage() {
  pendingChanges.clear()
  unseenResults.clear()
  lockedInPage.clear()
}

const listeners = new Set<() => void>()

/** 這個分頁剛變更了密碼：通知保持掛載的「密碼與隱私」重新取得上次變更時間 */
export function notifyPasswordChanged() {
  for (const listener of [...listeners]) listener()
}

export function onPasswordChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
