import { describe, expect, it } from 'vitest'
import { isPasswordExpired } from '../dates'
import { defaultPasswordChangedAt, emailOf, nameOf, userIdOfEmail, userIdOfUsername, usernameOf } from './accounts'

describe('default last change time', () => {
  // spectra-scenario: login-password-expiry / Demo accounts do not expire with the calendar / default last change time
  it.each([
    [new Date(2026, 11, 16, 10, 0), 1, '2026-11-16T10:00', false],
    [new Date(2026, 11, 16, 10, 0), 16, '2026-08-16T10:00', true],
    [new Date(2027, 2, 31, 10, 0), 1, '2027-02-28T10:00', false],
    [new Date(2027, 5, 30, 10, 0), 16, '2027-02-28T10:00', true],
  ])('%s user %i → %s (expired: %s)', (now, userId, changedAt, expired) => {
    expect(defaultPasswordChangedAt(userId, now)).toBe(changedAt)
    expect(isPasswordExpired(changedAt, now)).toBe(expired)
  })
})

describe('username matching', () => {
  // spectra-scenario: login-signin / Empty fields / username matching
  it.each([
    ['user009', 9],
    [' USER009 ', 9],
    ['user9', null],
    ['user017', null],
  ])('%s → %s', (input, expected) => {
    expect(userIdOfUsername(input)).toBe(expected)
  })

  it('usernames are user plus a three-digit id', () => {
    expect(usernameOf(1)).toBe('user001')
    expect(usernameOf(16)).toBe('user016')
  })

  it('emails and names come from the mock', () => {
    expect(emailOf(9)).toBe('xiaoming.wang@company.com')
    expect(nameOf(9)).toBe('王小明')
    expect(userIdOfEmail(' Xiaoming.Wang@Company.com ')).toBe(9)
    expect(userIdOfEmail('nobody@company.com')).toBeNull()
  })
})
