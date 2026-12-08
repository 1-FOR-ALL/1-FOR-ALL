// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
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
} from '../test/mountLogin'

afterEach(() => {
  unmountLogin()
  vi.useRealTimers()
})

async function toForcedChange(service?: LoginService) {
  const app = await mountLogin('/login', { service })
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
  it('Expired account signs in', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 8, 10, 0))
    const app = await toForcedChange()
    expect(path(app)).toBe('/login/change-password')
    expect(app.service.signedInUserId()).toBeNull()
    expect(pageText()).toContain('請變更密碼')
    expect(pageText()).toContain('帳號：user016')
    expect(banners()).toEqual(['密碼已過期密碼每 3 個月須變更，請設定新密碼後再繼續使用。'])
  })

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
    await click(byText('進入系統', dialog()!))
    expect(path(app)).toBe('/')
    expect(app.service.signedInUserId()).toBe(16)

    app.service.signOut()
    expect(app.service.signIn('user016', 'Abcdef1!', new Date()).status).toBe('ok')
  })

  it('reloading after the change restores the 密碼已更新 dialog', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 8, 14, 0))
    const app = await toForcedChange()
    const state = app.router.state.location.state
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    expect(dialog()?.textContent).toContain('密碼已更新')

    // 重新整理：網址的 state 與臨時通行紀錄都還在，記憶體中的畫面狀態消失
    const reloaded = await mountLogin('/login/change-password', { service: app.service, state })
    expect(dialog()?.textContent).toContain('新密碼已生效，下次須變更日期為 2027 / 03 / 08。')
    await click(byText('進入系統', dialog()!))
    expect(path(reloaded)).toBe('/')
    expect(reloaded.service.signedInUserId()).toBe(16)
  })

  it('sign out goes back to the login page', async () => {
    const app = await toForcedChange()
    await click(byText('登出'))
    expect(path(app)).toBe('/login')
    expect(app.service.signedInUserId()).toBeNull()
  })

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
    const app = await toForcedChange(createLoginService({ storage, session: memoryStorage() }))
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    storage.failWrites = true
    await click(byText('進入系統', dialog()!))
    expect(dialog()?.textContent).toContain('無法儲存，瀏覽器儲存空間不足')
    expect(path(app)).toBe('/login/change-password')
  })

  it('storage failure when saving the new password shows a banner', async () => {
    const storage = memoryStorage()
    const app = await toForcedChange(createLoginService({ storage, session: memoryStorage() }))
    storage.failWrites = true
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    expect(banners()).toContain('無法儲存，瀏覽器儲存空間不足')
    expect(dialog()).toBeNull()
    expect(path(app)).toBe('/login/change-password')
  })

  it('storage failure when signing out shows a banner and stays', async () => {
    const session = memoryStorage()
    const app = await toForcedChange(createLoginService({ storage: memoryStorage(), session }))
    session.failWrites = true
    await click(byText('登出'))
    expect(banners()).toContain('無法儲存，瀏覽器儲存空間不足')
    expect(path(app)).toBe('/login/change-password')
  })

  it('a ticket that expired before submitting goes back to the login page', async () => {
    const app = await toForcedChange()
    app.service.signOut()
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    expect(path(app)).toBe('/login')
  })

  it('a history rejection from the service shows the rules banner', async () => {
    const base = createLoginService({ storage: memoryStorage(), session: memoryStorage() })
    const service: LoginService = { ...base, changeExpiredPassword: () => ({ ok: false, reason: 'history' }) }
    await toForcedChange(service)
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    expect(fieldError('新密碼 *')).toBe('新密碼未符合密碼規則，請參考下方說明')
    expect(banners()).toContain('新密碼不符合規則尚未符合：不可與前 3 次密碼相同')
    expect(dialog()).toBeNull()
  })
})
