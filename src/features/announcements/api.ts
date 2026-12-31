import { authorizedEnvelope, authorizedRequest } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'
import { departmentLabels, type Department } from '../../types'
import type {
  CancelledResult,
  CreateResult,
  FailedResult,
  HistoryQuery,
  InvalidResult,
  ManageQuery,
  ManageResult,
  UpdateResult,
} from './announcementsContext'
import { SEARCH_MAX, type Announcement, type AnnouncementScope, type AnnouncementStatus, type RegionFilter } from './types'
import { announcementToForm } from './useAnnouncementForm'
import { parseLocalDateTime, type AnnouncementFormErrors, type AnnouncementFormField, type AnnouncementFormValues } from './validation'

/**
 * 後端 /api/announcements 的呼叫（後端模式的資料層 ApiAnnouncementsProvider 使用）。
 * 讀取：回傳轉好的 Announcement，失敗時丟出 ApiError。
 * 寫入：把後端的回應轉成頁面看得懂的結果（announcementsContext 的 Result），不丟出例外；頁面不直接看狀態碼。
 */

const BASE = '/api/announcements'
const BAD_FORMAT = '伺服器回應的格式不正確'

const STATUSES: readonly AnnouncementStatus[] = ['scheduled', 'published', 'expired']
const DEPARTMENT_CODES = Object.keys(departmentLabels) as Department[]

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value))
const isDepartment = (value: unknown): value is Department => DEPARTMENT_CODES.includes(value as Department)

/**
 * 後端的一筆公告轉成 Announcement；格式不對時回傳 null。
 * id 轉字串、created_by 轉數字（後端的 bigint 以字串回傳）；部門用後端回傳的部門名稱（和前端的部門代碼相同）。
 */
function toAnnouncement(raw: unknown): Announcement | null {
  if (!isRecord(raw)) return null
  const { id, title, content, scope, status, publish_at, expire_at, created_by } = raw
  if (typeof id !== 'string' && typeof id !== 'number') return null
  if (typeof title !== 'string' || typeof content !== 'string') return null
  if (scope !== 'company' && scope !== 'department') return null
  if (!isTime(publish_at) || !isTime(expire_at)) return null
  if (!STATUSES.includes(status as AnnouncementStatus)) return null
  const createdBy = Number(created_by)
  if (created_by === null || created_by === '' || !Number.isFinite(createdBy)) return null
  // 部門公告一定要認得是哪個部門，否則範圍標籤與公告區的頁籤都會放錯
  if (scope === 'department' && !isDepartment(raw.department)) return null
  return {
    id: String(id),
    title,
    content,
    scope,
    department_id: scope === 'department' ? (raw.department as Department) : null,
    publish_at,
    expire_at,
    status: status as AnnouncementStatus,
    status_from_server: true,
    is_pinned: raw.is_pinned === true,
    created_by: createdBy,
    created_at: isTime(raw.created_at) ? raw.created_at : publish_at,
    updated_at: isTime(raw.updated_at) ? raw.updated_at : publish_at,
    created_by_name: typeof raw.created_by_name === 'string' && raw.created_by_name ? raw.created_by_name : undefined,
    can_manage: typeof raw.can_manage === 'boolean' ? raw.can_manage : undefined,
  }
}

function toAnnouncementList(raw: unknown): Announcement[] {
  if (!Array.isArray(raw)) throw new ApiError(0, BAD_FORMAT)
  return raw.map((item) => {
    const announcement = toAnnouncement(item)
    if (!announcement) throw new ApiError(0, BAD_FORMAT)
    return announcement
  })
}

/** 部門代碼 → 後端的部門 id */
export type DepartmentIds = Partial<Record<Department, number>>
/** 取得部門對照表；讀不到時丟出 ApiError */
export type DepartmentLookup = () => Promise<DepartmentIds>

/** 部門對照表（GET /api/departments）：後端的部門 id 由資料庫產生，不同環境可能不同，所以不寫死在前端 */
export async function fetchDepartmentIds(): Promise<DepartmentIds> {
  const raw = await authorizedRequest<unknown>('/api/departments')
  if (!Array.isArray(raw)) throw new ApiError(0, BAD_FORMAT)
  const ids: DepartmentIds = {}
  for (const item of raw) {
    if (!isRecord(item) || !isDepartment(item.name)) continue
    const id = Number(item.id)
    if (item.id !== null && item.id !== '' && Number.isInteger(id) && id > 0) ids[item.name] = id
  }
  return ids
}

/**
 * 建立「用到才讀、讀到後留著」的部門對照表；同一位登入者建立一個。
 * 讀不到時不留下失敗的結果，下次用到再重讀。
 */
export function createDepartmentLookup(): DepartmentLookup {
  let pending: Promise<DepartmentIds> | null = null
  return () => {
    if (!pending) {
      const current = fetchDepartmentIds()
      pending = current
      current.catch(() => {
        if (pending === current) pending = null
      })
    }
    return pending
  }
}

/** 對照表裡沒有這個部門（後端沒有這個部門）時視為讀不到對照 */
async function departmentIdOf(code: Department, lookup: DepartmentLookup): Promise<number> {
  const id = (await lookup())[code]
  if (id === undefined) throw new ApiError(0, '找不到部門的對照資料，請稍後再試')
  return id
}

/** 區域篩選轉成查詢參數：全部區域不帶；全公司帶 scope=company；部門帶 scope=department 與後端的部門 id */
async function regionParams(region: RegionFilter, lookup: DepartmentLookup): Promise<string[]> {
  if (region === 'all') return []
  if (region === 'company') return ['scope=company']
  return ['scope=department', `department_id=${await departmentIdOf(region, lookup)}`]
}

/** 後端分頁回應的一頁 */
export interface AnnouncementPage {
  rows: Announcement[]
  total: number
  page: number
  pageCount: number
}

/**
 * 分頁列表的回應是 { message, data, pagination }，共用的 authorizedRequest 只回傳 data，
 * 所以這兩支用 envelope 讀完整的回應。
 */
async function fetchPage(path: string, params: string[], page: number): Promise<AnnouncementPage> {
  const query = [`page=${page}`, ...params].join('&')
  const envelope = await authorizedEnvelope(`${BASE}/${path}?${query}`)
  const rows = toAnnouncementList(envelope.data)
  const pagination = envelope.pagination
  if (!isRecord(pagination)) throw new ApiError(0, BAD_FORMAT)
  const total = Number(pagination.total)
  const pageCount = Number(pagination.total_pages)
  if (!Number.isInteger(total) || total < 0 || !Number.isInteger(pageCount) || pageCount < 0) throw new ApiError(0, BAD_FORMAT)
  return { rows, total, page, pageCount: Math.max(1, pageCount) }
}

/** 公告區：已發布且發給自己的公告（後端最多回 200 筆） */
export async function fetchBoard(): Promise<Announcement[]> {
  return toAnnouncementList(await authorizedRequest<unknown>(BASE))
}

/** 搜尋字去掉前後空白，超過後端上限的部分截掉（搜尋框已限制長度；這裡擋住其他來源的條件，避免後端回 400 被當成讀取失敗） */
const searchParam = (search: string) => {
  const q = search.trim().slice(0, SEARCH_MAX).trim()
  return q ? [`q=${encodeURIComponent(q)}`] : []
}

/** 公告管理列表的一頁：未下架的公告，由後端分頁、篩選、搜尋標題 */
export async function fetchManagePage(query: ManageQuery, lookup: DepartmentLookup): Promise<AnnouncementPage> {
  const params = [
    ...(await regionParams(query.region, lookup)),
    ...(query.status === 'all' ? [] : [`status=${query.status}`]),
    ...searchParam(query.search),
  ]
  return fetchPage('manage', params, query.page)
}

/** 歷史公告的一頁：已下架的公告（管理員全部、主管自己建立的，由後端決定） */
export async function fetchHistoryPage(query: HistoryQuery, lookup: DepartmentLookup): Promise<AnnouncementPage> {
  return fetchPage('history', [...(await regionParams(query.region, lookup)), ...searchParam(query.search)], query.page)
}

/**
 * 單則公告；後端回 404（已不存在或目前登入者看不到）或 403（明確拒絕）時回傳 null，其他失敗丟出 ApiError。
 * 兩種都是後端的答覆「這位登入者現在不能看這一則」，和連不上（不知道現在的狀況）不同。
 */
export async function fetchAnnouncement(id: string): Promise<Announcement | null> {
  try {
    const announcement = toAnnouncement(await authorizedRequest<unknown>(`${BASE}/${encodeURIComponent(id)}`))
    if (!announcement) throw new ApiError(0, BAD_FORMAT)
    return announcement
  } catch (error) {
    // id 不是後端的格式（例如示範資料的 id）時後端回 400，同樣是「沒有這則公告」
    if (error instanceof ApiError && (error.status === 404 || error.status === 403 || error.status === 400)) return null
    throw error
  }
}

const CANCELLED: CancelledResult = { ok: false, reason: 'cancelled' }
/** 請求送出之後才取消：前端不再等結果，但後端可能已經完成，資料層要重新讀取 */
const CANCELLED_AFTER_SENT: CancelledResult = { ok: false, reason: 'cancelled', sent: true }
const failed = (message: string): FailedResult => ({ ok: false, reason: 'failed', message })
/** 請求可能已經送到後端，無法確認有沒有完成：提醒先查看目前的公告，避免重複送出 */
const uncertain = (cause: string): FailedResult => ({
  ok: false,
  reason: 'failed',
  uncertain: true,
  message: `${cause}，無法確認是否已經完成，請先查看目前的公告，再決定要不要重試`,
})
const invalid = (errors: AnnouncementFormErrors): InvalidResult => ({ ok: false, reason: 'invalid', errors })
/** 狀態 0 之中確定還沒送出請求的情況（訊息來自共用的 API 層與部門對照） */
const NOT_SENT = ['登入憑證', '尚未設定後端網址', '部門的對照資料']
const SERVER_ERROR = '伺服器發生錯誤，請稍後再試'

/** 後端欄位驗證失敗（400 的 errors 明細）時各欄位顯示的文字；後端的訊息是英文，不直接顯示 */
const FIELD_MESSAGES: Record<AnnouncementFormField, string> = {
  title: '標題不符規定',
  content: '內文不符規定',
  department_id: '部門不正確',
  publish_at: '發布時間格式不正確',
  expire_at: '下架時間格式不正確',
}

const isAbort = (error: unknown, signal?: AbortSignal) =>
  signal?.aborted === true || (error instanceof DOMException && error.name === 'AbortError')

/** 請求還沒送出就失敗（讀不到部門對照、登入憑證）：沒有「無法確認」的問題 */
function notSent(error: unknown): FailedResult {
  return failed(error instanceof ApiError && error.status === 0 ? error.message : '找不到部門的對照資料，請稍後再試')
}

/**
 * 寫入共用的失敗對應（各操作自己的代碼先在呼叫端處理）。
 * period 是這次送出的發布與下架時間（立即發布或沒有送出時為 null），用來決定 INVALID_PERIOD 要顯示哪一句。
 */
function writeFailure(
  error: unknown,
  period: { publishAt: Date | null; expireAt: Date | null } | null,
  signal?: AbortSignal,
): CancelledResult | FailedResult | InvalidResult {
  // 走到這裡的取消都發生在請求送出之後（送出前的取消在呼叫端就回傳了）
  if (isAbort(error, signal)) return CANCELLED_AFTER_SENT
  if (!(error instanceof ApiError)) return failed(SERVER_ERROR)
  // 狀態 0 的訊息已經是中文。暫時讀不到登入憑證時請求還沒送出；
  // 連線中斷、逾時、回應看不懂時後端可能已經完成，認不出來的情況也當成無法確認
  if (error.status === 0) return NOT_SENT.some((text) => error.message.includes(text)) ? failed(error.message) : uncertain(error.message)
  // 登出與導向登入頁由共用登入狀態處理，這裡只負責提示
  if (error.status === 401) return failed('登入已失效，請重新登入')
  // 5xx：後端可能已經寫入，只是在取回資料或回傳時出錯——和連線中斷一樣無法確認
  if (error.status >= 500) return uncertain('伺服器發生錯誤')
  switch (error.code) {
    case 'PUBLISH_IN_PAST':
      return invalid({ publish_at: '發布時間不可早於現在' })
    case 'INVALID_PERIOD':
      // 後端用同一個代碼表示「下架時間已過」和「下架時間不晚於發布時間」。用送出的兩個時間分辨，不看這台電腦的時間：
      // 送出了發布時間而且下架不晚於它，就是先後順序的問題；其餘是後端判定下架時間已過
      return invalid({
        expire_at:
          period?.publishAt && period.expireAt && period.expireAt.getTime() <= period.publishAt.getTime()
            ? '下架時間不能早於發布時間'
            : '下架時間不能早於現在',
      })
    case 'INVALID_SCOPE':
      return invalid({ department_id: '請選擇部門' })
    case 'OUT_OF_SCOPE':
      return invalid({ department_id: '你沒有在此部門發布公告的權限，請改選其他部門' })
  }
  if (error.status === 403) return failed('沒有權限執行這個操作')
  if (error.status === 400) {
    const errors: AnnouncementFormErrors = {}
    for (const { field } of error.errors) {
      if (field in FIELD_MESSAGES) errors[field as AnnouncementFormField] = FIELD_MESSAGES[field as AnnouncementFormField]
    }
    if (Object.keys(errors).length > 0) return invalid(errors)
  }
  return failed(SERVER_ERROR)
}

/** datetime-local 的值轉成帶時區的 ISO 8601；空白或格式錯誤回傳 null */
const toIso = (value: string): string | null => parseLocalDateTime(value)?.toISOString() ?? null

interface WriteOptions {
  lookup: DepartmentLookup
  signal?: AbortSignal
}

/**
 * 新增或重新發布一則公告（POST）。欄位、時間與可發布的部門都由後端再判斷一次。
 * 立即發布送 publish_at: null，由後端用它的現在時間當發布時間。
 */
export async function createAnnouncement(values: AnnouncementFormValues, { lookup, signal }: WriteOptions): Promise<CreateResult> {
  if (signal?.aborted) return CANCELLED
  const expire_at = toIso(values.expire_at)
  if (!expire_at) return invalid({ expire_at: '請選擇下架時間' })
  const publish_at = values.publish_mode === 'now' ? null : toIso(values.publish_at)
  if (values.publish_mode !== 'now' && !publish_at) return invalid({ publish_at: '請選擇發布時間' })
  let department_id: number | null = null
  if (values.scope === 'department') {
    if (!values.department_id) return invalid({ department_id: '請選擇部門' })
    try {
      department_id = await departmentIdOf(values.department_id, lookup)
    } catch (error) {
      return notSent(error)
    }
    if (signal?.aborted) return CANCELLED
  }
  const body = {
    title: values.title.trim(),
    content: values.content.trim(),
    scope: values.scope,
    department_id,
    publish_at,
    expire_at,
    is_pinned: values.is_pinned,
  }
  try {
    const created = toAnnouncement(await authorizedRequest<unknown>(BASE, { method: 'POST', body, signal }))
    // 已經寫入但回應看不懂：不當成發布成功（沒有內容可以顯示），資料層接著重新讀取就會看到實際結果
    return created ? { ok: true, created } : uncertain(BAD_FORMAT)
  } catch (error) {
    return writeFailure(
      error,
      {
        publishAt: values.publish_mode === 'now' ? null : parseLocalDateTime(values.publish_at),
        expireAt: parseLocalDateTime(values.expire_at),
      },
      signal,
    )
  }
}

/** PATCH 的內容：只有改過的欄位 */
export interface AnnouncementPatch {
  title?: string
  content?: string
  scope?: AnnouncementScope
  /** 部門代碼；送出前換成後端的部門 id。改成全公司時不必帶，後端會自動清掉部門 */
  department?: Department
  /** null 代表立即發布 */
  publish_at?: string | null
  expire_at?: string
  is_pinned?: boolean
}

/**
 * 表單和公告目前內容不同的欄位，轉成 PATCH 的內容；沒有改動時回傳空物件。
 * 沒送的欄位後端沿用原值，別人同時改過的欄位才不會被這份舊表單蓋回。
 * onlyUnlocked：只看內文與下架時間（已發布的公告只能改這兩個）。
 */
export function changedFields(values: AnnouncementFormValues, current: Announcement, onlyUnlocked: boolean): AnnouncementPatch {
  const base = announcementToForm(current)
  const patch: AnnouncementPatch = {}
  if (values.content.trim() !== base.content) patch.content = values.content.trim()
  // 時間以表單的分鐘精度比較：沒動過的時間不送，避免把秒數歸零
  if (values.expire_at !== base.expire_at) patch.expire_at = toIso(values.expire_at) ?? undefined
  if (onlyUnlocked) return patch
  if (values.title.trim() !== base.title) patch.title = values.title.trim()
  if (values.scope !== base.scope) patch.scope = values.scope
  if (
    values.scope === 'department' &&
    values.department_id &&
    (values.scope !== base.scope || values.department_id !== base.department_id)
  ) {
    patch.scope = 'department'
    patch.department = values.department_id
  }
  if (values.publish_mode === 'now') patch.publish_at = null
  else if (values.publish_at !== base.publish_at) patch.publish_at = toIso(values.publish_at)
  if (values.is_pinned !== base.is_pinned) patch.is_pinned = values.is_pinned
  return patch
}

/**
 * 編輯（PATCH）：只送出改過的欄位；沒有改動時不發請求（updated 為 null）。
 * 成功時回傳後端更新後的公告；已寫入但回應看不懂時和新增一樣當成無法確認，資料層接著重新讀取就會看到實際結果。
 */
export async function updateAnnouncement(
  id: string,
  patch: AnnouncementPatch,
  { lookup, signal }: WriteOptions,
): Promise<{ ok: true; updated: Announcement | null } | Exclude<UpdateResult, { ok: true }>> {
  if (signal?.aborted) return CANCELLED
  const { department, ...rest } = patch
  const body: Record<string, unknown> = { ...rest }
  if (Object.keys(body).length === 0 && department === undefined) return { ok: true, updated: null }
  if (department !== undefined) {
    try {
      body.department_id = await departmentIdOf(department, lookup)
    } catch (error) {
      return notSent(error)
    }
    if (signal?.aborted) return CANCELLED
  }
  try {
    const updated = toAnnouncement(await authorizedRequest<unknown>(`${BASE}/${encodeURIComponent(id)}`, { method: 'PATCH', body, signal }))
    return updated ? { ok: true, updated } : uncertain(BAD_FORMAT)
  } catch (error) {
    if (error instanceof ApiError && !isAbort(error, signal)) {
      if (error.code === 'LOCKED_FIELDS_CHANGED') return { ok: false, reason: 'locked_fields_changed' }
      const gone = goneResult(error)
      if (gone) return gone
    }
    return writeFailure(
      error,
      { publishAt: patch.publish_at ? new Date(patch.publish_at) : null, expireAt: patch.expire_at ? new Date(patch.expire_at) : null },
      signal,
    )
  }
}

/** 編輯、提前下架、刪除共用：公告已下架，或已不存在、不是自己能管理的 */
function goneResult(
  error: ApiError,
): { ok: false; reason: 'expired' } | { ok: false; reason: 'unavailable'; cause: 'missing' | 'forbidden' } | null {
  if (error.code === 'ALREADY_EXPIRED') return { ok: false, reason: 'expired' }
  // 原因分開：已不存在或看不到時，原本讀到的內容不能再顯示；只是不能管理時內容還能看，但管理操作要立刻收回
  if (error.code === 'NOT_AUTHOR') return { ok: false, reason: 'unavailable', cause: 'forbidden' }
  if (error.status === 404) return { ok: false, reason: 'unavailable', cause: 'missing' }
  return null
}

function manageFailure(error: unknown): Exclude<ManageResult, { ok: true }> {
  if (error instanceof ApiError) {
    const gone = goneResult(error)
    if (gone) return gone
    if (error.code === 'NOT_PUBLISHED') return failed('這則公告還沒發布，不能提前下架；要取消請改用刪除')
  }
  const result = writeFailure(error, null)
  // 提前下架與刪除沒有表單欄位，也不會被呼叫端取消：其餘情況一律當成失敗訊息
  return result.reason === 'failed' ? result : failed(SERVER_ERROR)
}

/** 提前下架（PUT /:id/end）：已發布的公告立即下架 */
export async function endAnnouncement(id: string): Promise<ManageResult> {
  try {
    await authorizedRequest<unknown>(`${BASE}/${encodeURIComponent(id)}/end`, { method: 'PUT' })
    return { ok: true }
  } catch (error) {
    return manageFailure(error)
  }
}

/** 刪除（DELETE /:id）：未下架的公告，後端回 204 */
export async function deleteAnnouncement(id: string): Promise<ManageResult> {
  try {
    await authorizedRequest<unknown>(`${BASE}/${encodeURIComponent(id)}`, { method: 'DELETE' })
    return { ok: true }
  } catch (error) {
    return manageFailure(error)
  }
}
