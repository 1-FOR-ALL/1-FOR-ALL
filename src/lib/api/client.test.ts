import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  API_TIMEOUT_MS,
  ApiError,
  apiBaseUrl,
  apiEventStream,
  apiRequest,
  apiRequestEnvelope,
  isApiEnabled,
  type ApiStreamEvent,
} from './client'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test/')
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  )
  if (!(error instanceof ApiError)) throw new Error('預期丟出 ApiError')
  return error
}

describe('apiBaseUrl', () => {
  it('去掉結尾的斜線', () => {
    expect(apiBaseUrl()).toBe('https://api.test')
    expect(isApiEnabled()).toBe(true)
  })

  it('沒有設定或只有空白時視為不使用後端', () => {
    vi.stubEnv('VITE_API_BASE_URL', '  ')
    expect(apiBaseUrl()).toBeNull()
    expect(isApiEnabled()).toBe(false)
  })
})

describe('apiRequest', () => {
  it('回傳回應裡的 data，並帶上 JSON 內容與 Bearer token', async () => {
    fetchMock.mockResolvedValue(json(200, { message: 'ok', data: { id: '7' } }))
    const data = await apiRequest<{ id: string }>('/api/x', { method: 'POST', body: { a: 1 }, token: 'tok' })
    expect(data).toEqual({ id: '7' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.test/api/x')
    expect(init?.method).toBe('POST')
    expect(init?.body).toBe('{"a":1}')
    expect(init?.headers).toMatchObject({ 'Content-Type': 'application/json', Authorization: 'Bearer tok' })
  })

  it('沒有 token 與內容時不送 Authorization 與 Content-Type', async () => {
    fetchMock.mockResolvedValue(json(200, { message: 'ok', data: [] }))
    await apiRequest('/api/x')
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>
    expect(headers.Authorization).toBeUndefined()
    expect(headers['Content-Type']).toBeUndefined()
  })

  it('FormData 原樣送出，不加 JSON 的 Content-Type，讓瀏覽器自己帶 multipart 的 boundary', async () => {
    fetchMock.mockResolvedValue(json(201, { message: 'ok', data: { id: '3' } }))
    const form = new FormData()
    form.append('file', new Blob(['%PDF-1.4'], { type: 'application/pdf' }), 'a.pdf')
    await apiRequest('/api/upload', { method: 'POST', body: form, token: 'tok' })
    const init = fetchMock.mock.calls[0][1]
    expect(init?.body).toBe(form)
    const headers = init?.headers as Record<string, string>
    expect(headers['Content-Type']).toBeUndefined()
    expect(headers.Authorization).toBe('Bearer tok')
  })

  it('204 回傳 undefined', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    expect(await apiRequest('/api/x', { method: 'PUT', body: {} })).toBeUndefined()
  })

  it('失敗時帶著狀態碼、訊息與 code', async () => {
    fetchMock.mockResolvedValue(json(403, { message: 'Password change required', code: 'PASSWORD_CHANGE_REQUIRED' }))
    const error = await failure(apiRequest('/api/x'))
    expect(error.status).toBe(403)
    expect(error.message).toBe('Password change required')
    expect(error.code).toBe('PASSWORD_CHANGE_REQUIRED')
    expect(error.errors).toEqual([])
    expect(error.data).toBeUndefined()
  })

  it('失敗的回應附了 data 時一併帶著；不是物件就略過', async () => {
    fetchMock.mockResolvedValue(
      json(409, { message: 'The broadcast to replace has already ended', code: 'REPLACEMENT_UNAVAILABLE', data: { has_free_slot: true } }),
    )
    const error = await failure(apiRequest('/api/x', { method: 'POST', body: {} }))
    expect(error.code).toBe('REPLACEMENT_UNAVAILABLE')
    expect(error.data).toEqual({ has_free_slot: true })

    for (const data of ['text', 1, null, [1, 2]]) {
      fetchMock.mockResolvedValue(json(409, { message: 'x', data }))
      expect((await failure(apiRequest('/api/x'))).data).toBeUndefined()
    }
  })

  it('欄位驗證失敗時帶著明細，格式不對的項目略過', async () => {
    fetchMock.mockResolvedValue(
      json(400, { message: 'Validation failed', errors: [{ field: 'email', message: 'Invalid email' }, { field: 1 }] }),
    )
    const error = await failure(apiRequest('/api/x'))
    expect(error.status).toBe(400)
    expect(error.errors).toEqual([{ field: 'email', message: 'Invalid email' }])
  })

  it('失敗的回應不是 JSON 時只留狀態碼', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Bad Gateway</html>', { status: 502 }))
    const error = await failure(apiRequest('/api/x'))
    expect(error.status).toBe(502)
    expect(error.message).toBe('HTTP 502')
  })

  it('連不上時狀態碼為 0', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const error = await failure(apiRequest('/api/x'))
    expect(error.status).toBe(0)
    expect(error.message).toBe('無法連線到伺服器')
  })

  it('成功的回應沒有 data 或不是 JSON 時視為格式錯誤', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { message: 'ok' }))
    expect((await failure(apiRequest('/api/x'))).status).toBe(0)
    fetchMock.mockResolvedValueOnce(new Response('ok', { status: 200 }))
    expect((await failure(apiRequest('/api/x'))).status).toBe(0)
  })

  it('沒有設定後端網址時不發出請求', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    const error = await failure(apiRequest('/api/x'))
    expect(error.status).toBe(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('呼叫端取消時丟出原本的錯誤，不包成 ApiError', async () => {
    const controller = new AbortController()
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        }),
    )
    const pending = apiRequest('/api/x', { signal: controller.signal })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('apiRequest 的自訂標頭', () => {
  const sentHeaders = () => fetchMock.mock.calls[0][1]?.headers as Record<string, string>

  it('headers 會併入請求', async () => {
    fetchMock.mockResolvedValue(json(201, { message: 'ok', data: {} }))
    await apiRequest('/api/x', { method: 'POST', body: { a: 1 }, token: 'tok', headers: { 'Idempotency-Key': 'abc' } })
    expect(sentHeaders()).toEqual({
      'Idempotency-Key': 'abc',
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: 'Bearer tok',
    })
  })

  it('Accept、Content-Type、Authorization 由用戶端決定，同名標頭（不分大小寫）不採用', async () => {
    fetchMock.mockResolvedValue(json(200, { message: 'ok', data: {} }))
    await apiRequest('/api/x', {
      method: 'POST',
      body: { a: 1 },
      token: 'tok',
      headers: { accept: 'text/plain', 'CONTENT-TYPE': 'text/plain', authorization: 'Bearer other', 'X-Trace': '1' },
    })
    expect(sentHeaders()).toEqual({
      'X-Trace': '1',
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: 'Bearer tok',
    })
  })

  it('沒有 token 時，headers 裡的 Authorization 也不會送出', async () => {
    fetchMock.mockResolvedValue(json(200, { message: 'ok', data: {} }))
    await apiRequest('/api/x', { headers: { Authorization: 'Bearer other' } })
    expect(sentHeaders()).toEqual({ Accept: 'application/json' })
  })

  it('上傳檔案（FormData）時也帶得上', async () => {
    fetchMock.mockResolvedValue(json(201, { message: 'ok', data: {} }))
    await apiRequest('/api/x', { method: 'POST', body: new FormData(), headers: { 'Idempotency-Key': 'abc' } })
    expect(sentHeaders()).toEqual({ 'Idempotency-Key': 'abc', Accept: 'application/json' })
  })
})

describe('apiEventStream', () => {
  /** 假的串流回應：push 送出一塊資料，end 由後端結束，fail 模擬讀取途中斷線；fetch 的 signal 取消時回應內容跟著中斷 */
  function stream(init: { status?: number; contentType?: string } = {}) {
    let source!: ReadableStreamDefaultController<Uint8Array>
    const body = new ReadableStream<Uint8Array>({ start: (controller) => void (source = controller) })
    const encoder = new TextEncoder()
    fetchMock.mockImplementation((_url, request) => {
      request?.signal?.addEventListener('abort', () => {
        try {
          source.error(new DOMException('aborted', 'AbortError'))
        } catch {
          // 已經結束
        }
      })
      return Promise.resolve(
        new Response(body, { status: init.status ?? 200, headers: { 'Content-Type': init.contentType ?? 'text/event-stream' } }),
      )
    })
    return {
      push: (text: string) => source.enqueue(encoder.encode(text)),
      end: () => source.close(),
      fail: () => source.error(new TypeError('network error')),
    }
  }
  const flush = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve()
  }
  function open(signal?: AbortSignal) {
    const events: ApiStreamEvent[] = []
    const onOpen = vi.fn()
    const result = apiEventStream('/api/events', {
      token: 'tok',
      signal,
      idleTimeoutMs: 60_000,
      onOpen,
      onEvent: (event) => events.push(event),
    })
    const settled = result.then(
      () => 'done' as const,
      (reason: unknown) => reason,
    )
    return { events, onOpen, settled }
  }

  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('以 GET 送出，帶 Accept: text/event-stream 與 Bearer token', async () => {
    const source = stream()
    const { settled, onOpen } = open()
    await flush()
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.test/api/events')
    expect(init?.method).toBe('GET')
    expect(init?.headers).toEqual({ Accept: 'text/event-stream', Authorization: 'Bearer tok' })
    expect(onOpen).toHaveBeenCalledTimes(1)
    source.end()
    expect(await settled).toBe('done')
  })

  it('解析事件：event 給種類、沒有時為 message、多行 data 以換行相接、註解行不算事件', async () => {
    const source = stream()
    const { events, settled } = open()
    await flush()
    source.push(': connected\n\n')
    source.push('event: message_created\ndata: {"conversation_id":"1","message_id":"11"}\n\n')
    source.push('data: 第一行\ndata: 第二行\n\n')
    source.push(': ping\n\n')
    source.push('event: conversation_updated\r\ndata:{"conversation_id":"2"}\r\n\r\n')
    await flush()
    expect(events).toEqual([
      { type: 'message_created', data: '{"conversation_id":"1","message_id":"11"}' },
      { type: 'message', data: '第一行\n第二行' },
      { type: 'conversation_updated', data: '{"conversation_id":"2"}' },
    ])
    source.end()
    expect(await settled).toBe('done')
  })

  it('一個事件被切在兩塊資料之間時會接起來', async () => {
    const source = stream()
    const { events, settled } = open()
    await flush()
    source.push('event: message_cr')
    source.push('eated\ndata: {"conversation')
    await flush()
    expect(events).toEqual([])
    source.push('_id":"1"}\n')
    source.push('\n')
    await flush()
    expect(events).toEqual([{ type: 'message_created', data: '{"conversation_id":"1"}' }])
    source.end()
    await settled
  })

  it('換行可以是 LF、CRLF 或單獨的 CR', async () => {
    const source = stream()
    const { events, settled } = open()
    await flush()
    source.push('data: lf\n\n')
    source.push('data: crlf\r\n\r\n')
    source.push('data: a\r\r')
    await flush()
    // 只用 CR 換行的事件在串流還開著時就收得到
    expect(events).toEqual([
      { type: 'message', data: 'lf' },
      { type: 'message', data: 'crlf' },
      { type: 'message', data: 'a' },
    ])
    source.end()
    await settled
  })

  it('CRLF 剛好分在兩塊資料：只算一次換行，不會提早送出事件', async () => {
    const source = stream()
    const { events, settled } = open()
    await flush()
    source.push('data: a\r')
    source.push('\ndata: b\r')
    await flush()
    expect(events).toEqual([])
    source.push('\n\r')
    source.push('\n')
    await flush()
    expect(events).toEqual([{ type: 'message', data: 'a\nb' }])
    source.end()
    await settled
  })

  it.each([
    ['onEvent', 'data: x\n\n'],
    ['onOpen', ''],
  ])('%s 自己丟出錯誤：原樣丟給呼叫端，不會變成「無法連線」，串流關閉', async (which, chunk) => {
    const source = stream()
    const bug = new TypeError('handler bug')
    const result = apiEventStream('/api/events', {
      idleTimeoutMs: 60_000,
      onOpen: () => {
        if (which === 'onOpen') throw bug
      },
      onEvent: () => {
        throw bug
      },
    }).then(
      () => 'done',
      (reason: unknown) => reason,
    )
    await flush()
    if (chunk) source.push(chunk)
    expect(await result).toBe(bug)
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true)
  })

  it('同一塊資料裡有兩個事件，第一個的 onEvent 裡取消：第二個不再派送，以 AbortError 結束', async () => {
    const source = stream()
    const controller = new AbortController()
    const seen: string[] = []
    const result = apiEventStream('/api/events', {
      signal: controller.signal,
      idleTimeoutMs: 60_000,
      onEvent: ({ data }) => {
        seen.push(data)
        controller.abort()
      },
    }).then(
      () => 'done',
      (reason: unknown) => reason,
    )
    await flush()
    source.push('data: a\n\ndata: b\n\n')
    const reason = await result
    expect(seen).toEqual(['a'])
    expect(reason).not.toBeInstanceOf(ApiError)
    expect((reason as Error).name).toBe('AbortError')
  })

  it('在 onOpen 裡取消：立刻以 AbortError 結束，不等第一筆資料或閒置逾時', async () => {
    stream()
    const controller = new AbortController()
    const onEvent = vi.fn()
    const result = apiEventStream('/api/events', {
      signal: controller.signal,
      idleTimeoutMs: 60_000,
      onOpen: () => controller.abort(),
      onEvent,
    }).then(
      () => 'done',
      (reason: unknown) => reason,
    )
    // 不推進計時器
    expect(((await result) as Error).name).toBe('AbortError')
    expect(onEvent).not.toHaveBeenCalled()
  })

  it.each(['text/event-stream-extra', 'application/json; note="text/event-stream"'])(
    'Content-Type 是 %s：狀態 0，不呼叫 onOpen 與 onEvent',
    async (contentType) => {
      const source = stream({ contentType })
      const { settled, onOpen, events } = open()
      expect(await settled).toMatchObject({ name: 'ApiError', status: 0, message: '伺服器回應的格式不正確' })
      expect(onOpen).not.toHaveBeenCalled()
      expect(() => source.push('data: x\n\n')).toThrow()
      expect(events).toEqual([])
    },
  )

  it('Content-Type 不分大小寫，可以帶參數', async () => {
    const source = stream({ contentType: 'Text/Event-Stream; charset=utf-8' })
    const { settled, onOpen, events } = open()
    await flush()
    expect(onOpen).toHaveBeenCalledTimes(1)
    source.push('data: x\n\n')
    await flush()
    expect(events).toEqual([{ type: 'message', data: 'x' }])
    source.end()
    expect(await settled).toBe('done')
  })

  it('沒有 data 的事件不呼叫 onEvent', async () => {
    const source = stream()
    const { events, settled } = open()
    await flush()
    source.push('event: message_created\n\n')
    source.end()
    expect(await settled).toBe('done')
    expect(events).toEqual([])
  })

  it('回應不是 2xx：丟帶狀態碼的 ApiError，不呼叫 onOpen', async () => {
    fetchMock.mockResolvedValue(json(401, { message: 'Invalid or expired access token', code: 'UNAUTHORIZED' }))
    const { settled, onOpen } = open()
    expect(await settled).toMatchObject({ name: 'ApiError', status: 401, message: 'Invalid or expired access token', code: 'UNAUTHORIZED' })
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('失敗的回應不是 JSON 時只留狀態碼', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Bad Gateway</html>', { status: 502 }))
    expect(await open().settled).toMatchObject({ status: 502, message: 'HTTP 502' })
  })

  it('回應不是 text/event-stream：狀態 0', async () => {
    stream({ contentType: 'application/json' })
    const { settled, onOpen } = open()
    expect(await settled).toMatchObject({ name: 'ApiError', status: 0, message: '伺服器回應的格式不正確' })
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('連不上：狀態 0', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await open().settled).toMatchObject({ name: 'ApiError', status: 0, message: '無法連線到伺服器' })
  })

  it('讀取途中斷線：狀態 0', async () => {
    const source = stream()
    const { settled } = open()
    await flush()
    source.fail()
    expect(await settled).toMatchObject({ name: 'ApiError', status: 0, message: '無法連線到伺服器' })
  })

  it('等待回應超過上限：狀態 0', async () => {
    fetchMock.mockImplementation(
      (_url, request) =>
        new Promise((_resolve, reject) => {
          request?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        }),
    )
    const { settled } = open()
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS)
    expect(await settled).toMatchObject({ name: 'ApiError', status: 0, message: '伺服器沒有回應' })
  })

  it('超過 idleTimeoutMs 沒有任何資料：狀態 0；註解行也算收到資料', async () => {
    const source = stream()
    const { settled } = open()
    await flush()
    await vi.advanceTimersByTimeAsync(50_000)
    source.push(': ping\n\n')
    await flush()
    await vi.advanceTimersByTimeAsync(50_000)
    let outcome: unknown = 'pending'
    void settled.then((value) => (outcome = value))
    await flush()
    expect(outcome).toBe('pending')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await settled).toMatchObject({ name: 'ApiError', status: 0, message: '即時連線沒有回應' })
  })

  it('呼叫端取消：丟出 AbortError，之後收到的資料不再呼叫 onEvent', async () => {
    const source = stream()
    const controller = new AbortController()
    const { settled, events } = open(controller.signal)
    await flush()
    controller.abort()
    const reason = await settled
    expect(reason).not.toBeInstanceOf(ApiError)
    expect((reason as Error).name).toBe('AbortError')
    expect(() => source.push('data: x\n\n')).toThrow()
    expect(events).toEqual([])
  })

  it('送出前就已經取消：丟出 AbortError', async () => {
    fetchMock.mockImplementation((_url, request) =>
      request?.signal?.aborted ? Promise.reject(new DOMException('aborted', 'AbortError')) : Promise.resolve(json(200, {})),
    )
    const controller = new AbortController()
    controller.abort()
    expect(((await open(controller.signal).settled) as Error).name).toBe('AbortError')
  })

  it('沒有設定後端網址：狀態 0，不發出請求', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    expect(await open().settled).toMatchObject({ name: 'ApiError', status: 0 })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('apiRequestEnvelope', () => {
  it('回傳整個回應，data 旁邊的 pagination 也保留', async () => {
    const body = { message: 'ok', data: [{ id: '7' }], pagination: { page: 2, page_size: 15, total: 31, total_pages: 3 } }
    fetchMock.mockResolvedValue(json(200, body))
    expect(await apiRequestEnvelope('/api/x?page=2', { token: 'tok' })).toEqual(body)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.test/api/x?page=2')
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer tok' })
  })

  it('失敗時和 apiRequest 一樣丟 ApiError', async () => {
    fetchMock.mockResolvedValue(json(403, { message: 'Forbidden', code: 'NOT_AUTHOR' }))
    const error = await failure(apiRequestEnvelope('/api/x'))
    expect(error.status).toBe(403)
    expect(error.code).toBe('NOT_AUTHOR')
  })

  it('回應沒有 data 或是 204 時視為格式錯誤', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { message: 'ok' }))
    expect((await failure(apiRequestEnvelope('/api/x'))).status).toBe(0)
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    expect((await failure(apiRequestEnvelope('/api/x'))).message).toBe('伺服器回應的格式不正確')
  })
})
