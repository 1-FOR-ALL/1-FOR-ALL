// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BackendNotification, FeatureNotification } from '../../app/featureModules'
import { ApiError } from '../../lib/api/client'
import { NotificationBell } from './NotificationBell'

const env = vi.hoisted(() => ({
  apiEnabled: true,
  userId: 'u1',
  moduleItems: [] as FeatureNotification[],
  authorizedRequest: vi.fn(),
}))

vi.mock('../../lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/client')>()),
  isApiEnabled: () => env.apiEnabled,
}))
vi.mock('../../auth/authApi', () => ({ authorizedRequest: env.authorizedRequest }))
vi.mock('../../auth/currentUserContext', () => ({ useCurrentUser: () => ({ currentUser: { id: env.userId } }) }))
vi.mock('../../mocks/notifications', () => ({
  mockNotifications: [{ id: 1, title: 'mock 通知', time: '2026-12-03T09:30:00+08:00', read: false }],
}))
vi.mock('../../app/featureModules', () => ({
  featureModules: [{ name: 'test', useNotifications: () => env.moduleItems }],
  moduleNotificationTypes: {
    file_dispatched: (notice: BackendNotification) => ({
      title: `${notice.actor?.name} 派發了 ${notice.data.count} 個檔案給你`,
      message: notice.title,
    }),
    calendar_added: () => {
      throw new Error('boom')
    },
  },
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const LIST = '/api/notifications?limit=30'
const READ_ALL = '/api/notifications/read-all'

function raw(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    type: 'message_board_mentioned',
    title: `通知 ${id}`,
    data: {},
    actor: { id: '2', name: '王小明', department: '資訊部', job_grade: '主管' },
    is_read: false,
    created_at: '2027-01-01T01:00:00.000Z',
    ...overrides,
  }
}

interface Pending {
  path: string
  signal?: AbortSignal
  resolve: (value: unknown) => void
  reject: (reason: unknown) => void
}
let requests: Pending[] = []
const listRequests = () => requests.filter(({ path }) => path === LIST)
const readAllRequests = () => requests.filter(({ path }) => path === READ_ALL)
let root: Root | null = null

const bell = () => document.querySelector('button[aria-expanded]') as HTMLButtonElement
const dialog = () => document.querySelector('[role="dialog"]')
const shownTitles = () => [...document.querySelectorAll('[role="dialog"] li p:first-child')].map((title) => title.textContent)
const hasUnread = () => bell().getAttribute('aria-label') === '通知（有未讀）'

async function mount() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root!.render(<NotificationBell />))
}
async function respond(request: Pending, value: unknown) {
  await act(async () => request.resolve(value))
}
async function toggle() {
  await act(async () => bell().click())
}

beforeEach(() => {
  env.apiEnabled = true
  env.userId = 'u1'
  env.moduleItems = []
  requests = []
  env.authorizedRequest.mockImplementation(
    (path: string, options: { signal?: AbortSignal } = {}) =>
      new Promise((resolve, reject) => {
        requests.push({ path, signal: options.signal, resolve, reject })
        options.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      }),
  )
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

describe('示範模式', () => {
  // spectra-scenario: notification-bell / Demo mode shows mock and module items without requests
  it('顯示 mock 與模組通知（新的在前），不送任何 /api/notifications 請求', async () => {
    env.apiEnabled = false
    env.moduleItems = [
      { id: 'a', title: '模組舊', time: '2026-12-01T00:00:00.000Z' },
      { id: 'b', title: '模組新', time: '2026-12-05T00:00:00.000Z' },
    ]
    await mount()
    await toggle()
    expect(shownTitles()).toEqual(['模組新', 'mock 通知', '模組舊'])
    expect(env.authorizedRequest).not.toHaveBeenCalled()
  })
})

describe('後端模式的鈴鐺', () => {
  // spectra-scenario: notification-bell / Backend notifications replace the mock
  it('顯示後端通知，不顯示 mock', async () => {
    await mount()
    // spec 用 file_dispatched 舉例；這裡的 mock 已替 file_dispatched 註冊顯示方式，改用沒註冊的 type 才看得到後端 title
    await respond(listRequests()[0], [raw('1', { type: 'other_type', title: '報告.pdf' })])
    await toggle()
    expect(shownTitles()).toEqual(['報告.pdf'])
  })

  // spectra-scenario: notification-bell / Registered type uses the module's text
  // spectra-scenario: notification-bell / Unregistered or failing type falls back to the backend title
  it('有註冊的 type 用模組的文字，拋錯的用後端 title', async () => {
    await mount()
    await respond(listRequests()[0], [
      raw('1', { type: 'file_dispatched', title: '報告.pdf', data: { count: 1 } }),
      raw('2', { type: 'calendar_added', title: '部門會議', created_at: '2026-12-31T01:00:00.000Z' }),
    ])
    await toggle()
    expect(shownTitles()).toEqual(['王小明 派發了 1 個檔案給你', '部門會議'])
    expect(dialog()?.textContent).toContain('報告.pdf')
  })

  // spectra-scenario: notification-bell / Module notifications still appear in backend mode
  it('模組通知照常合併，依時間排序', async () => {
    env.moduleItems = [{ id: 'leave', title: '請假已核准', time: '2027-01-01T02:00:00.000Z' }]
    await mount()
    await respond(listRequests()[0], [raw('1'), raw('2', { created_at: '2026-12-30T01:00:00.000Z' })])
    await toggle()
    expect(shownTitles()).toEqual(['請假已核准', '通知 1', '通知 2'])
  })

  it('後端與模組合計只顯示最新 30 筆', async () => {
    env.moduleItems = [{ id: 'old', title: '最舊的模組通知', time: '2020-01-01T00:00:00.000Z' }]
    await mount()
    await respond(
      listRequests()[0],
      Array.from({ length: 30 }, (_, index) => raw(String(index + 1))),
    )
    await toggle()
    expect(shownTitles()).toHaveLength(30)
    expect(shownTitles()).not.toContain('最舊的模組通知')
  })

  it('紅點依後端 is_read；打開鈴鐺後熄滅並送一次 read-all', async () => {
    await mount()
    await respond(listRequests()[0], [raw('1'), raw('2', { is_read: true })])
    expect(hasUnread()).toBe(true)
    await toggle()
    expect(hasUnread()).toBe(false)
    expect(readAllRequests()).toHaveLength(1)
  })

  it('後端通知都已讀時打開鈴鐺不送 read-all，但會重讀', async () => {
    await mount()
    await respond(listRequests()[0], [raw('1', { is_read: true })])
    expect(hasUnread()).toBe(false)
    await toggle()
    expect(readAllRequests()).toHaveLength(0)
    expect(listRequests()).toHaveLength(2)
  })

  it('關閉鈴鐺時不送請求', async () => {
    await mount()
    await respond(listRequests()[0], [raw('1', { is_read: true })])
    await toggle()
    await respond(listRequests()[1], [raw('1', { is_read: true })])
    await toggle()
    expect(requests).toHaveLength(2)
  })

  // spectra-scenario: notification-bell / Failed read-all restores the backend state
  it('read-all 失敗後重讀到未讀，紅點重新出現，且不顯示錯誤訊息', async () => {
    await mount()
    await respond(listRequests()[0], [raw('1')])
    await toggle()
    expect(hasUnread()).toBe(false)
    await act(async () => readAllRequests()[0].reject(new ApiError(500, '伺服器發生錯誤')))
    await respond(listRequests()[1], [raw('1')])
    expect(hasUnread()).toBe(true)
    expect(dialog()?.textContent).not.toContain('目前讀不到通知')
    expect(dialog()?.textContent).not.toContain('伺服器發生錯誤')
  })

  // spectra-scenario: notification-bell / read-all and the reload both fail
  it('read-all 與重讀都失敗時紅點恢復，關閉再打開會再送一次 read-all', async () => {
    await mount()
    await respond(listRequests()[0], [raw('1'), raw('2', { is_read: true })])
    await toggle()
    expect(hasUnread()).toBe(false)
    await act(async () => readAllRequests()[0].reject(new ApiError(500, '伺服器發生錯誤')))
    await act(async () => listRequests()[1].reject(new ApiError(500, '伺服器發生錯誤')))
    expect(hasUnread()).toBe(true)
    expect(shownTitles()).toHaveLength(2)
    await toggle()
    await toggle()
    expect(readAllRequests()).toHaveLength(2)
    expect(hasUnread()).toBe(false)
  })

  // spectra-scenario: notification-bell / read-all succeeds but the reload fails
  it('read-all 成功但重讀失敗時紅點維持熄滅', async () => {
    await mount()
    await respond(listRequests()[0], [raw('1')])
    await toggle()
    await respond(readAllRequests()[0], undefined)
    await act(async () => listRequests()[1].reject(new ApiError(500, '伺服器發生錯誤')))
    expect(hasUnread()).toBe(false)
  })

  it('只有模組通知未讀時不送 read-all，打開後模組通知標成已讀', async () => {
    env.moduleItems = [{ id: 'leave', title: '請假已核准', time: '2027-01-01T02:00:00.000Z' }]
    await mount()
    await respond(listRequests()[0], [raw('1', { is_read: true })])
    expect(hasUnread()).toBe(true)
    await toggle()
    expect(hasUnread()).toBe(false)
    expect(readAllRequests()).toHaveLength(0)
  })

  // spectra-scenario: notification-bell / First read fails
  it('第一次讀取就失敗時，清單顯示讀不到的提示；之後讀成功就消失', async () => {
    await mount()
    await act(async () => listRequests()[0].reject(new ApiError(500, '伺服器發生錯誤')))
    await toggle()
    expect(dialog()?.textContent).toContain('目前讀不到通知，稍後會自動重試')
    await respond(listRequests()[1], [raw('1')])
    expect(dialog()?.textContent).not.toContain('目前讀不到通知')
    expect(shownTitles()).toEqual(['通知 1'])
  })

  // spectra-scenario: notification-bell / Switching user discards the previous user's response
  it('換登入者時丟棄前一位的回應，改讀新登入者的通知', async () => {
    await mount()
    const forA = listRequests()[0]
    env.userId = 'u2'
    await act(async () => root!.render(<NotificationBell />))
    expect(forA.signal?.aborted).toBe(true)
    await respond(forA, [raw('a', { title: 'A 的通知' })])
    expect(listRequests()).toHaveLength(2)
    await respond(listRequests()[1], [raw('b', { title: 'B 的通知' })])
    await toggle()
    expect(shownTitles()).toEqual(['B 的通知'])
  })
})
