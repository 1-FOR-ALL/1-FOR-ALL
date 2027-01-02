// @vitest-environment happy-dom
import { getCalendarOccurrences } from './utils/calendarOccurrences'
import { queryRange } from './calendarApi'

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { it, expect, vi } from 'vitest'
import { CurrentUserContext } from '../../auth/currentUserContext'
import { mockUsers } from '../../mocks/users'
import { CalendarProvider } from './CalendarProvider'
import { useCalendarEvents } from './calendarEventsContext'
import { listEvents } from './calendarApi'
vi.mock('./calendarApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('./calendarApi')>()), listEvents: vi.fn() }))
function Probe() {
  const { events, remote } = useCalendarEvents()
  if (remote?.error) return <button onClick={remote.retry}>retry</button>
  return (
    <div>
      <button onClick={() => remote?.setRange('2026-01-01|2026-01-31')}>A</button>
      <button onClick={() => remote?.setRange('2026-02-01|2026-02-28')}>B</button>
      {events.map((e) => e.title).join(',')}
    </div>
  )
}
// spectra-scenario: calendar-api / Stale response / Switch
// spectra-scenario: calendar-api / Demo isolation / Demo
it('isolates demo and drops old account results', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const renderUser = async (index: number) => {
    await act(async () =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser: mockUsers[index], setCurrentUserId: () => {} }}>
          <CalendarProvider>
            <Probe />
          </CalendarProvider>
        </CurrentUserContext.Provider>,
      ),
    )
  }
  try {
    vi.stubEnv('VITE_API_BASE_URL', '')
    await renderUser(0)
    expect(listEvents).not.toHaveBeenCalled()
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    type Rows = Awaited<ReturnType<typeof listEvents>>
    let resolve!: (rows: Rows) => void
    const promise = new Promise<Rows>((accept) => {
      resolve = accept
    })
    vi.mocked(listEvents).mockReturnValueOnce(promise).mockResolvedValueOnce([])
    await renderUser(0)
    expect(host.textContent).toBe('AB')
    await renderUser(1)
    await act(async () => resolve([{ id: '1', date: '2026-01-30', time: '', endTime: '', title: 'private', scope: 'personal' }]))
    expect(host.textContent).toBe('AB')
    expect(listEvents).toHaveBeenCalledTimes(2)
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
})

// spectra-scenario: calendar-api / Read failure / Retry
it('retries without showing demo data', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  const host = document.createElement('div')
  const root = createRoot(host)
  vi.mocked(listEvents).mockRejectedValueOnce(new Error('500')).mockResolvedValueOnce([])
  try {
    await act(async () =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser: mockUsers[0], setCurrentUserId: () => {} }}>
          <CalendarProvider>
            <Probe />
          </CalendarProvider>
        </CurrentUserContext.Provider>,
      ),
    )
    expect(host.textContent).toBe('retry')
    await act(async () => host.querySelector('button')?.click())
    expect(host.textContent).toBe('AB')
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
})

// spectra-scenario: calendar-api / Range coverage / Monthly
it('includes spillover days and skips months without a fifth Friday', () => {
  expect(queryRange('2025-12-28', '2026-02-07')).toBe('2025-12-28|2026-02-07')
  const days = getCalendarOccurrences(
    [
      {
        id: '42',
        title: 'monthly',
        date: '2026-01-30',
        scope: 'personal',
        time: '09:00',
        endTime: '10:00',
        repeat: { frequency: 'monthly', interval: 1 },
      },
    ],
    '2026-02-01',
    '2026-05-31',
  )
  expect(Object.keys(days)).toEqual(['2026-05-29'])
})

// spectra-scenario: calendar-api / Stale response / Switch
it('drops a slow January response after February opens', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  const host = document.createElement('div')
  const root = createRoot(host)
  let finish!: () => void
  const jan = new Promise<Awaited<ReturnType<typeof listEvents>>>((accept) => {
    finish = () => accept([{ id: '1', title: 'old', date: '2026-01-30', scope: 'personal', time: '', endTime: '' }])
  })
  vi.mocked(listEvents).mockImplementation(async (from) => (from === '2026-01-01' ? jan : []))
  try {
    await act(async () =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser: mockUsers[0], setCurrentUserId: () => {} }}>
          <CalendarProvider>
            <Probe />
          </CalendarProvider>
        </CurrentUserContext.Provider>,
      ),
    )
    for (const button of host.querySelectorAll('button')) await act(async () => button.click())
    await act(async () => finish())
    expect(host.textContent).toBe('AB')
    expect(listEvents).toHaveBeenCalledWith('2026-02-01', '2026-02-28', expect.any(AbortSignal))
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
})

// spectra-scenario: calendar-api / Day rollover / Midnight
it('reloads once after company midnight and resume', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-05-01T15:59:59Z'))
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  const host = document.createElement('div')
  const root = createRoot(host)
  vi.mocked(listEvents).mockReset().mockResolvedValue([])
  try {
    await act(async () =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser: mockUsers[0], setCurrentUserId: () => {} }}>
          <CalendarProvider>
            <Probe />
          </CalendarProvider>
        </CurrentUserContext.Provider>,
      ),
    )
    await act(async () => vi.advanceTimersByTime(1001))
    vi.setSystemTime(new Date('2026-05-03T01:00:00Z'))
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(vi.mocked(listEvents).mock.calls.map(([from]) => from)).toEqual(['2026-05-01', '2026-05-02', '2026-05-03'])
  } finally {
    await act(async () => root.unmount())
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
})

// spectra-scenario: calendar-api / Save and remove / Move
it('shares changes with home and removes moved and deleted rows on refresh', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-05-01T01:00:00Z'))
  const host = document.createElement('div')
  const root = createRoot(host)
  const event = {
    id: '42',
    createdBy: '14',
    title: 'Moved',
    scope: 'personal' as const,
    date: '2026-05-01',
    time: '09:00',
    endTime: '10:00',
  }
  let rows = [event]
  vi.mocked(listEvents)
    .mockReset()
    .mockImplementation(async (from, to) => rows.filter((e) => e.date >= from && e.date <= to))
  function Reload() {
    const { remote } = useCalendarEvents()
    return (
      <div>
        <button onClick={remote?.refresh}>reload</button>
        <span>{remote?.home.events.filter((e) => e.date === remote.today).map((e) => e.title)}</span>
      </div>
    )
  }
  try {
    await act(async () =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser: mockUsers[0], setCurrentUserId: () => {} }}>
          <CalendarProvider>
            <Probe />
            <Reload />
          </CalendarProvider>
        </CurrentUserContext.Provider>,
      ),
    )
    expect(host.querySelector('span')?.textContent).toBe('Moved')
    await act(async () => host.querySelectorAll('button')[0].click())
    vi.mocked(listEvents).mockClear()
    rows = [{ ...event, date: '2026-01-30' }]
    await act(async () => host.querySelectorAll('button')[2].click())
    expect(
      vi
        .mocked(listEvents)
        .mock.calls.map(([from]) => from)
        .sort(),
    ).toEqual(['2026-01-01', '2026-05-01'])
    expect(host.querySelector('span')?.textContent).toBe('')
    expect(host.textContent).toContain('Moved')
    rows = []
    await act(async () => host.querySelectorAll('button')[2].click())
    expect(host.textContent).not.toContain('Moved')
  } finally {
    await act(async () => root.unmount())
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
})

// spectra-scenario: calendar-inbox-export / Invitation reads / Sidebar on login
it('updates the pending count before visiting calendar and after leaving it', async () => {
  const { useCalendarPendingCount } = await import('./calendarEventsContext')
  function Count() {
    const { remote } = useCalendarEvents()
    return <button onClick={() => remote?.setRange(remoteRange)}>{useCalendarPendingCount()['/calendar']}</button>
  }
  let remoteRange = '2026-01-01|2026-01-31'
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.mocked(listEvents).mockResolvedValue([])
  const auth = await import('../../auth/authApi')
  let notices = [{ id: 1, target_id: 48, type: 'calendar_added', is_read: false }]
  const get = vi.spyOn(auth, 'authorizedRequest').mockImplementation(async () => notices)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser: mockUsers[0], setCurrentUserId: () => {} }}>
          <CalendarProvider>
            <Count />
          </CalendarProvider>
        </CurrentUserContext.Provider>,
      ),
    )
    expect(host.textContent).toBe('1')
    await act(async () => host.querySelector('button')!.click())
    remoteRange = ''
    await act(async () => host.querySelector('button')!.click())
    notices = []
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(host.textContent).toBe('0')
  } finally {
    await act(async () => root.unmount())
    get.mockRestore()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
})

// spectra-scenario: calendar-inbox-export / Invitation reads / Overlapping acknowledgements
it('keeps the second opening when the first PUT completes during a focus refresh', async () => {
  const { useRemoteInvitations } = await import('./useRemoteInvitations')

  function Inbox() {
    const inbox = useRemoteInvitations('')

    return (
      <div>
        {inbox.unreadNoticesByEvent.size}
        {['48', '49'].map((id) => (
          <button key={id} data-id={id} onClick={() => inbox.markEventRead(id)} />
        ))}
      </div>
    )
  }
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const rows = [1, 2].map((id) => ({ id, target_id: id + 47, type: 'calendar_added', is_read: false }))
  const attempts: number[] = []
  let finish!: () => void
  const slowPut = new Promise<void>((resolve) => {
    finish = resolve
  })
  let release!: (data: typeof rows) => void
  const slowQuery = new Promise<typeof rows>((resolve) => {
    release = resolve
  })
  let queries = 0
  const auth = await import('../../auth/authApi')
  const api = vi.spyOn(auth, 'authorizedRequest').mockImplementation(async (url) => {
    if (url.includes('type=')) return []
    if (url.startsWith('/api/notifications?')) return ++queries === 2 ? slowQuery : rows.filter((row) => !attempts.includes(row.id))
    const id = Number(url.split('/')[3])
    attempts.push(id)
    if (id === 1) await slowPut
    return undefined
  })
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<Inbox />))
    expect(host.textContent).toBe('2')
    await act(async () => host.querySelector<HTMLButtonElement>('[data-id="48"]')!.click())
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(queries).toBe(2)
    await act(async () => host.querySelector<HTMLButtonElement>('[data-id="49"]')!.click())
    await act(async () => finish())
    await act(async () => release(rows))
    expect(attempts).toEqual([1, 2])
    expect(host.textContent).toBe('0')
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(attempts).toEqual([1, 2])
  } finally {
    await act(async () => root.unmount())
    api.mockRestore()
    vi.unstubAllGlobals()
  }
})

// spectra-scenario: calendar-inbox-export / Invitation reads / Replacement query
it.each(['focus', 'range'])('keeps an opened event across a replacement %s query', async (trigger) => {
  const { useRemoteInvitations } = await import('./useRemoteInvitations')
  function Probe({ range }: { range: string }) {
    const inbox = useRemoteInvitations(range)
    return <button onClick={() => inbox.markEventRead('48')}>{inbox.unreadNoticesByEvent.size}</button>
  }
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const rows = [{ id: 1, type: 'calendar_added', target_id: 48, is_read: false }]
  let release!: (data: typeof rows) => void
  const delayed = new Promise<typeof rows>((resolve) => {
    release = resolve
  })
  let queries = 0
  const writes: string[] = []
  const auth = await import('../../auth/authApi')
  const api = vi.spyOn(auth, 'authorizedRequest').mockImplementation(async (url) => {
    if (url.includes('type=')) return []
    if (url.startsWith('/api/notifications?')) return ++queries === 2 ? delayed : writes.length ? [] : rows
    writes.push(url)
    return undefined
  })
  const host = document.createElement('div')
  const root = createRoot(host)
  const focus = () =>
    act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
  try {
    await act(async () => root.render(<Probe range="A" />))
    expect(host.textContent).toBe('1')
    await focus()
    expect(queries).toBe(2)
    await act(async () => host.querySelector('button')!.click())
    if (trigger === 'focus') await focus()
    else await act(async () => root.render(<Probe range="B" />))
    expect(writes).toEqual(['/api/notifications/1/read'])
    expect(host.textContent).toBe('0')
    await act(async () => release(rows))
    await focus()
    expect(writes).toHaveLength(1)
    expect(host.textContent).toBe('0')
  } finally {
    await act(async () => root.unmount())
    api.mockRestore()
    vi.unstubAllGlobals()
  }
})

// spectra-scenario: calendar-inbox-export / Invitation reads / Replacement query
// spectra-scenario: calendar-inbox-export / Invitation reads / Later update
it.each(['focus', 'range', 'failure'])('preserves later updates after %s', async (trigger) => {
  const { useRemoteInvitations } = await import('./useRemoteInvitations')
  function Probe({ range }: { range: string }) {
    const inbox = useRemoteInvitations(range)
    return <button onClick={() => inbox.markEventRead('48')}>{inbox.unreadNoticesByEvent.get('48') ?? 'none'}</button>
  }
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const rows = [{ id: 1, type: 'calendar_added', target_id: 48, is_read: false }]
  let reject!: (error: Error) => void
  let release!: (data: typeof rows) => void
  const delayed = new Promise<typeof rows>((resolve, fail) => {
    reject = fail
    release = resolve
  })
  let queries = 0
  const writes: string[] = []
  const auth = await import('../../auth/authApi')
  const api = vi.spyOn(auth, 'authorizedRequest').mockImplementation(async (url) => {
    if (url.includes('type=')) return []
    if (url.startsWith('/api/notifications?')) {
      if (++queries === 2) return delayed
      return rows.filter((row) => !writes.includes('/api/notifications/' + row.id + '/read'))
    }
    writes.push(url)
    return undefined
  })
  const host = document.createElement('div')
  const root = createRoot(host)
  const focus = () =>
    act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
  try {
    await act(async () => root.render(<Probe range="A" />))
    expect(host.textContent).toBe('1')
    await focus()
    expect(queries).toBe(2)
    await act(async () => host.querySelector('button')!.click())
    const stale = [...rows]
    rows.unshift({ id: 2, type: 'calendar_updated', target_id: 48, is_read: false })
    if (trigger === 'failure') await act(async () => reject(new Error('offline')))
    if (trigger !== 'range') await focus()
    else await act(async () => root.render(<Probe range="B" />))
    expect(writes).toEqual(['/api/notifications/1/read'])
    expect(host.textContent).toBe('2')
    await act(async () => release(stale))
    await focus()
    expect(writes).toHaveLength(1)
    expect(host.textContent).toBe('2')
    await act(async () => host.querySelector('button')!.click())
    expect(writes).toEqual(['/api/notifications/1/read', '/api/notifications/2/read'])
    expect(host.textContent).toBe('none')
  } finally {
    await act(async () => root.unmount())
    api.mockRestore()
    vi.unstubAllGlobals()
  }
})

// spectra-scenario: calendar-inbox-export / Invitation reads / Open after initial failure
it('acknowledges an event opened after the first failed query and before retry', async () => {
  const { useRemoteInvitations } = await import('./useRemoteInvitations')
  function Probe() {
    const inbox = useRemoteInvitations('')
    return (
      <>
        <button onClick={() => inbox.markEventRead('48')}>open</button>
        <button onClick={inbox.retry}>retry</button>
        <output>{inbox.error || inbox.unreadNoticesByEvent.get('48') || 'none'}</output>
      </>
    )
  }
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const writes: string[] = []
  const auth = await import('../../auth/authApi')
  const api = vi
    .spyOn(auth, 'authorizedRequest')
    .mockRejectedValueOnce(new Error('offline'))
    .mockImplementation(async (url, options) => {
      if (url.includes('type=')) return []
      if (url.startsWith('/api/notifications?'))
        return writes.length ? [] : [{ id: 1, target_id: 48, type: 'calendar_added', is_read: false }]
      expect(options?.method).toBe('PUT')
      writes.push(url)
      return undefined
    })
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<Probe />))
    const status = () => host.querySelector('output')!.textContent
    expect(status()).toContain('邀請未讀狀態載入失敗')
    await act(async () => host.querySelectorAll('button')[0].click())
    expect(writes).toEqual([])
    await act(async () => host.querySelectorAll('button')[1].click())
    expect(writes).toEqual(['/api/notifications/1/read'])
    expect(status()).toBe('none')
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(writes).toHaveLength(1)
    expect(status()).toBe('none')
  } finally {
    await act(async () => root.unmount())
    api.mockRestore()
    vi.unstubAllGlobals()
  }
})
