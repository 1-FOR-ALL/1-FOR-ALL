import { describe, expect, it } from 'vitest'
import { mockUsers } from '../../../mocks/users'
import { seedUsers } from './seed'
import { nextUserId, readItem, toRecord, usersFromRecord, writeItem } from './storage'
import type { StorageLike } from './types'

const blocked: StorageLike = {
  getItem: () => {
    throw new DOMException('The operation is insecure.', 'SecurityError')
  },
  setItem: () => {
    throw new DOMException('The operation is insecure.', 'SecurityError')
  },
}

describe('Person data seed and persistence', () => {
  it('seeds the 16 mock users with the same id, name, role and department, all active with an Email', () => {
    const seed = seedUsers()
    expect(seed.map(({ id, name, role, department }) => ({ id, name, role, department }))).toEqual(mockUsers)
    expect(seed.every((user) => user.status === 'active' && user.email.endsWith('@company.com'))).toBe(true)
    expect(seed.find((user) => user.id === 9)).toMatchObject({
      jobTitle: '業務專員',
      email: 'xiaoming.wang@company.com',
      phone: '0912-345-678',
    })
  })

  it('returns a fresh copy every time', () => {
    const first = seedUsers()
    first[0].name = '改過'
    expect(seedUsers()[0].name).toBe('張雅婷')
  })

  it.each([
    ['missing', undefined],
    ['not an object', 'not json'],
    ['wrong version', { version: 2, users: [] }],
    ['users not an array', { version: 1, users: {} }],
    ['invalid person', { version: 1, users: [{ id: 1, name: 'x' }] }],
    ['admin with a department', { version: 1, users: [{ ...seedUsers()[0], department: 'hr' }] }],
  ])('falls back to the seed when the stored value is %s', (_, record) => {
    expect(usersFromRecord(record)).toEqual(seedUsers())
  })

  it('round-trips saved users', () => {
    const users = seedUsers().map((user) => (user.id === 9 ? { ...user, status: 'disabled' as const } : user))
    const record = structuredClone(toRecord(users))
    expect(record.version).toBe(1)
    expect(usersFromRecord(record)).toEqual(users)
  })

  it('reads and writes sessionStorage without throwing when it is blocked or missing', () => {
    expect(readItem(blocked, 'k')).toBeNull()
    expect(writeItem(blocked, 'k', 'v')).toBe(false)
    expect(readItem(null, 'k')).toBeNull()
    expect(writeItem(null, 'k', 'v')).toBe(false)
  })

  it('gives the next id as the largest id plus 1', () => {
    expect(nextUserId(seedUsers())).toBe(17)
    expect(nextUserId([{ ...seedUsers()[0], id: 40 }])).toBe(41)
    expect(nextUserId([])).toBe(1)
  })
})
