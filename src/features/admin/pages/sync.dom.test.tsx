// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedUsers } from '../data/seed'
import { USERS_KEY } from '../data/storage'
import { GONE_TEXT } from '../data/usersStore'
import type { AdminUser } from '../data/types'
import {
  byText,
  choose,
  click,
  dialog,
  dialogButton,
  field,
  go,
  mainText,
  mountAdmin,
  row,
  rowNames,
  tabLabels,
  toastText,
  type,
} from '../test/mountAdmin'

const stored = (): AdminUser[] => JSON.parse(localStorage.getItem(USERS_KEY)!).users
const action = (name: string, label: string) => row(name).querySelector<HTMLButtonElement>(`button[aria-label="${label}「${name}」"]`)!
const zihan: AdminUser = {
  id: 17,
  uid: 'u-zihan',
  name: '周子涵',
  role: 'employee',
  department: 'it',
  jobTitle: '',
  email: 'zihan.chou@company.com',
  phone: '',
  status: 'active',
}

const wenhua: AdminUser = { ...zihan, uid: 'u-wenhua', name: '許文華', email: 'wenhua.hsu@company.com' }
const alertText = () => document.querySelector('main [role="alert"]')?.textContent?.trim() ?? null

let restoreWrites: (() => void) | null = null

/** 讓人員資料的寫入失敗（容量已滿），其他 key 照常；回傳還原函式（每項測試結束時也會還原） */
function failUserWrites(): () => void {
  const real = window.localStorage.setItem.bind(window.localStorage)
  const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
    if (key === USERS_KEY) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    real(key, value)
  })
  restoreWrites = () => {
    spy.mockRestore()
    restoreWrites = null
  }
  return restoreWrites
}

/** 模擬另一個分頁寫入：只改儲存（還沒收到 storage 事件）或同時送出事件 */
async function otherTabWrites(users: AdminUser[], notify: boolean) {
  const value = JSON.stringify({ version: 1, users })
  localStorage.setItem(USERS_KEY, value)
  if (notify) await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: USERS_KEY, newValue: value })))
}

afterEach(() => {
  restoreWrites?.()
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

  it('keeps the form and the draft when the write fails, and saves on retry', async () => {
    const mounted = await mountAdmin('/admin/users/new')
    await type(field('姓名 *'), '周子涵')
    await type(field('Email *'), 'zihan.chou@company.com')
    await choose('角色 *', '員工')
    await choose('部門', '資訊部')
    const restore = failUserWrites()
    await click(byText('儲存'))
    expect(alertText()).toBe('瀏覽器儲存空間已滿，這次的變更沒有儲存，請清出空間後再試一次')
    expect(mounted.router.state.location.pathname).toBe('/admin/users/new')
    expect(field('姓名 *').value).toBe('周子涵')
    expect(toastText()).toBeNull()
    expect(stored()).toHaveLength(16)

    restore()
    await click(byText('儲存'))
    expect(mounted.router.state.location.pathname).toBe('/admin/users')
    expect(toastText()).toContain('已新增「周子涵」')
    expect(stored()).toHaveLength(17)
  })

  it('keeps an edit draft when the write fails', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    await type(field('職稱'), '資深業務專員')
    failUserWrites()
    await click(byText('儲存'))
    expect(alertText()).toContain('這次的變更沒有儲存')
    expect(mounted.router.state.location.pathname).toBe('/admin/users/9')
    await mounted.reload()
    expect(field('職稱').value).toBe('資深業務專員')
    expect(stored().find((user) => user.id === 9)?.jobTitle).toBe('業務專員')
  })

  it('does not disable or enable anyone when the write fails', async () => {
    await mountAdmin('/admin/users')
    failUserWrites()
    await click(action('林冠宇', '停用'))
    await click(dialogButton('停用'))
    expect(toastText()).toContain('瀏覽器儲存空間已滿，這次的變更沒有儲存')
    expect(toastText()).not.toContain('已停用')
    expect(rowNames()).toContain('林冠宇')
    expect(mainText()).toContain('共 16 人')
    expect(stored().find((user) => user.name === '林冠宇')?.status).toBe('active')
  })

  it('re-reads the storage when a late storage event arrives, instead of going back to the event’s old value', async () => {
    await mountAdmin('/admin/users')
    const old = localStorage.getItem(USERS_KEY)!
    await otherTabWrites([...seedUsers(), zihan], true)
    await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: USERS_KEY, newValue: old })))
    expect(mainText()).toContain('共 17 人')
  })

  it('goes back to the seed when another tab clears the storage, and does not write the old list back', async () => {
    await mountAdmin('/admin/users')
    await click(action('林冠宇', '停用'))
    await click(dialogButton('停用'))
    await otherTabWrites([...stored(), zihan], true)
    expect(mainText()).toContain('共 16 人')

    localStorage.clear()
    await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: null })))
    expect(rowNames()).toContain('林冠宇')
    expect(mainText()).toContain('共 16 人')

    await click(action('王小明', '停用'))
    await click(dialogButton('停用'))
    expect(stored()).toHaveLength(16)
    expect(stored().find((user) => user.name === '林冠宇')?.status).toBe('active')
    expect(stored().find((user) => user.name === '王小明')?.status).toBe('disabled')
  })

  it('stops an edit draft whose person was replaced after a reset reused the id', async () => {
    await otherTabWrites([...seedUsers(), zihan], false)
    const mounted = await mountAdmin('/admin/users/17', { keepStorage: true })
    await type(field('職稱'), '舊草稿')
    // 另一個分頁清除資料後新增另一人，拿到同一個 id 17
    await otherTabWrites([...seedUsers(), wenhua], false)
    await click(byText('儲存'))
    expect(stored().find((user) => user.id === 17)).toEqual(wenhua)
    expect(toastText()).toBeNull()
    expect(mainText()).toContain('找不到這位人員')
    expect(mainText()).toContain('未儲存的修改無法套用')
    expect(tabLabels()).toEqual(['人員帳號'])
    await click(byText('返回人員列表'))
    expect(mounted.router.state.location.pathname).toBe('/admin/users')

    await go(mounted, '/admin/users/17')
    expect(field('姓名 *').value).toBe('許文華')
    expect(tabLabels()).toEqual(['人員帳號', '編輯：許文華'])
  })

  it('stops a disable confirmation whose person was replaced after a reset reused the id', async () => {
    await otherTabWrites([...seedUsers(), zihan], false)
    await mountAdmin('/admin/users', { keepStorage: true })
    await click(document.querySelector('[aria-label="下一頁"]')!)
    await click(action('周子涵', '停用'))
    await otherTabWrites([...seedUsers(), wenhua], false)
    await click(dialogButton('停用'))
    expect(toastText()).toContain(GONE_TEXT)
    expect(stored().find((user) => user.id === 17)).toEqual(wenhua)

    await click(action('許文華', '停用'))
    await otherTabWrites([...seedUsers(), { ...zihan, uid: 'u-third' }], true)
    expect(dialog()?.textContent).toContain('許文華 已不存在，或人員資料已被其他分頁重設，無法停用。')
    expect(() => dialogButton('停用')).toThrow()
    await click(dialogButton('關閉'))
    expect(dialog()).toBeNull()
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
