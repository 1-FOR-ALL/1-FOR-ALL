import { ApiError } from '../../lib/api/client'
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
// spectra-scenario: calendar-api / Save and remove / Move
// spectra-scenario: calendar-api / Refresh failure after success / Reload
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
    expect(host.textContent).toContain('新增行程')
    const create = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.trim() === '新增行程')!
    await act(async () => create.click())
    expect(host.querySelector('form')).not.toBeNull()
    expect(host.querySelector('.event-form-scope-options')?.textContent).toBe('個人')
    expect(host.textContent).not.toContain('示範行程')
    const save = vi
      .spyOn(api, 'savePersonal')
      .mockResolvedValue({ id: '42', title: 'Saved', scope: 'personal', date: '2099-05-29', time: '10:00', endTime: '11:00' })
    const form = host.querySelector('form')!
    const field = (name: string) => form.querySelector<HTMLInputElement>('[name="' + name + '"]')!
    field('title').value = 'Saved'
    field('date').value = '2099-05-29'
    field('endDate').value = '2099-05-29'
    field('time').value = '10:00'
    field('endTime').value = '11:00'
    const before = read.mock.calls.length
    read.mockRejectedValue(new Error('500'))
    const submit = () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await act(async () => {
      submit()
      submit()
    })
    expect(save).toHaveBeenCalledTimes(1)
    expect(host.querySelector('form')).toBeNull()
    expect(read.mock.calls.length).toBeGreaterThan(before)
    expect(host.textContent).toContain('已儲存')
    read.mockResolvedValue([])
    const retry = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.trim() === '重新載入')!
    await act(async () => retry.click())
    expect(host.querySelector('[role=alert]')).toBeNull()
    expect(save).toHaveBeenCalledTimes(1)
    save.mockRestore()
  } finally {
    await act(async () => root.unmount())
    router.dispose()
    read.mockRestore()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
})

// spectra-scenario: calendar-api / Series action / Series
it('opens the original series and only writes after confirmation', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  const api = await import('./calendarApi')
  const original: CalendarEvent = {
    id: '42',
    createdBy: '14',
    title: 'Series42',
    date: '2026-01-30',
    endDate: '2026-01-30',
    time: '10:00',
    endTime: '11:00',
    scope: 'personal',
    repeat: { frequency: 'monthly', interval: 1 },
    canManage: true,
  }
  const read = vi.spyOn(api, 'listEvents').mockResolvedValue([original])
  const save = vi.spyOn(api, 'savePersonal').mockResolvedValue(original)
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
  vi.stubGlobal('confirm', confirm)
  const host = document.body.appendChild(document.createElement('div'))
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
    await act(async () => host.querySelector<HTMLButtonElement>('.timeline-event')!.click())
    await act(async () =>
      Array.from(host.querySelectorAll('button'))
        .find((b) => b.textContent?.trim() === '編輯行程')!
        .click(),
    )
    const form = host.querySelector('form')!
    expect(form.querySelector<HTMLInputElement>('[name=date]')!.value).toBe('2026-01-30')
    const submit = () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await act(async () => {
      submit()
    })
    expect(save).not.toHaveBeenCalled()
    await act(async () => {
      submit()
      submit()
    })
    expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ date: '2026-01-30' }), original)
  } finally {
    await act(async () => root.unmount())
    router.dispose()
    host.remove()
    save.mockRestore()
    read.mockRestore()
    confirm.mockRestore()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
})

// spectra-scenario: calendar-api / Failed save / Errors
it.each([400, 401, 403, 404, 0])('protects the current account draft on status %i', async (status) => {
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
    expect(host.textContent).toContain('新增行程')
    const create = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.trim() === '新增行程')!
    await act(async () => create.click())
    expect(host.querySelector('form')).not.toBeNull()
    expect(host.querySelector('.event-form-scope-options')?.textContent).toBe('個人')
    expect(host.textContent).not.toContain('示範行程')
    const save = vi
      .spyOn(api, 'savePersonal')
      .mockResolvedValue({ id: '42', title: 'Saved', scope: 'personal', date: '2099-05-29', time: '10:00', endTime: '11:00' })
    const form = host.querySelector('form')!
    const field = (name: string) => form.querySelector<HTMLInputElement>('[name="' + name + '"]')!
    field('title').value = 'Saved'
    field('date').value = '2099-05-29'
    field('endDate').value = '2099-05-29'
    field('time').value = '10:00'
    field('endTime').value = '11:00'

    save.mockRejectedValueOnce(new ApiError(status, 'input', undefined, [{ field: 'title', message: 'invalid' }]))
    const submit = () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    const before = read.mock.calls.length
    await act(async () => {
      submit()
    })
    expect(save).toHaveBeenCalledTimes(1)
    if (status === 400 || status === 0) {
      expect(field('title').value).toBe('Saved')
      expect(host.textContent).toContain(status === 400 ? 'title' : '核對')
      if (!status) {
        expect(read.mock.calls.length).toBeGreaterThan(before)
        await act(async () => {
          submit()
        })
        expect(save).toHaveBeenCalledTimes(1)
      }
    } else {
      expect(host.querySelector('form')).toBeNull()
      if (status !== 401) expect(read.mock.calls.length).toBeGreaterThan(before)
    }
    save.mockRestore()
  } finally {
    await act(async () => root.unmount())
    router.dispose()
    read.mockRestore()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
})
