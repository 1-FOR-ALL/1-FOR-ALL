import { authorizedRequest } from '../../../auth/authApi'
import { ApiError } from '../../../lib/api/client'

/*
 * 後端模式（設定了 VITE_API_BASE_URL）的個人資料：員工編號、職稱、Email、電話、頭像來自 GET /api/auth/me。
 * 共用的登入者資料只有 id、姓名、角色、部門，這幾個欄位由帳號資訊模組自己讀（和 passwordApi 讀 password_changed_at 相同）。
 * 本人可以改電話（PATCH /api/auth/me）、上傳與移除頭像（PUT／DELETE /api/auth/me/avatar）。
 */

/** 個人資訊頁用的後端欄位；文字欄位後端回 null 時是空字串（畫面顯示 —） */
export interface ApiProfile {
  employeeNo: string
  jobTitle: string
  email: string
  phone: string
  /** 頭像的短效網址（約 5 分鐘後失效，每次讀取都不同），不可保存；沒有頭像時為 null */
  avatarUrl: string | null
}

const FORMAT_ERROR = '伺服器回應的格式不正確'

/** 可以是 null 的字串欄位；不是字串也不是 null（包含沒有這個欄位）時視為格式錯誤 */
function optionalText(value: unknown): string {
  if (value === null) return ''
  if (typeof value === 'string') return value
  throw new ApiError(0, FORMAT_ERROR)
}

/** GET /api/auth/me 與 PATCH /api/auth/me 的回應 */
function parseProfile(me: unknown): ApiProfile {
  if (typeof me !== 'object' || me === null) throw new ApiError(0, FORMAT_ERROR)
  const data = me as Record<string, unknown>
  if (typeof data.employee_no !== 'string') throw new ApiError(0, FORMAT_ERROR)
  if (data.avatar_url !== null && typeof data.avatar_url !== 'string') throw new ApiError(0, FORMAT_ERROR)
  return {
    employeeNo: data.employee_no,
    jobTitle: optionalText(data.job_title),
    email: optionalText(data.email),
    phone: optionalText(data.phone),
    avatarUrl: data.avatar_url,
  }
}

/** 取得登入者自己的個人資料 */
export async function fetchProfile(signal?: AbortSignal): Promise<ApiProfile> {
  return parseProfile(await authorizedRequest<unknown>('/api/auth/me', { signal }))
}

/** 修改自己的電話；null 表示清除。格式（09XX-XXX-XXX）由呼叫端先檢查，後端不符時回 400 */
export async function updatePhone(phone: string | null): Promise<ApiProfile> {
  return parseProfile(await authorizedRequest<unknown>('/api/auth/me', { method: 'PATCH', body: { phone } }))
}

const IMAGE_DATA_URL = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/]*={0,2})$/

/**
 * 上傳頭像（裁切後的 data URL），回傳新的頭像網址。
 * 不是 JPEG／PNG 的 base64 data URL 時不送出，丟出和後端相同的 INVALID_UPLOAD，由頁面顯示相同的提示。
 */
export async function uploadAvatar(dataUrl: string): Promise<string> {
  const match = IMAGE_DATA_URL.exec(dataUrl)
  if (!match) throw new ApiError(400, '頭像檔案無法上傳', 'INVALID_UPLOAD')
  const [, type, base64] = match
  const binary = atob(base64)
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
  const form = new FormData()
  form.append('file', new File([bytes], type === 'image/png' ? 'avatar.png' : 'avatar.jpg', { type }))
  const data = await authorizedRequest<unknown>('/api/auth/me/avatar', { method: 'PUT', body: form })
  if (typeof data !== 'object' || data === null) throw new ApiError(0, FORMAT_ERROR)
  const url = (data as Record<string, unknown>).avatar_url
  if (typeof url !== 'string') throw new ApiError(0, FORMAT_ERROR)
  return url
}

/** 移除頭像；本來就沒有頭像也算成功 */
export async function removeAvatar(): Promise<void> {
  await authorizedRequest<unknown>('/api/auth/me/avatar', { method: 'DELETE' })
}
