import { describe, expect, it } from 'vitest'
import { mockUsers } from '../../../mocks/users'
import { NOT_PROJECT_MEMBER, allowed, can } from './permissions'
import type { FileArea, FileItem } from './types'

const user = (id: number) => mockUsers.find((candidate) => candidate.id === id)!
const 陳志豪 = user(8) // 業務部主管
const 王小明 = user(9) // 業務部員工
const 林冠宇 = user(10) // 業務部員工
const 洪詩涵 = user(15) // 資訊部員工

const sales: FileArea = { type: 'department', department: 'sales' }

function item(uploaderId: number, confidential = false, area: FileArea = sales): FileItem {
  return {
    id: 'x',
    kind: 'file',
    area,
    parentId: null,
    name: 'f',
    ext: '.pdf',
    category: '報告',
    version: 'v1.0',
    date: '2026-11-01',
    size: 1,
    uploaderId,
    confidential,
  }
}

describe('Permission rules: department area matrix', () => {
  it.each([
    ['陳志豪 (manager) on 林冠宇 file', 陳志豪, item(10), true, true, true],
    ['王小明 on own file', 王小明, item(9), true, true, true],
    ['王小明 on 林冠宇 file', 王小明, item(10), false, true, true],
    ['王小明 on confidential 林冠宇 file', 王小明, item(10, true), false, false, false],
    ['林冠宇 on own confidential file', 林冠宇, item(10, true), true, true, false],
  ])('%s', (_label, who, target, renameDelete, open, dispatch) => {
    expect(allowed(who, 'rename', sales, target)).toBe(renameDelete)
    expect(allowed(who, 'delete', sales, target)).toBe(renameDelete)
    expect(allowed(who, 'open', sales, target)).toBe(open)
    expect(allowed(who, 'dispatch', sales, target)).toBe(dispatch)
  })

  it('only the department manager creates folders; members may upload', () => {
    expect(allowed(陳志豪, 'createFolder', sales)).toBe(true)
    expect(can(王小明, 'createFolder', sales)).toEqual({ allowed: false, reason: '僅負責人／主管可新增' })
    expect(allowed(王小明, 'upload', sales)).toBe(true)
  })

  it('non-members get nothing', () => {
    expect(allowed(洪詩涵, 'open', sales, item(10))).toBe(false)
    expect(allowed(洪詩涵, 'upload', sales)).toBe(false)
  })

  it('the admin acts as the manager of every department', () => {
    const admin = mockUsers.find((candidate) => candidate.role === 'admin')!
    const finance: FileArea = { type: 'department', department: 'finance' }
    for (const area of [sales, finance]) {
      expect(allowed(admin, 'open', area, item(8, true, area))).toBe(true)
      expect(allowed(admin, 'dispatch', area, item(8, true, area))).toBe(true)
      expect(allowed(admin, 'rename', area, item(8, true, area))).toBe(true)
      expect(allowed(admin, 'delete', area, item(8, true, area))).toBe(true)
      expect(allowed(admin, 'edit', area, item(8, true, area))).toBe(true)
      expect(allowed(admin, 'createFolder', area)).toBe(true)
      expect(allowed(admin, 'upload', area)).toBe(true)
    }
  })

  it('confidential dispatch denial explains why', () => {
    expect(can(王小明, 'dispatch', sales, item(8, true))).toEqual({ allowed: false, reason: '部門機密檔案僅限部門主管派發' })
  })
})

describe('Permission rules: personal and project areas', () => {
  it('personal area belongs to its owner only', () => {
    const area: FileArea = { type: 'personal', ownerId: 9 }
    expect(allowed(王小明, 'delete', area, item(9, false, area))).toBe(true)
    expect(allowed(林冠宇, 'open', area, item(9, false, area))).toBe(false)
  })

  it('project area: members open and create, only the uploader changes', () => {
    // 官網改版的成員：陳志豪（擁有者）、王小明、林冠宇
    const area: FileArea = { type: 'project', projectId: 'website-refresh' }
    expect(allowed(林冠宇, 'open', area, item(9, false, area))).toBe(true)
    expect(allowed(林冠宇, 'createFolder', area)).toBe(true)
    expect(allowed(林冠宇, 'dispatch', area, item(9, false, area))).toBe(true)
    expect(allowed(林冠宇, 'rename', area, item(9, false, area))).toBe(false)
    expect(allowed(王小明, 'edit', area, item(9, false, area))).toBe(true)
  })

  it('project area: someone who is not a member can do nothing, even with their own uploads', () => {
    const area: FileArea = { type: 'project', projectId: 'website-refresh' }
    const reason = { allowed: false, reason: NOT_PROJECT_MEMBER }
    for (const action of ['open', 'upload', 'createFolder', 'rename', 'delete', 'edit', 'dispatch'] as const) {
      expect(can(洪詩涵, action, area, item(15, false, area)), action).toEqual(reason)
    }
    // 管理員不必是成員；專案不存在（例如已永久刪除）時誰都不能用
    expect(allowed(user(1), 'open', area, item(9, false, area))).toBe(true)
    expect(allowed(user(1), 'rename', area, item(9, false, area))).toBe(false)
    const missing: FileArea = { type: 'project', projectId: 'no-such-project' }
    expect(can(王小明, 'open', missing, item(9, false, missing))).toEqual(reason)
    expect(can(user(1), 'open', missing, item(9, false, missing))).toEqual(reason)
  })
})
