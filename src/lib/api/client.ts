/**
 * 後端 API（employee-management-api）的共用用戶端。
 * 網址由環境變數 VITE_API_BASE_URL 決定；沒有設定時整個網站維持瀏覽器本機的示範資料，不會發出任何請求。
 */

/** 後端網址（不含結尾的 /）；沒有設定時回傳 null */
export function apiBaseUrl(): string | null {
  const raw = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim()
  return raw ? raw.replace(/\/+$/, '') : null
}

/** 是否改用後端 API；每次呼叫時才讀環境變數，測試可以用 vi.stubEnv 切換 */
export function isApiEnabled(): boolean {
  return apiBaseUrl() !== null
}

/** 等待回應的上限：後端放在會休眠的主機上，喚醒可能要將近一分鐘 */
export const API_TIMEOUT_MS = 90_000

export interface ApiFieldError {
  field: string
  message: string
}

/**
 * API 呼叫失敗。status 是 HTTP 狀態碼；連不上、逾時或回應不是預期的格式時為 0。
 * code 是後端給程式判斷用的代碼（例如 PASSWORD_CHANGE_REQUIRED、ACCOUNT_LOCKED），errors 是欄位驗證失敗的明細。
 * data 是後端隨錯誤附上的資料（回應裡的 data，物件才保留），例如廣播的取代對象已下線時的 { has_free_slot }；沒有時為 undefined。
 */
export class ApiError extends Error {
  readonly status: number
  readonly code: string | undefined
  readonly errors: ApiFieldError[]
  readonly data: Record<string, unknown> | undefined

  constructor(status: number, message: string, code?: string, errors: ApiFieldError[] = [], data?: Record<string, unknown>) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.errors = errors
    this.data = data
  }
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** 會以 JSON 送出；FormData（上傳檔案）則以 multipart/form-data 原樣送出 */
  body?: unknown
  /** 有值時加上 Authorization: Bearer <token> */
  token?: string
  signal?: AbortSignal
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function fieldErrorsOf(value: unknown): ApiFieldError[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) =>
    isRecord(item) && typeof item.field === 'string' && typeof item.message === 'string'
      ? [{ field: item.field, message: item.message }]
      : [],
  )
}

/**
 * 呼叫後端 API，回傳回應裡的 data；204 回傳 undefined。
 * 失敗一律丟 ApiError。呼叫端自己取消（signal）時丟出原本的 AbortError。
 */
export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const payload = await requestPayload(path, options)
  return (payload === null ? undefined : payload.data) as T
}

/**
 * 呼叫後端 API，回傳整個回應（data 以外的欄位也保留），給分頁列表這類把資訊放在 data 旁邊的 API 使用，
 * 例如 { message, data, pagination }。失敗時和 apiRequest 相同；204 沒有內容，視為格式錯誤。
 */
export async function apiRequestEnvelope(path: string, options: ApiRequestOptions = {}): Promise<Record<string, unknown>> {
  const payload = await requestPayload(path, options)
  if (payload === null) throw new ApiError(0, '伺服器回應的格式不正確')
  return payload
}

/** 送出請求並檢查回應，回傳整個回應的內容；204 回傳 null */
async function requestPayload(path: string, options: ApiRequestOptions): Promise<Record<string, unknown> | null> {
  const base = apiBaseUrl()
  if (base === null) throw new ApiError(0, '尚未設定後端網址（VITE_API_BASE_URL）')

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, API_TIMEOUT_MS)
  const onAbort = () => controller.abort()
  if (options.signal?.aborted) controller.abort()
  else options.signal?.addEventListener('abort', onAbort)

  // FormData（上傳檔案）原樣送出，Content-Type 交給瀏覽器帶上 multipart 的 boundary；其他內容以 JSON 送出
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined && !isForm) headers['Content-Type'] = 'application/json'
  if (options.token) headers.Authorization = `Bearer ${options.token}`

  let response: Response
  let payload: unknown = null
  try {
    response = await fetch(base + path, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : isForm ? (options.body as FormData) : JSON.stringify(options.body),
      signal: controller.signal,
    })
    if (response.status !== 204) {
      const text = await response.text()
      try {
        payload = text ? JSON.parse(text) : null
      } catch {
        // 不是 JSON（例如主機的錯誤頁）：成功的回應視為格式錯誤，失敗的回應只留狀態碼
        if (response.ok) throw new ApiError(0, '伺服器回應的格式不正確')
      }
    }
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (options.signal?.aborted && !timedOut) throw error
    throw new ApiError(0, timedOut ? '伺服器沒有回應' : '無法連線到伺服器')
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onAbort)
  }

  if (!response.ok) {
    const body = isRecord(payload) ? payload : {}
    throw new ApiError(
      response.status,
      typeof body.message === 'string' ? body.message : `HTTP ${response.status}`,
      typeof body.code === 'string' ? body.code : undefined,
      fieldErrorsOf(body.errors),
      isRecord(body.data) ? body.data : undefined,
    )
  }
  if (response.status === 204) return null
  if (!isRecord(payload) || !('data' in payload)) throw new ApiError(0, '伺服器回應的格式不正確')
  return payload
}
