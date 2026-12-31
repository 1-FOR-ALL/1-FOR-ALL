// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { TopBarTabsContext } from '../../components/topBar/topBarTabsContext'
import { mockUsers } from '../../mocks/users'
import { CalendarProvider } from './CalendarProvider'
import { CalendarRoute } from './CalendarRoute'
import { useCalendarEvents } from './calendarEventsContext'
import type { CalendarEvent } from './calendar'

const activeUser = mockUsers[0]

it('日檢視入口只消耗日期參數，點側欄不重掛行事曆或清除草稿', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const router = createMemoryRouter([{ path: '/calendar', element: <CalendarRoute /> }], {
    initialEntries: ['/calendar?day=2026-12-15&source=home'],
  })
  const timeline = (day: string) => container.querySelector(`[aria-label="日行程時間軸"] [aria-label="${day}"]`)
  const button = (label: string) => Array.from(container.querySelectorAll('button')).find((item) => item.textContent?.trim() === label)!
  const signInAs = (currentUser: typeof activeUser) =>
    act(() =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser, setCurrentUserId: () => {} }}>
          <TopBarTabsContext.Provider value={{ tabs: null, setTabs: () => {} }}>
            <CalendarProvider>
              <RouterProvider router={router} />
            </CalendarProvider>
          </TopBarTabsContext.Provider>
        </CurrentUserContext.Provider>,
      ),
    )

  try {
    await signInAs(activeUser)
    expect(timeline('2026-12-15')).not.toBeNull()
    expect(router.state.location.search).toBe('?source=home')
    expect(router.state.historyAction).toBe('REPLACE')

    await act(() => button('新增行程').click())
    const input = container.querySelector<HTMLInputElement>('input[name="title"]')!
    input.value = '尚未儲存的行程'
    await act(() => router.navigate('/calendar'))
    expect(container.querySelector('input[name="title"]')).toBe(input)
    expect(input.closest('[hidden]')).toBeNull()
    expect(input.value).toBe('尚未儲存的行程')
    expect(timeline('2026-12-15')).not.toBeNull()

    await act(() => router.navigate('/calendar?day=2026-02-30&source=home'))
    expect(router.state.location.search).toBe('?source=home')
    expect(input.value).toBe('尚未儲存的行程')
    expect(timeline('2026-12-15')).not.toBeNull()

    await act(() => router.navigate('/calendar?day=2026-12-21'))
    expect(router.state.location.search).toBe('')
    expect(timeline('2026-12-21')).not.toBeNull()
    expect(input.value).toBe('尚未儲存的行程')
    expect(input.closest('[hidden]')).not.toBeNull()

    await signInAs(mockUsers[1])
    expect(timeline('2026-12-21')).not.toBeNull()
    expect(container.querySelector('input[name="title"]')).toBeNull()
    await act(() => button('新增行程').click())
    expect(container.querySelector<HTMLInputElement>('input[name="title"]')?.value).toBe('')
  } finally {
    await act(() => root.unmount())
    router.dispose()
    container.remove()
    vi.unstubAllGlobals()
  }
})

it('從跨日重複行程的詳情返回時，焦點回到原本點選的場次', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const event: CalendarEvent = {
    id: 'recurring-overnight',
    title: '跨日每日追蹤',
    date: '2026-12-15',
    endDate: '2026-12-16',
    time: '10:00',
    endTime: '13:00',
    scope: 'personal',
    repeat: { frequency: 'daily', interval: 1 },
    creator: activeUser.name,
    creatorId: activeUser.id,
  }
  function AddEventButton() {
    const { dispatch } = useCalendarEvents()
    return (
      <button onClick={() => dispatch({ type: 'create', event, actor: activeUser, noticeId: event.id, time: '2026-12-15T01:00:00Z' })}>
        加入跨日行程
      </button>
    )
  }
  const router = createMemoryRouter([{ path: '/calendar', element: <CalendarRoute /> }], {
    initialEntries: ['/calendar?day=2026-12-16'],
  })
  const button = (label: string) => Array.from(container.querySelectorAll('button')).find((item) => item.textContent?.trim() === label)!
  const occurrences = () =>
    [...container.querySelectorAll<HTMLButtonElement>('.timeline-event')].filter((button) => button.title.startsWith(event.title))

  try {
    await act(() =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser: activeUser, setCurrentUserId: () => {} }}>
          <TopBarTabsContext.Provider value={{ tabs: null, setTabs: () => {} }}>
            <CalendarProvider>
              <AddEventButton />
              <RouterProvider router={router} />
            </CalendarProvider>
          </TopBarTabsContext.Provider>
        </CurrentUserContext.Provider>,
      ),
    )
    await act(() => button('加入跨日行程').click())
    expect(occurrences()).toHaveLength(2)
    expect(occurrences()[0].title).toContain('00:00–13:00')
    await act(() => occurrences()[0].click())
    await act(() => button('返回日檢視').click())
    expect(document.activeElement).toBe(occurrences()[0])
  } finally {
    await act(() => root.unmount())
    router.dispose()
    container.remove()
    vi.unstubAllGlobals()
  }
})

// spectra-scenario: calendar-api / Read-only boundaries / Scope
it('blocks remote export and unmanaged actions', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  const api = await import('./calendarApi')
  const read = vi.spyOn(api, 'listEvents').mockResolvedValue([])
  const host = document.createElement('div')
  const root = createRoot(host)
  const router = createMemoryRouter([{ path: '/calendar', element: <CalendarRoute /> }], { initialEntries: ['/calendar?day=2026-05-29'] })
  try {
    await act(async () =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser: activeUser, setCurrentUserId: () => {} }}>
          <TopBarTabsContext.Provider value={{ tabs: null, setTabs: () => {} }}>
            <CalendarProvider>
              <RouterProvider router={router} />
            </CalendarProvider>
          </TopBarTabsContext.Provider>
        </CurrentUserContext.Provider>,
      ),
    )
    expect(host.textContent).not.toContain('匯出行事曆')
    expect(host.textContent).not.toContain('新增行程')
    expect(host.querySelector('form')).toBeNull()
  } finally {
    await act(async () => root.unmount())
    router.dispose()
    read.mockRestore()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
})
