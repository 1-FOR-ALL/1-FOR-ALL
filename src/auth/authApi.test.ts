// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../lib/api/client'
import { clearApiSession, forgetApiSessionInPage, subscribeApiSession, writeApiSession } from './apiSession'
import {
  authorizedEnvelope,
  authorizedEventStream,
  authorizedRequest,
  changeOwnPassword,
  login,
  onSessionRejected,
  userOfEmployee,
  type EmployeeDto,
} from './authApi'

const employee = (overrides: Partial<EmployeeDto> = {}): EmployeeDto => ({
  id: '21',
  employee_no: 'E021',
  name: '測試員',
  job_title: null,
  department_id: '1',
  department: 'hr',
  job_grade_id: '2',
  job_grade: 'manager',
  email: 'tester@company.com',
  account_status: 'active',
  created_at: '2026-12-01T00:00:00.000Z',
  ...overrides,
})

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.stubGlobal('fetch', fetchMock)
  localStorage.clear()
  forgetApiSessionInPage()
})

afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('userOfEmployee', () => {
  it('id 轉成數字，職等與部門對應到前端的角色與部門', () => {
    expect(userOfEmployee(employee())).toEqual({ id: 21, name: '測試員', role: 'manager', department: 'hr' })
  })

  it('管理員不屬於任何部門', () => {
    expect(userOfEmployee(employee({ job_grade: 'admin', department: 'it' }))).toMatchObject({ role: 'admin', department: null })
  })

  it('不認得的職等視為一般員工，不認得的部門視為沒有部門', () => {
    expect(userOfEmployee(employee({ job_grade: 'staff', department: 'legal' }))).toMatchObject({ role: 'employee', department: null })
    expect(userOfEmployee(employee({ job_grade: 'Employee', department: null }))).toMatchObject({ role: 'employee', department: null })
  })

  it('id 不是正整數時視為回應格式錯誤', () => {
    expect(() => userOfEmployee(employee({ id: 'abc' }))).toThrow(ApiError)
  })
})

describe('auth endpoints', () => {
  it('login 送出 email 與密碼', async () => {
    fetchMock.mockResolvedValue(json(200, { message: 'ok', data: { access_token: 'tok', expires_in: 3600, must_change_password: false } }))
    const data = await login('a@company.com', 'pw')
    expect(data.access_token).toBe('tok')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.test/api/auth/login')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(init?.body as string)).toEqual({ email: 'a@company.com', password: 'pw' })
  })

  it('changeOwnPassword 以 PUT 送出目前密碼與新密碼', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    await changeOwnPassword('tok', 'old', 'new')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.test/api/auth/password')
    expect(init?.method).toBe('PUT')
    expect(JSON.parse(init?.body as string)).toEqual({ current_password: 'old', new_password: 'new' })
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer tok' })
  })
})

describe('authorizedRequest', () => {
  const user = { id: 21, name: '測試員', role: 'manager', department: 'hr' } as const
  const rejected = vi.fn()
  let unsubscribe: () => void

  beforeEach(() => {
    rejected.mockReset()
    unsubscribe = onSessionRejected(rejected)
  })

  afterEach(() => unsubscribe())

  it('帶上登入憑證的 token', async () => {
    writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user })
    fetchMock.mockResolvedValue(json(200, { message: 'ok', data: [] }))
    await authorizedRequest('/api/employees')
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer tok' })
    expect(rejected).not.toHaveBeenCalled()
  })

  it('登入憑證已到期時不發出請求，請 AuthProvider 重新檢查（由同步流程判定登入逾時），不在這裡直接登出', async () => {
    writeApiSession({ token: 'tok', expiresAt: Date.now() - 1, user })
    const checkRequested = vi.fn()
    const unsubscribe = subscribeApiSession(checkRequested)
    await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 401 })
    unsubscribe()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(checkRequested).toHaveBeenCalledTimes(1)
    expect(rejected).not.toHaveBeenCalled()
  })

  it('沒有登入憑證（已被清掉，例如其他分頁登出）時不發出請求，也不當成登入逾時', async () => {
    clearApiSession()
    await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(rejected).not.toHaveBeenCalled()
  })

  it('後端回 401 時通知登出', async () => {
    writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user })
    fetchMock.mockResolvedValue(json(401, { message: 'Invalid or expired access token' }))
    await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 401 })
    expect(rejected).toHaveBeenCalledTimes(1)
    // 帶上被拒絕的那一份 token
    expect(rejected).toHaveBeenCalledWith('tok')
  })

  it('權限不足（403）不登出', async () => {
    writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user })
    fetchMock.mockResolvedValue(json(403, { message: 'Insufficient permissions' }))
    await expect(authorizedRequest('/api/employees')).rejects.toMatchObject({ status: 403 })
    expect(rejected).not.toHaveBeenCalled()
  })
})

describe('authorizedEnvelope', () => {
  const user = { id: 21, name: '測試員', role: 'manager', department: 'hr' } as const
  const rejected = vi.fn()
  let unsubscribe: () => void

  beforeEach(() => {
    rejected.mockReset()
    unsubscribe = onSessionRejected(rejected)
  })

  afterEach(() => unsubscribe())

  it('帶上登入憑證的 token，回傳整個回應（含 pagination）', async () => {
    writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user })
    const body = { message: 'ok', data: [], pagination: { page: 1, page_size: 15, total: 0, total_pages: 0 } }
    fetchMock.mockResolvedValue(json(200, body))
    expect(await authorizedEnvelope('/api/announcements/manage?page=1')).toEqual(body)
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer tok' })
  })

  it('登入憑證已被清掉時不發出請求', async () => {
    clearApiSession()
    await expect(authorizedEnvelope('/api/announcements/manage')).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('後端回 401 時和 authorizedRequest 一樣通知登出', async () => {
    writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user })
    fetchMock.mockResolvedValue(json(401, { message: 'Invalid or expired access token' }))
    await expect(authorizedEnvelope('/api/announcements/manage')).rejects.toMatchObject({ status: 401 })
    expect(rejected).toHaveBeenCalledWith('tok')
  })
})

describe('authorizedEventStream', () => {
  const user = { id: 21, name: '測試員', role: 'manager', department: 'hr' } as const
  const rejected = vi.fn()
  let unsubscribe: () => void
  const eventStream = (text: string) => new Response(text, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
  const options = () => ({ idleTimeoutMs: 60_000, onOpen: vi.fn(), onEvent: vi.fn() })

  beforeEach(() => {
    rejected.mockReset()
    unsubscribe = onSessionRejected(rejected)
  })

  afterEach(() => unsubscribe())

  it('帶上登入憑證的 token，並把事件交給 onEvent', async () => {
    writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user })
    fetchMock.mockResolvedValue(eventStream('event: message_created\ndata: {"conversation_id":"1"}\n\n'))
    const handlers = options()
    await authorizedEventStream('/api/conversations/events', handlers)
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.test/api/conversations/events')
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Accept: 'text/event-stream', Authorization: 'Bearer tok' })
    expect(handlers.onOpen).toHaveBeenCalledTimes(1)
    expect(handlers.onEvent).toHaveBeenCalledWith({ type: 'message_created', data: '{"conversation_id":"1"}' })
    expect(rejected).not.toHaveBeenCalled()
  })

  it('登入憑證已被清掉時不發出請求', async () => {
    clearApiSession()
    await expect(authorizedEventStream('/api/conversations/events', options())).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('登入憑證已到期時不發出請求', async () => {
    writeApiSession({ token: 'tok', expiresAt: Date.now() - 1, user })
    await expect(authorizedEventStream('/api/conversations/events', options())).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('後端回 401 時和 authorizedRequest 一樣通知登出', async () => {
    writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user })
    fetchMock.mockResolvedValue(json(401, { message: 'Invalid or expired access token' }))
    await expect(authorizedEventStream('/api/conversations/events', options())).rejects.toMatchObject({ status: 401 })
    expect(rejected).toHaveBeenCalledWith('tok')
  })

  it('其他失敗不通知登出', async () => {
    writeApiSession({ token: 'tok', expiresAt: Date.now() + 60_000, user })
    fetchMock.mockResolvedValue(json(503, { message: 'Service unavailable' }))
    await expect(authorizedEventStream('/api/conversations/events', options())).rejects.toMatchObject({ status: 503 })
    expect(rejected).not.toHaveBeenCalled()
  })
})
