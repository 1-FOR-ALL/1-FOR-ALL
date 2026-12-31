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
