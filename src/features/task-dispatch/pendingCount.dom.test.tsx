// @vitest-environment happy-dom
import { cleanup, fireEvent, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { mockUsers } from '../../mocks/users'
import { demoTaskSnapshot } from './demo'
import { featureModule } from './module'
import { fetchTasks } from './taskApi'
import { useTaskReviews } from './taskReviewsContext'

vi.mock('./taskApi', () => ({ fetchTasks: vi.fn() }))
vi.mock('../projects/useTaskStats', () => ({ useTaskStats: () => demoTaskSnapshot().tasks }))

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

function renderCounts() {
  const currentUser = mockUsers.find((user) => user.id === 8)!
  const Provider = featureModule.Provider!
  const usePendingCount = featureModule.usePendingCount!
  return renderHook(() => ({ count: usePendingCount()['/tasks'], home: useTaskReviews() }), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <CurrentUserContext.Provider value={{ currentUser, setCurrentUserId: vi.fn() }}>
        <Provider>{children}</Provider>
      </CurrentUserContext.Provider>
    ),
  }).result
}

it('示範模式側欄與首頁共用主管可審核的任務成果', () => {
  vi.stubEnv('VITE_API_BASE_URL', '')
  const result = renderCounts()
  expect(result.current.count).toBe(3)
  expect(result.current.count).toBe(result.current.home.pendingReviews.length)
  expect(fetchTasks).not.toHaveBeenCalled()
})

it('後端任務重新讀取、失敗或審完時都清除紅點', async () => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://example.test')
  const task = demoTaskSnapshot().tasks.find(({ id }) => id === 'demo-03')!
  const pending = { ...task, remote: { canManage: true, archived: false, assigneeName: '員工', projectName: null } }
  const fetch = vi.mocked(fetchTasks)
  fetch.mockResolvedValueOnce([pending]).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([pending]).mockResolvedValueOnce([])
  const result = renderCounts()
  expect(result.current.count).toBe(0)
  await waitFor(() => expect(result.current.count).toBe(1))
  expect(fetch).toHaveBeenCalledTimes(1)
  fireEvent.focus(window)
  expect(result.current.count).toBe(0)
  await waitFor(() => expect(result.current.home.taskNotice).toContain('無法讀取'))
  expect(result.current.count).toBe(0)
  fireEvent.focus(window)
  await waitFor(() => expect(result.current.count).toBe(1))
  fireEvent.focus(window)
  await waitFor(() => expect(result.current.home.tasks).toEqual([]))
  expect(result.current.count).toBe(0)
})
