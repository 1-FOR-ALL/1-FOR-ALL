import { describe, expect, it } from 'vitest'
import { filterUsers, paginate, type UserFilters } from './filter'
import { seedUsers } from './seed'

const all: UserFilters = { status: 'active', role: 'all', department: 'all', query: '' }
const names = (filters: Partial<UserFilters>, users = seedUsers()) => filterUsers(users, { ...all, ...filters }).map((user) => user.name)

describe('Person list filtering and search', () => {
  it('filters by role and department', () => {
    expect(names({ role: 'employee', department: 'sales' })).toEqual(['王小明', '林冠宇'])
    expect(names({ role: 'manager' })).toEqual(['李美玲', '劉建宏', '陳志豪', '楊淑芬', '郭俊傑'])
  })

  it.each([
    ['xiaoming', ['王小明']],
    ['業務', ['陳志豪', '王小明', '林冠宇']],
    ['  張雅婷 ', ['張雅婷']],
    ['XIAOMING', ['王小明']],
    ['zzz', []],
  ])('search %j matches name, Email or job title', (query, expected) => {
    expect(names({ query })).toEqual(expected)
  })

  it('splits by status and sorts by id', () => {
    const users = seedUsers().map((user) => (user.id === 10 || user.id === 3 ? { ...user, status: 'disabled' as const } : user))
    expect(names({ status: 'disabled' }, users.reverse())).toEqual(['黃怡君', '林冠宇'])
    expect(names({}, users)).toHaveLength(14)
  })

  it('pages 10 rows at a time and clamps the page number', () => {
    const list = filterUsers(seedUsers(), all)
    expect(paginate(list, 1)).toMatchObject({ page: 1, pageCount: 2 })
    expect(paginate(list, 1).rows).toHaveLength(10)
    expect(paginate(list, 2).rows.map((user) => user.id)).toEqual([11, 12, 13, 14, 15, 16])
    expect(paginate(list, 5).page).toBe(2)
    expect(paginate(list, 0).page).toBe(1)
    expect(paginate([], 3)).toEqual({ rows: [], page: 1, pageCount: 1 })
  })
})
