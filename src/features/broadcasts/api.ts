import { authorizedRequest } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'
import type { Cancelled, EndOutcome, Failed, PublishOutcome, UpdateOutcome } from './broadcastsContext'
import type { Broadcast, BroadcastStatus, EndReason } from './types'
import { parseLocalDateTime, type BroadcastFormErrors, type BroadcastFormField, type BroadcastFormValues } from './validation'

/**
 * 後端 /api/broadcasts 的呼叫（後端模式的資料層 ApiBroadcastsProvider 使用）。
 * 讀取：回傳轉好的 Broadcast 清單，失敗時丟出 ApiError。
 * 寫入：把後端的回應轉成頁面看得懂的結果（broadcastsContext 的 Outcome），不丟出例外；頁面不直接看狀態碼。
 */

const BASE = '/api/broadcasts'

const STATUSES: readonly BroadcastStatus[] = ['scheduled', 'live', 'ended']
const END_REASONS: readonly EndReason[] = ['expired', 'ended_early', 'replaced']

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value))
const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null)

/** 後端的一筆廣播轉成 Broadcast：id 轉字串、created_by 轉數字（後端的 bigint 以字串回傳）；格式不對時回傳 null */
function toBroadcast(raw: unknown): Broadcast | null {
  if (!isRecord(raw)) return null
  const { id, message, status, start_at, end_at, created_by } = raw
  if (typeof id !== 'string' && typeof id !== 'number') return null
  if (typeof message !== 'string' || !isTime(start_at) || !isTime(end_at)) return null
  if (!STATUSES.includes(status as BroadcastStatus)) return null
  const createdBy = Number(created_by)
  if (created_by === null || created_by === '' || !Number.isFinite(createdBy)) return null
  return {
    id: String(id),
    message,
    button_text: textOrNull(raw.button_text),
    link_url: textOrNull(raw.link_url),
    start_at,
    end_at,
    status: status as BroadcastStatus,
    // 狀態由後端用它的時間判斷，畫面直接採用（見 getBroadcastStatus）
    status_from_server: true,
    ended_at: isTime(raw.ended_at) ? raw.ended_at : null,
    end_reason: END_REASONS.includes(raw.end_reason as EndReason) ? (raw.end_reason as EndReason) : null,
    created_by: createdBy,
    created_by_name: typeof raw.created_by_name === 'string' && raw.created_by_name ? raw.created_by_name : undefined,
    created_at: isTime(raw.created_at) ? raw.created_at : start_at,
    updated_at: isTime(raw.updated_at) ? raw.updated_at : start_at,
  }
}

const BAD_FORMAT = '伺服器回應的格式不正確'

function toBroadcastList(raw: unknown): Broadcast[] {
  if (!Array.isArray(raw)) throw new ApiError(0, BAD_FORMAT)
  return raw.map((item) => {
    const broadcast = toBroadcast(item)
    if (!broadcast) throw new ApiError(0, BAD_FORMAT)
    return broadcast
  })
}

/** 播放中的廣播（所有登入者都能讀） */
export async function fetchLive(signal?: AbortSignal): Promise<Broadcast[]> {
  return toBroadcastList(await authorizedRequest<unknown>(BASE, { signal }))
}

/** 播放中＋排程中的廣播（管理員與主管） */
export async function fetchManage(signal?: AbortSignal): Promise<Broadcast[]> {
  return toBroadcastList(await authorizedRequest<unknown>(`${BASE}/manage`, { signal }))
}

/** 已下線的廣播：管理員看全部、主管只看自己建立的（由後端決定），最多 200 筆；q 搜尋廣播文字或建立者姓名 */
export async function fetchHistory(q: string, signal?: AbortSignal): Promise<Broadcast[]> {
  const keyword = q.trim()
  return toBroadcastList(
    await authorizedRequest<unknown>(`${BASE}/history${keyword ? `?q=${encodeURIComponent(keyword)}` : ''}`, { signal }),
  )
}

const CANCELLED: Cancelled = { ok: false, reason: 'cancelled' }
/** 請求送出後才取消：後端可能已經完成 */
const CANCELLED_AFTER_SENT: Cancelled = { ok: false, reason: 'cancelled', sent: true }
const failed = (message: string): Failed => ({ ok: false, reason: 'failed', message })
/** 請求可能已經送到後端，無法確認有沒有完成：提醒先查看目前的廣播，避免重複送出 */
const uncertain = (cause: string): Failed => ({
  ok: false,
  reason: 'failed',
  uncertain: true,
  message: `${cause}，無法確認是否已經完成，請先查看目前的廣播，再決定要不要重試`,
})
/** 狀態 0 之中確定還沒送出請求的情況（訊息來自共用的 API 層） */
const NOT_SENT = ['登入憑證', '尚未設定後端網址']
const invalid = (errors: BroadcastFormErrors): { ok: false; reason: 'invalid'; errors: BroadcastFormErrors; startLocked?: true } => ({
  ok: false,
  reason: 'invalid',
  errors,
})

const SERVER_ERROR = '伺服器發生錯誤，請稍後再試'
/** 5xx：後端（或中間的閘道）出錯時可能已經寫入，和連線中斷一樣無法確認 */
const SERVER_ERROR_CAUSE = '伺服器發生錯誤'

/** 後端欄位驗證失敗（400 的 errors 明細）時各欄位顯示的文字；後端的訊息是英文，不直接顯示 */
const FIELD_MESSAGES: Record<BroadcastFormField, string> = {
  message: '廣播文字不符規定',
  button_text: '按鈕文字不符規定',
  link_url: '連結格式不正確',
  start_at: '開始時間格式不正確',
  end_at: '結束時間格式不正確',
}

const cleanOptional = (value: string): string | null => value.trim() || null
/** datetime-local 的值轉成帶時區的 ISO 8601；空白或格式錯誤回傳 null */
const toIso = (value: string): string | null => parseLocalDateTime(value)?.toISOString() ?? null

const isAbort = (error: unknown, signal?: AbortSignal) =>
  signal?.aborted === true || (error instanceof DOMException && error.name === 'AbortError')

/**
 * 發布、編輯、提前結束共用的失敗對應（各操作自己的代碼先在呼叫端處理）。
 * values 是這次送出的表單值（編輯時是套用到原始值之後的完整內容），用來決定同一個代碼要顯示哪一句。
 */
function writeFailure(
  error: unknown,
  values: BroadcastFormValues | null,
  signal?: AbortSignal,
): Cancelled | Failed | ReturnType<typeof invalid> {
  // 呼叫端在送出前已經檢查過 signal：走到這裡表示請求送出之後才取消
  if (isAbort(error, signal)) return CANCELLED_AFTER_SENT
  if (!(error instanceof ApiError)) return failed(SERVER_ERROR)
  // 狀態 0 的訊息已經是中文。暫時讀不到登入憑證時請求還沒送出；
  // 連線中斷、逾時、回應看不懂時後端可能已經完成，認不出來的情況也當成無法確認
  if (error.status === 0) return NOT_SENT.some((text) => error.message.includes(text)) ? failed(error.message) : uncertain(error.message)
  // 登出與導向登入頁由共用登入狀態處理，這裡只負責提示
  if (error.status === 401) return failed('登入已失效，請重新登入')
  if (error.status === 403) return failed('沒有權限執行這個操作')
  switch (error.code) {
    case 'START_IN_PAST':
      return invalid({ start_at: '開始時間不可早於現在' })
    case 'ALREADY_STARTED':
      // 畫面的清單還沒更新成播放中：除了欄位錯誤，另外標記起來讓編輯頁在表單上說明
      return { ...invalid({ start_at: '廣播已開始播放，開始時間不能再修改' }), startLocked: true }
    case 'INVALID_PERIOD': {
      // 後端用同一個代碼表示「結束時間已過」和「結束時間不晚於開始時間」。用表單自己的兩個時間分辨，不看這台電腦的時間：
      // 開始時間確定（排程，或播放中鎖定的原開始時間）而且結束不晚於它，就是起訖順序的問題；其餘是後端判定結束時間已過
      const end = values ? parseLocalDateTime(values.end_at) : null
      const start = values && values.start_mode === 'scheduled' ? parseLocalDateTime(values.start_at) : null
      return invalid({ end_at: start && end && end.getTime() <= start.getTime() ? '結束時間需晚於開始時間' : '結束時間需晚於現在' })
    }
    case 'PERIOD_TOO_LONG':
      return invalid({ end_at: '結束時間最多為開始後 30 天' })
    case 'BUTTON_INCOMPLETE':
      return invalid(values && !values.button_text.trim() ? { button_text: '請輸入按鈕文字' } : { link_url: '請輸入跳轉連結' })
  }
  if (error.status === 400) {
    const errors: BroadcastFormErrors = {}
    for (const { field } of error.errors) {
      if (field in FIELD_MESSAGES) errors[field as BroadcastFormField] = FIELD_MESSAGES[field as BroadcastFormField]
    }
    if (Object.keys(errors).length > 0) return invalid(errors)
  }
  if (error.status >= 500) return uncertain(SERVER_ERROR_CAUSE)
  return failed(SERVER_ERROR)
}

/**
 * 新增或重新發布一則廣播；replaceId 是名額已滿時要取代的那一則。
 * 欄位、時間、名額與取代對象都由後端在同一次交易內判斷。
 */
export async function createBroadcast(values: BroadcastFormValues, replaceId?: string, signal?: AbortSignal): Promise<PublishOutcome> {
  if (signal?.aborted) return CANCELLED
  const end_at = toIso(values.end_at)
  if (!end_at) return invalid({ end_at: '請選擇結束時間' })
  // 立即上線送 null，由後端用它的現在時間當開始時間
  const start_at = values.start_mode === 'now' ? null : toIso(values.start_at)
  if (values.start_mode !== 'now' && !start_at) return invalid({ start_at: '請選擇開始時間' })
  const body: Record<string, unknown> = {
    message: values.message.trim(),
    button_text: cleanOptional(values.button_text),
    link_url: cleanOptional(values.link_url),
    start_at,
    end_at,
  }
  if (replaceId !== undefined) body.replace_id = replaceId
  try {
    const created = toBroadcast(await authorizedRequest<unknown>(BASE, { method: 'POST', body, signal }))
    // 已經寫入但回應看不懂：不當成發布成功（沒有內容可以顯示），資料層接著重新讀取就會看到實際結果
    return created ? { ok: true, created } : uncertain(BAD_FORMAT)
  } catch (error) {
    if (error instanceof ApiError && error.status === 409 && !isAbort(error, signal)) {
      if (error.code === 'LIMIT_REACHED') return { ok: false, reason: 'limit_reached' }
      if (error.code === 'REPLACEMENT_UNAVAILABLE') {
        return { ok: false, reason: 'replacement_unavailable', slotAvailable: error.data?.has_free_slot === true }
      }
    }
    return writeFailure(error, values, signal)
  }
}

/**
 * 表單和原始值（base）不同的欄位，轉成 PATCH 的內容；沒有改動時回傳空物件。
 * 沒送的欄位後端沿用原值，其他人同時改過的欄位才不會被這份舊表單蓋回。
 */
export function changedFields(values: BroadcastFormValues, base: BroadcastFormValues): Record<string, string | null> {
  const body: Record<string, string | null> = {}
  if (values.message !== base.message) body.message = values.message.trim()
  if (values.button_text !== base.button_text) body.button_text = cleanOptional(values.button_text)
  if (values.link_url !== base.link_url) body.link_url = cleanOptional(values.link_url)
  // 開始方式或開始時間任一個改了都算；立即上線送 null
  if (values.start_mode !== base.start_mode || values.start_at !== base.start_at) {
    body.start_at = values.start_mode === 'now' ? null : toIso(values.start_at)
  }
  if (values.end_at !== base.end_at) body.end_at = toIso(values.end_at)
  return body
}

/** 修改一則廣播，只送出改過的欄位；沒有任何欄位改過時不發出請求，直接視為成功 */
export async function patchBroadcast(
  id: string,
  values: BroadcastFormValues,
  base: BroadcastFormValues,
  signal?: AbortSignal,
): Promise<UpdateOutcome> {
  if (signal?.aborted) return CANCELLED
  const body = changedFields(values, base)
  if ('end_at' in body && body.end_at === null) return invalid({ end_at: '請選擇結束時間' })
  if ('start_at' in body && body.start_at === null && values.start_mode !== 'now') return invalid({ start_at: '請選擇開始時間' })
  if (Object.keys(body).length === 0) return { ok: true }
  try {
    await authorizedRequest<unknown>(`${BASE}/${encodeURIComponent(id)}`, { method: 'PATCH', body, signal })
    return { ok: true }
  } catch (error) {
    if (error instanceof ApiError && !isAbort(error, signal) && (error.status === 404 || error.code === 'ALREADY_ENDED')) {
      return { ok: false, reason: 'not_editable' }
    }
    return writeFailure(error, values, signal)
  }
}

/** 提前結束一則廣播；已下線或不存在時回傳 already_ended（原本的下線紀錄不變） */
export async function endBroadcastById(id: string, signal?: AbortSignal): Promise<EndOutcome> {
  try {
    await authorizedRequest<unknown>(`${BASE}/${encodeURIComponent(id)}/end`, { method: 'PUT', signal })
    return { ok: true }
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.code === 'ALREADY_ENDED')) return { ok: false, reason: 'already_ended' }
    const result = writeFailure(error, null, signal)
    // 提前結束沒有表單，也沒有「取消」這個結果：其餘一律當成無法完成
    return result.reason === 'failed' ? result : failed(SERVER_ERROR)
  }
}
