// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { TABS_KEY } from './tabs/openTabs'
import { byText, click, field, holdWrites, location, mountAdmin, pageText, tabLabels, toastText, type } from './test/mountAdmin'

/*
 * 換帳號（#138）：頁籤、草稿與儲存中的狀態依登入者分開；換成另一位登入者時重新讀取名單，
 * 前一位的草稿與晚完成的儲存都不會出現在新登入者的畫面上
 */

const ADMIN_ID = 1
const HR_MANAGER_ID = 2
const stored = () => JSON.parse(sessionStorage.getItem(TABS_KEY) ?? 'null') as { owner?: number; tabs: unknown[] } | null

describe('Switching the signed-in user', () => {
  // spectra-scenario: admin-user-accounts / Another user signs in in the same browser tab
  it.each([
    ['administrator → HR manager', ADMIN_ID, HR_MANAGER_ID],
    ['HR manager → administrator', HR_MANAGER_ID, ADMIN_ID],
  ])('%s: the next user does not get the previous tabs or drafts', async (_name, first, next) => {
    const mounted = await mountAdmin('/admin/users/9', { userId: first })
    await type(field('職稱'), '前一位的草稿')
    expect(stored()?.owner).toBe(first)
    await mounted.leave()

    const again = await mountAdmin('/admin/users', { userId: next, keepStorage: true })
    expect(tabLabels()).toEqual(['人員帳號'])
    expect(stored()).toEqual({ version: 1, tabs: [], owner: next })
    expect(JSON.stringify(sessionStorage.getItem(TABS_KEY))).not.toContain('前一位的草稿')

    await again.leave()
    await again.enter('/admin/users/9')
    expect(field('職稱').value).not.toBe('前一位的草稿')
  })

  // spectra-scenario: admin-user-accounts / The user changes while the console is shown
  it('a user change while the console is shown drops the previous draft and reloads the list', async () => {
    const mounted = await mountAdmin('/admin/users/9', { userId: ADMIN_ID })
    await type(field('職稱'), '前一位的草稿')
    await mounted.switchUser(HR_MANAGER_ID)
    expect(location(mounted)).toBe('/admin/users/9')
    expect(tabLabels()).toEqual(['人員帳號', '編輯：王小明'])
    expect(field('職稱').value).not.toBe('前一位的草稿')
    expect(pageText()).not.toContain('前一位的草稿')
    expect(stored()?.owner).toBe(HR_MANAGER_ID)
  })

  // spectra-scenario: admin-user-accounts / The user changes while the console is shown / a save of the previous user finishes later
  it('a save of the previous user that finishes after the change is not shown to the next user', async () => {
    const mounted = await mountAdmin('/admin/users/9', { userId: ADMIN_ID })
    await type(field('職稱'), '前一位的草稿')
    const release = holdWrites()
    await click(byText('儲存'))
    expect(field('職稱').disabled).toBe(true)

    // 新的登入者重新讀取名單（測試的寫入暫停也讓這次讀取排在前一位的儲存後面）
    await mounted.switchUser(HR_MANAGER_ID)
    await release()
    expect(toastText()).toBeNull()
    expect(field('職稱').disabled).toBe(false)
    expect(location(mounted)).toBe('/admin/users/9')
    expect(tabLabels()).toEqual(['人員帳號', '編輯：王小明'])
    expect(stored()?.owner).toBe(HR_MANAGER_ID)
  })
})
