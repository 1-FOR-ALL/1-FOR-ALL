import { expect, it, vi } from 'vitest'
import { companyDateTime, getCalendarCells, getDateKey, getWeekDates, WEEKDAYS } from './calendarDates'

// spectra-scenario: calendar-week-start / Monday-first calendar grids / Sunday at month end
it.each(['2026-05-31', '2026-06-01', '2026-11-01', '2027-01-03'])('aligns the month row with the week containing %s', (key) => {
  const date = new Date(key + 'T00:00:00')
  for (const minimum of [0, 6]) {
    const cells = getCalendarCells(date.getFullYear(), date.getMonth(), minimum)
    const index = cells.findIndex((cell) => getDateKey(cell.date) === key)
    expect(index).toBeGreaterThanOrEqual(0)
    const start = index - (index % 7)
    expect(cells.slice(start, start + 7).map((cell) => getDateKey(cell.date))).toEqual(getWeekDates(date).map(getDateKey))
  }
})

// spectra-scenario: calendar-week-start / Monday-first calendar grids / Taipei rollover
it('rolls over at Taipei midnight on Sunday', () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2026-05-31T15:59:59Z'))
    expect(companyDateTime().date).toBe('2026-05-31')
    expect(WEEKDAYS[new Date(companyDateTime().date + 'T12:00').getDay()]).toBe('日')
    vi.advanceTimersByTime(1000)
    expect(companyDateTime().date).toBe('2026-06-01')
  } finally {
    vi.useRealTimers()
  }
})
