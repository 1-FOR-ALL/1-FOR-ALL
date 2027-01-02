import { authorizedRequest } from '../../../auth/authApi'
import { ApiError } from '../../../lib/api/client'
import { toLocalIso } from '../../login/dates'
import type { LoginRecord } from './accountMock'
import { deviceLabel } from './userAgent'

/*
 * 後端模式（設定了 VITE_API_BASE_URL）的登入紀錄：GET /api/auth/me/login-records（F2E05_projectData#23）。
 * 只回傳本人的紀錄，新的在前；每筆 { id, logged_in_at, user_agent, ip, success }，user_agent 與 ip 可能是 null。
 */

/** 畫面顯示的筆數，也是送給後端的 limit */
export const LOGIN_RECORDS_LIMIT = 7

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function localTime(value: unknown): string {
  if (typeof value !== 'string') return ''
  const time = new Date(value)
  return Number.isNaN(time.getTime()) ? '' : toLocalIso(time)
}

function toLoginRecord(item: Record<string, unknown>): LoginRecord {
  const ip = typeof item.ip === 'string' ? item.ip.trim() : ''
  return {
    id: typeof item.id === 'string' || typeof item.id === 'number' ? String(item.id) : undefined,
    time: localTime(item.logged_in_at),
    device: deviceLabel(typeof item.user_agent === 'string' ? item.user_agent : null),
    ip: ip || '—',
    // 只有明確的 true 算成功，其他值一律當失敗，不把看不懂的紀錄顯示成成功
    status: item.success === true ? 'success' : 'failed',
  }
}

/** 取得登入者自己最近的登入紀錄，順序照後端（新的在前），最多 LOGIN_RECORDS_LIMIT 筆；data 不是陣列時丟狀態 0 的 ApiError */
export async function fetchLoginRecords(signal?: AbortSignal): Promise<LoginRecord[]> {
  const data = await authorizedRequest<unknown>(`/api/auth/me/login-records?limit=${LOGIN_RECORDS_LIMIT}`, { signal })
  if (!Array.isArray(data)) throw new ApiError(0, '伺服器回應的格式不正確')
  return data.filter(isRecord).slice(0, LOGIN_RECORDS_LIMIT).map(toLoginRecord)
}

/** 後端表示這個帳號還沒完成強制改密碼，查不到登入紀錄 */
export function isPasswordChangeRequired(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403 && error.code === 'PASSWORD_CHANGE_REQUIRED'
}
