// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockUsers } from '../../mocks/users'
import type { CalendarEvent } from './calendar'
import { CalendarEventForm } from './components/CalendarEventForm'
import { CalendarEventDetail } from './components/CalendarEventDetail'
import { CalendarTimeline } from './components/CalendarTimeline'
import { CalendarExport } from './components/CalendarExport'
import { getCalendarOccurrences, getEventDayTimes } from './utils/calendarOccurrences'
import { calendarReducer, initializeCalendar } from './calendarState'

const day = '2026-12-28'
const [admin, owner] = mockUsers
const event: CalendarEvent = {
  id: 'all-day',
  title: '全天活動',
  scope: 'company',
  creatorId: owner.id,
  date: day,
  endDate: '2026-12-29',
  time: '09:00',
  endTime: '17:00',
  allDay: true,
}

describe('calendar form and all-day regressions', () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  const onSave = vi.fn()
  const field = (name: string) => container.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`)!
  const button = (label: string) => [...container.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)!
  const submit = () => act(() => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  const renderForm = (editingEvent?: CalendarEvent, disablePersonal = false, initialDate = day) =>
    act(() =>
      root.render(
        <CalendarEventForm
          initialDate={initialDate}
          editingEvent={editingEvent}
          disablePersonal={disablePersonal}
          onSave={onSave}
          onCancel={() => {}}
        />,
      ),
    )

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.setSystemTime(new Date('2026-12-28T23:45:00+08:00'))
    onSave.mockClear()
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(() => root.unmount())
    container.remove()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  // spectra-scenario: calendar-api / Save and remove / Move
  it('validates personal input using the company clock and preserves the all-day date', async () => {
    vi.setSystemTime(new Date('2026-12-28T16:20:00Z'))
    await act(() => root.render(<CalendarEventForm personalOnly initialDate="2026-12-29" onSave={onSave} onCancel={() => {}} />))
    field('title').value = 'X'.repeat(121)
    field('date').value = '2026-12-29'
    field('endDate').value = '2026-12-29'
    field('time').value = '00:10'
    field('endTime').value = '00:10'
    field('meetingLink').value = 'ftp://invalid.test'
    await submit()
    for (const name of ['title', 'time', 'endTime', 'meetingLink']) expect(field(name).getAttribute('aria-invalid')).toBe('true')
    expect(onSave).not.toHaveBeenCalled()
    field('title').value = 'X'.repeat(120)
    field('meetingLink').value = 'https://example.test'
    await act(() => button('全天').click())
    const select = container.querySelector<HTMLSelectElement>('select[aria-label="重複設定"]')!
    await act(() => {
      select.value = 'custom'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    for (const value of ['0', '100', '1', '99']) {
      onSave.mockClear()
      field('repeatInterval').value = value
      await submit()
      if (value === '0' || value === '100') expect(onSave).not.toHaveBeenCalled()
      else
        expect(onSave).toHaveBeenCalledWith(
          expect.objectContaining({ date: '2026-12-29', allDay: true, repeat: expect.objectContaining({ interval: Number(value) }) }),
        )
    }
  })

  // spectra-scenario: calendar-week-start / Taipei event time / New York spring transition
  // spectra-scenario: calendar-week-start / Taipei event time / Validate the start in Taipei
  it('uses Taipei time during the New York daylight saving gap', async () => {
    vi.setSystemTime(new Date('2026-03-07T18:10:00Z'))
    await renderForm(undefined, false, '2026-03-08')
    expect(field('time').value).toBe('02:30')
    expect(field('endTime').value).toBe('03:00')
    field('title').value = '台北會議'
    field('time').value = '02:00'
    field('endTime').value = '02:30'
    await submit()
    expect(onSave).not.toHaveBeenCalled()
    expect(container.textContent).toContain('開始時間須晚於現在')
    field('time').value = '03:00'
    field('endTime').value = '03:30'
    await submit()
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ date: '2026-03-08', time: '03:00', endTime: '03:30' }))
  })

  it('allows an all-day event today even after 23:30, without workday times', async () => {
    await renderForm()
    expect(field('date').value).toBe('2026-12-29')
    await act(() => button('全天').click())
    expect(field('date').value).toBe(day)
    expect(field('endDate').value).toBe(day)
    expect(field('time').closest('label')?.hidden).toBe(true)
    expect(field('time').disabled).toBe(true)
    field('title').value = '今日全天'
    await submit()
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ date: day, endDate: day, allDay: true, time: '', endTime: '' }))
  })

  it('restores timed defaults when switching back at midnight', async () => {
    await renderForm()
    await act(() => button('全天').click())
    await act(() => button('全天').click())
    expect(field('date').value).toBe('2026-12-29')
    expect(field('time').disabled).toBe(false)
    expect(field('time').value).toBe('00:00')
  })

  it('keeps a future draft date even when the calendar navigates to today', async () => {
    await renderForm(undefined, false, '2027-01-04')
    field('title').value = '保留未來草稿'
    await renderForm()
    await act(() => button('全天').click())
    expect(field('title').value).toBe('保留未來草稿')
    expect(field('date').value).toBe('2027-01-04')
    expect(field('endDate').value).toBe('2027-01-04')
    await submit()
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ date: '2027-01-04', endDate: '2027-01-04', allDay: true, time: '', endTime: '' }),
    )
  })

  it('keeps a manually selected end date while restoring the all-day start date', async () => {
    await renderForm()
    field('title').value = '保留結束日期'
    await act(() => {
      field('endDate').value = '2026-12-30'
      field('endDate').dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(() => button('全天').click())
    expect(field('date').value).toBe(day)
    expect(field('endDate').value).toBe('2026-12-30')
    await submit()
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ date: day, endDate: '2026-12-30', allDay: true, time: '', endTime: '' }))
    await act(() => button('全天').click())
    expect(field('date').value).toBe('2026-12-29')
    expect(field('endDate').value).toBe('2026-12-30')
  })

  it('defaults an all-day draft opened from a past calendar date to today', async () => {
    await renderForm(undefined, false, '2026-12-27')
    field('title').value = '從昨日新增全天'
    await act(() => button('全天').click())
    expect(field('date').value).toBe(day)
    expect(field('endDate').value).toBe(day)
    await submit()
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ date: day, endDate: day, allDay: true, time: '', endTime: '' }))
  })

  it('keeps dates moved by a manually selected start date across toggles', async () => {
    await renderForm()
    field('title').value = '手選開始日期'
    await act(() => {
      field('date').value = '2027-01-02'
      field('date').dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(() => button('全天').click())
    expect(field('date').value).toBe('2027-01-02')
    expect(field('endDate').value).toBe('2027-01-02')
    await submit()
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ date: '2027-01-02', endDate: '2027-01-02', allDay: true, time: '', endTime: '' }),
    )
    await act(() => button('全天').click())
    expect(field('date').value).toBe('2027-01-02')
    expect(field('endDate').value).toBe('2027-01-02')
  })

  it('preserves existing event dates while toggling between timed and all-day', async () => {
    await renderForm(event)
    await act(() => button('全天').click())
    expect(field('date').value).toBe(event.date)
    expect(field('endDate').value).toBe(event.endDate)
    await act(() => button('全天').click())
    await submit()
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ date: event.date, endDate: event.endDate, allDay: true, time: '', endTime: '' }),
    )
  })

  it('rejects oversized fields and accepts exact limits including Unicode characters', async () => {
    await renderForm()
    field('title').value = '字數驗證'
    const prefix = 'https://example.com/'
    field('description').value = '字'.repeat(2001)
    field('location').value = '地'.repeat(201)
    field('meetingLink').value = prefix + 'a'.repeat(2001 - prefix.length)
    await submit()
    expect(onSave).not.toHaveBeenCalled()
    for (const name of ['description', 'location', 'meetingLink']) {
      expect(field(name).getAttribute('aria-invalid')).toBe('true')
      expect(document.getElementById(field(name).getAttribute('aria-describedby')!)?.textContent).toContain('最多可輸入')
    }
    field('description').value = '🌱'.repeat(1001)
    field('location').value = '🌱'.repeat(101)
    await submit()
    expect(onSave).not.toHaveBeenCalled()
    expect(field('description').getAttribute('aria-invalid')).toBe('true')
    expect(field('location').getAttribute('aria-invalid')).toBe('true')
    field('description').value = '  ' + '🌱'.repeat(1000) + '  '
    field('location').value = '  ' + '地'.repeat(200) + '  '
    field('meetingLink').value = prefix + 'a'.repeat(2000 - prefix.length)
    await submit()
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ description: '🌱'.repeat(1000), location: '地'.repeat(200) }))
  })

  it('rejects non-HTTP meeting links', async () => {
    await renderForm()
    field('title').value = '連結驗證'
    field('meetingLink').value = 'ftp://example.com'
    await submit()
    expect(onSave).not.toHaveBeenCalled()
    expect(field('meetingLink').getAttribute('aria-invalid')).toBe('true')
  })

  it('disables personal scope for administrators editing other creators', async () => {
    await renderForm(event, true)
    expect(button('個人').disabled).toBe(true)
    expect(button('全公司').disabled).toBe(false)
    expect(button('部門').disabled).toBe(false)
  })

  it('expands all-day events over inclusive dates and displays them separately from timed events', async () => {
    const timed = { ...event, id: 'timed', title: '定時會議', allDay: false, endDate: day, time: '10:00', endTime: '11:00' }
    const grouped = getCalendarOccurrences([timed, event], day, '2026-12-30')
    expect(Object.keys(grouped)).toEqual([day, '2026-12-29'])
    expect(grouped[day].map(({ id }) => id)).toEqual(['all-day', 'timed'])
    expect(getEventDayTimes(event, day)).toEqual({ start: '00:00', end: '24:00' })
    const open = vi.fn()
    await act(() =>
      root.render(
        <CalendarTimeline
          dates={[new Date(day + 'T00:00')]}
          eventsByDate={grouped}
          todayKey={day}
          onOpenDay={() => {}}
          onOpenEvent={open}
          unreadEventIds={new Set()}
          returnFocusKey={null}
        />,
      ),
    )
    const allDayButton = container.querySelector<HTMLButtonElement>('[aria-label="全天活動 全天"]')!
    expect(allDayButton.closest('[aria-label="全天行程"]')).not.toBeNull()
    expect(container.querySelector('.timeline-body')?.textContent).not.toContain('全天活動')
    expect(container.querySelector('.timeline-body')?.textContent).toContain('定時會議')
    await act(() => allDayButton.click())
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: event.id }))
    await act(() => root.render(<CalendarEventDetail event={event} onBack={() => {}} />))
    const detail = container.querySelector('.calendar-detail-time')?.textContent
    expect(detail).toContain('2026/12/28–2026/12/29 全天')
    expect(detail).not.toContain('09:00')
  })

  // spectra-scenario: calendar-inbox-export / Complete range preview / Filtered export
  it('blocks oversized API ranges before fetching and allows the 366-day boundary', async () => {
    const loadEvents = vi.fn().mockResolvedValue([])
    await act(() =>
      root.render(
        <CalendarExport
          initialStart="2026-01-01"
          initialEnd="2027-01-03"
          events={[event]}
          loadEvents={loadEvents}
          scopeLabel="全部"
          onCancel={() => {}}
        />,
      ),
    )
    await submit()
    expect(loadEvents).not.toHaveBeenCalled()
    expect(container.textContent).toContain('366')
    const end = container.querySelectorAll<HTMLInputElement>('input[type=date]')[1]
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(end, '2027-01-02')
      end.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await submit()
    expect(loadEvents).toHaveBeenCalledTimes(1)
    expect(container.textContent).toContain('所選期間沒有行程')
    expect(container.querySelector('.calendar-export-paper')).toBeNull()
  })

  it('retries a failed range query without printing the currently displayed events', async () => {
    const loadEvents = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([{ ...event, title: '跨月資料', date: '2027-01-03', endDate: '2027-01-03' }])
    await act(() =>
      root.render(
        <CalendarExport
          initialStart="2027-01-01"
          initialEnd="2027-01-31"
          events={[event]}
          loadEvents={loadEvents}
          scopeLabel="全部"
          onCancel={() => {}}
        />,
      ),
    )
    await submit()
    expect(container.querySelector('.calendar-export-paper')).toBeNull()
    expect(container.textContent).toContain('查詢失敗')
    await submit()
    expect(loadEvents).toHaveBeenCalledWith('2027-01-01', '2027-01-31', expect.any(AbortSignal))
    expect(container.querySelector('.calendar-export-list')?.textContent).toContain('跨月資料')
    expect(container.querySelector('.calendar-export-list')?.textContent).not.toContain(event.title)
  })

  it('shows all-day in the PDF preview rather than legacy hours', async () => {
    await act(() =>
      root.render(<CalendarExport initialStart={day} initialEnd="2026-12-29" events={[event]} scopeLabel="全部" onCancel={() => {}} />),
    )
    await submit()
    const rows = [...container.querySelectorAll('.calendar-export-list tbody tr')]
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.children[1].textContent)).toEqual(['全天', '全天'])
  })

  it('rejects direct state updates to personal for another creator but permits own events', () => {
    const state = initializeCalendar([event])
    const action = { type: 'update', eventId: event.id, draft: { ...event, scope: 'personal' }, noticeId: 'update', time: day } as const
    expect(calendarReducer(state, { ...action, actor: admin })).toBe(state)
    expect(calendarReducer(state, { ...action, actor: owner }).events[0].scope).toBe('personal')
    expect(calendarReducer(state, { ...action, actor: admin, draft: { ...event, title: '更新' } }).events[0].title).toBe('更新')
  })
})
