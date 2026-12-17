// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLoginService, READ_RETRY_MS } from '../data/loginService'
import {
  authUserId,
  banners,
  byText,
  click,
  dialog,
  field,
  fieldError,
  memoryStorage,
  mountLogin,
  pageText,
  path,
  ruleStates,
  type,
  unmountLogin,
} from '../test/mountLogin'

/*
 * #57：登入資料暫時讀不到時，登入與強制變更密碼不可拿記憶體裡的預設資料判斷；
 * 設定新密碼以 token 當 key，同一頁換連結時不沿用上一個連結的狀態與輸入。
 */

/** failing：getItem 一直拋錯；failNext：先放行 passFirst 次，接下來幾次 getItem 拋錯 */
function flakyService() {
  const real = memoryStorage()
  const state = { failing: false, failNext: 0, passFirst: 0 }
  const storage = {
    getItem: (key: string) => {
      if (state.failNext > 0 && state.passFirst > 0) state.passFirst--
      else if (state.failNext > 0) {
        state.failNext--
        throw new DOMException('The operation is insecure.', 'SecurityError')
      }
      if (state.failing) throw new DOMException('The operation is insecure.', 'SecurityError')
      return real.getItem(key)
    },
    setItem: (key: string, value: string) => real.setItem(key, value),
  }
  let n = 0
  const service = createLoginService({ storage, events: null, createToken: () => `t${++n}` })
  return { state, service, real }
}

const READ_FAILED = '讀取失敗目前讀不到瀏覽器裡的登入資料，讀取恢復後會自動更新。'

const recover = () =>
  act(async () => {
    vi.advanceTimersByTime(READ_RETRY_MS)
  })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(new Date(2026, 11, 16, 10, 0))
})

afterEach(() => {
  unmountLogin()
  vi.useRealTimers()
})

async function signIn(username: string, password: string) {
  await type(field('帳號'), username)
  await type(field('密碼'), password)
  await click(byText('登入'))
}

describe('Sign-in while the login data is temporarily unreadable', () => {
  // spectra-scenario: login-signin / Sign-in is not checked while unreadable
  it('does not judge the password against the defaults: shows a read failure, keeps the input, then signs in with the stored password', async () => {
    const { state, service } = flakyService()
    expect(service.changePassword(9, 'Passw0rd!', 'Abcdef1!', new Date()).ok).toBe(true)
    const app = await mountLogin('/login', { service })

    state.failNext = 1
    await signIn('user009', 'Abcdef1!')
    expect(banners()).toEqual(['讀取失敗目前讀不到瀏覽器裡的登入資料，請稍後再試。'])
    expect(fieldError('密碼')).toBeUndefined()
    expect(field('密碼').value).toBe('Abcdef1!')
    expect(path(app)).toBe('/login')
    expect(authUserId()).toBeNull()

    // 恢復後同一組輸入再送出：用已存的新密碼判斷，沒有被扣過次數
    await click(byText('登入'))
    expect(path(app)).toBe('/')
    expect(authUserId()).toBe(9)
  })

  it('the default password does not sign in while unreadable', async () => {
    const { state, service } = flakyService()
    expect(service.changePassword(9, 'Passw0rd!', 'Abcdef1!', new Date()).ok).toBe(true)
    const app = await mountLogin('/login', { service })
    state.failNext = 1
    await signIn('user009', 'Passw0rd!')
    expect(path(app)).toBe('/login')
    expect(authUserId()).toBeNull()

    await click(byText('登入'))
    expect(banners()[0]).toContain('剩餘嘗試次數 4 次')
  })

  // spectra-scenario: login-signin / Lockout stays while the lock cannot be read
  it('keeps the lockout while the lock cannot be read, and lifts it once the lock is read as expired', async () => {
    const { state, service } = flakyService()
    await mountLogin('/login', { service })
    for (let i = 0; i < 5; i++) await signIn('user009', 'wrong')
    expect(field('密碼').disabled).toBe(true)

    // 鎖定到期時剛好讀不到：不知道是否仍鎖定，維持鎖定畫面
    state.failing = true
    await act(async () => vi.advanceTimersByTime(61_000))
    expect(field('密碼').disabled).toBe(true)
    expect(banners()).toEqual(['帳號已暫時鎖定連續輸入錯誤 5 次，請於 1 分鐘後再試。'])

    state.failing = false
    await act(async () => vi.advanceTimersByTime(1_000))
    expect(field('密碼').disabled).toBe(false)
    expect(banners()).toEqual([])
  })

  it('a reload on the locked page keeps the lockout when the lock cannot be read', async () => {
    const { state, service } = flakyService()
    for (let i = 0; i < 5; i++) service.signIn('user009', 'wrong', new Date())
    state.failNext = 1
    await mountLogin('/login', { service, state: { lockedUsername: 'user009' } })
    expect(field('密碼').disabled).toBe(true)
    expect(field('帳號').value).toBe('user009')
  })

  // spectra-scenario: login-signin / Lifted lockout does not return on reload
  it('a lockout that was lifted does not come back on a reload that cannot read the lock', async () => {
    const { state, service } = flakyService()
    const app = await mountLogin('/login', { service, state: { from: '/files' } })
    for (let i = 0; i < 5; i++) await signIn('user009', 'wrong')
    expect(field('密碼').disabled).toBe(true)
    await act(async () => vi.advanceTimersByTime(61_000))
    expect(field('密碼').disabled).toBe(false)
    const kept = app.router.state.location.state as { from?: string; lockedUsername?: string }
    expect(kept.lockedUsername).toBeUndefined()
    expect(kept.from).toBe('/files')

    // 重新整理：網址 state 照樣帶著，這時剛好讀不到登入資料
    state.failNext = 1
    await mountLogin('/login', { service, state: kept })
    expect(field('密碼').disabled).toBe(false)
    expect(banners()).toEqual([])
  })
})

describe('Lock state left in the page state', () => {
  // spectra-scenario: login-signin / Expired lock found when the page opens is cleared from the page state
  it('a lock already expired when the page opens is removed from the page state, so a later unreadable reload stays unlocked', async () => {
    const { state, service } = flakyService()
    for (let i = 0; i < 5; i++) service.signIn('user009', 'wrong', new Date())
    vi.setSystemTime(new Date(2026, 11, 16, 10, 2))
    const app = await mountLogin('/login', { service, state: { lockedUsername: 'user009', from: '/files' } })
    expect(field('密碼').disabled).toBe(false)
    const pageState = app.router.state.location.state as { lockedUsername?: string; from?: string }
    expect(pageState.lockedUsername).toBeUndefined()
    expect(pageState.from).toBe('/files')

    // 帶著這個 state 重新整理、剛好讀不到：不再顯示鎖定
    state.failNext = 1
    await mountLogin('/login', { service, state: pageState })
    expect(field('密碼').disabled).toBe(false)
    expect(banners()).toEqual([])
  })
})

describe('Lock state confirmed expired by a single read', () => {
  // spectra-scenario: login-signin / Expired lock found when the page opens is cleared from the page state
  it('the read that confirms the expired lock is the one used to clear the page state, even if the next read throws', async () => {
    const { state, service } = flakyService()
    for (let i = 0; i < 5; i++) service.signIn('user009', 'wrong', new Date())
    vi.setSystemTime(new Date(2026, 11, 16, 10, 2))
    // 開頁時第一次讀取確認鎖定已到期，緊接著的讀取拋錯
    state.passFirst = 1
    state.failNext = 1
    const app = await mountLogin('/login', { service, state: { lockedUsername: 'user009', from: '/files' } })
    expect(field('密碼').disabled).toBe(false)
    const pageState = app.router.state.location.state as { lockedUsername?: string; from?: string }
    expect(pageState.lockedUsername).toBeUndefined()
    expect(pageState.from).toBe('/files')
  })
})

describe('Forced password change while the login data is temporarily unreadable', () => {
  function withTicket() {
    const flaky = flakyService()
    expect(flaky.service.signIn('user016', 'Passw0rd!', new Date())).toMatchObject({ status: 'expired', ticket: 't1' })
    return flaky
  }

  async function fill(next: string) {
    await type(field('新密碼 *'), next)
    await type(field('確認新密碼 *'), next)
  }

  const submitButton = () => byText('變更密碼並登入').closest('button') as HTMLButtonElement

  // spectra-scenario: login-password-expiry / Ticket cannot be read when the page opens
  it('opening the page while unreadable shows a read failure instead of a timeout, then the form after recovery', async () => {
    const { state, service } = withTicket()
    // 開頁時讀不到，等待畫面訂閱後立刻重查也讀不到
    state.failNext = 2
    const app = await mountLogin('/login/change-password', { service, state: { ticket: 't1', from: '/files' } })
    expect(path(app)).toBe('/login/change-password')
    expect(pageText()).toContain('請變更密碼')
    expect(banners()).toEqual([READ_FAILED])

    await recover()
    expect(pageText()).toContain('帳號：user016')
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    await click(byText('進入系統', dialog()!))
    expect(path(app)).toBe('/files')
    expect(authUserId()).toBe(16)
  })

  // spectra-scenario: login-password-expiry / Read keeps failing when the page opens
  it('opening the page while the read keeps failing still offers 返回登入, keeping the original page', async () => {
    const { state, service } = withTicket()
    state.failing = true
    const app = await mountLogin('/login/change-password', { service, state: { ticket: 't1', from: '/files' } })
    await recover()
    expect(banners()).toEqual([READ_FAILED])
    await click(byText('返回登入'))
    expect(path(app)).toBe('/login')
    expect((app.router.state.location.state as { from?: string }).from).toBe('/files')
  })

  it('an expired ticket still returns to sign-in once it can be read', async () => {
    const { state, service } = withTicket()
    state.failNext = 2
    const app = await mountLogin('/login/change-password', { service, state: { ticket: 'gone' } })
    expect(path(app)).toBe('/login/change-password')
    await recover()
    expect(path(app)).toBe('/login')
    expect(banners()).toEqual(['操作逾時請重新登入後再變更密碼。'])
  })

  // spectra-scenario: login-password-expiry / Read fails on 進入系統
  it('a read failure on 進入系統 keeps the dialog and lets the user enter after recovery', async () => {
    const { state, service } = withTicket()
    const app = await mountLogin('/login/change-password', { service, state: { ticket: 't1' } })
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))

    state.failNext = 1
    await click(byText('進入系統', dialog()!))
    expect(path(app)).toBe('/login/change-password')
    expect(dialog()?.textContent).toContain('讀取失敗')
    expect(authUserId()).toBeNull()

    await recover()
    expect(dialog()?.textContent).not.toContain('讀取失敗')
    await click(byText('進入系統', dialog()!))
    expect(path(app)).toBe('/')
    expect(authUserId()).toBe(16)
  })

  // spectra-scenario: login-password-expiry / 進入系統 notice stays while still unreadable
  it('the 進入系統 read notice stays while the data is still unreadable, and clears only once it can be read', async () => {
    const { state, service } = withTicket()
    await mountLogin('/login/change-password', { service, state: { ticket: 't1' } })
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))

    state.failing = true
    await click(byText('進入系統', dialog()!))
    expect(dialog()?.textContent).toContain('讀取失敗')
    await recover()
    await recover()
    expect(dialog()?.textContent).toContain('讀取失敗')

    state.failing = false
    await recover()
    expect(dialog()?.textContent).not.toContain('讀取失敗')
  })

  // spectra-scenario: login-password-expiry / Retrying 進入系統 shows only this attempt's failure
  it('retrying 進入系統 before the recheck clears the previous read notice, and shows only this attempt’s save failure', async () => {
    const { state, service, real } = withTicket()
    const app = await mountLogin('/login/change-password', { service, state: { ticket: 't1' } })
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))

    state.failNext = 1
    await click(byText('進入系統', dialog()!))
    expect(dialog()?.textContent).toContain('讀取失敗')

    // 自動重查前再按一次：這次讀得到、寫入失敗
    real.failWrites = true
    await click(byText('進入系統', dialog()!))
    expect(dialog()?.textContent).toContain('無法儲存，瀏覽器儲存空間不足')
    expect(dialog()?.textContent).not.toContain('讀取失敗')

    // 再按一次又讀不到：只顯示讀取失敗，上一次的儲存失敗清掉
    real.failWrites = false
    state.failNext = 1
    await click(byText('進入系統', dialog()!))
    expect(dialog()?.textContent).toContain('讀取失敗')
    expect(dialog()?.textContent).not.toContain('無法儲存')
    expect(path(app)).toBe('/login/change-password')
    expect(authUserId()).toBeNull()
  })

  // spectra-scenario: login-password-expiry / A single read failure while opening does not get stuck
  it('a single read failure while opening in StrictMode does not get stuck on 讀取失敗', async () => {
    const { state, service } = withTicket()
    // StrictMode 把初始化跑兩次：第一次讀不到、第二次讀得到，畫面用的是第一次的結果，服務已認為恢復、不再排重試
    state.failNext = 1
    await mountLogin('/login/change-password', { service, state: { ticket: 't1' }, strict: true })
    await recover()
    expect(pageText()).toContain('帳號：user016')
    expect(banners()).toEqual(['密碼已過期密碼每 3 個月須變更，請設定新密碼後再繼續使用。'])
  })

  // spectra-scenario: login-password-expiry / 密碼已更新 offers 返回登入 while unreadable
  it('while 進入系統 cannot read the data, the dialog offers 返回登入 with the password changed notice and the original page', async () => {
    const { state, service } = withTicket()
    const app = await mountLogin('/login/change-password', { service, state: { ticket: 't1', from: '/files' } })
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    expect(() => byText('返回登入', dialog()!)).toThrow()

    state.failing = true
    await click(byText('進入系統', dialog()!))
    await click(byText('返回登入', dialog()!))
    expect(path(app)).toBe('/login')
    expect((app.router.state.location.state as { from?: string }).from).toBe('/files')
    expect(banners()).toEqual(['密碼已更新請以新密碼重新登入。'])
    expect(authUserId()).toBeNull()

    state.failing = false
    await type(field('帳號'), 'user016')
    await type(field('密碼'), 'Abcdef1!')
    await click(byText('登入'))
    expect(path(app)).toBe('/files')
  })

  // spectra-scenario: login-password-expiry / Read keeps failing after the password was changed
  it('reloading after the password change while unreadable: 返回登入 keeps the original page and says the new password is in effect', async () => {
    const { state, service } = withTicket()
    expect(service.changeExpiredPassword('t1', 'Abcdef1!', new Date()).ok).toBe(true)
    state.failing = true
    const app = await mountLogin('/login/change-password', { service, state: { ticket: 't1', from: '/files', changed: true } })
    expect(banners()).toEqual([READ_FAILED])
    await click(byText('返回登入'))
    expect(path(app)).toBe('/login')
    expect((app.router.state.location.state as { from?: string }).from).toBe('/files')
    expect(banners()).toEqual(['密碼已更新請以新密碼重新登入。'])
  })

  // spectra-scenario: login-password-expiry / 密碼已更新 offers 返回登入 when entering keeps failing to save
  it('when 進入系統 keeps failing to save, the dialog offers 返回登入 with the password changed notice', async () => {
    const { service, real } = withTicket()
    const app = await mountLogin('/login/change-password', { service, state: { ticket: 't1', from: '/files' } })
    await fill('Abcdef1!')
    await click(byText('變更密碼並登入'))
    expect(() => byText('返回登入', dialog()!)).toThrow()

    real.failWrites = true
    await click(byText('進入系統', dialog()!))
    expect(dialog()?.textContent).toContain('無法儲存，瀏覽器儲存空間不足')
    await click(byText('返回登入', dialog()!))
    expect(path(app)).toBe('/login')
    expect((app.router.state.location.state as { from?: string }).from).toBe('/files')
    expect(banners()).toEqual(['密碼已更新請以新密碼重新登入。'])
    expect(authUserId()).toBeNull()
  })

  // spectra-scenario: login-password-expiry / Switching to another ticket on the same page
  it('switching to another ticket on the same page starts over with the new account and empty fields', async () => {
    const { service, real } = withTicket()
    // user009 的密碼也已過期，登入後拿到 t2
    const data = JSON.parse(real.getItem('eip.login.v1')!)
    data.accounts['9'] = { passwords: ['Passw0rd!'], passwordChangedAt: '2026-08-01T10:00' }
    real.setItem('eip.login.v1', JSON.stringify(data))
    expect(service.signIn('user009', 'Passw0rd!', new Date())).toMatchObject({ status: 'expired', ticket: 't2' })

    const app = await mountLogin('/login/change-password', { service, state: { ticket: 't1' } })
    expect(pageText()).toContain('帳號：user016')
    await fill('Abcdef1!')
    await act(async () => app.router.navigate('/login/change-password', { state: { ticket: 't2' } }))
    expect(pageText()).toContain('帳號：user009')
    expect(field('新密碼 *').value).toBe('')
    expect(field('確認新密碼 *').value).toBe('')
  })

  it('a read failure on submit shows the read notice instead of a save error, keeps the input, and clears after recovery', async () => {
    const { state, service } = withTicket()
    await mountLogin('/login/change-password', { service, state: { ticket: 't1' } })
    await fill('Abcdef1!')

    state.failNext = 1
    await click(submitButton())
    expect(banners()).toEqual([READ_FAILED])
    expect(pageText()).not.toContain('無法儲存')
    expect(submitButton().disabled).toBe(true)
    expect(field('新密碼 *').value).toBe('Abcdef1!')

    await recover()
    expect(banners()).toEqual(['密碼已過期密碼每 3 個月須變更，請設定新密碼後再繼續使用。'])
    await click(submitButton())
    expect(dialog()?.textContent).toContain('密碼已更新')
  })

  it('an unreadable password history shows the history rule as neutral and disables submit until it can be read', async () => {
    const { state, service } = withTicket()
    // 臨時通行讀得到（查使用者、查是否已變更），接著讀密碼紀錄時拋錯一次
    state.passFirst = 2
    state.failNext = 1
    await mountLogin('/login/change-password', { service, state: { ticket: 't1' } })
    expect(pageText()).toContain('帳號：user016')
    await fill('Passw0rd!')
    expect(banners()).toEqual([READ_FAILED])
    expect(submitButton().disabled).toBe(true)
    expect(ruleStates().history).toBe('neutral')

    await recover()
    expect(submitButton().disabled).toBe(false)
    expect(ruleStates().history).toBe('unmet')
  })
})

describe('Switching the reset link on the same page', () => {
  async function twoLinks() {
    const flaky = flakyService()
    flaky.service.requestReset('xiaoming.wang@company.com', new Date())
    flaky.service.requestReset('yating.chang@company.com', new Date())
    return flaky
  }

  async function fill(next: string) {
    await type(field('新密碼 *'), next)
    await type(field('確認新密碼 *'), next)
  }

  // spectra-scenario: login-password-reset / Switching to another link on the same page
  it('starts over with the new link instead of carrying over the typed password', async () => {
    const { service } = await twoLinks()
    const app = await mountLogin('/reset-password?token=t1', { service })
    expect(pageText()).toContain('帳號：user009')
    await fill('Abcdef1!')

    await act(async () => app.router.navigate('/reset-password?token=t2'))
    expect(pageText()).toContain('帳號：user001')
    expect(field('新密碼 *').value).toBe('')
    expect(field('確認新密碼 *').value).toBe('')
  })

  it('a read failure during the switch does not keep the previous account or input', async () => {
    const { state, service } = await twoLinks()
    const app = await mountLogin('/reset-password?token=t1', { service })
    await fill('Abcdef1!')

    state.failNext = 1
    await act(async () => app.router.navigate('/reset-password?token=t2'))
    expect(pageText()).not.toContain('帳號：user009')
    expect(pageText()).toContain('讀取失敗')

    await recover()
    expect(pageText()).toContain('帳號：user001')
    expect(field('新密碼 *').value).toBe('')
  })

  it('a link reset on this page does not make the next link show 密碼已重設', async () => {
    const { service } = await twoLinks()
    const app = await mountLogin('/reset-password?token=t1', { service })
    await fill('Abcdef1!')
    await click(byText('確認重設'))
    expect(dialog()?.textContent).toContain('密碼已重設')

    await act(async () => app.router.navigate('/reset-password?token=t2'))
    expect(dialog()).toBeNull()
    expect(pageText()).toContain('帳號：user001')
  })
})
