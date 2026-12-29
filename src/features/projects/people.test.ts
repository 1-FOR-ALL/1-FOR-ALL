import { expect, test } from 'vitest'
import { mockUsers } from '../../mocks/users'
import { findUser, invitableUsers, memberDepartmentLabel, memberName, userDepartmentLabel, userName } from './people'

/* 示範模式（沒有設定後端網址）的人員查詢：都查示範人員名單。後端模式的行為在 pages/remote.dom.test.tsx */

test('依 id 查人；查不到回傳 undefined', () => {
  expect(findUser(8)?.name).toBe('陳志豪')
  expect(findUser(999)).toBeUndefined()
  expect(findUser(null)).toBeUndefined()
})

test('姓名：查不到或沒有 id 時是「未知使用者」', () => {
  expect(userName(9)).toBe('王小明')
  expect(userName(999)).toBe('未知使用者')
  expect(userName(null)).toBe('未知使用者')
})

test('部門名稱：管理員沒有部門，顯示「管理員」', () => {
  expect(userDepartmentLabel(findUser(8)!)).toBe('業務部')
  expect(userDepartmentLabel(findUser(1)!)).toBe('管理員')
})

test('成員的姓名與部門：示範資料沒有附姓名，查示範人員名單；查不到人時部門是「—」', () => {
  expect(memberName({ userId: 9, role: 'member' })).toBe('王小明')
  expect(memberDepartmentLabel({ userId: 9, role: 'member' })).toBe('業務部')
  expect(memberDepartmentLabel({ userId: 1, role: 'member' })).toBe('管理員')
  expect(memberDepartmentLabel({ userId: 999, role: 'member' })).toBe('—')
})

test('可以邀請的人是全公司，包含管理員', () => {
  expect(invitableUsers().map((user) => user.id)).toEqual(mockUsers.map((user) => user.id))
})
