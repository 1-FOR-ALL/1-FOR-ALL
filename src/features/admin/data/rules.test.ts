import { describe, expect, it } from 'vitest'
import {
  applyDraft,
  assignableRoles,
  canDisable,
  canEnable,
  canManageUser,
  draftFromUser,
  emptyDraft,
  mergeDraft,
  validateUserDraft,
} from './rules'
import { seedUsers } from './seed'
import type { AdminUser, UserDraft } from './types'

const valid: UserDraft = { name: '周子涵', email: 'zihan.chou@company.com', role: 'employee', department: 'it', jobTitle: '', phone: '' }
const byName = (users: AdminUser[], name: string) => users.find((user) => user.name === name)!
const setStatus = (users: AdminUser[], name: string, status: AdminUser['status']) =>
  users.map((user) => (user.name === name ? { ...user, status } : user))

describe('Add and edit a person: field rules', () => {
  it('accepts a valid new person', () => {
    expect(validateUserDraft(valid, seedUsers())).toEqual({})
  })

  it.each<[string, Partial<UserDraft>, keyof UserDraft, string]>([
    ['blank name', { name: '   ' }, 'name', '請輸入姓名'],
    ['21-character name', { name: '名'.repeat(21) }, 'name', '姓名最多 20 字'],
    ['empty Email', { email: '' }, 'email', '請輸入 Email'],
    ['Email without top-level domain', { email: 'abc@company' }, 'email', 'Email 格式不正確'],
    ['Email used by someone else (case-insensitive)', { email: 'XiaoMing.Wang@company.com' }, 'email', '這個 Email 已有人使用'],
    ['no role', { role: '', department: '' }, 'role', '請選擇角色'],
    ['employee without department', { department: '' }, 'department', '請選擇部門'],
    ['31-character job title', { jobTitle: '職'.repeat(31) }, 'jobTitle', '職稱最多 30 字'],
    ['phone with letters', { phone: '0912-abc' }, 'phone', '電話只能包含數字與 - +'],
    ['second manager of 業務部', { role: 'manager', department: 'sales' }, 'department', '業務部已有主管陳志豪'],
  ])('%s', (_, change, key, message) => {
    const errors = validateUserDraft({ ...valid, ...change }, seedUsers())
    expect(errors).toEqual({ [key]: message })
  })

  it('allows 20 characters, an admin without department and a phone with + and spaces', () => {
    expect(
      validateUserDraft({ ...valid, name: '名'.repeat(20), role: 'admin', department: '', phone: '+886 912-345-678' }, seedUsers()),
    ).toEqual({})
  })

  it('does not count the edited person’s own Email or own manager seat', () => {
    const users = seedUsers()
    const wang = byName(users, '王小明')
    expect(validateUserDraft({ ...draftFromUser(wang), jobTitle: '資深業務專員' }, users, wang)).toEqual({})
    const chen = byName(users, '陳志豪')
    expect(validateUserDraft(draftFromUser(chen), users, chen)).toEqual({})
  })
})

describe('One active manager per department', () => {
  it('lets 王小明 become manager of 業務部 after 陳志豪 is disabled', () => {
    const users = setStatus(seedUsers(), '陳志豪', 'disabled')
    const wang = byName(users, '王小明')
    expect(validateUserDraft({ ...draftFromUser(wang), role: 'manager' }, users, wang)).toEqual({})
  })

  it('does not apply the rule to a disabled person being edited', () => {
    const users = setStatus(seedUsers(), '王小明', 'disabled')
    const wang = byName(users, '王小明')
    expect(validateUserDraft({ ...draftFromUser(wang), role: 'manager' }, users, wang)).toEqual({})
  })

  it('blocks enabling 陳志豪 once 王小明 is the active manager', () => {
    const users = setStatus(seedUsers(), '陳志豪', 'disabled').map((user) =>
      user.name === '王小明' ? { ...user, role: 'manager' as const } : user,
    )
    expect(canEnable(byName(users, '陳志豪'), users)).toEqual({ ok: false, reason: '業務部已有主管王小明' })
    expect(canEnable(byName(setStatus(seedUsers(), '陳志豪', 'disabled'), '陳志豪'), seedUsers())).toEqual({ ok: true })
    expect(canEnable(byName(seedUsers(), '林冠宇'), seedUsers())).toEqual({ ok: true })
  })
})

describe('Self protection', () => {
  it('cannot disable the current user or someone already disabled', () => {
    const users = seedUsers()
    expect(canDisable(byName(users, '張雅婷'), 1)).toBe(false)
    expect(canDisable(byName(users, '林冠宇'), 1)).toBe(true)
    expect(canDisable({ ...byName(users, '林冠宇'), status: 'disabled' }, 1)).toBe(false)
  })
})

describe('applyDraft', () => {
  it('trims text, keeps id and status, and drops the department of an admin', () => {
    expect(applyDraft({ ...valid, name: ' 周子涵 ', role: 'admin', department: 'it' }, { id: 17, uid: 'u-17', status: 'active' })).toEqual({
      id: 17,
      uid: 'u-17',
      name: '周子涵',
      email: 'zihan.chou@company.com',
      role: 'admin',
      department: null,
      jobTitle: '',
      phone: '',
      status: 'active',
    })
    expect(emptyDraft()).toEqual({ name: '', email: '', role: '', department: '', jobTitle: '', phone: '' })
  })
})

describe('mergeDraft', () => {
  it('applies only the fields changed since editing started and keeps newer values for the rest', () => {
    const original = draftFromUser(seedUsers()[8])
    const draft = { ...original, jobTitle: '資深業務專員' }
    const latest = { ...original, phone: '0900-111-222' }
    expect(mergeDraft(original, draft, latest)).toEqual({ ...original, jobTitle: '資深業務專員', phone: '0900-111-222' })
  })

  it('clears the department when the merged role is admin', () => {
    const original = draftFromUser(seedUsers()[8])
    expect(mergeDraft(original, { ...original, role: 'admin', department: '' }, original)).toMatchObject({ role: 'admin', department: '' })
  })
})

describe('HR manager permissions', () => {
  it('canManageUser：管理員可以變更所有人，人資部主管不能變更管理員', () => {
    expect(canManageUser('admin', { role: 'admin' })).toBe(true)
    expect(canManageUser('manager', { role: 'admin' })).toBe(false)
    expect(canManageUser('manager', { role: 'manager' })).toBe(true)
    expect(canManageUser('manager', { role: 'employee' })).toBe(true)
  })

  it('assignableRoles：只有管理員能指定管理員角色', () => {
    expect(assignableRoles('admin')).toEqual(['admin', 'manager', 'employee'])
    expect(assignableRoles('manager')).toEqual(['manager', 'employee'])
  })
})
