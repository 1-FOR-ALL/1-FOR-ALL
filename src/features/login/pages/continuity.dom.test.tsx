// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLoginService, LOGIN_STORAGE_KEY, type LoginService } from '../data/loginService'
import { banners, byText, click, dialog, field, memoryStorage, mountLogin, pageText, path, type, unmountLogin } from '../test/mountLogin'

/*
 * 停在頁面上或重新整理時，畫面跟著登入資料更新，原本要去的頁面一路保留：
 * 其他分頁改了重設連結、連結在頁面開著時到期、臨時通行過期後重新整理、走完忘記密碼流程、鎖定期間重新整理。
 */

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 16, 10, 0))
})

afterEach(() => {
  unmountLogin()
  vi.useRealTimers()
})

/** 共用同一份儲存空間的兩個 LoginService，模擬同一個瀏覽器的兩個分頁 */
function twoTabs() {
  const storage = memoryStorage()
  let n = 0
  const createToken = () => `t${++n}`
  return { storage, here: createLoginService({ storage, createToken }), other: createLoginService({ storage, createToken }) }
}

/** 其他分頁寫入登入資料後，瀏覽器在這個分頁送出的 storage 事件 */
async function otherTabChanged() {
  await act(async () => {
    window.dispatchEvent(new StorageEvent('storage', { key: LOGIN_STORAGE_KEY }))
  })
}

async function requestFor(email: string, options: { service?: LoginService; state?: unknown } = {}) {
  const app = await mountLogin('/forgot-password', options)
  await type(field('公司 Email *'), email)
  await click(byText('建立示範重設連結'))
  return app
}

async function fillNewPassword(value: string) {
  await type(field('新密碼 *'), value)
  await type(field('確認新密碼 *'), value)
}

const openMailButton = () => byText('開啟重設信件（demo）') as HTMLButtonElement

describe('Reset link pages follow other tabs and expiry', () => {
  // spectra-scenario: login-password-reset / Another tab resends while the sent page is open
  it('另一個分頁重新寄送後，舊分頁的「已寄出」改為連結已失效', async () => {
    const { here, other } = twoTabs()
    await requestFor('xiaoming.wang@company.com', { service: here })
    expect(openMailButton().disabled).toBe(false)

    other.requestReset('xiaoming.wang@company.com', new Date())
    await otherTabChanged()
    expect(banners()).toEqual(['連結已失效請重新產生示範連結。'])
    expect(openMailButton().disabled).toBe(true)
  })

  // spectra-scenario: login-password-reset / Mail preview expires while open
  it('停在信件預覽直到連結到期，改顯示連結已失效、不能再按「重設密碼」', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(2026, 11, 16, 10, 0))
    await requestFor('xiaoming.wang@company.com')
    await click(openMailButton())
    expect(byText('重設密碼')).toBeTruthy()

    await act(async () => vi.advanceTimersByTime(29 * 60_000))
    expect(byText('重設密碼')).toBeTruthy()
    await act(async () => vi.advanceTimersByTime(61_000))
    expect(pageText()).toContain('連結已失效')
    expect(() => byText('重設密碼')).toThrow()
  })

  it('另一個分頁用這個連結重設密碼後，信件預覽改顯示連結已失效', async () => {
    const { here, other } = twoTabs()
    await requestFor('xiaoming.wang@company.com', { service: here })
    await click(openMailButton())

    expect(other.resetPassword('t1', 'Abcdef1!', new Date())).toEqual({ ok: true })
    await otherTabChanged()
    expect(pageText()).toContain('連結已失效')
    expect(() => byText('重設密碼')).toThrow()
  })

  // spectra-scenario: login-password-reset / Another tab replaces the link while setting a new password
  it('填寫「設定新密碼」時另一個分頁重新寄送，不用按「確認重設」就改為連結已失效', async () => {
    const { here, other } = twoTabs()
    here.requestReset('xiaoming.wang@company.com', new Date())
    await mountLogin('/reset-password?token=t1', { service: here })
    await type(field('新密碼 *'), 'Abcdef1!')

    other.requestReset('xiaoming.wang@company.com', new Date())
    await otherTabChanged()
    expect(pageText()).toContain('連結已失效')
    expect(() => byText('確認重設')).toThrow()
  })

  it('本頁重設成功後，另一個分頁重新寄送，「密碼已重設」對話框仍保留', async () => {
    const { here, other } = twoTabs()
    here.requestReset('xiaoming.wang@company.com', new Date())
    await mountLogin('/reset-password?token=t1', { service: here })
    await fillNewPassword('Abcdef1!')
    await click(byText('確認重設'))
    expect(dialog()?.textContent).toContain('密碼已重設')

    other.requestReset('xiaoming.wang@company.com', new Date())
    await otherTabChanged()
    expect(dialog()?.textContent).toContain('密碼已重設')
    expect(pageText()).not.toContain('連結已失效')
  })

  it('另一個分頁用這個連結重設成功後，「設定新密碼」改顯示密碼已重設', async () => {
    const { here, other } = twoTabs()
    here.requestReset('xiaoming.wang@company.com', new Date())
    await mountLogin('/reset-password?token=t1', { service: here })

    expect(other.resetPassword('t1', 'Abcdef1!', new Date())).toEqual({ ok: true })
    await otherTabChanged()
    expect(dialog()?.textContent).toContain('密碼已重設')
  })
})

describe('Forced change: reload after the ticket expires', () => {
  async function toForcedChange(state?: unknown) {
    const app = await mountLogin('/login', { state })
    await type(field('帳號'), 'user016')
    await type(field('密碼'), 'Passw0rd!')
    await click(byText('登入'))
    expect(path(app)).toBe('/login/change-password')
    return app
  }

  // spectra-scenario: login-password-expiry / Reload after the ticket expires
  it('改完密碼、臨時通行到期後重新整理：登入頁提示密碼已更新，用新密碼登入回到原本的頁面', async () => {
    const app = await toForcedChange({ from: '/approvals' })
    vi.setSystemTime(new Date(2026, 11, 16, 10, 5))
    await fillNewPassword('Abcdef1!')
    await click(byText('變更密碼並登入'))
    expect(dialog()?.textContent).toContain('密碼已更新')

    vi.setSystemTime(new Date(2026, 11, 16, 10, 31))
    const reloaded = await mountLogin('/login/change-password', { service: app.service, state: app.router.state.location.state })
    expect(path(reloaded)).toBe('/login')
    expect(banners()).toEqual(['密碼已更新請以新密碼重新登入。'])

    await type(field('帳號'), 'user016')
    await type(field('密碼'), 'Abcdef1!')
    await click(byText('登入'))
    expect(path(reloaded)).toBe('/approvals')
  })

  it('還沒改密碼、臨時通行到期後重新整理：提示操作逾時並保留原本的頁面', async () => {
    const app = await toForcedChange({ from: '/approvals' })
    vi.setSystemTime(new Date(2026, 11, 16, 10, 31))
    const reloaded = await mountLogin('/login/change-password', { service: app.service, state: app.router.state.location.state })
    expect(path(reloaded)).toBe('/login')
    expect(banners()).toEqual(['操作逾時請重新登入後再變更密碼。'])
    expect(reloaded.router.state.location.state).toMatchObject({ from: '/approvals' })
  })
})

describe('Forgot password keeps the original page', () => {
  // spectra-scenario: login-password-reset / Reset keeps the original page
  it('從需登入頁面導到登入頁，走完忘記密碼再用新密碼登入，回到原本的頁面', async () => {
    const app = await mountLogin('/login', { state: { from: '/approvals' } })
    await click(byText('忘記密碼？'))
    await type(field('公司 Email *'), 'xiaoming.wang@company.com')
    await click(byText('建立示範重設連結'))

    // 已寄出頁重新整理仍保留
    const reloaded = await mountLogin('/forgot-password/sent', { service: app.service, state: app.router.state.location.state })
    await click(openMailButton())
    await click(byText('重設密碼'))
    await fillNewPassword('Abcdef1!')
    await click(byText('確認重設'))
    await click(byText('返回登入', dialog()!))
    expect(path(reloaded)).toBe('/login')

    await type(field('帳號'), 'user009')
    await type(field('密碼'), 'Abcdef1!')
    await click(byText('登入'))
    expect(path(reloaded)).toBe('/approvals')
  })

  it('忘記密碼頁、已寄出頁的「返回登入」與連結失效頁的「重新申請」都保留原本的頁面', async () => {
    const app = await mountLogin('/login', { state: { from: '/approvals' } })
    await click(byText('忘記密碼？'))
    await click(byText('返回登入'))
    expect(app.router.state.location.state).toEqual({ from: '/approvals' })

    await click(byText('忘記密碼？'))
    await type(field('公司 Email *'), 'xiaoming.wang@company.com')
    await click(byText('建立示範重設連結'))
    await click(byText('返回登入'))
    expect(app.router.state.location.state).toEqual({ from: '/approvals' })

    const expired = await mountLogin('/forgot-password/mail?token=nope', { state: { from: '/approvals' } })
    await click(byText('重新申請'))
    expect(path(expired)).toBe('/forgot-password')
    expect(expired.router.state.location.state).toEqual({ from: '/approvals' })
  })
})

describe('Lockout survives a reload', () => {
  async function lockUser009(state?: unknown) {
    const app = await mountLogin('/login', { state })
    await type(field('帳號'), 'user009')
    for (let i = 0; i < 5; i++) {
      await type(field('密碼'), 'wrong')
      await click(byText('登入'))
    }
    expect(banners()).toEqual(['帳號已暫時鎖定連續輸入錯誤 5 次，請於 1 分鐘後再試。'])
    return app
  }

  // spectra-scenario: login-signin / Reload during lockout
  it('鎖定期間重新整理，直接顯示鎖定畫面；鎖定到期後重新整理恢復可輸入，原本的頁面一路保留', async () => {
    const app = await lockUser009({ from: '/approvals' })
    const state = app.router.state.location.state
    expect(state).toMatchObject({ from: '/approvals' })

    vi.setSystemTime(new Date(2026, 11, 16, 10, 0, 30))
    await mountLogin('/login', { service: app.service, state })
    expect(banners()).toEqual(['帳號已暫時鎖定連續輸入錯誤 5 次，請於 1 分鐘後再試。'])
    expect(field('帳號').value).toBe('user009')
    expect(field('帳號').disabled).toBe(true)
    expect(field('密碼').disabled).toBe(true)
    expect((byText('登入') as HTMLButtonElement).disabled).toBe(true)

    vi.setSystemTime(new Date(2026, 11, 16, 10, 1, 0))
    const unlocked = await mountLogin('/login', { service: app.service, state })
    expect(banners()).toEqual([])
    expect(field('帳號').disabled).toBe(false)
    await type(field('帳號'), 'user009')
    await type(field('密碼'), 'Passw0rd!')
    await click(byText('登入'))
    expect(path(unlocked)).toBe('/approvals')
  })
})

describe('Lockout follows other tabs', () => {
  // spectra-scenario: login-signin / Another tab resets the password during lockout
  it('鎖定中另一個分頁重設密碼，登入頁不用重新整理就恢復可輸入，可用新密碼登入', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 11, 16, 10, 0))
    const { here, other } = twoTabs()
    const app = await mountLogin('/login', { service: here, state: { from: '/approvals' } })
    await type(field('帳號'), 'user009')
    for (let i = 0; i < 5; i++) {
      await type(field('密碼'), 'wrong')
      await click(byText('登入'))
    }
    expect(field('帳號').disabled).toBe(true)

    // 鎖定時間還沒到（還剩約 50 秒），另一個分頁重設密碼解除鎖定
    vi.setSystemTime(new Date(2026, 11, 16, 10, 0, 9))
    const { token } = other.requestReset('xiaoming.wang@company.com', new Date()) as { token: string }
    expect(other.resetPassword(token, 'Abcdef1!', new Date())).toEqual({ ok: true })
    await act(async () => vi.advanceTimersByTime(1000))

    expect(banners()).toEqual([])
    expect(field('帳號').disabled).toBe(false)
    expect(field('帳號').value).toBe('user009')
    await type(field('密碼'), 'Abcdef1!')
    await click(byText('登入'))
    expect(path(app)).toBe('/approvals')
  })

  it('沒有其他分頁解除時，鎖定照常持續到時間到', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 11, 16, 10, 0))
    await mountLogin('/login')
    await type(field('帳號'), 'user009')
    for (let i = 0; i < 5; i++) {
      await type(field('密碼'), 'wrong')
      await click(byText('登入'))
    }
    await act(async () => vi.advanceTimersByTime(59_000))
    expect(field('帳號').disabled).toBe(true)
    await act(async () => vi.advanceTimersByTime(2000))
    expect(field('帳號').disabled).toBe(false)
  })
})

describe('Failure records are cleaned up', () => {
  it('鎖定到期的失敗紀錄（包含不存在的帳號）在下一次登入時清掉', () => {
    const storage = memoryStorage()
    const service = createLoginService({ storage })
    const at = new Date(2026, 11, 16, 10, 0)
    for (let i = 0; i < 5; i++) service.signIn('ghost-account', 'wrong', at)
    expect(service.signIn('ghost-account', 'wrong', at).status).toBe('locked')

    service.signIn('user009', 'wrong', new Date(2026, 11, 16, 10, 1))
    const failures = JSON.parse(storage.data.get(LOGIN_STORAGE_KEY)!).failures
    expect(Object.keys(failures)).toEqual(['user009'])
  })
})
