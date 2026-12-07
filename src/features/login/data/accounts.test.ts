import { describe, expect, it } from 'vitest'
import { emailOf, nameOf, userIdOfEmail, userIdOfUsername, usernameOf } from './accounts'

describe('username matching', () => {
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
