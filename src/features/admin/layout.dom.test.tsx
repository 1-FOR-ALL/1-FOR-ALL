// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { seedUsers } from './data/seed'
import { TABS_KEY } from './tabs/openTabs'
import {
  activeTabs,
  byText,
  click,
  closeButton,
  dialog,
  dialogButton,
  go,
  location,
  mainText,
  mountAdmin,
  setStored,
  storedRecord,
  storedUsers,
  tabLabels,
  topTab,
} from './test/mountAdmin'

describe('Admin console routes', () => {
  it('redirects /admin to the person list', async () => {
    const mounted = await mountAdmin('/admin')
    expect(location(mounted)).toBe('/admin/users')
    expect(mainText()).toContain('人員帳號')
  })

  it('sends unknown sub-paths back to the person list', async () => {
    const mounted = await mountAdmin('/admin/nowhere')
    expect(location(mounted)).toBe('/admin/users')
  })
})

describe('Closable top bar tabs with drafts', () => {
  it('opens tabs for add and edit in opening order, with only the current one active', async () => {
    const mounted = await mountAdmin('/admin/users')
    expect(tabLabels()).toEqual(['人員帳號'])
    expect(activeTabs()).toEqual(['人員帳號'])
    expect(closeButton('人員帳號')).toBeNull()

    await click(byText('新增人員'))
    await click(byText('返回人員列表'))
    await click(byText('編輯「王小明」'))
    await click(topTab('人員帳號'))
    await click(byText('編輯「林冠宇」'))
    expect(location(mounted)).toBe('/admin/users/10')
    expect(tabLabels()).toEqual(['人員帳號', '新增人員', '編輯：王小明', '編輯：林冠宇'])
    expect(activeTabs()).toEqual(['編輯：林冠宇'])
    for (const label of ['新增人員', '編輯：王小明', '編輯：林冠宇']) expect(closeButton(label)).not.toBeNull()
  })

  it('follows the tab opening rules', async () => {
    const mounted = await mountAdmin('/admin/users')
    await click(byText('新增人員'))
    expect(activeTabs()).toEqual(['新增人員'])
    await click(topTab('人員帳號'))
    expect(location(mounted)).toBe('/admin/users')
    await click(byText('新增人員'))
    expect(tabLabels()).toEqual(['人員帳號', '新增人員'])
    expect(activeTabs()).toEqual(['新增人員'])

    await go(mounted, '/admin/users/9')
    expect(tabLabels()).toEqual(['人員帳號', '新增人員', '編輯：王小明'])
    expect(activeTabs()).toEqual(['編輯：王小明'])
    await go(mounted, '/admin/users/999')
    expect(tabLabels()).toEqual(['人員帳號', '新增人員', '編輯：王小明'])
    expect(activeTabs()).toEqual([])
    expect(mainText()).toContain('找不到這位人員')
  })

  it('opens the tab when the edit URL is opened directly and keeps tabs after a reload', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    expect(tabLabels()).toEqual(['人員帳號', '編輯：王小明'])
    expect(activeTabs()).toEqual(['編輯：王小明'])
    await mounted.reload()
    expect(tabLabels()).toEqual(['人員帳號', '編輯：王小明'])
  })

  it('asks before closing a tab with unsaved changes', async () => {
    sessionStorage.clear()
    setStored(undefined)
    const draft = {
      name: '王小明',
      email: 'xiaoming.wang@company.com',
      role: 'employee',
      department: 'sales',
      jobTitle: '資深業務專員',
      phone: '',
    }
    sessionStorage.setItem(TABS_KEY, JSON.stringify({ version: 1, owner: 1, tabs: [{ id: 'edit:9', draft, dirty: true }] }))
    const mounted = await mountAdmin('/admin/users/9', { keepStorage: true })

    await click(closeButton('編輯：王小明')!)
    expect(dialog()?.textContent).toContain('放棄變更？')
    await click(dialogButton('繼續編輯'))
    expect(dialog()).toBeNull()
    expect(tabLabels()).toEqual(['人員帳號', '編輯：王小明'])
    expect(JSON.parse(sessionStorage.getItem(TABS_KEY)!).tabs[0].draft.jobTitle).toBe('資深業務專員')

    await click(closeButton('編輯：王小明')!)
    await click(dialogButton('放棄'))
    expect(tabLabels()).toEqual(['人員帳號'])
    expect(location(mounted)).toBe('/admin/users')
    expect(storedUsers()).toEqual(seedUsers())
  })

  it('closes an inactive tab without changes and stays on the current page', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    await go(mounted, '/admin/users/10')
    await click(closeButton('編輯：王小明')!)
    expect(dialog()).toBeNull()
    expect(tabLabels()).toEqual(['人員帳號', '編輯：林冠宇'])
    expect(activeTabs()).toEqual(['編輯：林冠宇'])
    expect(location(mounted)).toBe('/admin/users/10')
  })

  it('goes back to the last list URL when the active tab closes or 人員帳號 is pressed', async () => {
    const mounted = await mountAdmin('/admin/users?status=disabled')
    await go(mounted, '/admin/users/9')
    await click(topTab('人員帳號'))
    expect(location(mounted)).toBe('/admin/users?status=disabled')
    await go(mounted, '/admin/users/9')
    await click(closeButton('編輯：王小明')!)
    expect(location(mounted)).toBe('/admin/users?status=disabled')
  })
})

describe('Person data seed and persistence: storage blocked from the start', () => {
  it('says that changes are not saved, and keeps them in this tab only', async () => {
    await mountAdmin('/admin/users', { blocked: true })
    expect(document.querySelector('[role="note"]')?.textContent).toBe(
      '瀏覽器封鎖了本機儲存：這裡的修改沒有存起來，只保留到關閉或重新整理這個分頁。',
    )
    const disable = document.querySelector<HTMLButtonElement>('button[aria-label="停用「林冠宇」"]')!
    await click(disable)
    await click(dialogButton('停用'))
    expect(mainText()).toContain('已停用「林冠宇」')
    expect(mainText()).toContain('共 15 人')
    expect(storedRecord()).toBeUndefined()
  })

  it('keeps the in-memory changes after leaving the console and coming back in the same page', async () => {
    const mounted = await mountAdmin('/admin/users', { blocked: true })
    await click(document.querySelector<HTMLButtonElement>('button[aria-label="停用「林冠宇」"]')!)
    await click(dialogButton('停用'))
    await mounted.leave()
    await mounted.enter('/admin/users')
    expect(mainText()).toContain('共 15 人')
    expect(mainText()).not.toContain('林冠宇')
  })

  it('does not show the note when storage works', async () => {
    await mountAdmin('/admin/users')
    expect(document.querySelector('[role="note"]')).toBeNull()
  })
})
