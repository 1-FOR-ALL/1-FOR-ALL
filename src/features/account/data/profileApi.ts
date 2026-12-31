import { authorizedRequest } from '../../../auth/authApi'
import { ApiError } from '../../../lib/api/client'

/*
 * 後端模式（設定了 VITE_API_BASE_URL）的個人資料：員工編號、職稱、Email、電話來自 GET /api/auth/me。
 * 共用的登入者資料只有 id、姓名、角色、部門，這幾個欄位由帳號資訊模組自己讀（和 passwordApi 讀 password_changed_at 相同）。
 */

/** 個人資訊頁用的後端欄位；後端回 null 時是空字串（畫面顯示 —） */
export interface ApiProfile {
  employeeNo: string
  jobTitle: string
  email: string
  phone: string
}

const FORMAT_ERROR = '伺服器回應的格式不正確'

/** 可以是 null 的字串欄位；不是字串也不是 null（包含沒有這個欄位）時視為格式錯誤 */
function optionalText(value: unknown): string {
  if (value === null) return ''
  if (typeof value === 'string') return value
  throw new ApiError(0, FORMAT_ERROR)
}

/** 取得登入者自己的個人資料 */
export async function fetchProfile(signal?: AbortSignal): Promise<ApiProfile> {
  const me = await authorizedRequest<unknown>('/api/auth/me', { signal })
  if (typeof me !== 'object' || me === null) throw new ApiError(0, FORMAT_ERROR)
  const data = me as Record<string, unknown>
  if (typeof data.employee_no !== 'string') throw new ApiError(0, FORMAT_ERROR)
  return {
    employeeNo: data.employee_no,
    jobTitle: optionalText(data.job_title),
    email: optionalText(data.email),
    phone: optionalText(data.phone),
  }
}
