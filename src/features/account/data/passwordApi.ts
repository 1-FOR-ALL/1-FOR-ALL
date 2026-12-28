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
 * 上次變更時間（本地時間 ISO，到秒：連續兩次變更在同一分鐘內也比對得出來）：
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
export function changePasswordViaApi(currentPassword: string, newPassword: string): Promise<void> {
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
 * 狀態 0 也包含送出前就讀不到登入憑證（沒有送出），一樣先向後端確認上次變更時間再決定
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

/** 後端模式：送出後無法確認結果、也查不到上次變更時間時的提示 */
export const API_OUTCOME_UNKNOWN = {
  title: '無法確認密碼是否已變更',
  message: '伺服器未能確認結果，新密碼可能已經生效。請稍後到「密碼與隱私」查看上次變更時間，再決定是否重新變更。',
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
