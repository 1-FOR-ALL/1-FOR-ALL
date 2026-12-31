import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../lib/api/client'
import { createPendingCountStore } from './pendingCount'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('Pending count in backend mode', () => {
  it('loads the count when a user signs in, and shows nothing before it arrives', async () => {
    const fetchCount = vi.fn(async () => 3)
    const store = createPendingCountStore(fetchCount)
    expect(store.getSnapshot()).toBeNull()
    store.setViewer(9)
    expect(store.getSnapshot()).toBeNull()
    await flush()
    expect(store.getSnapshot()).toBe(3)
    expect(fetchCount).toHaveBeenCalledTimes(1)
  })

  // spectra-scenario: approval-backend / Count after approving
  it('reloading after an approval shows the new count (3 → 2)', async () => {
    const fetchCount = vi.fn<() => Promise<number>>().mockResolvedValueOnce(3).mockResolvedValueOnce(2)
    const store = createPendingCountStore(fetchCount)
    store.setViewer(9)
    await flush()
    expect(store.getSnapshot()).toBe(3)
    store.reload()
    await flush()
    expect(store.getSnapshot()).toBe(2)
  })

  it('a failed reload keeps the last loaded count', async () => {
    const fetchCount = vi.fn<() => Promise<number>>().mockResolvedValueOnce(3).mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    const store = createPendingCountStore(fetchCount)
    store.setViewer(9)
    await flush()
    store.reload()
    await flush()
    expect(store.getSnapshot()).toBe(3)
  })

  it('a failed first load shows nothing', async () => {
    const store = createPendingCountStore(vi.fn(async () => Promise.reject(new ApiError(500, 'Internal server error'))))
    store.setViewer(9)
    await flush()
    expect(store.getSnapshot()).toBeNull()
  })

  it('switching users clears the count, and a late answer for the previous user is ignored', async () => {
    let answerFirst: (count: number) => void = () => {}
    const fetchCount = vi
      .fn<() => Promise<number>>()
      .mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)))
      .mockResolvedValueOnce(1)
    const store = createPendingCountStore(fetchCount)
    store.setViewer(9)
    store.setViewer(8)
    await flush()
    expect(store.getSnapshot()).toBe(1)
    answerFirst(7)
    await flush()
    expect(store.getSnapshot()).toBe(1)
  })

  it('signing out clears the count and does not load', async () => {
    const fetchCount = vi.fn(async () => 3)
    const store = createPendingCountStore(fetchCount)
    store.setViewer(9)
    await flush()
    store.setViewer(null)
    store.reload()
    await flush()
    expect(store.getSnapshot()).toBeNull()
    expect(fetchCount).toHaveBeenCalledTimes(1)
  })
})
