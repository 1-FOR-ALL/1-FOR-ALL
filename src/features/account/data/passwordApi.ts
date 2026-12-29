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
 * 送出變更密碼。請求完成前同一位使用者的變更密碼頁都鎖住送出（見 pendingPasswordChange）；
 * 成功時通知「密碼與隱私」重新取得上次變更時間（使用者已離開變更密碼頁也一樣）
 */
export function sendPasswordChange(userId: number, currentPassword: string, newPassword: string): Promise<void> {
  const request = changePasswordViaApi(currentPassword, newPassword)
    .then(notifyPasswordChanged)
    .finally(() => {
      if (pendingChanges.get(userId) === request) pendingChanges.delete(userId)
    })
  pendingChanges.set(userId, request)
  // 頁面已經離開、沒有人等結果時，失敗不算未處理的錯誤；再進來的頁面會用 pendingPasswordChange 接手
  request.catch(() => {})
  return request
}

/** 這位使用者還沒完成的變更密碼請求；沒有時為 undefined */
export function pendingPasswordChange(userId: number): Promise<void> | undefined {
  return pendingChanges.get(userId)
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
