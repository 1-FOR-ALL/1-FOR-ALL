import { describe, expect, it } from 'vitest'
import { mockUsers } from '../../../mocks/users'
import { seedUsers } from './seed'
import { loadUsers, nextUserId, saveUsers, USERS_KEY } from './storage'
import type { StorageLike } from './types'

function memory(initial?: string): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  if (initial !== undefined) data.set(USERS_KEY, initial)
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) }
}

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
    ['not json', 'not json'],
    ['wrong version', JSON.stringify({ version: 2, users: [] })],
    ['users not an array', JSON.stringify({ version: 1, users: {} })],
    ['invalid person', JSON.stringify({ version: 1, users: [{ id: 1, name: 'x' }] })],
    ['admin with a department', JSON.stringify({ version: 1, users: [{ ...seedUsers()[0], department: 'hr' }] })],
  ])('falls back to the seed when the stored value is %s', (_, raw) => {
    expect(loadUsers(memory(raw))).toEqual(seedUsers())
  })

  it('round-trips saved users', () => {
    const storage = memory()
    const users = seedUsers().map((user) => (user.id === 9 ? { ...user, status: 'disabled' as const } : user))
    expect(saveUsers(storage, users)).toBe(true)
    expect(JSON.parse(storage.data.get(USERS_KEY)!).version).toBe(1)
    expect(loadUsers(storage)).toEqual(users)
  })

  it('works without throwing when storage is blocked or missing', () => {
    expect(loadUsers(blocked)).toEqual(seedUsers())
    expect(saveUsers(blocked, seedUsers())).toBe(false)
    expect(loadUsers(null)).toEqual(seedUsers())
    expect(saveUsers(null, seedUsers())).toBe(false)
  })

  it('gives the next id as the largest id plus 1', () => {
    expect(nextUserId(seedUsers())).toBe(17)
    expect(nextUserId([{ ...seedUsers()[0], id: 40 }])).toBe(41)
    expect(nextUserId([])).toBe(1)
  })
})
