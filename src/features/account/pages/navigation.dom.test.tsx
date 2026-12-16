// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import {
  byText,
  click,
  closeTabButton,
  dialog,
  field,
  go,
  mainText,
  memoryStorage,
  mountAccount,
  selectTab,
  tabLabels,
  type,
  type Mounted,
} from '../test/mountApp'

let app: Mounted
afterEach(() => app?.unmount())

const path = () => app.router.state.location.pathname

describe('Account area entry and routes', () => {
  it('the sidebar gear opens the account home through the module registration', async () => {
    app = await mountAccount('/files', 9)
    await click(document.querySelector('aside a[aria-label="帳號資訊"]')!)
    expect(path()).toBe('/account')
    expect(mainText()).toContain('個人資訊查看與編輯個人資料')
    expect(mainText()).not.toContain('建置中')
    expect(tabLabels()).toEqual(['帳號資訊'])
  })

  it.each([
    ['/account', '個人資訊查看與編輯個人資料'],
    ['/account/profile', '基本資料'],
    ['/account/profile/edit', '編輯資料'],
    ['/account/security', '登入紀錄'],
    ['/account/security/password', '變更密碼'],
  ])('%s shows its page', async (url, expected) => {
    app = await mountAccount(url, 9)
    expect(mainText()).toContain(expected)
  })

  it('Unknown sub-path shows the not-found page', async () => {
    app = await mountAccount('/account/unknown', 9)
    expect(mainText()).toContain('找不到頁面')
  })
})

describe('Account home content', () => {
  it('Home shows current user', async () => {
    app = await mountAccount('/account', 9)
    expect(mainText()).toContain('王小明')
    expect(mainText()).toContain('業務部｜業務專員')
    expect(byText('登出')).toBeTruthy()
    expect(tabLabels()).toEqual(['帳號資訊'])
  })

  it('Admin without department', async () => {
    app = await mountAccount('/account', 1)
    expect(mainText()).toContain('—｜系統管理員')
  })

  it('Card navigation', async () => {
    app = await mountAccount('/account', 9)
    await click(byText('密碼與隱私變更密碼、查看登入紀錄'))
    expect(path()).toBe('/account/security')
  })

  it('shows the saved avatar image instead of the initial', async () => {
    const storage = memoryStorage()
    storage.data.set('eip.account.v1', JSON.stringify({ 9: { avatar: 'data:image/jpeg;base64,AAA' } }))
    app = await mountAccount('/account', 9, { storage })
    expect(document.querySelector<HTMLImageElement>('main img[alt="王小明的頭像"]')?.src).toBe('data:image/jpeg;base64,AAA')
  })
})

describe('Logout signs the user out', () => {
  // spectra-scenario: account-navigation / Click logout
  it('Click logout', async () => {
    app = await mountAccount('/account', 9)
    await click(byText('登出'))
    expect(app.signOutCalls()).toBe(1)
    expect(dialog()).toBeNull()
    expect(path()).toBe('/login')
    expect(app.router.state.location.state).toBeNull()
  })
})

describe('Account top bar tabs', () => {
  it('Open both sections', async () => {
    app = await mountAccount('/account/profile', 9)
    await selectTab('帳號資訊')
    await click(byText('密碼與隱私變更密碼、查看登入紀錄'))
    expect(tabLabels()).toEqual(['帳號資訊', '個人資訊', '密碼與隱私'])
    expect(document.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('密碼與隱私')
    expect(closeTabButton('帳號資訊')).toBeNull()
  })

  it('Section tab remembers its page', async () => {
    app = await mountAccount('/account/profile/edit', 9)
    await selectTab('帳號資訊')
    await selectTab('個人資訊')
    expect(path()).toBe('/account/profile/edit')
  })

  it('Card reuses an open section tab', async () => {
    app = await mountAccount('/account/profile/edit', 9)
    await selectTab('帳號資訊')
    await click(byText('個人資訊查看與編輯個人資料'))
    expect(path()).toBe('/account/profile/edit')
    expect(tabLabels()).toEqual(['帳號資訊', '個人資訊'])
  })

  it('Reload keeps tabs', async () => {
    const session = memoryStorage()
    app = await mountAccount('/account/profile', 9, { session })
    await go(app.router, '/account/security')
    app.unmount()
    app = await mountAccount('/account', 9, { session })
    expect(tabLabels()).toEqual(['帳號資訊', '個人資訊', '密碼與隱私'])
  })
})

describe('Closing a section tab', () => {
  it('Close the selected tab', async () => {
    app = await mountAccount('/account/profile/edit', 9)
    await go(app.router, '/account/security')
    await click(closeTabButton('密碼與隱私'))
    expect(path()).toBe('/account/profile/edit')
    expect(tabLabels()).toEqual(['帳號資訊', '個人資訊'])
    expect(document.querySelector('[data-tab="security"]')).toBeNull()
  })

  it('closing another tab keeps the current page', async () => {
    app = await mountAccount('/account/profile', 9)
    await go(app.router, '/account/security')
    await click(closeTabButton('個人資訊'))
    expect(path()).toBe('/account/security')
    expect(tabLabels()).toEqual(['帳號資訊', '密碼與隱私'])
  })

  it('Close discards unsaved input', async () => {
    app = await mountAccount('/account/profile/edit', 9)
    await type(field('Email *'), 'typed@company.com')
    await click(closeTabButton('個人資訊'))
    expect(path()).toBe('/account')
    await click(byText('個人資訊查看與編輯個人資料'))
    expect(mainText()).toContain('xiaoming.wang@company.com')
    await click(byText('編輯資料'))
    expect(field('Email *').value).toBe('xiaoming.wang@company.com')
  })
})

describe('Unsaved input survives tab switching', () => {
  it('Switch away and back while editing', async () => {
    app = await mountAccount('/account/profile/edit', 9)
    await go(app.router, '/account/security')
    await selectTab('個人資訊')
    await type(field('Email *'), 'new@company.com')
    await selectTab('密碼與隱私')
    expect(mainText()).toContain('登入紀錄')
    await selectTab('個人資訊')
    expect(field('Email *').value).toBe('new@company.com')
  })
})

describe('Account data follows the current user', () => {
  it('Switch current user', async () => {
    app = await mountAccount('/account/profile', 1)
    expect(mainText()).toContain('張雅婷')
    await app.setUser(9)
    expect(mainText()).toContain('王小明')
    expect(mainText()).toContain('EMP-000009')
    expect(mainText()).toContain('xiaoming.wang@company.com')
  })

  // spectra-scenario: account-navigation / Next user starts with fresh tabs
  it('the next user in the same browser tab does not inherit the previous user’s tabs', async () => {
    const session = memoryStorage()
    app = await mountAccount('/account/profile/edit', 9, { session })
    await go(app.router, '/account/security/password')
    app.unmount()

    app = await mountAccount('/account', 1, { session })
    expect(tabLabels()).toEqual(['帳號資訊'])
    await click(byText('個人資訊查看與編輯個人資料'))
    expect(path()).toBe('/account/profile')
    await selectTab('帳號資訊')
    await click(byText('密碼與隱私變更密碼、查看登入紀錄'))
    expect(path()).toBe('/account/security')
  })

  it('switching user drops the previous user’s tabs', async () => {
    app = await mountAccount('/account/profile/edit', 9)
    await go(app.router, '/account')
    await app.setUser(10)
    expect(tabLabels()).toEqual(['帳號資訊'])
    await click(byText('個人資訊查看與編輯個人資料'))
    expect(path()).toBe('/account/profile')
  })

  it('switching user discards unsaved input', async () => {
    app = await mountAccount('/account/profile/edit', 9)
    await type(field('Email *'), 'typed@company.com')
    await app.setUser(10)
    await click(byText('編輯資料'))
    expect(field('Email *').value).toBe('kuanyu.lin@company.com')
  })

  // spectra-scenario: account-navigation / Switch user on a section sub-page
  it.each([
    ['/account/profile/edit', '/account/profile', '個人資訊查看與編輯個人資料'],
    ['/account/security/password', '/account/security', '密碼與隱私變更密碼、查看登入紀錄'],
  ])('switching user on %s goes to the section root and the card no longer points to the sub-page', async (url, root, card) => {
    app = await mountAccount(url, 9)
    await app.setUser(10)
    expect(path()).toBe(root)
    await selectTab('帳號資訊')
    await click(byText(card))
    expect(path()).toBe(root)
  })
})
