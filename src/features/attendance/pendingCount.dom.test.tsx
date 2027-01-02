// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { mockUsers } from '../../mocks/users'
import { AttendanceContext } from './attendanceContext'
import { featureModule } from './module'
import { createAttendanceStore } from './storage'

afterEach(cleanup)

it('只回報主管待審的請假，讀取失敗及審完時清除紅點', async () => {
  let offline = false
  const store = createAttendanceStore({
    async transact(operation) {
      if (offline) throw new Error('offline')
      return operation(undefined, vi.fn())
    },
  })
  let currentUser = mockUsers.find((user) => user.department === 'hr' && user.role === 'manager')!
  const { result, rerender } = renderHook(featureModule.usePendingCount, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <CurrentUserContext.Provider value={{ currentUser, setCurrentUserId: vi.fn() }}>
        <AttendanceContext.Provider value={store}>{children}</AttendanceContext.Provider>
      </CurrentUserContext.Provider>
    ),
  })
  expect(result.current['/attendance']).toBe(0)
  await act(() => store.refresh())
  expect(result.current['/attendance']).toBe(1)
  offline = true
  await act(() => store.refresh())
  expect(result.current['/attendance']).toBe(0)
  offline = false
  await act(() => store.refresh())
  const reviewer = currentUser
  currentUser = mockUsers.find((user) => user.id === 9)!
  rerender()
  expect(result.current['/attendance']).toBe(0)
  currentUser = reviewer
  rerender()
  expect(result.current['/attendance']).toBe(1)
  await act(async () => {
    await store.update((snapshot) => ({ ...snapshot, requests: [] }))
  })
  expect(result.current['/attendance']).toBe(0)
})
