// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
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
  go,
  location,
  mainText,
  mountAdmin,
  row,
  rowNames,
  selectButton,
  tabLabels,
  toastText,
  topTab,
  type,
} from '../test/mountAdmin'

const stored = (): AdminUser[] => JSON.parse(localStorage.getItem(USERS_KEY)!).users
const errorTexts = () => [...document.querySelectorAll('[role="alert"], main p.text-warning')].map((element) => element.textContent?.trim())

async function fillNew(values: { name?: string; email?: string; role?: string; department?: string; jobTitle?: string; phone?: string }) {
  if (values.name !== undefined) await type(field('姓名 *'), values.name)
  if (values.email !== undefined) await type(field('Email *'), values.email)
  if (values.role) await choose('角色 *', values.role)
  if (values.department) await choose('部門', values.department)
  if (values.jobTitle !== undefined) await type(field('職稱'), values.jobTitle)
  if (values.phone !== undefined) await type(field('電話'), values.phone)
}

describe('Add and edit a person', () => {
  it('shows validation errors under the fields and saves nothing', async () => {
    const mounted = await mountAdmin('/admin/users/new')
    await fillNew({ name: '   ', email: 'XiaoMing.Wang@company.com', role: '員工' })
    await click(byText('儲存'))
    expect(errorTexts()).toEqual(['請輸入姓名', '這個 Email 已有人使用', '請選擇部門'])
    expect(location(mounted)).toBe('/admin/users/new')
    expect(stored()).toHaveLength(16)

    await fillNew({ name: '周子涵', email: 'zihan.chou@company.com' })
    await choose('角色 *', '主管')
    await choose('部門', '業務部')
    await click(byText('儲存'))
    expect(errorTexts()).toEqual(['業務部已有主管陳志豪'])
  })

  it('requires a role and checks Email format, length and phone', async () => {
    await mountAdmin('/admin/users/new')
    await fillNew({ name: '名'.repeat(21), email: 'abc@company', jobTitle: '職'.repeat(31), phone: '0912-abc' })
    await click(byText('儲存'))
    expect(errorTexts()).toEqual(['姓名最多 20 字', 'Email 格式不正確', '請選擇角色', '職稱最多 30 字', '電話只能包含數字與 - +'])
  })

  it('adds a person with id 17 and closes the 新增人員 tab', async () => {
    const mounted = await mountAdmin('/admin/users/new')
    expect(tabLabels()).toEqual(['人員帳號', '新增人員'])
    await fillNew({ name: '周子涵', email: 'zihan.chou@company.com', role: '員工', department: '資訊部' })
    await click(byText('儲存'))
    expect(location(mounted)).toBe('/admin/users')
    expect(toastText()).toContain('已新增「周子涵」')
    expect(tabLabels()).toEqual(['人員帳號'])
    expect(stored().find((user) => user.name === '周子涵')).toMatchObject({ id: 17, role: 'employee', department: 'it', status: 'active' })
    await click(document.querySelector('[aria-label="下一頁"]')!)
    expect(rowNames()).toContain('周子涵')
  })

  it('locks the department of an admin and saves it empty', async () => {
    await mountAdmin('/admin/users/new')
    await fillNew({ name: '周子涵', email: 'zihan.chou@company.com', role: '員工', department: '資訊部' })
    await choose('角色 *', '管理員')
    expect(selectButton('部門').disabled).toBe(true)
    expect(selectButton('部門').textContent).toContain('—')
    await click(byText('儲存'))
    expect(stored().find((user) => user.name === '周子涵')).toMatchObject({ role: 'admin', department: null })
  })

  it('edits 王小明 without an Email error and goes back to the list', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    expect(mainText()).toContain('編輯人員')
    expect(field('Email *').value).toBe('xiaoming.wang@company.com')
    await type(field('職稱'), '資深業務專員')
    await click(byText('儲存'))
    expect(errorTexts()).toEqual([])
    expect(location(mounted)).toBe('/admin/users')
    expect(toastText()).toContain('已儲存「王小明」的資料')
    expect(row('王小明').textContent).toContain('資深業務專員')
    expect(tabLabels()).toEqual(['人員帳號'])
  })

  it('returns to the disabled tab after editing a disabled person', async () => {
    localStorage.clear()
    sessionStorage.clear()
    localStorage.setItem(
      USERS_KEY,
      JSON.stringify({ version: 1, users: seedUsers().map((user) => (user.id === 10 ? { ...user, status: 'disabled' } : user)) }),
    )
    const mounted = await mountAdmin('/admin/users/10', { keepStorage: true })
    await click(byText('儲存'))
    expect(location(mounted)).toBe('/admin/users?status=disabled')
    expect(stored().find((user) => user.id === 10)?.status).toBe('disabled')
  })

  it('locks the role on the current user’s own edit page', async () => {
    await mountAdmin('/admin/users/1')
    expect(selectButton('角色 *').disabled).toBe(true)
    expect(mainText()).toContain('不能變更自己的角色')
    await click(byText('儲存'))
    expect(stored().find((user) => user.id === 1)).toMatchObject({ role: 'admin', status: 'active' })
  })

  it('shows 找不到這位人員 for an unknown id', async () => {
    const mounted = await mountAdmin('/admin/users/999')
    expect(mainText()).toContain('找不到這位人員')
    expect(tabLabels()).toEqual(['人員帳號'])
    await click(byText('返回人員列表'))
    expect(location(mounted)).toBe('/admin/users')
  })
})

describe('Closable top bar tabs with drafts: form drafts', () => {
  it('keeps the draft when switching tabs and after a reload (Draft kept when switching tabs)', async () => {
    const mounted = await mountAdmin('/admin/users/new')
    await type(field('姓名 *'), '周子涵')
    await click(topTab('人員帳號'))
    expect(location(mounted)).toBe('/admin/users')
    await mounted.reload()
    await click(topTab('新增人員'))
    expect(field('姓名 *').value).toBe('周子涵')
  })

  it('switches between two edit tabs without losing either draft', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    await type(field('職稱'), '資深業務專員')
    await go(mounted, '/admin/users/10')
    await type(field('職稱'), '業務主任')
    await click(topTab('編輯：王小明'))
    expect(field('職稱').value).toBe('資深業務專員')
    await click(topTab('編輯：林冠宇'))
    expect(field('職稱').value).toBe('業務主任')
  })

  it('goes back to the list without a dialog and keeps the draft (Back to list keeps the draft)', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    await type(field('姓名 *'), '王大明')
    await click(byText('返回人員列表'))
    expect(dialog()).toBeNull()
    expect(location(mounted)).toBe('/admin/users')
    expect(tabLabels()).toEqual(['人員帳號', '編輯：王小明'])
    await click(topTab('編輯：王小明'))
    expect(field('姓名 *').value).toBe('王大明')
  })

  it('asks before 取消 drops unsaved changes, and 放棄 leaves the data unchanged', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    await type(field('職稱'), '資深業務專員')
    await click(byText('取消'))
    expect(dialog()?.textContent).toContain('放棄變更？')
    await click(dialogButton('繼續編輯'))
    expect(field('職稱').value).toBe('資深業務專員')
    await click(byText('取消'))
    await click(dialogButton('放棄'))
    expect(location(mounted)).toBe('/admin/users')
    expect(tabLabels()).toEqual(['人員帳號'])
    expect(stored().find((user) => user.id === 9)?.jobTitle).toBe('業務專員')
  })

  it('closes directly when 取消 is pressed without changes, including after typing the original value back', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    await type(field('職稱'), '資深業務專員')
    await type(field('職稱'), '業務專員')
    await click(byText('取消'))
    expect(dialog()).toBeNull()
    expect(location(mounted)).toBe('/admin/users')
    expect(tabLabels()).toEqual(['人員帳號'])
  })

  it('keeps the list filters and page after returning from a form', async () => {
    const mounted = await mountAdmin('/admin/users')
    await click(document.querySelector('[aria-label="下一頁"]')!)
    await click(row('楊淑芬').querySelector('button[aria-label="編輯「楊淑芬」"]')!)
    expect(location(mounted)).toBe('/admin/users/11')
    await click(byText('返回人員列表'))
    expect(rowNames()[0]).toBe('楊淑芬')

    await choose('部門', '業務部')
    await click(row('王小明').querySelector('button[aria-label="編輯「王小明」"]')!)
    await click(byText('取消'))
    expect(rowNames()).toEqual(['陳志豪', '王小明', '林冠宇'])
  })
})
