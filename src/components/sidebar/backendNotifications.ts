import type { BackendNotification, FeatureNotification, NotificationFormatter } from '../../app/featureModules'
import { authorizedRequest } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'

/** 鈴鐺只顯示最近 30 筆，後端也只讀這麼多 */
export const BACKEND_NOTIFICATION_LIMIT = 30

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value))

/** 後端的 id（bigint 以字串回傳）轉成字串；不是字串或數字時回傳 null */
function idText(value: unknown): string | null {
  if (typeof value === 'string' && value !== '') return value
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : null
}

const textOrNull = (value: unknown) => (typeof value === 'string' ? value : null)

function toActor(value: unknown): BackendNotification['actor'] {
  if (!isRecord(value)) return null
  const id = idText(value.id)
  if (id === null || typeof value.name !== 'string') return null
  return { id, name: value.name, department: textOrNull(value.department), jobGrade: textOrNull(value.job_grade) }
}

/**
 * GET /api/notifications 的 data 轉成 BackendNotification。
 * 回應不是陣列時丟出狀態 0 的 ApiError（當作讀取失敗）；缺 id、type、title 或有效 created_at 的單筆略過，不讓一則壞資料擋掉整份清單。
 */
export function parseBackendNotifications(raw: unknown): BackendNotification[] {
  if (!Array.isArray(raw)) throw new ApiError(0, '伺服器回應的格式不正確')
  return raw.flatMap((item): BackendNotification[] => {
    if (!isRecord(item)) return []
    const id = idText(item.id)
    if (id === null || typeof item.type !== 'string' || typeof item.title !== 'string' || !isTime(item.created_at)) return []
    return [
      {
        id,
        type: item.type,
        title: item.title,
        targetId: idText(item.target_id),
        data: isRecord(item.data) ? item.data : {},
        actor: toActor(item.actor),
        isRead: item.is_read === true,
        createdAt: item.created_at,
      },
    ]
  })
}

/**
 * 一則後端通知在鈴鐺上的項目：有模組註冊這個 type 時用模組的文字，
 * 沒有註冊、函式回傳 null、拋錯或回傳的標題不是字串時用後端的 title。id 是後端 id，前綴由鈴鐺加上。
 */
export function toBellNotification(
  notice: BackendNotification,
  formatters: Readonly<Record<string, NotificationFormatter>>,
): FeatureNotification {
  const fallback = { id: notice.id, title: notice.title, time: notice.createdAt }
  const format = Object.hasOwn(formatters, notice.type) ? formatters[notice.type] : undefined
  if (!format) return fallback
  try {
    const display = format(notice)
    if (!display || typeof display.title !== 'string') return fallback
    return {
      ...fallback,
      title: display.title,
      ...(typeof display.detail === 'string' && { detail: display.detail }),
      ...(typeof display.message === 'string' && { message: display.message }),
    }
  } catch {
    return fallback
  }
}

/** 讀取目前登入者最近 30 筆通知（新的在前） */
export async function fetchBackendNotifications(signal?: AbortSignal): Promise<BackendNotification[]> {
  return parseBackendNotifications(await authorizedRequest<unknown>(`/api/notifications?limit=${BACKEND_NOTIFICATION_LIMIT}`, { signal }))
}

/** 把目前登入者的通知全部標成已讀 */
export async function markAllNotificationsRead(signal?: AbortSignal): Promise<void> {
  await authorizedRequest<void>('/api/notifications/read-all', { method: 'PUT', signal })
}
