// @vitest-environment happy-dom
import { act, useContext, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import { PendingCountsProvider } from '../../app/PendingCountsProvider'
import { PendingCountsContext } from '../../app/pendingCountsContext'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { NotificationBell } from '../../components/sidebar/NotificationBell'
import { TopBarTabsContext } from '../../components/topBar/topBarTabsContext'
import { mockUsers } from '../../mocks/users'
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
