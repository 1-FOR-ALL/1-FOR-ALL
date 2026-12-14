// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedUsers } from '../data/seed'
import { USERS_KEY } from '../data/storage'
import type { AdminUser } from '../data/types'
import {
  byText,
  choose,
  click,
  dialog,
  dialogButton,
  field,
  mainText,
  mountAdmin,
  row,
  rowNames,
  toastText,
  type,
} from '../test/mountAdmin'

const stored = (): AdminUser[] => JSON.parse(localStorage.getItem(USERS_KEY)!).users
const action = (name: string, label: string) => row(name).querySelector<HTMLButtonElement>(`button[aria-label="${label}「${name}」"]`)!
const zihan: AdminUser = {
  id: 17,
  name: '周子涵',
  role: 'employee',
  department: 'it',
  jobTitle: '',
  email: 'zihan.chou@company.com',
  phone: '',
  status: 'active',
}

/** 模擬另一個分頁寫入：只改儲存（還沒收到 storage 事件）或同時送出事件 */
async function otherTabWrites(users: AdminUser[], notify: boolean) {
  const value = JSON.stringify({ version: 1, users })
  localStorage.setItem(USERS_KEY, value)
  if (notify) await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: USERS_KEY, newValue: value })))
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Person data seed and persistence: several browser tabs', () => {
  it('shows a person added in another tab as soon as the storage event arrives', async () => {
    await mountAdmin('/admin/users')
    await otherTabWrites([...seedUsers(), zihan], true)
    expect(mainText()).toContain('共 17 人')
  })

  it('keeps another tab’s new person when disabling someone before the event arrives', async () => {
    await mountAdmin('/admin/users')
    await otherTabWrites([...seedUsers(), zihan], false)
    await click(action('林冠宇', '停用'))
    await click(dialogButton('停用'))
    expect(stored().map((user) => user.name)).toContain('周子涵')
    expect(stored().find((user) => user.name === '林冠宇')?.status).toBe('disabled')
    expect(mainText()).toContain('共 16 人')
  })

  it('checks the manager rule against the latest data when enabling', async () => {
    localStorage.clear()
    sessionStorage.clear()
    localStorage.setItem(
      USERS_KEY,
      JSON.stringify({ version: 1, users: seedUsers().map((user) => (user.name === '陳志豪' ? { ...user, status: 'disabled' } : user)) }),
    )
    await mountAdmin('/admin/users?status=disabled', { keepStorage: true })
    await otherTabWrites(
      stored().map((user) => (user.name === '王小明' ? { ...user, role: 'manager' as const } : user)),
      false,
    )
    await click(action('陳志豪', '啟用'))
    expect(toastText()).toContain('業務部已有主管王小明，請先調整後再啟用')
    expect(rowNames()).toEqual(['陳志豪已停用'])
    expect(stored().filter((user) => user.department === 'sales' && user.role === 'manager' && user.status === 'active')).toHaveLength(1)
  })

  it('checks the form against the latest data when saving', async () => {
    await mountAdmin('/admin/users/new')
    await type(field('姓名 *'), '周子涵')
    await type(field('Email *'), 'zihan.chou@company.com')
    await choose('角色 *', '員工')
    await choose('部門', '資訊部')
    await otherTabWrites([...seedUsers(), zihan], false)
    await click(byText('儲存'))
    expect(mainText()).toContain('這個 Email 已有人使用')
    expect(stored().filter((user) => user.email === 'zihan.chou@company.com')).toHaveLength(1)
  })

  it('keeps every change in memory after storage writes start failing', async () => {
    await mountAdmin('/admin/users')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    })
    await click(action('林冠宇', '停用'))
    await click(dialogButton('停用'))
    await click(action('王小明', '停用'))
    await click(dialogButton('停用'))
    expect(rowNames()).not.toContain('林冠宇')
    expect(rowNames()).not.toContain('王小明')
    expect(mainText()).toContain('共 14 人')
  })

  it('shows another tab’s change on an untouched edit form and closes it without asking', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    await otherTabWrites(
      seedUsers().map((user) => (user.id === 9 ? { ...user, phone: '0900-111-222' } : user)),
      true,
    )
    expect(field('電話').value).toBe('0900-111-222')
    await click(byText('取消'))
    expect(dialog()).toBeNull()
    expect(mounted.router.state.location.pathname).toBe('/admin/users')
  })

  it('saves only the fields changed in this tab and keeps another tab’s newer values', async () => {
    await mountAdmin('/admin/users/9')
    await type(field('職稱'), '資深業務專員')
    await otherTabWrites(
      seedUsers().map((user) => (user.id === 9 ? { ...user, phone: '0900-111-222' } : user)),
      true,
    )
    expect(field('電話').value).toBe('0912-345-678')
    await click(byText('儲存'))
    expect(stored().find((user) => user.id === 9)).toMatchObject({ jobTitle: '資深業務專員', phone: '0900-111-222' })
  })
})
