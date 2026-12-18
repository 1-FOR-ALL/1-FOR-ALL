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
  const event = (title: string, time: string, endTime: string): CalendarEvent => ({
    id: title,
    title,
    time,
    endTime,
    date,
    scope: 'personal',
    creator: '王小明',
    creatorId: 9,
  })
  const eventsByDate = {
    [date]: [event('白天短會', '09:00', '09:05'), event('午夜前交接', '23:35', '23:50'), event('結束確認', '23:55', '23:59')],
  }
  const openDay = vi.fn()

  try {
    await act(() =>
      root.render(
        <CalendarTimeline
          dates={[day, new Date(2027, 0, 6)]}
          eventsByDate={eventsByDate}
          todayKey={date}
          onOpenDay={openDay}
          onOpenEvent={vi.fn()}
          unreadEventIds={new Set()}
          returnFocusKey={null}
        />,
      ),
    )
    const [daytime, first, last] = container.querySelectorAll<HTMLButtonElement>('.timeline-event')
    const percentToMinutes = (percent: string) => (parseFloat(percent) * 900) / 100
    expect(percentToMinutes(daytime.style.height)).toBeCloseTo(32)
    expect(percentToMinutes(first.style.top)).toBeCloseTo(875)
    expect(percentToMinutes(last.style.top)).toBeCloseTo(895)
    expect(percentToMinutes(last.style.top) + percentToMinutes(last.style.height)).toBeCloseTo(900)
    expect(first.style.width).toBe('50%')
    expect(last.style.insetInlineStart).toBe('50%')
    expect(last.getAttribute('aria-label')).toContain('23:55–23:59')
    await act(() => last.click())
    expect(openDay).toHaveBeenCalledWith(day)
  } finally {
    await act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})
