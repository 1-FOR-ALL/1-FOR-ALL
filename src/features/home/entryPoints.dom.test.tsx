import * as calendarApi from '../calendar/calendarApi'
// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { TopBarTabsContext } from '../../components/topBar/topBarTabsContext'
import { mockUsers } from '../../mocks/users'
import { AnnouncementsProvider } from '../announcements/AnnouncementsProvider'
import { featureModule as announcementsModule } from '../announcements/module'
import { createSeedAnnouncements, YEAR_END_PARTY_ANNOUNCEMENT_ID } from '../announcements/seed'
import { AttendanceProvider } from '../attendance/AttendanceProvider'
import { featureModule as attendanceModule } from '../attendance/module'
import { readStoredSnapshot, type AttendancePersistence } from '../attendance/storage'
import { CalendarProvider } from '../calendar/CalendarProvider'
import { getProjectStore } from '../projects/projectStore'
import { createTask, startTask, submitTask } from '../task-dispatch/actions'
import { indexedTaskStorage } from '../task-dispatch/indexedTaskStorage'
import { TaskReviewsProvider } from '../task-dispatch/TaskReviewsProvider'
import { featureModule as taskModule } from '../task-dispatch/module'
import { createTaskStore, type StoredTasks } from '../task-dispatch/storage'
import { featureModule as homeModule } from './module'

vi.mock('../task-dispatch/indexedTaskStorage', () => ({
  indexedTaskStorage: {
    read: async () => storedTasks,
    write: async (revision: string | null, entry: StoredTasks) => {
      if (revision !== (storedTasks?.revision ?? null)) return false
      storedTasks = entry
      return true
    },
  },
  // 模擬沒有 BroadcastChannel 的同分頁操作。
  subscribeToTaskChanges: () => undefined,
}))

let storedTasks: StoredTasks | null
let includeSyncingLeave = false

vi.mock('../attendance/indexedAttendanceStorage', () => {
  const indexedAttendanceStorage: AttendancePersistence = {
    async transact(operation) {
      const snapshot = readStoredSnapshot(undefined)
      if (includeSyncingLeave) {
        const mine = snapshot.requests.find((item) => item.employeeId === 9 && item.application.type === 'leave' && !item.decision)!
        snapshot.requests.push({
          ...mine,
          id: 'leave-syncing',
          remote: {
            id: 'syncing',
            reviewer: false,
            name: '測試申請人',
            department: null,
            attachmentCount: 0,
            requiresAttachment: false,
            awaitingStatus: true,
          },
        })
      }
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
  vi.setSystemTime(new Date('2026-12-15T10:00:00Z'))
  localStorage.clear()
  storedTasks = null
  includeSyncingLeave = false
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(() => root.unmount())
  router?.dispose()
  router = undefined
  container.remove()
  vi.unstubAllEnvs()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('首頁依台灣日期顯示打卡，主管點查看明細直接進入個人出勤', async () => {
  vi.setSystemTime(new Date('2026-12-15T23:30:00+08:00'))
  // 模擬電腦當地日期已是隔天，台灣仍是 15 日。
  const getDate = Date.prototype.getDate
  const localDay = vi.spyOn(Date.prototype, 'getDate').mockImplementation(function (this: Date) {
    return this.getTime() === Date.now() ? 16 : getDate.call(this)
  })
  try {
    await openAs(9)
    expect(container.querySelector('[aria-labelledby="home-attendance"]')?.textContent).toContain('09:00')
  } finally {
    localDay.mockRestore()
  }
  const page = await openAs(1)
  const details = container.querySelector<HTMLAnchorElement>('[aria-labelledby="home-attendance"] a')
  await click(details)
  expect(page.state.location.pathname).toBe('/attendance')
  expect(page.state.location.search).toBe('?view=personal')
  expect(container.querySelector('h1')?.textContent).toContain('出缺勤管理首頁')
})

function TaskSidebarCount() {
  const usePendingCount = taskModule.usePendingCount!
  return <output data-task-count>{usePendingCount()['/tasks']}</output>
}

async function openAs(userId: number, path = '/') {
  const user = mockUsers.find(({ id }) => id === userId)!
  const routes = { ...homeModule.routes, ...announcementsModule.routes, ...attendanceModule.routes, ...taskModule.routes }
  router?.dispose()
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
              <TopBarTabsContext.Provider value={{ tabs: null, setTabs: vi.fn() }}>
                <TaskReviewsProvider>
                  <TaskSidebarCount />
                  <RouterProvider router={router!} />
                </TaskReviewsProvider>
              </TopBarTabsContext.Provider>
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
const progress = () => container.querySelector('[aria-labelledby="home-progress"]')!
const dialog = () => document.querySelector('[role="dialog"]')

it.each([
  { phase: '生效前', offset: -1000 },
  { phase: '生效後', offset: 1000 },
])('首頁輪播在新置頂公告 $phase 依發布時間排列置頂公告，再顯示一般公告', async ({ offset }) => {
  const publishAt = new Date('2026-12-15T10:00:00Z')
  const seed = createSeedAnnouncements(publishAt)
  const party = seed.find((item) => item.id === YEAR_END_PARTY_ANNOUNCEMENT_ID)!
  const ordinary = seed.find((item) => !item.is_pinned && item.department_id === null && item.status === 'published')!
  const newer = {
    ...party,
    id: 'new-pin',
    status: 'scheduled' as const,
    title: '新置頂公告',
    is_pinned: true,
    publish_at: publishAt.toISOString(),
  }
  vi.setSystemTime(new Date(publishAt.getTime() + offset))
  localStorage.setItem('eip.announcements', JSON.stringify([ordinary, party, newer]))
  await openAs(1)

  const expected = offset < 0 ? [party, ordinary] : [newer, party, ordinary]
  for (const item of expected) {
    expect(container.querySelector('[aria-label^="查看公告："]')?.getAttribute('aria-label')).toBe(`查看公告：${item.title}`)
    await click(button(container, '下一則公告'))
  }
  expect(container.querySelector('[aria-label^="查看公告："]')?.getAttribute('aria-label')).toBe(`查看公告：${expected[0].title}`)
})

it('主管可從首頁的待審核筆數打開任務清單和審核視窗', async () => {
  const page = await openAs(8)
  const entry = pending().querySelector<HTMLAnchorElement>('a[href="/tasks?review=pending"]')
  expect(entry?.textContent).toContain('待你審核 3 筆')
  expect(progress().querySelector('a[href^="/tasks?task="]')).not.toBeNull()
  expect(progress().querySelector('a[href="/tasks?review=pending"]')).toBeNull()
  await click(entry)
  expect(page.state.location.search).toBe('?review=pending')
  const rows = container.querySelectorAll('tbody tr')
  expect(rows).toHaveLength(3)
  expect(Array.from(rows).every((row) => row.textContent?.includes('待審核'))).toBe(true)
  await click(rows[0].querySelector('button'))
  expect(dialog()?.getAttribute('aria-label')).toBe('任務成果審核')
  await act(() => page.navigate('/'))
  const leave = 'a[href="/attendance?show=pending-leave"]'
  expect(pending().querySelector(leave)).toBeNull()
  expect(progress().querySelector(leave)).toBeNull()
})

it('跨部門專案成果可從首頁進入待審核清單並完成審核', async () => {
  const projects = getProjectStore()
  const owner = mockUsers.find(({ id }) => id === 8)!
  const admin = mockUsers.find(({ id }) => id === 1)!
  const projectId = 'website-refresh'
  const title = '換部門後指派給主管的任務'
  expect(projects.addMembers(owner, projectId, [11]).ok).toBe(true)
  try {
    expect(projects.update(admin, projectId, { department: 'hr' }).ok).toBe(true)
    const store = createTaskStore(indexedTaskStorage)
    await store.reload()
    expect((await createTask(store, 2, { title, description: '', assigneeId: 11, deadline: '', kind: 'project', projectId })).ok).toBe(true)
    const task = () => store.getState().snapshot.tasks.find((item) => item.title === title)!
    expect((await startTask(store, 11, task())).ok).toBe(true)
    expect((await submitTask(store, 11, task(), '跨部門成果內容', null)).ok).toBe(true)

    const page = await openAs(owner.id)
    const entry = () => pending().querySelector<HTMLAnchorElement>('a[href="/tasks?review=pending"]')
    expect(entry()?.textContent).toContain('待你審核 4 筆')
    expect(container.querySelector('[data-task-count]')?.textContent).toBe('4')
    await click(entry())
    const row = Array.from(container.querySelectorAll('tbody tr')).find((item) => item.textContent?.includes(title))
    expect(row).toBeDefined()
    await click(row!.querySelector('button'))
    expect(dialog()?.textContent).toContain('跨部門成果內容')
    expect(button(dialog()!, '審核通過').disabled).toBe(false)
    await click(button(dialog()!, '審核通過'))
    await click(button(dialog()!, '確認通過'))
    expect(dialog()?.getAttribute('aria-label')).toBe('審核已通過')
    await click(button(dialog()!, '確定'))
    expect(container.querySelector('tbody')?.textContent).not.toContain(title)
    expect(container.querySelector('[data-task-count]')?.textContent).toBe('3')
    await act(() => page.navigate('/'))
    expect(entry()?.textContent).toContain('待你審核 3 筆')
  } finally {
    await act(async () => {
      projects.update(admin, projectId, { department: 'sales' })
      projects.removeMember(owner, projectId, 11)
    })
  }
})

it('最新提交的成果留在員工的進度追蹤，主管只從待辦開啟該筆審核', async () => {
  const store = createTaskStore(indexedTaskStorage)
  await store.reload()
  const title = '首頁成果分流測試'
  expect((await createTask(store, 8, { title, description: '', assigneeId: 9, deadline: '', kind: 'general', projectId: '' })).ok).toBe(
    true,
  )
  const task = () => store.getState().snapshot.tasks.find((item) => item.title === title)!
  expect((await startTask(store, 9, task())).ok).toBe(true)
  expect((await submitTask(store, 9, task(), '已提交一般任務成果', null)).ok).toBe(true)

  const progressLink = () => progress().querySelector<HTMLAnchorElement>('a[href^="/tasks?task="]')
  await openAs(9)
  expect(progressLink()?.getAttribute('href')).toBe(`/tasks?task=${task().id}`)
  expect(progressLink()?.textContent).toContain('待審核')
  await click(progressLink())
  expect(dialog()?.textContent).toContain(title)

  const page = await openAs(8)
  expect(progressLink()?.getAttribute('href')).toBe('/tasks?task=demo-02')
  expect(progressLink()?.textContent).toContain('已完成')
  const review = () => pending().querySelector<HTMLAnchorElement>('a[href="/tasks?review=pending"]')
  expect(review()?.textContent).toContain('待你審核 4 筆')
  await click(review())
  const row = Array.from(container.querySelectorAll('tbody tr')).find((item) => item.textContent?.includes(title))
  await click(row?.querySelector('button') ?? null)
  expect(dialog()?.textContent).toContain('已提交一般任務成果')
  await click(button(dialog()!, '審核通過'))
  await click(button(dialog()!, '確認通過'))
  expect(dialog()?.getAttribute('aria-label')).toBe('審核已通過')
  await act(() => page.navigate('/'))
  expect(review()?.textContent).toContain('待你審核 3 筆')
  expect(progressLink()?.getAttribute('href')).toBe(`/tasks?task=${task().id}`)
  expect(progressLink()?.textContent).toContain('已完成')
})

it('瀏覽器返回待審核網址時，即使在我的任務，也會回到待審核清單並能開啟審核視窗', async () => {
  const page = await openAs(8)
  await click(pending().querySelector<HTMLAnchorElement>('a[href="/tasks?review=pending"]'))
  await click(container.querySelector<HTMLAnchorElement>('a[href="/tasks"]'))
  await click(button(container, '我的任務'))
  expect(container.querySelector('h1')?.textContent).toBe('我的任務')

  await act(() => page.navigate(-1))
  expect(page.state.location.pathname + page.state.location.search).toBe('/tasks?review=pending')
  expect(container.querySelector('h1')?.textContent).toBe('待審核成果')
  const rows = container.querySelectorAll('tbody tr')
  expect(rows).toHaveLength(3)
  expect(Array.from(rows).every((row) => row.textContent?.includes('待審核'))).toBe(true)
  await click(rows[0].querySelector('button'))
  expect(dialog()?.getAttribute('aria-label')).toBe('任務成果審核')
  expect(button(dialog()!, '審核通過').disabled).toBe(false)
})

it('瀏覽器上一頁與下一頁會關閉離開畫面的任務視窗', async () => {
  const page = await openAs(8)
  await click(pending().querySelector<HTMLAnchorElement>('a[href="/tasks?review=pending"]'))
  await click(container.querySelector<HTMLAnchorElement>('a[href="/tasks"]'))
  await click(button(container, '新增任務'))
  expect(dialog()?.getAttribute('aria-label')).toBe('新增任務')

  await act(() => page.navigate(-1))
  expect(page.state.location.search).toBe('?review=pending')
  expect(container.querySelector('h1')?.textContent).toBe('待審核成果')
  expect(dialog()).toBeNull()
  await click(container.querySelector<HTMLButtonElement>('tbody tr button'))
  expect(dialog()?.getAttribute('aria-label')).toBe('任務成果審核')

  await act(() => page.navigate(1))
  expect(page.state.location.search).toBe('')
  expect(container.querySelector('h1')?.textContent).toBe('任務管理')
  expect(dialog()).toBeNull()
})

it('員工從進度追蹤查看待審核請假並可撤回，出缺勤一般清單仍包含補登', async () => {
  await openAs(9)
  expect(container.querySelector('[aria-labelledby="home-attendance"]')?.textContent).toContain('尚未下班打卡')
  const href = 'a[href="/attendance?show=pending-leave"]'
  expect(pending().querySelector(href)).toBeNull()
  const entry = progress().querySelector<HTMLAnchorElement>(href)
  expect(entry?.textContent).toContain('我的請假')
  expect(entry?.textContent).toContain('等候人資審核 1 筆')
  await click(entry)
  expect(dialog()?.getAttribute('aria-label')).toBe('待審核請假')
  expect(dialog()?.textContent).toContain('共 1 筆')
  expect(dialog()?.textContent).not.toContain('補登')
  expect(dialog()?.querySelector<HTMLButtonElement>('button[aria-label^="撤回請假"]')?.disabled).toBe(false)
  await click(button(dialog()!, '關閉'))
  await click(button(container, '待審核申請'))
  expect(dialog()?.textContent).toContain('共 2 筆')
  expect(dialog()?.textContent).toContain('補登')
})

it('同一筆同步中的請假在首頁、個人統計和兩種清單都另計，首頁不混入補登', async () => {
  includeSyncingLeave = true
  await openAs(9)
  const entry = progress().querySelector<HTMLAnchorElement>('a[href="/attendance?show=pending-leave"]')
  expect(entry?.textContent).toMatch(/等候.*審核 1 筆.*1 筆狀態同步中/)
  await click(entry)
  expect(dialog()?.textContent).toMatch(/共 1 筆.*1 筆狀態同步中/)
  expect(dialog()?.textContent).not.toContain('補登')
  await click(button(dialog()!, '關閉'))
  const all = button(container, '待審核申請')
  expect(all.textContent).toMatch(/2 筆.*1 筆狀態同步中/)
  await click(all)
  expect(dialog()?.textContent).toMatch(/共 2 筆.*1 筆狀態同步中/)
})

it('管理員只在進度追蹤看到已完成成果，兩區皆無待審核請假入口', async () => {
  await openAs(1)
  const leave = 'a[href="/attendance?show=pending-leave"]'
  const task = 'a[href^="/tasks?task="]'
  expect(pending().querySelector(leave)).toBeNull()
  expect(progress().querySelector(leave)).toBeNull()
  expect(pending().querySelector(task)).toBeNull()
  const result = progress().querySelector<HTMLAnchorElement>(task)
  expect(result?.textContent).toContain('已完成')
  await click(result)
  expect(dialog()?.getAttribute('aria-label')).toBe('任務詳情')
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
// spectra-scenario: calendar-api / Company navigation / Taipei
it('opens the same Taipei day from the home schedule when UTC is still yesterday', async () => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.setSystemTime(new Date('2026-05-28T18:00:00Z'))
  const read = vi
    .spyOn(calendarApi, 'listEvents')
    .mockResolvedValue([
      { id: '1', createdBy: '99', scope: 'personal', title: '台北晨會', date: '2026-05-29', time: '10:00', endTime: '11:00' },
    ])
  try {
    await openAs(8)
    const link = container.querySelector('a[href="/calendar?day=2026-05-29"]')
    expect(link?.textContent).toContain('台北晨會')
    expect(read).toHaveBeenCalledWith('2026-05-29', '2026-05-29', expect.any(AbortSignal))
  } finally {
    read.mockRestore()
  }
})
// spectra-scenario: calendar-api / Independent home and date queries / Independent retry
it('retries a failed home query and restores the schedule link', async () => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  const read = vi.spyOn(calendarApi, 'listEvents').mockRejectedValueOnce(new Error('500')).mockResolvedValue([])
  try {
    await openAs(8)
    const schedule = container.querySelector('[aria-labelledby=home-schedule]')!
    expect(schedule.querySelector('[role=alert]')).not.toBeNull()
    expect(schedule.querySelector('a')).toBeNull()
    await click(button(schedule, '重新載入'))
    expect(schedule.querySelector('[role=alert]')).toBeNull()
    expect(schedule.querySelector('a')).not.toBeNull()
    expect(read).toHaveBeenCalledTimes(2)
  } finally {
    read.mockRestore()
  }
})
