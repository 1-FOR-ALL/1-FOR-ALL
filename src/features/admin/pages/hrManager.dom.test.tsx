// @vitest-environment happy-dom
import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { seedUsers } from '../data/seed'
import { USERS_KEY } from '../data/storage'
import type { AdminUser } from '../data/types'
import {
  byText,
  choose,
  click,
  dialogButton,
  field,
  location,
  mainText,
  mountAdmin,
  row,
  selectButton,
  tabLabels,
  toastText,
  type,
} from '../test/mountAdmin'

/** 李美玲：人資部主管 */
const HR_MANAGER_ID = 2

const action = (name: string, label: string) => row(name).querySelector<HTMLButtonElement>(`button[aria-label="${label}「${name}」"]`)
const stored = (): AdminUser[] => JSON.parse(localStorage.getItem(USERS_KEY)!).users
const roleOptionLabels = async () => {
  await click(selectButton('角色 *'))
  const labels = [...document.querySelectorAll<HTMLElement>('[role="option"]')].map((item) => item.textContent?.replace('✓ ', '').trim())
  await click(selectButton('角色 *'))
  return labels
}

/** 模擬另一個分頁寫入並送出 storage 事件 */
async function otherTabWrites(users: AdminUser[]) {
  const value = JSON.stringify({ version: 1, users })
  localStorage.setItem(USERS_KEY, value)
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: USERS_KEY, newValue: value })))
}

describe('HR manager access', () => {
  it('shows every person but offers no actions on administrator rows', async () => {
    await mountAdmin('/admin/users', { userId: HR_MANAGER_ID })
    expect(row('張雅婷').textContent).toContain('僅限管理員操作')
    for (const label of ['編輯', '重設密碼', '停用']) expect(action('張雅婷', label)).toBeNull()

    expect(action('王小明', '編輯')).not.toBeNull()
    expect(action('王小明', '重設密碼')).not.toBeNull()
    expect(action('王小明', '停用')).not.toBeNull()
    // 自己的列：可以編輯，不能停用
    expect(row('李美玲').textContent).toContain('（你）')
    expect(action('李美玲', '編輯')).not.toBeNull()
    expect(action('李美玲', '停用')).toBeNull()
  })

  it('blocks the edit page of an administrator without opening a tab', async () => {
    const mounted = await mountAdmin('/admin/users/1', { userId: HR_MANAGER_ID })
    expect(mainText()).toContain('沒有權限編輯這位人員')
    expect(mainText()).toContain('管理員帳號只有管理員可以編輯。')
    expect(tabLabels()).toEqual(['人員帳號'])
    await click(byText('返回人員列表'))
    expect(location(mounted)).toBe('/admin/users')
  })

  it('does not offer the 管理員 role when adding or editing', async () => {
    await mountAdmin('/admin/users/new', { userId: HR_MANAGER_ID })
    expect(await roleOptionLabels()).toEqual(['主管', '員工'])

    await mountAdmin('/admin/users/9', { userId: HR_MANAGER_ID })
    expect(await roleOptionLabels()).toEqual(['主管', '員工'])
  })

  it('adds an employee', async () => {
    await mountAdmin('/admin/users/new', { userId: HR_MANAGER_ID })
    await type(field('姓名 *'), '周子涵')
    await type(field('Email *'), 'zihan.chou@company.com')
    await choose('角色 *', '員工')
    await choose('部門', '資訊部')
    await click(byText('儲存'))
    expect(toastText()).toContain('已新增「周子涵」')
    expect(stored().find((user) => user.name === '周子涵')).toMatchObject({ role: 'employee', department: 'it' })
  })

  it('locks their own role and department', async () => {
    await mountAdmin(`/admin/users/${HR_MANAGER_ID}`, { userId: HR_MANAGER_ID })
    expect(selectButton('角色 *').disabled).toBe(true)
    expect(selectButton('部門').disabled).toBe(true)
    expect(mainText()).toContain('不能變更自己的角色')
    expect(mainText()).toContain('不能變更自己的部門')

    await type(field('職稱'), '人資處長')
    await click(byText('儲存'))
    expect(stored().find((user) => user.id === HR_MANAGER_ID)).toMatchObject({ role: 'manager', department: 'hr', jobTitle: '人資處長' })
  })

  it('cannot save a person another tab has just made an administrator', async () => {
    await mountAdmin('/admin/users/9', { userId: HR_MANAGER_ID })
    await type(field('職稱'), '業務經理')
    await otherTabWrites(seedUsers().map((user) => (user.id === 9 ? { ...user, role: 'admin', department: null } : user)))
    // storage 事件到了就改顯示沒有權限，草稿也不會被存進去
    expect(mainText()).toContain('沒有權限編輯這位人員')
    expect(tabLabels()).toEqual(['人員帳號'])
    expect(stored().find((user) => user.id === 9)).toMatchObject({ role: 'admin', jobTitle: seedUsers()[8].jobTitle })
  })

  it('cannot disable a person another tab has just made an administrator', async () => {
    await mountAdmin('/admin/users', { userId: HR_MANAGER_ID })
    await click(action('王小明', '停用')!)
    // 另一個分頁改成管理員，但這個分頁還沒收到 storage 事件
    const promoted = seedUsers().map((user) => (user.id === 9 ? { ...user, role: 'admin' as const, department: null } : user))
    localStorage.setItem(USERS_KEY, JSON.stringify({ version: 1, users: promoted }))
    await click(dialogButton('停用'))
    expect(toastText()).toContain('只有管理員可以變更管理員帳號')
    expect(stored().find((user) => user.id === 9)?.status).toBe('active')
    expect(row('王小明').textContent).toContain('僅限管理員操作')
  })
})

describe('Administrator keeps full access', () => {
  it('offers every role and can edit another administrator', async () => {
    const admins = seedUsers().map((user) => (user.id === 9 ? { ...user, role: 'admin' as const, department: null } : user))
    localStorage.clear()
    sessionStorage.clear()
    localStorage.setItem(USERS_KEY, JSON.stringify({ version: 1, users: admins }))
    await mountAdmin('/admin/users/9', { keepStorage: true })
    expect(mainText()).toContain('編輯人員')
    expect(await roleOptionLabels()).toEqual(['管理員', '主管', '員工'])
  })
})
