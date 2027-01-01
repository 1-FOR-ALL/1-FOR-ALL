// @vitest-environment happy-dom
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../lib/api/client'
import { useBackendNotifications, type BackendNotificationsState } from './useBackendNotifications'

const api = vi.hoisted(() => ({ authorizedRequest: vi.fn() }))
vi.mock('../../auth/authApi', () => ({ authorizedRequest: api.authorizedRequest }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const LIST = '/api/notifications?limit=30'
const READ_ALL = '/api/notifications/read-all'

function raw(id: string, isRead = false) {
  return {
    id,
    type: 'file_dispatched',
    title: `通知 ${id}`,
    data: {},
    actor: null,
    is_read: isRead,
    created_at: '2027-01-01T01:00:00.000Z',
  }
}

/** 可以由測試決定何時回應的請求 */
interface Pending {
  path: string
  signal?: AbortSignal
  resolve: (value: unknown) => void
  reject: (reason: unknown) => void
}
let requests: Pending[] = []
const listRequests = () => requests.filter(({ path }) => path === LIST)
const readAllRequests = () => requests.filter(({ path }) => path === READ_ALL)

let visibility: DocumentVisibilityState = 'visible'
let root: Root | null = null
let state: BackendNotificationsState

function Harness({ enabled }: { enabled: boolean }) {
  const value = useBackendNotifications(enabled)
  // 在 effect 裡交給測試讀取（render 期間不能改外部變數）
  useEffect(() => {
    state = value
  })
  return null
}

async function mount(enabled = true) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root!.render(<Harness enabled={enabled} />))
}

async function respond(request: Pending, value: unknown) {
  await act(async () => request.resolve(value))
}
async function fail(request: Pending, error: unknown = new ApiError(500, '伺服器發生錯誤')) {
  await act(async () => request.reject(error))
}
async function setVisibility(next: DocumentVisibilityState) {
  visibility = next
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
}
const ids = () => state.notices?.map(({ id }) => id)

beforeEach(() => {
  vi.useFakeTimers()
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  requests = []
  api.authorizedRequest.mockImplementation(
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
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('後端通知的讀取時機', () => {
  it('掛載時讀取最近 30 筆，讀到前清單為 null', async () => {
    await mount()
    expect(listRequests()).toHaveLength(1)
    expect(state.notices).toBeNull()
    await respond(listRequests()[0], [raw('1'), raw('2', true)])
    expect(ids()).toEqual(['1', '2'])
    expect(state.notices?.map(({ isRead }) => isRead)).toEqual([false, true])
  })

  it('沒有啟用（示範模式）時不送任何請求', async () => {
    await mount(false)
    await act(async () => vi.advanceTimersByTime(60_000))
    await setVisibility('hidden')
    await setVisibility('visible')
    expect(api.authorizedRequest).not.toHaveBeenCalled()
    expect(state.notices).toBeNull()
    expect(state.failed).toBe(false)
  })

  // spectra-scenario: notification-bell / Timed refresh only while visible
  it('分頁可見時每 30 秒重讀一次，隱藏時不讀', async () => {
    await mount()
    await respond(listRequests()[0], [])
    await act(async () => vi.advanceTimersByTime(30_000))
    expect(listRequests()).toHaveLength(2)
    await respond(listRequests()[1], [])

    visibility = 'hidden'
    await act(async () => vi.advanceTimersByTime(30_000))
    expect(listRequests()).toHaveLength(2)
  })

  // spectra-scenario: notification-bell / Returning to the page refreshes
  it('分頁從背景切回可見時立即重讀', async () => {
    await mount()
    await respond(listRequests()[0], [])
    await setVisibility('hidden')
    expect(listRequests()).toHaveLength(1)
    await setVisibility('visible')
    expect(listRequests()).toHaveLength(2)
  })

  it('refresh() 會重讀', async () => {
    await mount()
    await respond(listRequests()[0], [])
    await act(async () => state.refresh())
    expect(listRequests()).toHaveLength(2)
  })

  it('開始新的讀取時取消舊讀取，舊回應不寫進清單', async () => {
    await mount()
    const first = listRequests()[0]
    await act(async () => state.refresh())
    expect(first.signal?.aborted).toBe(true)
    await respond(listRequests()[1], [raw('new')])
    await respond(first, [raw('old')])
    expect(ids()).toEqual(['new'])
  })

  it('卸載時取消進行中的讀取，之後不再定時讀取', async () => {
    await mount()
    const first = listRequests()[0]
    act(() => root?.unmount())
    root = null
    expect(first.signal?.aborted).toBe(true)
    await act(async () => vi.advanceTimersByTime(60_000))
    expect(listRequests()).toHaveLength(1)
  })
})

describe('後端通知讀取失敗', () => {
  // spectra-scenario: notification-bell / Failure after success keeps the list
  it('成功後下一次定時讀取失敗，保留上一次的清單', async () => {
    await mount()
    await respond(listRequests()[0], [raw('1')])
    await act(async () => vi.advanceTimersByTime(30_000))
    await fail(listRequests()[1])
    expect(ids()).toEqual(['1'])
    expect(state.failed).toBe(false)
  })

  it('從未讀成功時回報讀不到，之後成功就清除', async () => {
    await mount()
    await fail(listRequests()[0])
    expect(state.notices).toBeNull()
    expect(state.failed).toBe(true)
    await act(async () => state.refresh())
    await respond(listRequests()[1], [raw('1')])
    expect(ids()).toEqual(['1'])
    expect(state.failed).toBe(false)
  })

  it('回應不是陣列視為讀取失敗', async () => {
    await mount()
    await respond(listRequests()[0], { items: [] })
    expect(state.notices).toBeNull()
    expect(state.failed).toBe(true)
  })
})

describe('打開鈴鐺時標成已讀', () => {
  async function mountWith(items: unknown[]) {
    await mount()
    await respond(listRequests()[0], items)
  }

  // spectra-scenario: notification-bell / Opening the bell marks backend notifications read
  it('顯示的通知有未讀時，本頁立即標成已讀、送一次 read-all，結束後重讀', async () => {
    await mountWith([raw('1'), raw('2')])
    await act(async () => state.markShownRead(['1', '2']))
    expect(state.notices?.every(({ isRead }) => isRead)).toBe(true)
    expect(readAllRequests()).toHaveLength(1)
    expect(api.authorizedRequest).toHaveBeenCalledWith(READ_ALL, expect.objectContaining({ method: 'PUT' }))
    expect(listRequests()).toHaveLength(1)
    await respond(readAllRequests()[0], undefined)
    expect(listRequests()).toHaveLength(2)
  })

  it('只把傳入的通知標成已讀', async () => {
    await mountWith([raw('1'), raw('2')])
    await act(async () => state.markShownRead(['1']))
    expect(state.notices?.map(({ isRead }) => isRead)).toEqual([true, false])
  })

  // spectra-scenario: notification-bell / Nothing unread sends no read-all
  it('傳入的通知都已讀時不送 read-all，只重讀', async () => {
    await mountWith([raw('1', true)])
    await act(async () => state.markShownRead([]))
    expect(readAllRequests()).toHaveLength(0)
    expect(listRequests()).toHaveLength(2)
  })

  // spectra-scenario: notification-bell / Failed read-all restores the backend state
  it('read-all 失敗後重讀，以後端狀態為準', async () => {
    await mountWith([raw('1')])
    await act(async () => state.markShownRead(['1']))
    await fail(readAllRequests()[0])
    expect(listRequests()).toHaveLength(2)
    await respond(listRequests()[1], [raw('1')])
    expect(state.notices?.[0].isRead).toBe(false)
    expect(state.failed).toBe(false)
  })

  // spectra-scenario: notification-bell / read-all and the reload both fail
  it('read-all 與重讀都失敗時，只把這次標成已讀的還原成未讀，清單保留', async () => {
    await mountWith([raw('1', true), raw('2')])
    await act(async () => state.markShownRead(['2']))
    expect(state.notices?.map(({ isRead }) => isRead)).toEqual([true, true])
    await fail(readAllRequests()[0])
    expect(state.notices?.map(({ isRead }) => isRead)).toEqual([true, false])
    await fail(listRequests()[1])
    expect(ids()).toEqual(['1', '2'])
    expect(state.notices?.map(({ isRead }) => isRead)).toEqual([true, false])
    expect(state.failed).toBe(false)
  })

  // spectra-scenario: notification-bell / read-all succeeds but the reload fails
  it('read-all 成功但重讀失敗時維持已讀', async () => {
    await mountWith([raw('1')])
    await act(async () => state.markShownRead(['1']))
    await respond(readAllRequests()[0], undefined)
    await fail(listRequests()[1])
    expect(state.notices?.[0].isRead).toBe(true)
  })

  it('被取消的 read-all 失敗時不還原', async () => {
    await mountWith([raw('1'), raw('2')])
    await act(async () => state.markShownRead(['1']))
    const first = readAllRequests()[0]
    await act(async () => state.markShownRead(['2']))
    expect(first.signal?.aborted).toBe(true)
    expect(state.notices?.map(({ isRead }) => isRead)).toEqual([true, true])
  })

  // spectra-scenario: notification-bell / Earlier read does not undo read-all
  it('送出 read-all 前開始的讀取，回應不會把已讀改回未讀', async () => {
    await mountWith([raw('1')])
    await act(async () => vi.advanceTimersByTime(30_000))
    const earlier = listRequests()[1]
    await act(async () => state.markShownRead(['1']))
    expect(earlier.signal?.aborted).toBe(true)
    await respond(earlier, [raw('1')])
    expect(state.notices?.[0].isRead).toBe(true)
  })

  it('read-all 進行中不定時重讀，結束後才重讀', async () => {
    await mountWith([raw('1')])
    await act(async () => state.markShownRead(['1']))
    await act(async () => vi.advanceTimersByTime(30_000))
    await setVisibility('hidden')
    await setVisibility('visible')
    expect(listRequests()).toHaveLength(1)
    await respond(readAllRequests()[0], undefined)
    expect(listRequests()).toHaveLength(2)
  })

  it('卸載時取消進行中的 read-all，結束後不再重讀', async () => {
    await mountWith([raw('1')])
    await act(async () => state.markShownRead(['1']))
    const write = readAllRequests()[0]
    act(() => root?.unmount())
    root = null
    expect(write.signal?.aborted).toBe(true)
    await act(async () => vi.advanceTimersByTime(30_000))
    expect(listRequests()).toHaveLength(1)
  })
})
