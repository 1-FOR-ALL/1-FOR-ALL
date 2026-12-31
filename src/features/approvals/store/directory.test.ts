import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../lib/api/client'
import type { User } from '../../../types'
import { userName, userWithDepartment } from '../format'
import { createDirectoryStore, getDirectoryStore, MAX_AGE_MS } from './directory'
import { forgetNames, rememberNames } from './personNames'

const salesManager: User = { id: 8, name: '陳志豪', role: 'manager', department: 'sales' }
const financeManager: User = { id: 5, name: '劉建宏', role: 'manager', department: 'finance' }

afterEach(() => {
  vi.unstubAllEnvs()
  forgetNames()
})

describe('Approver directory and default stages in backend mode: directory store', () => {
  it('loads the directory once and reports ready', async () => {
    const fetchDirectory = vi.fn(async () => [salesManager, financeManager])
    const store = createDirectoryStore(fetchDirectory)
    expect(store.getSnapshot().status).toBe('idle')
    const first = store.load()
    void store.load()
    expect(store.getSnapshot().status).toBe('loading')
    await first
    expect(store.getSnapshot()).toEqual({ status: 'ready', users: [salesManager, financeManager] })
    await store.load()
    expect(fetchDirectory).toHaveBeenCalledTimes(1)
  })

  it('a failed load reports error, and loading again retries', async () => {
    const fetchDirectory = vi.fn<() => Promise<User[]>>()
    fetchDirectory.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    fetchDirectory.mockResolvedValueOnce([salesManager])
    const store = createDirectoryStore(fetchDirectory)
    await store.load()
    expect(store.getSnapshot().status).toBe('error')
    await store.load()
    expect(store.getSnapshot()).toEqual({ status: 'ready', users: [salesManager] })
  })

  // 審查：簽核人員名單缺少更新及失效機制
  it('a directory older than five minutes is read again in the background, keeping the old list while it loads', async () => {
    let time = 0
    const fetchDirectory = vi.fn<() => Promise<User[]>>()
    fetchDirectory.mockResolvedValueOnce([salesManager, financeManager])
    fetchDirectory.mockResolvedValueOnce([salesManager])
    const store = createDirectoryStore(fetchDirectory, () => time)
    await store.load()
    time = MAX_AGE_MS - 1
    await store.load()
    expect(fetchDirectory).toHaveBeenCalledTimes(1)

    time = MAX_AGE_MS + 1
    const reading = store.load()
    expect(store.getSnapshot()).toEqual({ status: 'ready', users: [salesManager, financeManager] })
    await reading
    expect(fetchDirectory).toHaveBeenCalledTimes(2)
    expect(store.getSnapshot()).toEqual({ status: 'ready', users: [salesManager] })
  })

  it('refresh reads the directory again right away; a failed refresh keeps the list shown', async () => {
    const fetchDirectory = vi.fn<() => Promise<User[]>>()
    fetchDirectory.mockResolvedValueOnce([salesManager, financeManager])
    fetchDirectory.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    fetchDirectory.mockResolvedValueOnce([financeManager])
    const store = createDirectoryStore(fetchDirectory)
    await store.load()
    await store.refresh()
    expect(store.getSnapshot()).toEqual({ status: 'ready', users: [salesManager, financeManager] })
    await store.refresh()
    expect(store.getSnapshot()).toEqual({ status: 'ready', users: [financeManager] })
    expect(fetchDirectory).toHaveBeenCalledTimes(3)
  })
})

describe('Approver directory and default stages in backend mode: names', () => {
  // spectra-scenario: approval-backend / Name of a disabled actor
  it('an actor no longer in the directory is shown with the name from the request response', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    rememberNames([[77, '已離職的簽核人']])
    expect(userName(77)).toBe('已離職的簽核人')
  })

  it('falls back to the directory, then to 未知使用者; backend mode does not use the mock users', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    const store = getDirectoryStore()
    store.replaceForTest([salesManager])
    expect(userName(8)).toBe('陳志豪')
    expect(userWithDepartment(8)).toBe('陳志豪（業務部）')
    // mock 使用者 9（王小明）在後端模式不算數
    expect(userName(9)).toBe('未知使用者')
    store.replaceForTest([])
  })

  it('demo mode keeps using the mock users', () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    expect(userName(9)).toBe('王小明')
  })
})
