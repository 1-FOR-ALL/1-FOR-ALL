// @vitest-environment happy-dom
import { ApiError } from '../../lib/api/client'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { TopBarTabsContext, type TopBarTab } from '../../components/topBar/topBarTabsContext'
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
it('allows remote export and blocks unmanaged actions', async () => {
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
    expect(host.textContent).toContain('匯出行事曆')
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
    await press(host, '新增行程')
    expect(host.textContent).not.toContain('行程已儲存')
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
    const dialog = () => document.querySelector<HTMLElement>('[role=dialog]')!
    expect(dialog()?.textContent).toContain('整個重複系列')
    expect(dialog()?.textContent).toContain(original.title)
    await press(dialog(), '取消')
    expect(save).not.toHaveBeenCalled()
    await act(async () => {
      submit()
      submit()
    })
    await press(dialog(), '儲存整個系列')
    expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ date: '2026-01-30' }), original)
  } finally {
    await act(async () => root.unmount())
    router.dispose()
    host.remove()
    save.mockRestore()
    read.mockRestore()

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
    expect(host.textContent).toContain('匯出行事曆')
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
      expect(host.textContent).toContain(status === 400 ? '行程標題' : '核對')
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

async function withRemotePage(rows: CalendarEvent[], verify: (host: HTMLElement, select: (id: string) => Promise<void>) => Promise<void>) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  const api = await import('./calendarApi')
  const read = vi.spyOn(api, 'listEvents').mockResolvedValue(rows)
  let tabs: TopBarTab[] = []
  const setTabs = (next: TopBarTab[] | null) => {
    tabs = next ?? []
  }
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const router = createMemoryRouter([{ path: '/calendar', element: <CalendarRoute /> }], { initialEntries: ['/calendar?day=2026-05-29'] })
  try {
    await act(async () =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser: activeUser, setCurrentUserId: () => {} }}>
          <TopBarTabsContext.Provider value={{ tabs: null, setTabs }}>
            <CalendarProvider>
              <RouterProvider router={router} />
            </CalendarProvider>
          </TopBarTabsContext.Provider>
        </CurrentUserContext.Provider>,
      ),
    )

    await verify(host, async (id) => {
      await act(async () => tabs.find((tab) => tab.id === id)!.onSelect())
    })
  } finally {
    await act(async () => root.unmount())
    router.dispose()
    host.remove()
    read.mockRestore()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
}
async function press(container: ParentNode, label: string) {
  const button = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.trim() === label)
  if (!button) throw new Error('找不到按鈕：' + label)
  await act(async () => button.click())
}

// spectra-scenario: calendar-api / Preserve unrelated drafts / Separate drafts
it.each([204, 403, 404, 'self'])('preserves other edits when deleting: %s', async (status) => {
  const event: CalendarEvent = {
    id: '41',
    title: 'EventA',
    scope: 'personal',
    date: '2026-05-29',
    time: '10:00',
    endTime: '11:00',
    createdBy: '14',
    canManage: true,
  }
  const target = status === 'self' ? event : { ...event, id: '42', title: 'EventB', time: '13:00', endTime: '14:00' }
  const api = await import('./calendarApi')
  const remove = vi.spyOn(api, 'removePersonal')
  if (typeof status === 'number' && status !== 204) remove.mockRejectedValueOnce(new ApiError(status, 'failed'))
  else remove.mockResolvedValueOnce(undefined)
  await withRemotePage(target === event ? [event] : [event, target], async (host, select) => {
    const open = async (title: string) =>
      act(async () =>
        Array.from(host.querySelectorAll<HTMLButtonElement>('.timeline-event'))
          .find((b) => b.textContent?.includes(title))!
          .click(),
      )
    await open(event.title)
    await press(host, '編輯行程')
    const title = () => host.querySelector<HTMLInputElement>('input[name=title]')
    title()!.value = '未儲存的會議 A'
    await select('calendar')
    await press(host, '返回日檢視')
    await open(target.title)
    expect(title()?.value).toBe('未儲存的會議 A')
    await press(host, '刪除行程')
    await press(document.body.querySelector('[role=dialog]')!, '刪除行程')
    expect(remove).toHaveBeenCalledExactlyOnceWith(target)
    expect(remove.mock.calls[0][0].id).toBe(target.id)
    if (status === 'self') expect(title()).toBeNull()
    else {
      await select('edit')
      expect(title()!.value).toBe('未儲存的會議 A')
    }
  })
})

// spectra-scenario: calendar-api / Verify creation by start date / Long event
it('unlocks a long draft only after successful manual verification without another POST', async () => {
  // 固定在行程開始前，讓表單通過日期驗證並實際送出 POST。
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-28T10:00:00+08:00'))
  const api = await import('../../auth/authApi')
  // 第一次核對讀取失敗，重新核對後成功；背景刷新其他區間不應計入。
  let first = true
  const post = vi.spyOn(api, 'authorizedRequest').mockImplementation(async (url, options) => {
    if (options?.method === 'POST') throw new ApiError(0, 'timeout')
    if (url.endsWith('?from=2027-01-01&to=2027-01-01') && first) {
      first = false
      throw new ApiError(500, 'lookup failed')
    }
    return []
  })
  await withRemotePage([], async (host) => {
    await press(host, '新增行程')
    const form = host.querySelector('form')!
    const input = (name: string) => form.querySelector<HTMLInputElement>('[name=' + name + ']')!
    await press(form, '全天')
    input('title').value = 'long'
    input('date').value = '2027-01-01'
    input('endDate').value = '2028-02-01'
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(form.querySelector<HTMLButtonElement>('[type=submit]')?.disabled).toBe(true)
    await press(host, '重新核對行程')
    await press(host, '已核對，解除送出鎖定')
    expect(form.querySelector<HTMLButtonElement>('[type=submit]')?.disabled).toBe(false)
    expect(input('title').value).toBe('long')
    expect(post.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1)
    expect(post.mock.calls.filter(([path]) => path.endsWith('?from=2027-01-01&to=2027-01-01'))).toHaveLength(2)
  })
})
const meetingB: CalendarEvent = {
  id: '42',
  title: 'EventB',
  scope: 'personal',
  date: '2026-05-29',
  time: '13:00',
  endTime: '14:00',
  createdBy: '14',
  canManage: true,
}
it.each(['create', 'edit'])('locks pending %s and preserves rejected input', async (mode) => {
  const api = await import('./calendarApi')
  let finish!: (event: CalendarEvent) => void
  const save = vi
    .spyOn(api, 'savePersonal')
    .mockRejectedValueOnce(new ApiError(400, 'invalid'))
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
  await withRemotePage([meetingB], async (host) => {
    if (mode === 'edit') {
      await act(async () => host.querySelector<HTMLButtonElement>('.timeline-event')!.click())
      await press(host, '編輯行程')
    } else await press(host, '新增行程')
    const form = host.querySelector('form')!
    const input = (name: string) => form.querySelector<HTMLInputElement>('[name=' + name + ']')!
    await press(form, '全天')
    input('date').value = input('endDate').value = '2099-01-01'
    input('title').value = 'Original'
    const submit = async () =>
      act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      })
    await submit()
    expect(input('title').value).toBe('Original')
    expect(input('title').closest('fieldset')!.disabled).toBe(false)
    input('title').value = 'A'
    await submit()
    await submit()
    expect(save).toHaveBeenCalledTimes(2)
    expect(save.mock.calls[1][0].title).toBe('A')
    expect(input('title').closest('fieldset')!.disabled).toBe(true)
    for (const field of form.querySelectorAll('input,select,textarea,.event-form-columns button'))
      expect(field.closest('fieldset[disabled]')).toBeTruthy()
    await act(async () => finish(meetingB))
    expect(host.querySelector('form')).toBeNull()
  })
})
it('locks delete during blocked and review until manual unlock', async () => {
  const api = await import('./calendarApi')
  const remove = vi.spyOn(api, 'removePersonal').mockRejectedValueOnce(new ApiError(0, 'timeout')).mockResolvedValueOnce(undefined)
  let lookupFailed = false
  vi.spyOn(await import('../../auth/authApi'), 'authorizedRequest').mockImplementation(async (url) => {
    if (url.startsWith('/api/notifications?')) return []
    if (lookupFailed) return { ...meetingB, created_by: 14, can_manage: true, start_date: meetingB.date, participants: [] }
    lookupFailed = true
    throw new ApiError(500, 'lookup')
  })
  await withRemotePage([meetingB], async (host) => {
    await act(async () => host.querySelector<HTMLButtonElement>('.timeline-event')!.click())
    const del = async () => {
      await press(host, '刪除行程')
      await press(document.body.querySelector('[role=dialog]')!, '刪除行程')
    }
    await del()
    for (const label of ['重新核對行程', '已核對，解除送出鎖定']) {
      expect(host.textContent).not.toContain('刪除行程')
      expect(host.textContent).not.toContain('編輯行程')
      await press(host, label)
      expect(remove).toHaveBeenCalledTimes(1)
    }
    await del()
    expect(remove.mock.calls.map(([event]) => event.id)).toEqual(['42', '42'])
  })
})

// spectra-scenario: calendar-inbox-export / Invitation reads / Open invitation / Invitation and update
it('retains only failed notices on retry and never reads another event', async () => {
  const invite = { id: '48', title: '開會', scope: 'company' as const, date: '2026-05-29', time: '10:00', endTime: '11:00' }
  const unread = new Set([1, 2, 3])
  const attempts: number[] = []
  const auth = await import('../../auth/authApi')
  vi.spyOn(auth, 'authorizedRequest').mockImplementation(async (url, options) => {
    if (url.startsWith('/api/notifications?'))
      return [...unread].map((id) => ({ id, type: 'calendar_added', target_id: id === 3 ? 49 : 48, is_read: false }))
    expect(options?.method).toBe('PUT')
    const id = Number(url.split('/')[3])
    attempts.push(id)
    if (attempts.length === 2) throw new Error('offline')
    unread.delete(id)
    return undefined
  })
  await withRemotePage([invite], async (host) => {
    const open = async () => act(async () => host.querySelector<HTMLButtonElement>('.timeline-event')!.click())
    await open()
    expect(host.textContent).toContain('已讀狀態更新失敗')
    expect([...unread]).toEqual([2, 3])
    await press(host, '返回日檢視')
    await open()
    expect(attempts).toEqual([1, 2, 2])
    expect([...unread]).toEqual([3])
  })
})

// spectra-scenario: calendar-inbox-export / Invitation reads / Details before notifications
it('acknowledges late invitations only for the opened event and the current request', async () => {
  let release!: (rows: unknown[]) => void
  const waiting = new Promise<unknown[]>((resolve) => {
    release = resolve
  })
  const attempts: string[] = []
  const auth = await import('../../auth/authApi')
  vi.spyOn(auth, 'authorizedRequest').mockImplementation(async (url) => {
    if (url.startsWith('/api/notifications?')) return waiting
    attempts.push(url)
    return undefined
  })
  await withRemotePage(
    [{ id: '48', title: '晚到邀請', scope: 'company', date: '2026-05-29', time: '10:00', endTime: '11:00' }],
    async (host) => {
      await act(async () => host.querySelector<HTMLButtonElement>('.timeline-event')!.click())
      expect(host.textContent).toContain('返回日檢視')
      await act(async () => release([1, 2, 3].map((id) => ({ id, target_id: id === 3 ? 49 : 48, type: 'calendar_added', is_read: false }))))
      expect(attempts).toEqual(['/api/notifications/1/read', '/api/notifications/2/read'])
      await act(async () => {
        window.dispatchEvent(new Event('focus'))
      })
      expect(attempts).toHaveLength(2)
    },
  )
})
