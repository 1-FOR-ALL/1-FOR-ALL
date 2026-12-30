import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiBaseUrl, apiRequest, apiRequestEnvelope, isApiEnabled } from './client'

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
