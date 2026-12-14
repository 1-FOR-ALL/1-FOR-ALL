// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLoginService, type LoginService } from '../data/loginService'
import {
  banners,
  memoryStorage,
  byText,
  click,
  dialog,
  field,
  fieldError,
  mountLogin,
  pageText,
  path,
  ruleStates,
  type,
  unmountLogin,
  authUserId,
} from '../test/mountLogin'

// 固定系統時間，測試結果不隨當天日期改變（個別測試可再改時間）
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 16, 10, 0))
})

afterEach(() => {
  unmountLogin()
  vi.useRealTimers()
})

async function toForcedChange(service?: LoginService, state?: unknown) {
  const app = await mountLogin('/login', { service, state })
  await type(field('帳號'), 'user016')
  await type(field('密碼'), 'Passw0rd!')
  await click(byText('登入'))
  return app
}

async function fill(next: string, confirm = next) {
  await type(field('新密碼 *'), next)
  await type(field('確認新密碼 *'), confirm)
}

describe('Forced password change', () => {
  // spectra-scenario: login-password-expiry / Expired account signs in
  it('Expired account signs in', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 8, 10, 0))
    const app = await toForcedChange()
    expect(path(app)).toBe('/login/change-password')
    expect(pageText()).toContain('請變更密碼')
    expect(pageText()).toContain('帳號：user016')
    expect(authUserId()).toBeNull()
    expect(banners()).toEqual(['密碼已過期密碼每 3 個月須變更，請設定新密碼後再繼續使用。'])
  })

  // spectra-scenario: login-password-expiry / Change and enter
  it('Change and enter', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 8, 14, 0))
    const app = await toForcedChange()
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    expect(dialog()?.textContent).toContain('密碼已更新')
    expect(dialog()?.textContent).toContain('新密碼已生效，下次須變更日期為 2027 / 03 / 08。')
    // 對話框後面的規則面板仍以送出前的紀錄判斷
    expect(Object.values(ruleStates())).toEqual(Array(6).fill('met'))
    expect(authUserId()).toBeNull()
    await click(byText('進入系統', dialog()!))
    expect(path(app)).toBe('/')
    expect(authUserId()).toBe(16)

    expect(app.service.signIn('user016', 'Abcdef1!', new Date()).status).toBe('ok')
  })

  it('entering the system returns to the page the visitor originally asked for', async () => {
    const app = await toForcedChange(undefined, { from: '/files?folder=3#top' })
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    await click(byText('進入系統', dialog()!))
    const { pathname, search, hash } = app.router.state.location
    expect(pathname + search + hash).toBe('/files?folder=3#top')
    expect(authUserId()).toBe(16)
  })

  // spectra-scenario: login-password-expiry / Failed save can be retried with the same password
  // spectra-scenario: login-signin / Error clears after a successful retry
  it('Failed save can be retried with the same password', async () => {
    const storage = memoryStorage()
    const app = await toForcedChange(createLoginService({ storage }))
    storage.failWrites = true
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    expect(banners()).toContain('無法儲存，瀏覽器儲存空間不足')
    expect(app.service.passwordHistory(16)).toEqual(['Passw0rd!'])
    storage.failWrites = false
    await click(byText('變更密碼並登入'))
    expect(dialog()?.textContent).toContain('密碼已更新')
    expect(banners().some((text) => text.startsWith('無法儲存'))).toBe(false)
    await click(byText('進入系統', dialog()!))
    expect(authUserId()).toBe(16)
  })

  // spectra-scenario: login-password-expiry / Sign out leaves other users signed in
  it('Sign out leaves other users signed in', async () => {
    let n = 0
    const service = createLoginService({ storage: memoryStorage(), createToken: () => `t${++n}` })
    service.signIn('user016', 'Passw0rd!', new Date())
    const app = await mountLogin('/login/change-password', { service, state: { ticket: 't1' }, signedInAs: 9 })
    expect(pageText()).toContain('帳號：user016')
    await click(byText('登出'))
    expect(authUserId()).toBe(9)
    expect(service.ticketUserId('t1', new Date())).toBeNull()
    // 前往 /login；已登入的 user 9 會被登入頁直接送往首頁
    expect(path(app)).toBe('/')
  })

  // spectra-scenario: login-password-expiry / No ticket / ticket validity
  it('a ticket older than 30 minutes goes back to the login page', async () => {
    const app = await toForcedChange()
    const state = app.router.state.location.state
    vi.setSystemTime(new Date(2026, 11, 16, 10, 29))
    expect(path(await mountLogin('/login/change-password', { service: app.service, state }))).toBe('/login/change-password')
    vi.setSystemTime(new Date(2026, 11, 16, 10, 30))
    expect(path(await mountLogin('/login/change-password', { service: app.service, state }))).toBe('/login')
  })

  // spectra-scenario: login-password-expiry / No ticket / ticket validity
  it('reloading after the change restores the 密碼已更新 dialog', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 8, 10, 0))
    const app = await toForcedChange()
    const state = app.router.state.location.state
    vi.setSystemTime(new Date(2026, 11, 8, 10, 5))
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    expect(dialog()?.textContent).toContain('密碼已更新')

    // 重新整理：網址的 state 與臨時通行紀錄都還在，記憶體中的畫面狀態消失
    vi.setSystemTime(new Date(2026, 11, 8, 10, 6))
    const reloaded = await mountLogin('/login/change-password', { service: app.service, state })
    expect(dialog()?.textContent).toContain('新密碼已生效，下次須變更日期為 2027 / 03 / 08。')
    await click(byText('進入系統', dialog()!))
    expect(path(reloaded)).toBe('/')
  })

  it('sign out goes back to the login page', async () => {
    const app = await toForcedChange()
    await click(byText('登出'))
    expect(path(app)).toBe('/login')
  })

  // spectra-scenario: login-password-expiry / No ticket
  it('No ticket', async () => {
    const app = await mountLogin('/login/change-password')
    expect(path(app)).toBe('/login')
    const stale = await mountLogin('/login/change-password', { state: { ticket: 'nope' } })
    expect(path(stale)).toBe('/login')
  })
})

describe('Password rules', () => {
  it('Live rule states', async () => {
    await toForcedChange()
    expect(Object.values(ruleStates())).toEqual(Array(6).fill('neutral'))
    await type(field('新密碼 *'), 'abc1234')
    expect(ruleStates()).toEqual({ length: 'unmet', upper: 'unmet', lower: 'met', digit: 'met', symbol: 'unmet', history: 'met' })
  })

  it('Submitting a password that breaks rules', async () => {
    const app = await toForcedChange()
    await fill('abcdef1')
    await click(byText('變更密碼並登入'))
    expect(fieldError('新密碼 *')).toBe('新密碼未符合密碼規則，請參考下方說明')
    expect(banners()).toContain('新密碼不符合規則尚未符合：至少 8 個字元、包含大寫英文字母、包含特殊符號')
    expect(app.service.passwordHistory(16)).toEqual(['Passw0rd!'])
    // 編輯確認欄不清除提示列，編輯新密碼才清除
    await type(field('確認新密碼 *'), 'x')
    expect(banners().some((text) => text.startsWith('新密碼不符合規則'))).toBe(true)
    await type(field('新密碼 *'), 'abcdef12')
    expect(banners().some((text) => text.startsWith('新密碼不符合規則'))).toBe(false)
  })

  it('empty fields, mismatch, and the history rule', async () => {
    await toForcedChange()
    await click(byText('變更密碼並登入'))
    expect(fieldError('新密碼 *')).toBe('請輸入新密碼')
    expect(fieldError('確認新密碼 *')).toBe('請再次輸入新密碼')
    await fill('Abcdef1!', 'Abcdef1?')
    await click(byText('變更密碼並登入'))
    expect(fieldError('確認新密碼 *')).toBe('兩次輸入的新密碼不一致')
    await fill('Passw0rd!')
    expect(ruleStates().history).toBe('unmet')
    await click(byText('變更密碼並登入'))
    expect(banners()).toContain('新密碼不符合規則尚未符合：不可與前 3 次密碼相同')
    expect(dialog()).toBeNull()
  })
})

describe('error handling on the forced change page', () => {
  it('storage failure when entering the system shows a banner and stays', async () => {
    const storage = memoryStorage()
    const app = await toForcedChange(createLoginService({ storage }))
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    storage.failWrites = true
    await click(byText('進入系統', dialog()!))
    expect(dialog()?.textContent).toContain('無法儲存，瀏覽器儲存空間不足')
    expect(path(app)).toBe('/login/change-password')
  })

  it('storage failure when saving the new password shows a banner', async () => {
    const storage = memoryStorage()
    const app = await toForcedChange(createLoginService({ storage }))
    storage.failWrites = true
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    expect(banners()).toContain('無法儲存，瀏覽器儲存空間不足')
    expect(dialog()).toBeNull()
    expect(path(app)).toBe('/login/change-password')
  })

  it('storage failure when signing out shows a banner and stays', async () => {
    const storage = memoryStorage()
    const app = await toForcedChange(createLoginService({ storage }))
    storage.failWrites = true
    await click(byText('登出'))
    expect(banners()).toContain('無法儲存，瀏覽器儲存空間不足')
    expect(path(app)).toBe('/login/change-password')
  })

  it('a ticket that expired before submitting goes back to the login page', async () => {
    const app = await toForcedChange()
    app.service.discardTicket((app.router.state.location.state as { ticket: string }).ticket)
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    expect(path(app)).toBe('/login')
  })

  it('a history rejection from the service shows the rules banner', async () => {
    const base = createLoginService({ storage: memoryStorage() })
    const service: LoginService = { ...base, changeExpiredPassword: () => ({ ok: false, reason: 'history' }) }
    await toForcedChange(service)
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    expect(fieldError('新密碼 *')).toBe('新密碼未符合密碼規則，請參考下方說明')
    expect(banners()).toContain('新密碼不符合規則尚未符合：不可與前 3 次密碼相同')
    expect(dialog()).toBeNull()
  })
})

describe('storage messages on the forced change page', () => {
  // spectra-scenario: login-signin / Error clears after a successful retry
  it('Error clears after a successful retry', async () => {
    const storage = memoryStorage()
    await toForcedChange(createLoginService({ storage }))
    // 「登出」寫入失敗留下的提示，不應出現在之後成功的「密碼已更新」對話框
    storage.failWrites = true
    await click(byText('登出'))
    expect(banners()).toContain('無法儲存，瀏覽器儲存空間不足')
    storage.failWrites = false
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    expect(dialog()?.textContent).toContain('密碼已更新')
    expect(banners().some((text) => text.startsWith('無法儲存'))).toBe(false)
  })

  it('a failure of 進入系統 itself is shown in the dialog with the blocked message', async () => {
    const storage = memoryStorage()
    await toForcedChange(createLoginService({ storage }))
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    storage.failWrites = 'blocked'
    await click(byText('進入系統', dialog()!))
    expect(dialog()?.textContent).toContain('無法儲存，瀏覽器已封鎖本機儲存')
    expect(authUserId()).toBeNull()
  })
})

describe('ticket expires while the page is open', () => {
  // spectra-scenario: login-password-expiry / Ticket expires while the page is open
  // spectra-scenario: login-password-expiry / Ticket expires while the page is open / expiry during the page
  it('pressing 進入系統 after expiry explains that the new password is in effect', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 8, 10, 0))
    const app = await toForcedChange(undefined, { from: '/approvals' })
    vi.setSystemTime(new Date(2026, 11, 8, 10, 5))
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    vi.setSystemTime(new Date(2026, 11, 8, 10, 31))
    await click(byText('進入系統', dialog()!))
    expect(path(app)).toBe('/login')
    expect(authUserId()).toBeNull()
    expect(banners()).toEqual(['密碼已更新請以新密碼重新登入。'])
    // 原本要去的頁面一路保留
    expect(app.router.state.location.state).toMatchObject({ from: '/approvals' })
    expect(app.service.signIn('user016', 'Abcdef1!', new Date()).status).toBe('ok')
  })

  // spectra-scenario: login-password-expiry / Ticket expires while the page is open / expiry during the page
  it('submitting after expiry explains the timeout and keeps the old password', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 8, 10, 0))
    const app = await toForcedChange(undefined, { from: '/approvals' })
    await fill('Abcdef1!')
    vi.setSystemTime(new Date(2026, 11, 8, 10, 31))
    await click(byText('變更密碼並登入'))
    expect(path(app)).toBe('/login')
    expect(authUserId()).toBeNull()
    expect(banners()).toEqual(['操作逾時請重新登入後再變更密碼。'])
    expect(app.router.state.location.state).toMatchObject({ from: '/approvals' })
    // 提示列在出現其他提示時被取代
    await type(field('帳號'), 'user009')
    await type(field('密碼'), 'x')
    await click(byText('登入'))
    expect(banners()).toHaveLength(1)
    expect(banners()[0]).toContain('帳號或密碼錯誤')
    expect(app.service.signIn('user016', 'Passw0rd!', new Date()).status).toBe('expired')
  })
})

describe('completion dialog focus', () => {
  // spectra-scenario: login-password-reset / Forced change completion dialog takes focus
  it('the 密碼已更新 dialog takes focus and the form behind it is inert', async () => {
    await toForcedChange()
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    expect(document.activeElement).toBe(byText('進入系統', dialog()!))
    expect(byText('變更密碼並登入').closest('[inert]')).not.toBeNull()
  })
})
