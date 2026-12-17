import { describe, expect, it } from 'vitest'
import { formatCompactDateTime, formatDate, formatDateTime, passwordDueDate } from './dates'

describe('Password status dates', () => {
  // spectra-scenario: account-security / Changed in another tab / due date calculation
  it.each([
    ['2026-09-15', '2026-12-15'],
    ['2026-11-30', '2027-02-28'],
    ['2027-11-30', '2028-02-29'],
    ['2026-12-31', '2027-03-31'],
  ])('due date of %s is %s', (changed, due) => {
    expect(passwordDueDate(changed)).toBe(due)
  })

  it('formats dates the way the design shows them', () => {
    expect(formatDate('2021-03-01')).toBe('2021 / 03 / 01')
    expect(formatDateTime('2026-09-15T14:32')).toBe('2026 / 09 / 15 14:32')
    expect(formatCompactDateTime('2026-11-24T09:12')).toBe('2026/11/24 09:12')
    expect(formatDate('')).toBe('—')
  })
})
