// @vitest-environment happy-dom
import { act, useContext, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { PendingCountsProvider } from '../../app/PendingCountsProvider'
import { PendingCountsContext } from '../../app/pendingCountsContext'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { NotificationBell } from '../../components/sidebar/NotificationBell'
import { TopBarTabsContext } from '../../components/topBar/topBarTabsContext'
import { mockUsers } from '../../mocks/users'
import type { BackendNotification } from '../../app/featureModules'
import { featureModule } from './module'

vi.mock('../../app/featureModules', async () => {
  const { featureModule } = await import('./module')
  return { featureModules: [{ ...featureModule, name: 'calendar' }] }
})
vi.mock('../../mocks/notifications', () => ({ mockNotifications: [] }))

function CalendarPendingCount() {
  const { moduleCounts } = useContext(PendingCountsContext)
  return <output aria-label="行事曆未讀數">{moduleCounts.calendar?.['/calendar']}</output>
}

it('marks new and updated events in the bell and calendar, and reports cancellations only in the bell', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.setSystemTime(new Date('2026-12-13T10:00:00+08:00'))
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const CalendarProvider = featureModule.Provider!
  const setTabs = () => {}
  const title = '鈴鐺與紅點驗證活動'

  function App() {
    const [userIndex, setUserIndex] = useState(0)
    return (
      <CurrentUserContext.Provider value={{ currentUser: mockUsers[userIndex], setCurrentUserId: setUserIndex }}>
        <TopBarTabsContext.Provider value={{ tabs: null, setTabs }}>
          <CalendarProvider>
            <PendingCountsProvider>
              <CalendarPendingCount />
              <button onClick={() => setUserIndex(1)}>切換為收件人</button>
              <button onClick={() => setUserIndex(0)}>切換為建立者</button>
              <NotificationBell />
              {featureModule.routes['/calendar'].element}
            </PendingCountsProvider>
          </CalendarProvider>
        </TopBarTabsContext.Provider>
      </CurrentUserContext.Provider>
    )
  }

  const button = (label: string) => {
    const match = [...container.querySelectorAll('button')].find(
      (item) => item.textContent?.trim() === label || item.getAttribute('aria-label') === label,
    )
    if (!match) throw new Error(`找不到按鈕 ${label}`)
    return match
  }
  const click = async (target: HTMLButtonElement) => act(() => target.click())
  const activity = () => container.querySelector<HTMLButtonElement>('.timeline-event.company')!
  const pendingCount = () => container.querySelector('output[aria-label="行事曆未讀數"]')?.textContent
  const noticeRows = () => [...container.querySelectorAll('[aria-label="通知清單"] li p')].map((row) => row.textContent)

  try {
    await act(() =>
      root.render(
        <MemoryRouter>
          <App />
        </MemoryRouter>,
      ),
    )
    expect(container.querySelector('[title="月初公告"]')).toBeTruthy()
    expect(container.querySelector('.calendar-invitation-dot')).toBeNull()
    expect(pendingCount()).toBe('0')
    expect(button('通知')).toBeTruthy()
    await click(button('新增行程'))
    const form = container.querySelector('form')!
    form.querySelector<HTMLInputElement>('input[name="title"]')!.value = title
    await click(button('全公司'))
    await act(() => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))

    expect(activity().textContent).toContain(title)
    expect(activity().querySelector('.calendar-invitation-dot')).toBeNull()
    expect(button('通知')).toBeTruthy()

    await click(button('切換為收件人'))
    expect(activity().querySelector('.calendar-invitation-dot')).toBeTruthy()
    expect(pendingCount()).toBe('1')
    await click(button('通知（有未讀）'))
    expect(noticeRows()).toEqual(['管理員・張雅婷新增 12/13 10:30–11:00', expect.any(String)])
    expect(activity().querySelector('.calendar-invitation-dot')).toBeTruthy()
    expect(button('通知')).toBeTruthy()

    await click(activity())
    expect(container.querySelector('.calendar-detail')?.textContent).toContain(title)
    await click(button('返回日檢視'))
    expect(activity().querySelector('.calendar-invitation-dot')).toBeNull()
    expect(pendingCount()).toBe('0')

    await click(button('切換為建立者'))
    await click(activity())
    await click(button('編輯行程'))
    const editForm = container.querySelector('form')!
    editForm.querySelector<HTMLInputElement>('input[name="location"]')!.value = '第一會議室'
    editForm.querySelector<HTMLInputElement>('input[name="meetingLink"]')!.value = 'https://example.com/meeting'
    await act(() => editForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    const meetingLink = container.querySelector('a[href="https://example.com/meeting"]')
    expect(meetingLink?.getAttribute('target')).toBe('_blank')
    expect(meetingLink?.getAttribute('rel')).toBe('noopener noreferrer')
    await click(button('返回日檢視'))
    await click(button('切換為收件人'))
    expect(activity().querySelector('.calendar-invitation-dot')).toBeTruthy()
    expect(pendingCount()).toBe('1')
    await click(button('通知（有未讀）'))
    expect(noticeRows()).toEqual(['管理員・張雅婷編輯 12/13 10:30–11:00', expect.any(String)])

    await click(button('切換為建立者'))
    await click(activity())
    await click(button('刪除行程'))
    const confirm = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
      (item) => item.textContent === '刪除行程',
    )!
    await click(confirm)
    await click(button('切換為收件人'))
    expect(activity()).toBeNull()
    expect(container.querySelector('.calendar-invitation-dot')).toBeNull()
    expect(pendingCount()).toBe('0')
    await click(button('通知（有未讀）'))
    expect(noticeRows()).toEqual(['管理員・張雅婷取消 12/13 10:30–11:00', expect.any(String)])
  } finally {
    await act(() => root.unmount())
    container.remove()
    localStorage.clear()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

describe('API 行事曆鈴鐺', () => {
  const notice: BackendNotification = {
    id: '7',
    targetId: '48',
    type: 'calendar_added',
    title: '部門會議',
    createdAt: '2027-01-01T02:00:00Z',
    isRead: false,
    actor: { id: '15', name: '洪建國', department: 'it', jobGrade: 'manager' },
    data: { start_date: '2027-01-08', end_date: '2027-01-08', start_time: '10:00', end_time: '11:00', all_day: false },
  }
  function display(input: BackendNotification) {
    const format = featureModule.notificationTypes?.[input.type]
    expect(format).toBeTypeOf('function')
    return format!(input)
  }
  it.each([
    ['calendar_created', '新增'],
    ['calendar_updated', '編輯'],
    ['calendar_added', '邀請你'],
    ['calendar_removed', '將你移出'],
    ['calendar_cancelled', '取消'],
  ])('formats %s with the original event name', (type, action) => {
    expect(display({ ...notice, type })).toEqual({ title: `資訊部・洪建國${action} 01/08 10:00–11:00`, detail: notice.title })
  })
  it.each([
    [null, 'staff', '員工'],
    [null, 'manager', '主管'],
    ['legal', 'staff', '員工'],
    [null, ' Manager ', '主管'],
    [' IT ', 'manager', '資訊部'],
    ['it', ' ADMIN ', '管理員'],
    [null, 'contractor', '員工'],
  ] as const)('formats department %s and grade %s as %s', (department, jobGrade, label) => {
    expect(display({ ...notice, actor: { ...notice.actor!, department, jobGrade } })).toEqual({
      title: `${label}・洪建國邀請你 01/08 10:00–11:00`,
      detail: '部門會議',
    })
  })

  it('uses the role for an actor without a department and handles all-day dates', () => {
    expect(
      display({
        ...notice,
        actor: { ...notice.actor!, department: null },
        data: { ...notice.data, all_day: true, start_time: null, end_time: null, end_date: '2027-01-09' },
      })?.title,
    ).toBe('主管・洪建國邀請你 01/08–01/09 全天')
  })
  it('includes both years on an overnight event', () => {
    expect(
      display({
        ...notice,
        data: { ...notice.data, start_date: '2026-12-31', end_date: '2027-01-01', start_time: '23:30', end_time: '01:00' },
      })?.title,
    ).toBe('資訊部・洪建國邀請你 2026/12/31 23:30–2027/01/01 01:00')
  })
  it('falls back to the original title for missing actors or invalid fields', () => {
    expect(display({ ...notice, actor: null })).toBeNull()
    expect(display({ ...notice, actor: { ...notice.actor!, department: null, jobGrade: null } })).toBeNull()
    for (const fields of [
      { start_date: '2027-02-30' },
      { start_time: null },
      { all_day: 'false' },
      { end_time: '25:00' },
      { end_date: undefined },
    ]) {
      expect(display({ ...notice, data: { ...notice.data, ...fields } })).toBeNull()
    }
  })
})
