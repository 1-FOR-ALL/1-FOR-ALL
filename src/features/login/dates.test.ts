import { describe, expect, it } from 'vitest'
import { formatDate, isPasswordExpired, passwordDueDate } from './dates'

describe('expiry check', () => {
  // spectra-scenario: login-password-expiry / Demo accounts do not expire with the calendar / expiry check for a stored change time
  it.each([
    ['2026-09-15T14:32', new Date(2026, 11, 8), false],
    ['2026-08-01T09:00', new Date(2026, 11, 8), true],
    ['2026-09-15T14:32', new Date(2026, 11, 15, 14, 32), true],
    ['2026-11-30T00:00', new Date(2027, 1, 27), false],
  ])('changed %s, now %s → expired %s', (changedAt, now, expected) => {
    expect(isPasswordExpired(changedAt, now)).toBe(expected)
  })

  it('due date is three months later, clamped to the month end', () => {
    expect(formatDate(passwordDueDate('2026-12-08T14:00'))).toBe('2027 / 03 / 08')
    expect(formatDate(passwordDueDate('2026-11-30T10:00'))).toBe('2027 / 02 / 28')
    expect(formatDate(passwordDueDate('2027-11-30T10:00'))).toBe('2028 / 02 / 29')
  })
})
