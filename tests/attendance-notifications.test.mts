import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { test } from 'node:test'
import { createServer } from 'vite'
import type { CurrentUserContextValue } from '../src/auth/currentUserContext'
import type { createAttendanceStore } from '../src/features/attendance/storage'

test('attendance notifications support rendering the shared shell without the attendance provider', async (t) => {
  const server = await createServer({ server: { middlewareMode: true, ws: false, watch: null } })
  t.after(() => server.close())

  const { featureModule } = (await server.ssrLoadModule(
    '/src/features/attendance/module.tsx',
  )) as typeof import('../src/features/attendance/module')
  const { CurrentUserContext } = (await server.ssrLoadModule(
    '/src/auth/currentUserContext.ts',
  )) as typeof import('../src/auth/currentUserContext')
  const { AttendanceContext } = (await server.ssrLoadModule(
    '/src/features/attendance/attendanceContext.ts',
  )) as typeof import('../src/features/attendance/attendanceContext')
  const { createAttendanceStore: createStore } = (await server.ssrLoadModule(
    '/src/features/attendance/storage.ts',
  )) as typeof import('../src/features/attendance/storage')
  const { mockUsers } = (await server.ssrLoadModule('/src/mocks/users.ts')) as typeof import('../src/mocks/users')

  let notifications: ReturnType<typeof featureModule.useNotifications> = []
  function NotificationReporter() {
    notifications = featureModule.useNotifications()
    return null
  }

  function renderNotifications(userId: number, store?: ReturnType<typeof createAttendanceStore>) {
    const currentUser = mockUsers.find((user) => user.id === userId)
    assert.ok(currentUser)
    const currentUserValue: CurrentUserContextValue = { currentUser, setCurrentUserId() {} }
    const reporter = createElement(NotificationReporter)
    renderToString(
      createElement(
        CurrentUserContext.Provider,
        { value: currentUserValue },
        store ? createElement(AttendanceContext.Provider, { value: store }, reporter) : reporter,
      ),
    )
    return notifications
  }

  assert.deepEqual(renderNotifications(9), [])

  const store = createStore({
    async transact(operation) {
      return operation(undefined, () => {})
    },
  })
  const snapshot = store.getState().snapshot
  assert.equal(
    await store.update(() => ({
      ...snapshot,
      requests: [
        {
          id: 'rejected-request',
          employeeId: 9,
          submittedAt: '2026-11-28T09:00:00.000Z',
          application: { type: 'correction', date: '2026-11-18', punch: 'clockIn', time: '09:00' },
          decision: { status: 'rejected', reviewerId: 8, decidedAt: '2026-11-30T10:00:00.000Z', reason: '請核對時間' },
        },
      ],
    })),
    '',
  )
  assert.equal(renderNotifications(9, store)[0]?.message, '駁回原因：請核對時間')
  assert.deepEqual(renderNotifications(10, store), [])
})
