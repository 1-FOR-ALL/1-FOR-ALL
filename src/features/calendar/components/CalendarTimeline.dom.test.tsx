// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import type { CalendarEvent } from '../calendar'
import { CalendarTimeline } from './CalendarTimeline'

it('週檢視依實際起點排列午夜前的卡片，並保留開啟日檢視的操作', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const date = '2027-01-05'
  const day = new Date(2027, 0, 5)
  const event = (title: string, time: string, endTime: string, eventDate = date): CalendarEvent => ({
    id: title,
    title,
    time,
    endTime,
    date: eventDate,
    scope: 'personal',
    creator: '王小明',
    creatorId: 9,
  })
  const nextDay = new Date(2027, 0, 6)
  const midnight = { ...event('午夜前確認', '23:59', '00:00', '2027-01-06'), endDate: '2027-01-07' }
  const eventsByDate = {
    [date]: [event('白天短會', '09:00', '09:05'), event('午夜前交接', '23:35', '23:50'), event('結束確認', '23:55', '23:59')],
    '2027-01-06': [midnight],
  }
  const openDay = vi.fn()

  try {
    await act(() =>
      root.render(
        <CalendarTimeline
          dates={[day, nextDay]}
          eventsByDate={eventsByDate}
          todayKey={date}
          onOpenDay={openDay}
          onOpenEvent={vi.fn()}
          unreadEventIds={new Set([midnight.id, '午夜前交接'])}
          returnFocusKey={null}
        />,
      ),
    )
    const [daytime, first, last, midnightMarker] = container.querySelectorAll<HTMLElement>('.timeline-event')
    const percentToMinutes = (percent: string) => (parseFloat(percent) * 900) / 100
    expect(percentToMinutes(daytime.style.height)).toBeCloseTo(32)
    expect(percentToMinutes(first.style.top)).toBeCloseTo(875)
    expect(percentToMinutes(last.style.top)).toBeCloseTo(895)
    expect(percentToMinutes(last.style.top) + percentToMinutes(last.style.height)).toBeCloseTo(900)
    expect(first.style.width).toBe('50%')
    expect(last.style.insetInlineStart).toBe('50%')
    expect(percentToMinutes(midnightMarker.style.top)).toBeCloseTo(899)
    expect(percentToMinutes(midnightMarker.style.height)).toBeCloseTo(1)
    expect(midnightMarker.getAttribute('aria-hidden')).toBe('true')
    expect(midnightMarker.textContent).toBe('')

    expect(daytime.getAttribute('aria-label')).toBe('白天短會 09:00–09:05，開啟日檢視')
    expect(first.getAttribute('aria-label')).toBe('午夜前交接 23:35–23:50，未讀行程通知，開啟日檢視')
    expect(first.querySelector('.calendar-invitation-dot')).not.toBeNull()
    const entries = [...container.querySelectorAll<HTMLButtonElement>('.timeline-short-events button')]
    expect(entries.map((entry) => entry.getAttribute('aria-label'))).toEqual([
      '結束確認 23:55–23:59，開啟日檢視',
      '午夜前確認 23:59–24:00，未讀行程通知，開啟日檢視',
    ])
    expect(entries[1].querySelector('.calendar-invitation-dot')).not.toBeNull()
    expect(container.querySelectorAll('button[aria-label^="午夜前確認"]')).toHaveLength(1)
    await act(() => entries[0].click())
    expect(openDay).toHaveBeenCalledWith(day)
    await act(() => entries[1].click())
    expect(openDay).toHaveBeenLastCalledWith(nextDay)
  } finally {
    await act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})
