import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { test } from 'node:test'
import { createServer } from 'vite'
import type { CurrentUserContextValue } from '../src/auth/currentUserContext'
import type { AttendanceStore } from '../src/features/attendance/storage'

test('only the demo store reports attendance decisions, even when API requests load late or the shell remounts', async (t) => {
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

  function renderNotifications(userId: number, store?: AttendanceStore) {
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

  const { createApiAttendanceStore } = (await server.ssrLoadModule(
    '/src/features/attendance/attendanceApi.ts',
  )) as typeof import('../src/features/attendance/attendanceApi')
  const employee = mockUsers.find((user) => user.id === 9)
  assert.ok(employee)
  const apiStore = createApiAttendanceStore(employee)
  // 模擬補登資料在鈴鐺之後才載入，以及重新整理後再次取得同一筆結果。
  assert.deepEqual(renderNotifications(9, apiStore), [])
  const loaded = { ...apiStore, getState: store.getState }
  assert.deepEqual(renderNotifications(9, loaded), [])
  assert.deepEqual(renderNotifications(9, { ...createApiAttendanceStore(employee), getState: store.getState }), [])
})

test('attendance bell formats approved and rejected API notifications independently of the request list', async (t) => {
  const server = await createServer({ server: { middlewareMode: true, ws: false, watch: null } })
  t.after(() => server.close())
  const { featureModule } = (await server.ssrLoadModule(
    '/src/features/attendance/module.tsx',
  )) as typeof import('../src/features/attendance/module')
  const { parseBackendNotifications, toBellNotification } = (await server.ssrLoadModule(
    '/src/components/sidebar/backendNotifications.ts',
  )) as typeof import('../src/components/sidebar/backendNotifications')

  for (const type of ['leave_approved', 'leave_rejected', 'correction_approved', 'correction_rejected']) {
    const rejected = type.endsWith('_rejected')
    const title = (type.startsWith('leave') ? '請假｜事假' : '補登｜缺上班打卡') + (rejected ? '已駁回' : '已核准')
    const createdAt = '2027-01-02T01:00:00.000Z'
    const data = { period: '2027/01/04 09:00', review_comment: '請核對時間' }
    const [notice] = parseBackendNotifications([{ id: '42', type, title, created_at: createdAt, data, is_read: true }])
    assert.deepEqual(toBellNotification(notice, featureModule.notificationTypes), {
      id: '42',
      title,
      time: createdAt,
      detail: data.period,
      ...(rejected && { message: '駁回原因：請核對時間' }),
    })
    assert.deepEqual(toBellNotification({ ...notice, data: { period: 1, review_comment: {} } }, featureModule.notificationTypes), {
      id: '42',
      title,
      time: createdAt,
    })
  }
})
