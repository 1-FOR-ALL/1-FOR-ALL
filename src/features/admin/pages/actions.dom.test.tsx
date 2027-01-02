// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedUsers } from '../data/seed'
import type { AdminUser } from '../data/types'
import {
  click,
  dialog,
  dialogButton,
  mainText,
  mountAdmin,
  row,
  rowNames,
  setStored,
  storedRecord,
  storedUsers,
  toastText,
} from '../test/mountAdmin'

const action = (name: string, label: string) => row(name).querySelector<HTMLButtonElement>(`button[aria-label="${label}「${name}」"]`)
const contentTab = (label: string) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === label)!
const stored = (): AdminUser[] => storedUsers()
const seedWith = (change: (user: AdminUser) => AdminUser) => {
  setStored(undefined)
  sessionStorage.clear()
  setStored(seedUsers().map(change))
}

afterEach(() => {
  vi.useRealTimers()
})

describe('Disable, enable and reset password', () => {
  // spectra-scenario: admin-user-accounts / Disable a person
  it('disables a person after confirmation and moves them to the disabled tab', async () => {
    await mountAdmin('/admin/users')
    await click(action('林冠宇', '停用')!)
    expect(dialog()?.textContent).toContain('停用帳號')
    expect(dialog()?.textContent).toContain('停用後，林冠宇 在後臺會列為「已停用」。這只變更後臺的示範狀態，帳號仍可登入。')
    await click(dialogButton('停用'))
    expect(dialog()).toBeNull()
    expect(toastText()).toContain('已停用「林冠宇」')
    expect(rowNames()).not.toContain('林冠宇')

    await click(contentTab('已停用'))
    expect(rowNames()).toEqual(['林冠宇已停用'])
    expect(action('林冠宇', '編輯')).not.toBeNull()
    expect(action('林冠宇', '啟用')).not.toBeNull()
    expect(action('林冠宇', '停用')).toBeNull()
    expect(action('林冠宇', '重設密碼')).toBeNull()
  })

  // spectra-scenario: admin-user-accounts / Cancel disabling
  it('keeps the person active when disabling is cancelled', async () => {
    await mountAdmin('/admin/users')
    await click(action('林冠宇', '停用')!)
    await click(dialogButton('取消'))
    expect(dialog()).toBeNull()
    expect(rowNames()).toContain('林冠宇')
    expect(stored().find((user) => user.name === '林冠宇')?.status).toBe('active')
  })

  it('keeps a disabled person disabled after a reload (Changes survive a reload)', async () => {
    const mounted = await mountAdmin('/admin/users')
    await click(action('王小明', '停用')!)
    await click(dialogButton('停用'))
    await mounted.reload()
    expect(rowNames()).not.toContain('王小明')
    await click(contentTab('已停用'))
    expect(rowNames()).toEqual(['王小明已停用'])
  })

  it('enables a disabled person', async () => {
    seedWith((user) => (user.name === '林冠宇' ? { ...user, status: 'disabled' } : user))
    await mountAdmin('/admin/users?status=disabled', { keepStorage: true })
    await click(action('林冠宇', '啟用')!)
    expect(toastText()).toContain('已啟用「林冠宇」')
    expect(mainText()).toContain('目前沒有已停用的人員')
    expect(stored().find((user) => user.name === '林冠宇')?.status).toBe('active')
  })

  it('blocks enabling a manager when the department already has an active manager', async () => {
    seedWith((user) =>
      user.name === '陳志豪' ? { ...user, status: 'disabled' } : user.name === '王小明' ? { ...user, role: 'manager' } : user,
    )
    await mountAdmin('/admin/users?status=disabled', { keepStorage: true })
    await click(action('陳志豪', '啟用')!)
    expect(toastText()).toContain('業務部已有主管王小明，請先調整後再啟用')
    expect(rowNames()).toEqual(['陳志豪已停用'])
    expect(stored().find((user) => user.name === '陳志豪')?.status).toBe('disabled')
  })

  // spectra-scenario: admin-user-accounts / Reset password
  it('marks password reset as not available yet, sends nothing and changes no data', async () => {
    await mountAdmin('/admin/users')
    const before = JSON.stringify(storedRecord())
    await click(action('王小明', '重設密碼')!)
    expect(dialog()?.textContent).toContain('重設密碼（尚未開放）')
    expect(dialog()?.textContent).toContain('後端完成後，才會寄送重設密碼信至 xiaoming.wang@company.com。目前不會寄出任何信件')
    expect([...dialog()!.querySelectorAll('button')].map((button) => button.textContent?.trim())).not.toContain('寄送')
    await click(dialogButton('知道了'))
    expect(dialog()).toBeNull()
    expect(toastText()).toBeNull()
    expect(JSON.stringify(storedRecord())).toBe(before)
  })

  it('does not offer 停用 on the current user’s own row', async () => {
    await mountAdmin('/admin/users')
    expect(row('張雅婷').textContent).toContain('張雅婷（你）')
    expect(action('張雅婷', '編輯')).not.toBeNull()
    expect(action('張雅婷', '重設密碼')).not.toBeNull()
    expect(action('張雅婷', '停用')).toBeNull()
  })

  it('hides the toast after 2 seconds and replaces it with a newer one', async () => {
    vi.useFakeTimers()
    await mountAdmin('/admin/users')
    await click(action('王小明', '停用')!)
    await click(dialogButton('停用'))
    await act(async () => vi.advanceTimersByTime(1500))
    await click(action('林冠宇', '停用')!)
    await click(dialogButton('停用'))
    expect(toastText()).toContain('已停用「林冠宇」')
    expect(document.querySelectorAll('[role="status"]')).toHaveLength(1)
    await act(async () => vi.advanceTimersByTime(1999))
    expect(toastText()).not.toBeNull()
    await act(async () => vi.advanceTimersByTime(1))
    expect(toastText()).toBeNull()
  })
})
