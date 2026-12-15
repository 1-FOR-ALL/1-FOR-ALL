// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { mockUsers } from '../../mocks/users'
import { AnnouncementsProvider } from '../announcements/AnnouncementsProvider'
import { featureModule as announcementsModule } from '../announcements/module'
import { createSeedAnnouncements } from '../announcements/seed'
import { AttendanceProvider } from '../attendance/AttendanceProvider'
import { featureModule as attendanceModule } from '../attendance/module'
import { readStoredSnapshot, type AttendancePersistence } from '../attendance/storage'
import { CalendarProvider } from '../calendar/CalendarProvider'
import { featureModule as taskModule } from '../task-dispatch/module'
import { featureModule as homeModule } from './module'

vi.mock('../task-dispatch/indexedTaskStorage', () => ({
  indexedTaskStorage: { read: async () => null, write: async () => false },
  subscribeToTaskChanges: () => () => {},
}))

vi.mock('../attendance/indexedAttendanceStorage', () => {
  const indexedAttendanceStorage: AttendancePersistence = {
    async transact(operation) {
      const snapshot = readStoredSnapshot(undefined)
      snapshot.records.push({ employeeId: 9, date: '2026-12-15', clockIn: '09:00', clockOut: null })
      snapshot.requests.push({
        id: 'pending-correction',
        employeeId: 9,
        submittedAt: '2026-11-20T03:00:00Z',
        application: { type: 'correction', date: '2026-11-19', punch: 'clockIn', time: '09:00' },
        decision: null,
      })
      return operation(snapshot, () => {})
    },
  }
  return { indexedAttendanceStorage, subscribeToAttendanceChanges: () => () => {} }
})

let root: Root
let container: HTMLDivElement
let router: ReturnType<typeof createMemoryRouter> | undefined

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.setSystemTime(new Date(2026, 11, 15, 12))
  localStorage.clear()
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(() => root.unmount())
  router?.dispose()
  router = undefined
  container.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function openAs(userId: number, path = '/') {
  const user = mockUsers.find(({ id }) => id === userId)!
  const routes = { ...homeModule.routes, ...announcementsModule.routes, ...attendanceModule.routes, ...taskModule.routes }
  router = createMemoryRouter(
    Object.entries(routes).map(([routePath, route]) => ({ path: routePath, ...route })),
    { initialEntries: [path] },
  )
  await act(async () =>
    root.render(
      <CurrentUserContext.Provider value={{ currentUser: user, setCurrentUserId: () => {} }}>
        <AnnouncementsProvider>
          <AttendanceProvider>
            <CalendarProvider>
              <RouterProvider router={router!} />
            </CalendarProvider>
          </AttendanceProvider>
        </AnnouncementsProvider>
      </CurrentUserContext.Provider>,
    ),
  )
  return router
}

function button(scope: ParentNode, name: string) {
  const match = Array.from(scope.querySelectorAll('button')).find(
    (item) => item.getAttribute('aria-label') === name || item.textContent?.trim() === name,
  )
  if (!match) throw new Error(`找不到按鈕：${name}`)
  return match
}

async function click(target: HTMLElement | null) {
  expect(target).not.toBeNull()
  await act(async () => target!.click())
}

const pending = () => container.querySelector('[aria-labelledby="home-pending"]')!
const dialog = () => document.querySelector('[role="dialog"]')

it('主管可從首頁的待審核筆數打開任務清單和審核視窗', async () => {
  const page = await openAs(8)
  const entry = pending().querySelector<HTMLAnchorElement>('a[href="/tasks?review=pending"]')
  expect(entry?.textContent).toContain('待你審核 3 筆')
  await click(entry)
  expect(page.state.location.search).toBe('?review=pending')
  const rows = container.querySelectorAll('tbody tr')
  expect(rows).toHaveLength(3)
  expect(Array.from(rows).every((row) => row.textContent?.includes('待審核'))).toBe(true)
  await click(rows[0].querySelector('button'))
  expect(dialog()?.getAttribute('aria-label')).toBe('任務成果審核')
  await act(() => page.navigate('/attendance?show=pending-leave'))
  const leaves = container.querySelector('table[aria-label="待審核請假"] tbody')
  expect(leaves?.querySelectorAll('tr')).toHaveLength(1)
  expect(leaves?.textContent).not.toContain('補登')
})

it('員工從首頁只看到待審核請假，出缺勤一般清單仍包含補登', async () => {
  await openAs(9)
  expect(container.querySelector('[aria-labelledby="home-attendance"]')?.textContent).toContain('尚未下班打卡')
  const entry = pending().querySelector<HTMLAnchorElement>('a[href="/attendance?show=pending-leave"]')
  expect(entry?.textContent).toContain('待審核 1 筆')
  await click(entry)
  expect(dialog()?.getAttribute('aria-label')).toBe('待審核請假')
  expect(dialog()?.textContent).toContain('共 1 筆')
  expect(dialog()?.textContent).not.toContain('補登')
  await click(button(dialog()!, '關閉'))
  await click(button(container, '待審核申請'))
  expect(dialog()?.textContent).toContain('共 2 筆')
  expect(dialog()?.textContent).toContain('補登')
})

it('管理員的請假列沒有可開啟的個人或部門申請入口', async () => {
  await openAs(1)
  const leave = Array.from(pending().querySelectorAll('li')).find((row) => row.textContent?.includes('請假申請'))!
  expect(leave.textContent).toContain('目前無待審核請假')
  expect(leave.querySelector('a')).toBeNull()
})

it('員工的任務詳情網址直接開啟該筆可見任務', async () => {
  const page = await openAs(9, '/tasks?task=demo-07')
  expect(dialog()?.getAttribute('aria-label')).toBe('任務詳情')
  expect(dialog()?.textContent).toContain('檢查行動版導覽')
  await click(button(dialog()!, '關閉'))
  expect(dialog()).toBeNull()
  expect(page.state.location.search).toBe('')
})

it('關閉部門公告後保留部門頁籤，無權查看的連結只清除公告參數', async () => {
  const page = await openAs(9, '/announcements?announcement=seed-a3&source=home')
  expect(dialog()?.textContent).toContain('業務部 12 月業績目標')
  await click(button(dialog()!, '關閉'))
  expect(page.state.location.search).toBe('?source=home')
  expect(container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('業務部')
  const restricted = createSeedAnnouncements(new Date()).find(
    ({ department_id, status }) => department_id === 'it' && status === 'published',
  )!
  expect(restricted).toBeDefined()
  await act(() => page.navigate(`/announcements?announcement=${restricted.id}&source=home`))
  expect(dialog()).toBeNull()
  expect(page.state.location.search).toBe('?source=home')
  expect(container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('業務部')
})
