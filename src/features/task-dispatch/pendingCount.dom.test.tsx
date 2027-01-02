// @vitest-environment happy-dom
import { act, cleanup, fireEvent, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { mockUsers } from '../../mocks/users'
import { demoTaskSnapshot } from './demo'
import { featureModule } from './module'
import { fetchTasks } from './taskApi'
import { notifyLocalTaskChange } from './taskListChanges'
import { useTaskReviews } from './taskReviewsContext'

vi.mock('./taskApi', () => ({ fetchTasks: vi.fn() }))
vi.mock('../projects/useTaskStats', () => ({ useTaskStats: () => demoTaskSnapshot().tasks }))

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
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

it('首次失敗與背景更新期間待審歸零，保留舊清單並在更新失敗時提示', async () => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://example.test')
  vi.stubGlobal('BroadcastChannel', undefined)
  const task = demoTaskSnapshot().tasks.find(({ id }) => id === 'demo-03')!
  const pending = { ...task, remote: { canManage: true, archived: false, assigneeName: '員工', projectName: null } }
  let failRefresh!: (error: Error) => void
  const refresh = new Promise<typeof pending[]>((_, reject) => {
    failRefresh = reject
  })
  vi.mocked(fetchTasks)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce([pending])
    .mockReturnValueOnce(refresh)
    .mockResolvedValueOnce([pending])
    .mockResolvedValueOnce([])

  const result = renderCounts()
  function check(tasks: typeof pending[], count: number, notice?: string) {
    expect(result.current.home.tasks).toEqual(tasks)
    expect(result.current.home.taskNotice).toBe(notice)
    expect(result.current.home.pendingReviewCount).toBe(count)
    expect(result.current.count).toBe(count)
  }

  check([], 0, '任務成果讀取中')
  await waitFor(() => check([], 0, '任務成果暫時無法讀取'))
  fireEvent.focus(window)
  await waitFor(() => check([pending], 1))

  fireEvent.focus(window)
  check([pending], 0)
  await act(async () => failRefresh(new Error('offline')))
  check([pending], 0, '任務成果更新失敗，資料可能已過期')

  fireEvent.focus(window)
  check([pending], 0)
  await waitFor(() => check([pending], 1))
  act(() => notifyLocalTaskChange())
  await waitFor(() => check([], 0))
})
