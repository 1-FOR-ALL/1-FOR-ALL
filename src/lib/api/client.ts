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
  /**
   * 額外的請求標頭，例如 Idempotency-Key。
   * Accept、Content-Type、Authorization 由用戶端決定，這裡給的同名標頭（不分大小寫）不採用
   */
  headers?: Record<string, string>
  signal?: AbortSignal
}

/** 由用戶端決定、呼叫端不能覆蓋的標頭（小寫） */
const RESERVED_HEADERS = new Set(['accept', 'content-type', 'authorization'])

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
  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    if (!RESERVED_HEADERS.has(name.toLowerCase())) headers[name] = value
  }
  headers.Accept = 'application/json'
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

/** 事件串流（Server-Sent Events）裡的一個事件；沒有 event: 欄位時 type 為 message，多行 data: 以換行相接 */
export interface ApiStreamEvent {
  type: string
  data: string
}

export interface ApiEventStreamOptions {
  /** 有值時加上 Authorization: Bearer <token> */
  token?: string
  signal?: AbortSignal
  /** 這麼久沒有收到任何資料（包含註解行）就視為斷線 */
  idleTimeoutMs: number
  /** 後端回 2xx 而且內容是 text/event-stream 時呼叫一次 */
  onOpen?: () => void
  onEvent: (event: ApiStreamEvent) => void
}

/**
 * 以 GET 開啟事件串流並持續讀取，每收到一個事件呼叫一次 onEvent。
 * 瀏覽器內建的 EventSource 不能帶 Authorization 標頭，所以用 fetch 讀回應內容、自行解析。
 * - 後端正常結束串流：Promise 完成
 * - 回應不是 2xx：丟 ApiError（status 為 HTTP 狀態碼）
 * - 等待回應超過 API_TIMEOUT_MS、連不上、讀取途中中斷、超過 idleTimeoutMs 沒有資料、回應不是 text/event-stream：丟狀態 0 的 ApiError
 * - 呼叫端自己取消（signal）：丟出 AbortError；取消後不再呼叫 onEvent，同一批已讀到的其他事件也不會派送
 * - onOpen／onEvent 自己丟出錯誤：關閉串流，把那個錯誤原樣丟出（不會變成「無法連線」）
 * 事件格式：換行接受 LF、CRLF、CR；: 開頭的註解行不產生事件，但算作收到資料。
 */
export async function apiEventStream(path: string, options: ApiEventStreamOptions): Promise<void> {
  const base = apiBaseUrl()
  if (base === null) throw new ApiError(0, '尚未設定後端網址（VITE_API_BASE_URL）')

  const controller = new AbortController()
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  /** 不是呼叫端取消、而是這裡判定逾時時的說明 */
  let timedOut: string | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const expectDataWithin = (ms: number, message: string) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      timedOut = message
      controller.abort()
    }, ms)
  }
  // 取消時一併停止讀取：有些環境的回應內容不會跟著 fetch 的 signal 中斷
  controller.signal.addEventListener('abort', () => void reader?.cancel().catch(() => undefined))
  const onAbort = () => controller.abort()
  if (options.signal?.aborted) controller.abort()
  else options.signal?.addEventListener('abort', onAbort)
  const stopped = () => {
    if (timedOut !== null) return new ApiError(0, timedOut)
    return options.signal?.aborted ? new DOMException('The operation was aborted.', 'AbortError') : null
  }

  /** onOpen／onEvent 丟出的錯誤 */
  let handlerFailure: { error: unknown } | null = null
  /**
   * 呼叫 onOpen／onEvent。回呼丟出的錯誤記下來，之後原樣丟給呼叫端；
   * 回呼裡取消了（或這期間已逾時）就立刻停止，同一批資料裡剩下的事件不再派送
   */
  const notify = (handler: () => void) => {
    try {
      handler()
    } catch (error) {
      handlerFailure = { error }
      throw error
    }
    const reason = stopped()
    if (reason) throw reason
  }

  const headers: Record<string, string> = { Accept: 'text/event-stream' }
  if (options.token) headers.Authorization = `Bearer ${options.token}`

  try {
    expectDataWithin(API_TIMEOUT_MS, '伺服器沒有回應')
    const response = await fetch(base + path, { method: 'GET', headers, cache: 'no-store', signal: controller.signal })
    if (!response.ok) {
      let body: Record<string, unknown> = {}
      try {
        const parsed: unknown = JSON.parse(await response.text())
        if (isRecord(parsed)) body = parsed
      } catch {
        // 不是 JSON（例如主機的錯誤頁）：只留狀態碼
      }
      throw new ApiError(
        response.status,
        typeof body.message === 'string' ? body.message : `HTTP ${response.status}`,
        typeof body.code === 'string' ? body.code : undefined,
      )
    }
    // 只看分號前的媒體類型，完全相同才算（text/event-stream-extra、參數裡剛好有這串字的都不算）
    const mediaType = (response.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase()
    if (!response.body || mediaType !== 'text/event-stream') throw new ApiError(0, '伺服器回應的格式不正確')
    notify(() => options.onOpen?.())

    reader = response.body.getReader()
    const decoder = new TextDecoder()
    /** 還沒收到換行的那一行，留到下一塊資料再接起來 */
    let line = ''
    /** 上一個字元是 CR：緊接的 LF 屬於同一個換行（CRLF），就算分在兩塊資料也只算一次 */
    let afterCarriageReturn = false
    let type = ''
    let data: string[] = []
    const endLine = () => {
      const current = line
      line = ''
      if (current === '') {
        // 空行代表一個事件結束；沒有 data 的不算事件
        const event = data.length > 0 ? { type: type || 'message', data: data.join('\n') } : null
        type = ''
        data = []
        if (event) notify(() => options.onEvent(event))
        return
      }
      if (current.startsWith(':')) return
      const colon = current.indexOf(':')
      const field = colon === -1 ? current : current.slice(0, colon)
      const value = colon === -1 ? '' : current.slice(colon + 1).replace(/^ /, '')
      if (field === 'event') type = value
      else if (field === 'data') data.push(value)
    }
    for (;;) {
      expectDataWithin(options.idleTimeoutMs, '即時連線沒有回應')
      const { done, value } = await reader.read()
      const reason = stopped()
      if (reason) throw reason
      if (done) return
      // 換行可以是 LF、CRLF 或單獨的 CR
      for (const character of decoder.decode(value, { stream: true })) {
        if (afterCarriageReturn) {
          afterCarriageReturn = false
          if (character === '\n') continue
        }
        if (character === '\r' || character === '\n') {
          afterCarriageReturn = character === '\r'
          endLine()
        } else line += character
      }
    }
  } catch (error) {
    // 回呼自己丟出的錯誤是呼叫端程式的問題，不是連線問題：原樣丟出，不包成「無法連線」
    if (handlerFailure) throw handlerFailure.error
    if (error instanceof ApiError) throw error
    const reason = stopped()
    if (reason) throw reason
    throw new ApiError(0, '無法連線到伺服器')
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onAbort)
    // 不論怎麼結束都關掉連線，避免回應內容繼續開著
    controller.abort()
  }
}
