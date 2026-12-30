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
import { CalendarEventDetail } from './components/CalendarEventDetail'
import { fromRow, type listEvents } from './calendarApi'

const activeUser = mockUsers[0]
const today = '2026-05-29'
const target = '2026-05-20'
function TodayProbe() {
  const { remote } = useCalendarEvents()
  const home = remote?.home
  return <aside>{home?.error ? <button onClick={home.retry}>首頁重試</button> : home?.events.map((e) => e.title)}</aside>
}
function meeting(date: string): CalendarEvent {
  return { id: date, title: '會議' + date, date, scope: 'personal', time: '10:00', endTime: '11:00', createdBy: '42' }
}
async function mount(path: string, load: typeof listEvents, verify: (host: HTMLElement, read: typeof listEvents) => Promise<void>) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  const api = await import('./calendarApi')
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-05-28T18:00:00Z'))
  const read = vi.spyOn(api, 'listEvents').mockImplementation(load)
  const host = document.createElement('div')
  const root = createRoot(host)
  const router = createMemoryRouter([{ path: '/calendar', element: <CalendarRoute /> }], { initialEntries: [path] })
  try {
    await act(async () =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser: activeUser, setCurrentUserId: () => {} }}>
          <TopBarTabsContext.Provider value={{ tabs: null, setTabs: () => {} }}>
            <CalendarProvider>
              <TodayProbe />
              <RouterProvider router={router} />
            </CalendarProvider>
          </TopBarTabsContext.Provider>
        </CurrentUserContext.Provider>,
      ),
    )

    await verify(host, read)
  } finally {
    await act(async () => root.unmount())
    vi.useRealTimers()
    router.dispose()
    read.mockRestore()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
}
const click = async (host: HTMLElement, selector: string) => act(async () => host.querySelector<HTMLButtonElement>(selector)!.click())
// spectra-scenario: calendar-api / Independent home and date queries / Independent retry
it.each([today, target])('isolates the failed request for %s', async (failed) => {
  let fail = true
  await mount(
    '/calendar?day=' + target,
    async (from) => {
      if (fail && from === failed) throw Error('500')
      return [meeting(from)]
    },
    async (host, read) => {
      expect(host.textContent).not.toContain('當天沒有行程')
      expect(host.textContent).not.toContain('此區間沒有行程')
      if (failed === today) {
        expect(host.querySelector('.calendar-page [role=alert]')).toBeNull()
        await click(host, '.timeline-event')
        expect(host.querySelector('.calendar-detail')?.textContent).toContain('會議' + target)
      } else {
        expect(host.querySelector('aside')?.textContent).toContain('會議' + today)
        expect(host.querySelector('.calendar-page [role=alert]')).not.toBeNull()
      }
      vi.mocked(read).mockClear()
      fail = false
      await click(host, failed === today ? 'aside button' : '.calendar-page [role=alert] button')
      expect(host.querySelector('.calendar-page [role=alert]')).toBeNull()
      expect(host.querySelector('aside')?.textContent).toContain('會議' + today)
      expect(host.querySelector('.calendar-page')?.textContent).toContain('會議' + target)
      expect(vi.mocked(read).mock.calls.map(([from]) => from)).toEqual([failed])
    },
  )
})
// spectra-scenario: calendar-api / Company navigation / Taipei
it('returns to company today before and after midnight and preserves route priority', async () => {
  await mount(
    '/calendar?day=' + target,
    async () => [],
    async (host) => {
      const date = () => host.querySelector('.timeline-column')?.getAttribute('aria-label')
      expect(date()).toBe(target)
      await click(host, '.today-button')
      expect(date()).toBe(today)
      expect(host.querySelector('.timeline-day-heading')?.textContent).toContain('今天')
      vi.setSystemTime(new Date('2026-05-29T16:00:00Z'))
      await act(async () => window.dispatchEvent(new Event('focus')))
      await click(host, '.today-button')
      expect(date()).toBe('2026-05-30')
    },
  )
})
// spectra-scenario: calendar-api / Department source / Namesakes
it.each([
  ['研發部', '部門｜研發部'],
  ['hr', '部門｜人資部'],
  ['it', '部門｜資訊部'],
  ['xyz', '部門｜xyz'],
  [null, '部門'],
])('reads department %s from the API', async (department, expected) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    const event = fromRow({
      id: '1',
      created_by: '42',
      created_by_name: 'C',
      title: 'test',
      scope: 'department',
      department,
      participants: [{ employee_id: '8877', name: '李美玲' }],
      can_manage: false,
      start_date: target,
      end_date: target,
      all_day: true,
      start_time: null,
      end_time: null,
      meeting_link: null,
      description: null,
      location: null,
      repeat: null,
    })
    await act(async () => root.render(<CalendarEventDetail event={event} onBack={() => {}} />))
    expect(host.querySelector('dd')?.textContent).toBe(expected)
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})
// spectra-scenario: calendar-api / Overlapping navigation / Adjacent months
it('keeps an overlapping event until the next range replaces it', async () => {
  let resolve!: (rows: CalendarEvent[]) => void
  const pending = new Promise<CalendarEvent[]>((r) => {
    resolve = r
  })
  const spill = { ...meeting('2026-05-31'), endDate: '2026-06-01', allDay: true }
  await mount(
    '/calendar',
    async (from) => (from === '2026-05-31' ? pending : from === today ? [] : [spill]),
    async (host, read) => {
      expect(host.textContent).toContain(spill.title)
      await click(host, '[aria-label="下一個月"]')
      expect(read).toHaveBeenCalledWith('2026-05-31', expect.any(String), expect.any(AbortSignal))
      expect(host.textContent).toContain(spill.title)
      expect(host.textContent).toContain('載入行程中')
      await act(async () => resolve([]))
      expect(host.textContent).not.toContain(spill.title)
    },
  )
})
// spectra-scenario: calendar-api / Company navigation / Taipei
it('marks the initial API month and shares a covering request with the home schedule', async () => {
  await mount(
    '/calendar',
    async () => [meeting(today)],
    async (host, read) => {
      expect(host.querySelector('.day-cell.today')?.getAttribute('aria-label')).toContain('5 月 29 日')
      expect(host.querySelector('aside')?.textContent).toContain('會議' + today)
      vi.mocked(read).mockClear()
      await click(host, '[aria-label="上一個月"]')
      vi.mocked(read).mockClear()
      await click(host, '.today-button')
      expect(read).toHaveBeenCalledTimes(1)
      expect(host.querySelector('.day-cell.today')?.textContent).toContain('會議' + today)
    },
  )
})
// spectra-scenario: calendar-api / Independent home and date queries / Independent retry
it('shows the day empty hint only after an empty successful response', async () => {
  let finish!: (rows: CalendarEvent[]) => void
  const waiting = new Promise<CalendarEvent[]>((resolve) => {
    finish = resolve
  })
  await mount(
    '/calendar?day=' + target,
    async (from) => (from === target ? waiting : []),
    async (host) => {
      expect(host.textContent).toContain('載入行程中')
      expect(host.querySelector('.timeline-empty')).toBeNull()
      await act(async () => finish([]))
      expect(host.querySelector('.timeline-empty')?.textContent).toContain('當天沒有行程')
      expect(host.textContent).not.toContain('此區間沒有行程')
    },
  )
})
// spectra-scenario: calendar-api / Day rollover / Midnight
it('refreshes the open second meeting at midnight and closes it if removed', async () => {
  let row: CalendarEvent = { ...meeting('2026-05-13'), repeat: { frequency: 'weekly', interval: 1 } }
  await mount(
    '/calendar?day=' + target,
    async () => [row],
    async (host) => {
      await click(host, '.timeline-event')
      const detail = () => host.querySelector('.calendar-detail')?.textContent
      expect(detail()).toContain('2026/05/20')
      const rollover = async (day: number) => {
        vi.setSystemTime(new Date(Date.UTC(2026, 4, day, 16)))
        await act(async () => window.dispatchEvent(new Event('focus')))
      }
      row = { ...row, title: '會議新版', location: '討論室', time: '13:00', endTime: '14:00' }
      await rollover(29)
      for (const value of ['會議新版', '討論室', '13:00', '2026/05/20']) expect(detail()).toContain(value)
      row = { ...row, repeat: undefined }
      await rollover(30)
      expect(detail()).toBeUndefined()
    },
  )
})
// spectra-scenario: calendar-api / Read failure / Retry
it('uses a visible retry action and distinguishes a filtered month', async () => {
  let failed = true
  await mount(
    '/calendar',
    async () => {
      if (failed) throw Error('500')
      return [meeting(today)]
    },
    async (host) => {
      const retry = host.querySelector<HTMLButtonElement>('.calendar-page [role=alert] button')!
      expect(retry.className).not.toBe('')
      failed = false
      await click(host, '.calendar-page [role=alert] button')
      await click(host, 'button[data-scope=company]')
      expect(host.textContent).toContain('沒有符合篩選的行程')
    },
  )
})
it.each([true, false])('tracks a pending return to today with meetings: %s', async (hasMeeting) => {
  const tomorrow = '2026-05-30'
  let finishToday!: (rows: CalendarEvent[]) => void
  let finishTomorrow!: (rows: CalendarEvent[]) => void
  let returning = false
  await mount(
    '/calendar?day=' + today,
    async (from) => {
      if (from === tomorrow)
        return new Promise<CalendarEvent[]>((resolve) => {
          finishTomorrow = resolve
        })
      if (returning && from === today)
        return new Promise<CalendarEvent[]>((resolve) => {
          finishToday = resolve
        })
      return []
    },
    async (host) => {
      const status = () => host.querySelector('.calendar-page [role=status]')
      expect(host.querySelector('.timeline-empty')).toBeTruthy()
      await click(host, '[aria-label="下一個日"]')
      returning = true
      await click(host, '.today-button')
      expect(status()?.textContent).toContain('載入行程中')
      expect(host.querySelector('.timeline-empty')).toBeNull()
      await act(async () => finishToday(hasMeeting ? [meeting(today)] : []))
      expect(status()).toBeNull()
      await act(async () => finishTomorrow([meeting(tomorrow)]))
      if (hasMeeting) expect(host.querySelector('.timeline-event')?.textContent).toContain(meeting(today).title)
      expect(!!host.querySelector('.timeline-empty')).toBe(!hasMeeting)
    },
  )
})
