import { afterEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../test/memoryStorage'
import { createLoginService, LOGIN_STORAGE_KEY, LoginStorageError, READ_RETRY_MS } from './loginService'

const at = (h: number, m = 0, s = 0) => new Date(2026, 11, 8, h, m, s)

function setup() {
  const storage = memoryStorage()
  let n = 0
  const service = createLoginService({ storage, createToken: () => `t${++n}` })
  return { storage, service }
}

describe('sign in', () => {
  it('correct password signs in', () => {
    const { service } = setup()
    expect(service.signIn('user009', 'Passw0rd!', at(10))).toEqual({ status: 'ok', userId: 9 })
  })

  it('attempt counting', () => {
    const { service } = setup()
    expect(service.signIn('user009', 'x', at(10))).toEqual({ status: 'invalid', remaining: 4 })
    service.signIn('user009', 'x', at(10))
    service.signIn('user009', 'x', at(10))
    expect(service.signIn('user009', 'x', at(10))).toEqual({ status: 'invalid', remaining: 1 })
    expect(service.signIn('user009', 'x', at(10))).toEqual({ status: 'locked', lockedUntil: '2026-12-08T10:01:00' })
    // 鎖定中即使密碼正確也不能登入
    expect(service.signIn('user009', 'Passw0rd!', at(10, 0, 59))).toEqual({ status: 'locked', lockedUntil: '2026-12-08T10:01:00' })
    expect(service.lockState('USER009', at(10, 0, 59))).toEqual({ lockedUntil: '2026-12-08T10:01:00' })
    expect(service.lockState('user009', at(10, 1))).toBeNull()
    // 鎖定到期後重新計算
    expect(service.signIn('user009', 'x', at(10, 1))).toEqual({ status: 'invalid', remaining: 4 })
  })

  it('the lock survives a reload', () => {
    const { storage, service } = setup()
    for (let i = 0; i < 5; i++) service.signIn('user009', 'x', at(10))
    const reloaded = createLoginService({ storage })
    expect(reloaded.lockState('user009', at(10, 0, 30))).toEqual({ lockedUntil: '2026-12-08T10:01:00' })
    expect(reloaded.signIn('user009', 'Passw0rd!', at(10, 0, 30))).toEqual({ status: 'locked', lockedUntil: '2026-12-08T10:01:00' })
  })

  it('a correct password resets the count', () => {
    const { service } = setup()
    service.signIn('user009', 'x', at(10))
    service.signIn('user009', 'x', at(10))
    expect(service.signIn('user009', 'Passw0rd!', at(10)).status).toBe('ok')
    expect(service.signIn('user009', 'x', at(10))).toEqual({ status: 'invalid', remaining: 4 })
  })

  it('unknown usernames are counted the same way', () => {
    const { service } = setup()
    expect(service.signIn('user099', 'Passw0rd!', at(10))).toEqual({ status: 'invalid', remaining: 4 })
  })

  // spectra-scenario: login-signin / Old session data is ignored
  it('sign-in keeps no session of its own, and an old session field is dropped', () => {
    const { storage, service } = setup()
    storage.setItem(LOGIN_STORAGE_KEY, JSON.stringify({ session: { userId: 9 } }))
    const stored = () => JSON.parse(storage.data.get(LOGIN_STORAGE_KEY) ?? '{}') as Record<string, unknown>
    expect(service.signIn('user001', 'Passw0rd!', at(10))).toEqual({ status: 'ok', userId: 1 })
    expect(stored()).not.toHaveProperty('session')
    expect(service).not.toHaveProperty('signedInUserId')
    expect(service).not.toHaveProperty('signOut')
  })

  it('malformed storage starts from the defaults', () => {
    const storage = memoryStorage()
    storage.setItem(LOGIN_STORAGE_KEY, '{broken')
    const service = createLoginService({ storage })
    expect(service.passwordHistory(9)).toEqual(['Passw0rd!'])
  })

  it('a failed write of a failed attempt throws LoginStorageError', () => {
    const storage = memoryStorage(true)
    const service = createLoginService({ storage })
    expect(() => service.signIn('user009', 'wrong', at(10))).toThrow(LoginStorageError)
  })
})

describe('demo accounts', () => {
  // spectra-scenario: login-password-expiry / Demo accounts do not expire with the calendar
  it.each([new Date(2026, 11, 16, 10, 0), new Date(2027, 5, 1, 10, 0)])('user001 signs in without the forced change at %s', (now) => {
    const { service } = setup()
    expect(service.signIn('user001', 'Passw0rd!', now)).toEqual({ status: 'ok', userId: 1 })
    expect(service.signIn('user016', 'Passw0rd!', now).status).toBe('expired')
  })
})

describe('expired password', () => {
  it('expired account gets a ticket saved with the login data', () => {
    const { storage, service } = setup()
    const result = service.signIn('user016', 'Passw0rd!', at(10))
    expect(result).toEqual({ status: 'expired', userId: 16, ticket: 't1' })
    expect(service.ticketUserId('t1', at(10))).toBe(16)
    const stored = JSON.parse(storage.data.get(LOGIN_STORAGE_KEY) ?? '{}') as { tickets?: Record<string, unknown> }
    expect(stored.tickets?.t1).toEqual({ userId: 16, changed: false, expiresAt: '2026-12-08T10:30:00' })
  })

  it('change then complete sign-in', () => {
    const { service } = setup()
    service.signIn('user016', 'Passw0rd!', at(14))
    expect(service.changeExpiredPassword('t1', 'Passw0rd!', at(14))).toEqual({ ok: false, reason: 'history' })
    expect(service.changedTicketDueDate('t1', at(14))).toBeNull()
    expect(service.changeExpiredPassword('t1', 'Abcdef1!', at(14))).toEqual({ ok: true, dueDate: '2027-03-08T14:00' })
    // 重新整理後可從臨時通行紀錄恢復完成畫面
    expect(service.changedTicketDueDate('t1', at(14, 1))).toBe('2027-03-08T14:00')
    expect(service.completeSignIn('t1', at(14, 1))).toBe(16)
    expect(service.changedTicketDueDate('t1', at(14, 1))).toBeNull()
    expect(service.ticketUserId('t1', at(14, 1))).toBeNull()
    expect(service.signIn('user016', 'Abcdef1!', at(15))).toEqual({ status: 'ok', userId: 16 })
  })

  // spectra-scenario: login-password-expiry / Failed save can be retried with the same password
  it('a failed save changes nothing and the same password can be retried', () => {
    const { storage, service } = setup()
    service.signIn('user016', 'Passw0rd!', at(10))
    storage.failWrites = true
    expect(() => service.changeExpiredPassword('t1', 'Abcdef1!', at(10, 1))).toThrow(LoginStorageError)
    storage.failWrites = false
    // 密碼與臨時通行都沒有變：舊密碼仍會進入強制改密碼
    expect(service.passwordHistory(16)).toEqual(['Passw0rd!'])
    expect(service.changedTicketDueDate('t1', at(10, 1))).toBeNull()
    const copy = memoryStorage()
    for (const [key, value] of storage.data) copy.setItem(key, value)
    expect(createLoginService({ storage: copy }).signIn('user016', 'Passw0rd!', at(10, 1)).status).toBe('expired')
    // 用同一組新密碼重試可以完成
    expect(service.changeExpiredPassword('t1', 'Abcdef1!', at(10, 2))).toEqual({ ok: true, dueDate: '2027-03-08T10:02' })
    expect(service.completeSignIn('t1', at(10, 2))).toBe(16)
  })

  it('completeSignIn keeps the ticket when its write fails', () => {
    const { storage, service } = setup()
    service.signIn('user016', 'Passw0rd!', at(10))
    service.changeExpiredPassword('t1', 'Abcdef1!', at(10))
    storage.failWrites = true
    expect(() => service.completeSignIn('t1', at(10))).toThrow(LoginStorageError)
    storage.failWrites = false
    expect(service.completeSignIn('t1', at(10))).toBe(16)
  })

  // spectra-scenario: login-password-expiry / No ticket / ticket validity
  it('ticket validity', () => {
    const { service } = setup()
    service.signIn('user016', 'Passw0rd!', at(10))
    expect(service.ticketUserId('t1', at(10, 29))).toBe(16)
    expect(service.ticketUserId('t1', at(10, 30))).toBeNull()
    expect(service.changeExpiredPassword('t1', 'Abcdef1!', at(10, 30))).toEqual({ ok: false, reason: 'ticket' })

    service.signIn('user016', 'Passw0rd!', at(11))
    service.changeExpiredPassword('t2', 'Abcdef1!', at(11, 5))
    expect(service.changedTicketDueDate('t2', at(11, 6))).toBe('2027-03-08T11:05')
    expect(service.ticketUserId('t2', at(11, 6))).toBe(16)
  })

  it('only the current password is kept: an earlier password can be used again', () => {
    const { service } = setup()
    for (const password of ['Abcdef1!', 'Bcdefg2@', 'Passw0rd!']) {
      const { token } = service.requestReset('xiaoming.wang@company.com', at(10)) as { token: string }
      expect(service.resetPassword(token, password, at(10))).toEqual({ ok: true })
    }
    expect(service.passwordHistory(9)).toEqual(['Passw0rd!'])
    const { token } = service.requestReset('xiaoming.wang@company.com', at(10)) as { token: string }
    expect(service.resetPassword(token, 'Passw0rd!', at(10))).toEqual({ ok: false, reason: 'history' })
  })

  it('an earlier version that kept 3 passwords: only the first one (current) counts', () => {
    const { storage } = setup()
    storage.data.set(
      LOGIN_STORAGE_KEY,
      JSON.stringify({
        accounts: { '9': { passwords: ['Cdefgh3#', 'Bcdefg2@', 'Abcdef1!'], passwordChangedAt: '2026-12-01T09:00' } },
        failures: {},
        resets: {},
        tickets: {},
      }),
    )
    const service = createLoginService({ storage })
    expect(service.passwordHistory(9)).toEqual(['Cdefgh3#'])
    expect(service.passwordStatus(9, at(10)).passwords).toEqual(['Cdefgh3#'])
    expect(service.signIn('user009', 'Cdefgh3#', at(10)).status).toBe('ok')
    expect(service.changePassword(9, 'Cdefgh3#', 'Cdefgh3#', at(10))).toEqual({ ok: false, reason: 'history' })
    expect(service.changePassword(9, 'Cdefgh3#', 'Abcdef1!', at(10)).ok).toBe(true)
    expect(JSON.parse(storage.data.get(LOGIN_STORAGE_KEY)!).accounts['9'].passwords).toEqual(['Abcdef1!'])
  })

  it('completeSignIn requires the password change first', () => {
    const { service } = setup()
    service.signIn('user016', 'Passw0rd!', at(10))
    expect(service.completeSignIn('t1', at(10))).toBeNull()
    expect(service.ticketUserId('t1', at(10))).toBe(16)
  })

  // spectra-scenario: login-password-expiry / No ticket / ticket validity
  it('a new expired sign-in replaces the older ticket', () => {
    const { service } = setup()
    service.signIn('user016', 'Passw0rd!', at(10))
    service.signIn('user016', 'Passw0rd!', at(10))
    expect(service.ticketUserId('t1', at(10, 5))).toBeNull()
    expect(service.ticketUserId('t2', at(10, 5))).toBe(16)
    expect(service.changeExpiredPassword('t1', 'Abcdef1!', at(10, 5))).toEqual({ ok: false, reason: 'ticket' })
  })

  it('discardTicket throws away only that ticket', () => {
    const { service } = setup()
    service.signIn('user016', 'Passw0rd!', at(10))
    service.discardTicket('t1')
    expect(service.ticketUserId('t1', at(10))).toBeNull()
    expect(service.changeExpiredPassword('t1', 'Abcdef1!', at(10))).toEqual({ ok: false, reason: 'ticket' })
  })
})

describe('expired ticket cleanup', () => {
  it('signIn removes expired tickets of other users from eip.login.v1', () => {
    const { storage, service } = setup()
    storage.setItem(
      LOGIN_STORAGE_KEY,
      JSON.stringify({
        accounts: {},
        failures: {},
        resets: {},
        tickets: { old: { userId: 5, changed: false, expiresAt: '2026-12-08T09:30:00' } },
      }),
    )
    expect(service.signIn('user016', 'Passw0rd!', at(10)).status).toBe('expired')
    expect(Object.keys(JSON.parse(storage.getItem(LOGIN_STORAGE_KEY)!).tickets)).toEqual(['t1'])
  })
})

describe('password reset', () => {
  it('unknown email', () => {
    const { service } = setup()
    expect(service.requestReset('nobody@company.com', at(10))).toEqual({ ok: false, reason: 'unknown' })
  })

  it('token validity', () => {
    const { service } = setup()
    expect(service.requestReset('xiaoming.wang@company.com', at(10))).toEqual({
      ok: true,
      token: 't1',
      maskedEmail: 'x************@company.com',
    })
    // spectra-scenario: login-password-reset / Reload after a successful reset / token validity
    expect(service.resetInfo('t1', at(10, 29))).toEqual({
      status: 'valid',
      userId: 9,
      username: 'user009',
      email: 'xiaoming.wang@company.com',
      expiresAt: '2026-12-08T10:30:00',
    })
    expect(service.resetInfo('t1', at(10, 30))).toBeNull()

    service.requestReset('xiaoming.wang@company.com', at(10, 5))
    expect(service.resetInfo('t1', at(10, 5))).toBeNull()
    expect(service.resetInfo('t2', at(10, 5))?.status).toBe('valid')

    expect(service.resetPassword('t2', 'Abcdef1!', at(10, 5))).toEqual({ ok: true })
    expect(service.resetInfo('t2', at(10, 10))).toEqual({
      status: 'used',
      userId: 9,
      username: 'user009',
      email: 'xiaoming.wang@company.com',
      expiresAt: '2026-12-08T10:35:00',
    })
    expect(service.resetPassword('t2', 'Bcdefg2@', at(10, 10))).toEqual({ ok: false, reason: 'token' })
    // 重新申請後，已用過的舊連結也失效
    service.requestReset('xiaoming.wang@company.com', at(10, 11))
    expect(service.resetInfo('t2', at(10, 11))).toBeNull()
  })

  it('reset clears the lock and changes the password', () => {
    const { service } = setup()
    for (let i = 0; i < 5; i++) service.signIn('user009', 'x', at(10))
    const { token } = service.requestReset('xiaoming.wang@company.com', at(10)) as { token: string }
    expect(service.resetPassword(token, 'Passw0rd!', at(10))).toEqual({ ok: false, reason: 'history' })
    service.resetPassword(token, 'Abcdef1!', at(10))
    expect(service.signIn('user009', 'Passw0rd!', at(10)).status).toBe('invalid')
    expect(service.signIn('user009', 'Abcdef1!', at(10)).status).toBe('ok')
  })
})

describe('password reset revokes forced change tickets', () => {
  /** user016 的重設連結；另放一張別人的通行，確認不受影響 */
  function setupWithTicket(changed: boolean) {
    const { storage, service } = setup()
    expect(service.signIn('user016', 'Passw0rd!', at(10)).status).toBe('expired')
    if (changed) service.changeExpiredPassword('t1', 'Abcdef1!', at(10))
    const data = JSON.parse(storage.data.get(LOGIN_STORAGE_KEY)!) as { tickets: Record<string, unknown> }
    data.tickets.other = { userId: 1, changed: false, expiresAt: '2026-12-08T10:30:00' }
    storage.setItem(LOGIN_STORAGE_KEY, JSON.stringify(data))
    const reset = service.requestReset('pohan.tseng@company.com', at(10, 1))
    if (!reset.ok) throw new Error('request failed')
    return { storage, service, token: reset.token }
  }

  // spectra-scenario: login-password-reset / Reset revokes forced change tickets
  it.each([
    ['未完成', false],
    ['已完成', true],
  ])('重設成功後，該帳號%s強制改密碼的通行失效，其他帳號的通行保留', (_, changed) => {
    const { service, token } = setupWithTicket(changed)
    expect(service.resetPassword(token, 'Bcdefg2@', at(10, 2))).toEqual({ ok: true })
    expect(service.ticketUserId('t1', at(10, 2))).toBeNull()
    expect(service.changedTicketDueDate('t1', at(10, 2))).toBeNull()
    expect(service.completeSignIn('t1', at(10, 2))).toBeNull()
    expect(service.ticketUserId('other', at(10, 2))).toBe(1)
  })

  // spectra-scenario: login-password-reset / Reset revokes forced change tickets
  it('重設寫入失敗時，密碼與通行都維持原樣', () => {
    const { storage, service, token } = setupWithTicket(false)
    storage.failWrites = true
    expect(() => service.resetPassword(token, 'Bcdefg2@', at(10, 2))).toThrow(LoginStorageError)
    storage.failWrites = false
    expect(service.passwordHistory(16)).toEqual(['Passw0rd!'])
    expect(service.ticketUserId('t1', at(10, 2))).toBe(16)
  })
})

describe('password reset in another tab ends a pending forced change', () => {
  /** 兩個分頁：A 停在強制改密碼，B 用忘記密碼重設同一個帳號；兩個服務共用同一份儲存 */
  function twoTabs() {
    const storage = memoryStorage()
    let a = 0
    let b = 0
    const tabA = createLoginService({ storage, createToken: () => `a${++a}` })
    const tabB = createLoginService({ storage, createToken: () => `b${++b}` })
    expect(tabA.signIn('user016', 'Passw0rd!', at(10))).toEqual({ status: 'expired', userId: 16, ticket: 'a1' })
    const reset = tabB.requestReset('pohan.tseng@company.com', at(10, 1))
    if (!reset.ok) throw new Error('request failed')
    return { storage, tabA, tabB, token: reset.token }
  }

  // spectra-scenario: login-password-reset / Reset revokes forced change tickets
  it('A 還沒改密碼：B 重設後 A 的表單無法儲存，新密碼可以登入', () => {
    const { tabA, tabB, token } = twoTabs()
    expect(tabB.resetPassword(token, 'Bcdefg2@', at(10, 2))).toEqual({ ok: true })
    expect(tabA.changeExpiredPassword('a1', 'Cdefgh3#', at(10, 3))).toEqual({ ok: false, reason: 'ticket' })
    expect(tabA.passwordHistory(16)[0]).toBe('Bcdefg2@')
    expect(tabA.signIn('user016', 'Bcdefg2@', at(10, 4))).toEqual({ status: 'ok', userId: 16 })
  })

  // spectra-scenario: login-password-reset / Reset revokes forced change tickets
  it('A 已改密碼、停在「進入系統」：B 重設後 A 無法憑舊通行登入', () => {
    const { tabA, tabB, token } = twoTabs()
    expect(tabA.changeExpiredPassword('a1', 'Cdefgh3#', at(10, 2)).ok).toBe(true)
    expect(tabB.resetPassword(token, 'Bcdefg2@', at(10, 3))).toEqual({ ok: true })
    expect(tabA.changedTicketDueDate('a1', at(10, 4))).toBeNull()
    expect(tabA.completeSignIn('a1', at(10, 4))).toBeNull()
    expect(tabA.signIn('user016', 'Bcdefg2@', at(10, 5))).toEqual({ status: 'ok', userId: 16 })
  })

  // spectra-scenario: login-password-reset / Reset revokes forced change tickets
  it('B 重設寫入失敗：A 的流程與密碼都不變；B 重試成功後 A 的通行才失效', () => {
    const { storage, tabA, tabB, token } = twoTabs()
    storage.failWrites = true
    expect(() => tabB.resetPassword(token, 'Bcdefg2@', at(10, 2))).toThrow(LoginStorageError)
    storage.failWrites = false
    expect(tabA.ticketUserId('a1', at(10, 3))).toBe(16)
    expect(tabA.passwordHistory(16)).toEqual(['Passw0rd!'])

    expect(tabB.resetPassword(token, 'Bcdefg2@', at(10, 4))).toEqual({ ok: true })
    expect(tabA.ticketUserId('a1', at(10, 5))).toBeNull()
    expect(tabA.signIn('user016', 'Bcdefg2@', at(10, 5))).toEqual({ status: 'ok', userId: 16 })
  })
})

describe('keys that match built-in object properties', () => {
  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])('token or ticket %s is simply invalid', (key) => {
    const { service } = setup()
    service.requestReset('xiaoming.wang@company.com', at(10))
    expect(service.resetInfo(key, at(10))).toBeNull()
    expect(service.resetPassword(key, 'Abcdef1!', at(10))).toEqual({ ok: false, reason: 'token' })
    expect(service.ticketUserId(key, at(10))).toBeNull()
    expect(service.completeSignIn(key, at(10))).toBeNull()
    expect(service.changeExpiredPassword(key, 'Abcdef1!', at(10))).toEqual({ ok: false, reason: 'ticket' })
  })

  it.each(['constructor', '__proto__'])('username %s is counted and locked like any other', (username) => {
    const { storage, service } = setup()
    for (let i = 0; i < 4; i++) service.signIn(username, 'x', at(10))
    expect(createLoginService({ storage }).signIn(username, 'x', at(10))).toEqual({ status: 'locked', lockedUntil: '2026-12-08T10:01:00' })
    expect(service.lockState(username, at(10))).toEqual({ lockedUntil: '2026-12-08T10:01:00' })
  })
})

describe('storage failures', () => {
  function resetFor(service: ReturnType<typeof createLoginService>) {
    const result = service.requestReset('xiaoming.wang@company.com', at(10))
    if (!result.ok) throw new Error('request failed')
    return result.token
  }

  // spectra-scenario: login-signin / Error clears after a successful retry / failure classification
  it.each([
    [true, 'full', '無法儲存，瀏覽器儲存空間不足'],
    ['blocked', 'blocked', '無法儲存，瀏覽器已封鎖本機儲存'],
  ] as const)('setItem failure %s is reported as %s and changes nothing', (failWrites, reason, message) => {
    const { storage, service } = setup()
    const token = resetFor(service)
    storage.failWrites = failWrites
    let error: unknown
    try {
      service.resetPassword(token, 'Abcdef1!', at(10, 1))
    } catch (caught) {
      error = caught
    }
    expect(error).toBeInstanceOf(LoginStorageError)
    expect((error as LoginStorageError).reason).toBe(reason)
    expect((error as LoginStorageError).message).toBe(message)
    storage.failWrites = false
    expect(service.passwordHistory(9)).toEqual(['Passw0rd!'])
    expect(service.resetPassword(token, 'Abcdef1!', at(10, 2))).toEqual({ ok: true })
  })

  // spectra-scenario: login-signin / Full storage does not block a correct password
  it.each([true, 'blocked'] as const)('setItem failure %s does not block a correct password from signing in', (failWrites) => {
    const { storage, service } = setup()
    service.signIn('user009', 'x', at(10))
    storage.failWrites = failWrites
    // 成功登入時清除失敗次數只是整理資料，寫不進去也照常登入
    expect(service.signIn('user009', 'Passw0rd!', at(10, 1))).toEqual({ status: 'ok', userId: 9 })
  })

  // spectra-scenario: login-signin / Full storage does not block a correct password
  it('a successful sign-in resets the failed attempts even when clearing them cannot be saved', () => {
    const { storage, service } = setup()
    for (let i = 0; i < 4; i++) service.signIn('user009', 'x', at(10))
    storage.failWrites = true
    expect(service.signIn('user009', 'Passw0rd!', at(10, 1))).toEqual({ status: 'ok', userId: 9 })
    // 寫入還沒恢復：這個分頁已從零計算
    expect(() => service.signIn('user009', 'x', at(10, 2))).toThrow(LoginStorageError)

    storage.failWrites = false
    expect(service.signIn('user009', 'x', at(10, 3))).toEqual({ status: 'invalid', remaining: 4 })
    // 恢復後寫回的是清除後的結果，加上之後新記錄的失敗次數
    expect(createLoginService({ storage }).signIn('user009', 'y', at(10, 4))).toEqual({ status: 'invalid', remaining: 3 })
  })

  it('the cleared count is saved by the next successful write of any kind', () => {
    const { storage, service } = setup()
    for (let i = 0; i < 4; i++) service.signIn('user009', 'x', at(10))
    storage.failWrites = true
    service.signIn('user009', 'Passw0rd!', at(10, 1))
    storage.failWrites = false
    // 別的帳號登入成功時一起寫回
    service.signIn('user001', 'Passw0rd!', at(10, 2))
    expect(createLoginService({ storage }).signIn('user009', 'x', at(10, 3))).toEqual({ status: 'invalid', remaining: 4 })
  })

  // spectra-scenario: login-signin / Another tab's new failed attempt is kept
  describe('a pending clear keeps failed attempts written later by another tab', () => {
    function twoTabs() {
      const storage = memoryStorage()
      return { storage, a: createLoginService({ storage }), b: createLoginService({ storage }) }
    }

    it('no failed attempts when signing in: nothing to clear', () => {
      const { storage, a, b } = twoTabs()
      storage.failWrites = true
      expect(a.signIn('user009', 'Passw0rd!', at(10))).toEqual({ status: 'ok', userId: 9 })
      storage.failWrites = false
      expect(b.signIn('user009', 'x', at(10, 1))).toEqual({ status: 'invalid', remaining: 4 })
      // A 為另一個帳號寫入時，B 的新紀錄要保留；A 自己也讀得到
      a.signIn('user001', 'Passw0rd!', at(10, 2))
      expect(a.signIn('user009', 'x', at(10, 3))).toEqual({ status: 'invalid', remaining: 3 })
    })

    it('B clears the old record and writes a new one with the same count', () => {
      const { storage, a, b } = twoTabs()
      a.signIn('user009', 'x', at(10))
      storage.failWrites = true
      expect(a.signIn('user009', 'Passw0rd!', at(10, 1))).toEqual({ status: 'ok', userId: 9 })
      storage.failWrites = false
      b.signIn('user009', 'Passw0rd!', at(10, 2))
      // B 的新紀錄和舊紀錄一樣是 1 次、沒有鎖定
      expect(b.signIn('user009', 'x', at(10, 3))).toEqual({ status: 'invalid', remaining: 4 })
      a.signIn('user001', 'Passw0rd!', at(10, 4))
      expect(createLoginService({ storage }).signIn('user009', 'x', at(10, 5))).toEqual({ status: 'invalid', remaining: 3 })
    })

    it('without other updates, the old record is still cleared, including one saved by an older version without an id', () => {
      const { storage, a } = twoTabs()
      storage.data.set(
        LOGIN_STORAGE_KEY,
        JSON.stringify({ accounts: {}, failures: { user009: { count: 4, lockedUntil: null } }, resets: {}, tickets: {} }),
      )
      storage.failWrites = true
      expect(a.signIn('user009', 'Passw0rd!', at(10))).toEqual({ status: 'ok', userId: 9 })
      storage.failWrites = false
      a.signIn('user001', 'Passw0rd!', at(10, 1))
      expect(JSON.parse(storage.data.get(LOGIN_STORAGE_KEY)!).failures).toEqual({})
    })
  })

  // spectra-scenario: login-signin / Error clears after a successful retry / failure classification
  it('localStorage unavailable: sign-in still works but password changes are refused as blocked', () => {
    const service = createLoginService({ storage: null, createToken: () => 't1' })
    expect(service.signIn('user009', 'Passw0rd!', at(10))).toEqual({ status: 'ok', userId: 9 })
    // 失敗次數只在記憶體，但仍會計算
    expect(service.signIn('user009', 'x', at(10))).toEqual({ status: 'invalid', remaining: 4 })

    const token = resetFor(service)
    expect(service.resetInfo(token, at(10))).not.toBeNull()
    expect(() => service.resetPassword(token, 'Abcdef1!', at(10))).toThrow('無法儲存，瀏覽器已封鎖本機儲存')
    expect(service.signIn('user009', 'Passw0rd!', at(10)).status).toBe('ok')

    expect(service.signIn('user016', 'Passw0rd!', at(10)).status).toBe('expired')
    expect(() => service.changeExpiredPassword('t1', 'Abcdef1!', at(10))).toThrow('無法儲存，瀏覽器已封鎖本機儲存')
    expect(service.passwordHistory(16)).toEqual(['Passw0rd!'])
  })

  it('getItem throws: sign-in is not checked, no reset link is created and password changes are refused as unreadable', () => {
    const service = createLoginService({
      storage: {
        getItem: () => {
          throw new DOMException('The operation is insecure.', 'SecurityError')
        },
        setItem: () => undefined,
      },
      createToken: () => 't1',
    })
    // 讀到的是預設資料：不比對密碼、不計入失敗次數，也不發臨時通行（#57）
    expect(service.signIn('user009', 'Passw0rd!', at(10))).toEqual({ status: 'unreadable' })
    expect(service.signIn('user009', 'x', at(10))).toEqual({ status: 'unreadable' })
    expect(service.signIn('user016', 'Passw0rd!', at(10))).toEqual({ status: 'unreadable' })
    expect(service.lockState('user009', at(10))).toEqual({ status: 'unreadable' })
    const unreadable = expect.objectContaining({ name: 'LoginStorageError', reason: 'unreadable' })
    expect(() => service.requestReset('xiaoming.wang@company.com', at(10))).toThrow(unreadable)
    expect(() => service.changeExpiredPassword('t1', 'Abcdef1!', at(10))).toThrow(unreadable)
    expect(() => service.changePassword(9, 'Passw0rd!', 'Abcdef1!', at(10))).toThrow(unreadable)
  })
})

// 帳號資訊的「密碼與隱私」「變更密碼」頁讀寫的就是這裡的密碼資料
describe('password change by a signed-in user', () => {
  // spectra-scenario: account-security / Sign in with the new password
  it('the new password signs in and the old one no longer does', () => {
    const { storage, service } = setup()
    expect(service.changePassword(9, 'Passw0rd!', 'Abcdef1!', at(14))).toEqual({ ok: true, dueDate: '2027-03-08T14:00' })
    expect(service.passwordStatus(9, at(15))).toEqual({
      passwords: ['Abcdef1!'],
      changedAt: '2026-12-08T14:00',
      unreadable: false,
    })
    const reloaded = createLoginService({ storage })
    expect(reloaded.signIn('user009', 'Abcdef1!', at(15))).toEqual({ status: 'ok', userId: 9 })
    expect(reloaded.signIn('user009', 'Passw0rd!', at(15))).toEqual({ status: 'invalid', remaining: 4 })
  })

  // spectra-scenario: account-security / Default status
  it('without a change in this browser, the status uses the default change time', () => {
    const { service } = setup()
    expect(service.passwordStatus(9, new Date(2026, 11, 15, 10, 0))).toEqual({
      passwords: ['Passw0rd!'],
      changedAt: '2026-11-15T10:00',
      unreadable: false,
    })
    expect(service.passwordStatus(16, new Date(2026, 11, 15, 10, 0)).changedAt).toBe('2026-08-15T10:00')
  })

  // spectra-scenario: account-security / Password changed in another tab meanwhile
  it('a wrong current password or the current password as the new one changes nothing', () => {
    const { storage, service } = setup()
    service.changePassword(9, 'Passw0rd!', 'Abcdef1!', at(14))
    const saved = storage.data.get(LOGIN_STORAGE_KEY)
    expect(service.changePassword(9, 'Passw0rd!', 'Bcdefg2@', at(15))).toEqual({ ok: false, reason: 'current' })
    expect(service.changePassword(9, 'Abcdef1!', 'Abcdef1!', at(15))).toEqual({ ok: false, reason: 'history' })
    expect(storage.data.get(LOGIN_STORAGE_KEY)).toBe(saved)
    // 更早的密碼不再擋：只比對目前密碼
    expect(service.changePassword(9, 'Abcdef1!', 'Passw0rd!', at(15)).ok).toBe(true)
  })

  // spectra-scenario: account-security / Save fails
  it.each([
    [true, 'full'],
    ['blocked', 'blocked'],
  ] as const)('setItem failure %s is reported as %s and keeps the old password', (failWrites, reason) => {
    const { storage, service } = setup()
    storage.failWrites = failWrites
    expect(() => service.changePassword(9, 'Passw0rd!', 'Abcdef1!', at(14))).toThrow(LoginStorageError)
    try {
      service.changePassword(9, 'Passw0rd!', 'Abcdef1!', at(14))
    } catch (error) {
      expect((error as LoginStorageError).reason).toBe(reason)
    }
    storage.failWrites = false
    expect(service.passwordHistory(9)).toEqual(['Passw0rd!'])
  })

  it('without usable storage the change is refused as blocked', () => {
    const service = createLoginService({ storage: null })
    expect(() => service.changePassword(9, 'Passw0rd!', 'Abcdef1!', at(14))).toThrow('無法儲存，瀏覽器已封鎖本機儲存')
    expect(service.signIn('user009', 'Passw0rd!', at(14)).status).toBe('ok')
  })

  it("a change ends the user's pending forced change, like a reset", () => {
    const { service } = setup()
    const expired = service.signIn('user016', 'Passw0rd!', at(10))
    if (expired.status !== 'expired') throw new Error('expected an expired password')
    expect(service.changePassword(16, 'Passw0rd!', 'Abcdef1!', at(10, 1)).ok).toBe(true)
    expect(service.ticketUserId(expired.ticket, at(10, 2))).toBeNull()
  })
})

// spectra-scenario: account-security / Changed in another tab
describe('subscribe', () => {
  const storageEvent = (key: string | null) => Object.assign(new Event('storage'), { key })

  it('notifies after a successful write of this page and after another tab changes the login data', () => {
    const events = new EventTarget()
    const storage = memoryStorage()
    const service = createLoginService({ storage, events })
    let calls = 0
    const unsubscribe = service.subscribe(() => calls++)

    service.changePassword(9, 'Passw0rd!', 'Abcdef1!', at(14))
    expect(calls).toBe(1)

    storage.failWrites = true
    expect(() => service.changePassword(9, 'Abcdef1!', 'Bcdefg2@', at(14))).toThrow(LoginStorageError)
    expect(calls).toBe(1)

    events.dispatchEvent(storageEvent('eip.account.v1'))
    expect(calls).toBe(1)
    events.dispatchEvent(storageEvent(LOGIN_STORAGE_KEY))
    events.dispatchEvent(storageEvent(null))
    expect(calls).toBe(3)

    unsubscribe()
    events.dispatchEvent(storageEvent(LOGIN_STORAGE_KEY))
    storage.failWrites = false
    service.changePassword(9, 'Abcdef1!', 'Bcdefg2@', at(15))
    expect(calls).toBe(3)
  })
})

// #54：一次暫時的讀取錯誤，不可讓整個頁面停在預設密碼資料
describe('a temporary read failure', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  /** 依 failing 決定 getItem 是否拋錯（failNext：接下來幾次拋錯）；failWrites 決定 setItem 是否拋錯；其他照常 */
  function flakyStorage() {
    const real = memoryStorage()
    const state = { failing: false, failNext: 0, failWrites: false }
    const storage = {
      getItem: (key: string) => {
        if (state.failNext > 0) {
          state.failNext--
          throw new DOMException('The operation is insecure.', 'SecurityError')
        }
        if (state.failing) throw new DOMException('The operation is insecure.', 'SecurityError')
        return real.getItem(key)
      },
      setItem: (key: string, value: string) => {
        if (state.failWrites) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
        real.setItem(key, value)
      },
    }
    return { real, state, storage }
  }
  const unreadableError = expect.objectContaining({ name: 'LoginStorageError', reason: 'unreadable' })

  it('reports a temporary read error instead of judging the current password against the defaults', () => {
    const { state, storage, real } = flakyStorage()
    const service = createLoginService({ storage, events: null })
    expect(service.changePassword(9, 'Passw0rd!', 'Abcdef1!', at(14)).ok).toBe(true)
    const saved = real.getItem(LOGIN_STORAGE_KEY)

    // 送出時的讀取剛好失敗一次：不可拿預設的 Passw0rd! 比對而回報舊密碼錯誤
    state.failNext = 1
    expect(() => service.changePassword(9, 'Abcdef1!', 'Newpass9!', at(15))).toThrow(unreadableError)
    expect(real.getItem(LOGIN_STORAGE_KEY)).toBe(saved)

    expect(service.changePassword(9, 'Abcdef1!', 'Newpass9!', at(15)).ok).toBe(true)
    expect(service.signIn('user009', 'Newpass9!', at(16)).status).toBe('ok')
  })

  it('does not create a reset link while unreadable, and a link created after recovery can be looked up at once', () => {
    const { state, storage, real } = flakyStorage()
    const service = createLoginService({ storage, events: null, createToken: () => 't1' })
    state.failNext = 1
    expect(() => service.requestReset('xiaoming.wang@company.com', at(10))).toThrow(unreadableError)
    expect(real.getItem(LOGIN_STORAGE_KEY)).toBeNull()

    const result = service.requestReset('xiaoming.wang@company.com', at(10))
    expect(result).toMatchObject({ ok: true, token: 't1' })
    expect(service.resetInfo('t1', at(10, 1))).toMatchObject({ status: 'valid', userId: 9 })
  })

  it('keeps a pending clear of failed attempts through a read failure', () => {
    const { state, storage } = flakyStorage()
    const service = createLoginService({ storage, events: null })
    for (let i = 0; i < 4; i++) service.signIn('user009', 'wrong', at(10, i))
    // 正確登入，但清除失敗次數的寫入被拒絕
    state.failWrites = true
    expect(service.signIn('user009', 'Passw0rd!', at(10, 5)).status).toBe('ok')
    state.failWrites = false
    // 一次讀取失敗：記憶體裡沒有這筆紀錄，不可因此丟掉待清除的標記
    state.failNext = 1
    expect(service.lockState('user009', at(10, 6))).toEqual({ status: 'unreadable' })

    // 恢復後輸錯一次：從零開始算，剩 4 次
    expect(service.signIn('user009', 'wrong', at(10, 7))).toEqual({ status: 'invalid', remaining: 4 })
  })

  it('keeps a pending clear when another sign-in is refused while unreadable', () => {
    const { state, storage } = flakyStorage()
    const service = createLoginService({ storage, events: null })
    for (let i = 0; i < 4; i++) service.signIn('user009', 'wrong', at(10, i))
    state.failWrites = true
    expect(service.signIn('user009', 'Passw0rd!', at(10, 5)).status).toBe('ok')
    state.failWrites = false
    // 讀不到時的登入沒有寫入任何東西：標記要保留
    state.failNext = 1
    expect(service.signIn('user001', 'wrong', at(10, 6))).toEqual({ status: 'unreadable' })

    expect(service.signIn('user009', 'wrong', at(10, 7))).toEqual({ status: 'invalid', remaining: 4 })
  })

  it('does not count sign-ins while unreadable, so an outage never adds failed attempts', () => {
    const { state, storage, real } = flakyStorage()
    const service = createLoginService({ storage, events: null })
    // 讀不到期間輸錯 5 次：都沒有比對，不計入、不鎖定，也不寫入
    state.failing = true
    for (let i = 0; i < 5; i++) expect(service.signIn('user009', 'wrong', at(10, i))).toEqual({ status: 'unreadable' })
    expect(real.getItem(LOGIN_STORAGE_KEY)).toBeNull()
    // 讀取恢復後輸錯一次：從零開始算
    state.failing = false
    expect(service.signIn('user009', 'wrong', at(10, 6))).toEqual({ status: 'invalid', remaining: 4 })
  })

  // #57：登入時讀不到，不可拿記憶體裡的預設資料比對
  it('does not check a sign-in against the defaults while unreadable, then checks the stored password after recovery', () => {
    const { state, storage, real } = flakyStorage()
    const service = createLoginService({ storage, events: null, createToken: () => 't1' })
    expect(service.changePassword(9, 'Passw0rd!', 'Abcdef1!', at(9)).ok).toBe(true)
    for (let i = 0; i < 5; i++) service.signIn('user001', 'wrong', at(10, 0, i))
    const saved = real.getItem(LOGIN_STORAGE_KEY)

    state.failing = true
    // 正確的新密碼不會被判錯、不扣次數；預設密碼不會通過；鎖定中的帳號不會通過；過期帳號不發只在記憶體的臨時通行
    expect(service.signIn('user009', 'Abcdef1!', at(10, 0, 10))).toEqual({ status: 'unreadable' })
    expect(service.signIn('user009', 'Passw0rd!', at(10, 0, 10))).toEqual({ status: 'unreadable' })
    expect(service.signIn('user001', 'Passw0rd!', at(10, 0, 10))).toEqual({ status: 'unreadable' })
    expect(service.signIn('user016', 'Passw0rd!', at(10, 0, 10))).toEqual({ status: 'unreadable' })
    expect(real.getItem(LOGIN_STORAGE_KEY)).toBe(saved)

    state.failing = false
    expect(service.signIn('user001', 'Passw0rd!', at(10, 0, 30)).status).toBe('locked')
    expect(service.signIn('user009', 'Passw0rd!', at(10, 2))).toEqual({ status: 'invalid', remaining: 4 })
    expect(service.signIn('user009', 'Abcdef1!', at(10, 2))).toEqual({ status: 'ok', userId: 9 })
    const expired = service.signIn('user016', 'Passw0rd!', at(10, 2))
    expect(expired).toEqual({ status: 'expired', userId: 16, ticket: 't1' })
    expect(service.ticketUserId('t1', at(10, 3))).toBe(16)
  })

  // #57：強制變更密碼的臨時通行讀不到時不可當成失效
  it('reports a password change ticket as unreadable instead of invalid, and keeps it when entering fails to read', () => {
    const { state, storage, real } = flakyStorage()
    const service = createLoginService({ storage, events: null, createToken: () => 't1' })
    expect(service.signIn('user016', 'Passw0rd!', at(10)).status).toBe('expired')

    state.failNext = 2
    expect(service.ticketUserId('t1', at(10, 1))).toEqual({ status: 'unreadable' })
    expect(service.changedTicketDueDate('t1', at(10, 1))).toEqual({ status: 'unreadable' })
    expect(service.ticketUserId('t1', at(10, 1))).toBe(16)

    expect(service.changeExpiredPassword('t1', 'Abcdef1!', at(10, 2)).ok).toBe(true)
    const saved = real.getItem(LOGIN_STORAGE_KEY)
    // 按「進入系統」時讀不到：回報讀取錯誤，臨時通行不動，不回報失效
    state.failNext = 1
    expect(() => service.completeSignIn('t1', at(10, 3))).toThrow(unreadableError)
    expect(real.getItem(LOGIN_STORAGE_KEY)).toBe(saved)
    expect(service.changedTicketDueDate('t1', at(10, 3))).toBe('2027-03-08T10:02')
    expect(service.completeSignIn('t1', at(10, 3))).toBe(16)
  })

  it('keeps counting failed attempts in memory for the whole page when there is no storage', () => {
    const service = createLoginService({ storage: null, events: null })
    for (let i = 0; i < 3; i++) service.signIn('user009', 'wrong', at(10, i))
    expect(service.signIn('user009', 'wrong', at(10, 3))).toEqual({ status: 'invalid', remaining: 1 })
    expect(service.resetInfo('t1', at(10, 4))).toBeNull()
  })

  it('reports a reset link as unreadable instead of invalid while unreadable, then finds it after recovery', () => {
    const { state, storage } = flakyStorage()
    const service = createLoginService({ storage, events: null, createToken: () => 't1' })
    service.requestReset('xiaoming.wang@company.com', at(10))
    state.failNext = 1
    expect(service.resetInfo('t1', at(10, 1))).toEqual({ status: 'unreadable' })
    expect(service.resetInfo('t1', at(10, 1))).toMatchObject({ status: 'valid', userId: 9 })
  })

  it('reports unreadable while it lasts and reads the stored data again once it recovers', () => {
    const { state, storage } = flakyStorage()
    const service = createLoginService({ storage, events: null })
    expect(service.changePassword(9, 'Passw0rd!', 'Abcdef1!', at(14)).ok).toBe(true)

    state.failing = true
    const during = service.passwordStatus(9, at(15))
    expect(during.unreadable).toBe(true)

    state.failing = false
    expect(service.passwordStatus(9, at(15))).toEqual({
      passwords: ['Abcdef1!'],
      changedAt: '2026-12-08T14:00',
      unreadable: false,
    })
  })

  it('refuses a password change while unreadable, then allows it after recovery', () => {
    const { state, storage, real } = flakyStorage()
    const service = createLoginService({ storage, events: null })
    state.failing = true
    expect(() => service.changePassword(9, 'Passw0rd!', 'Abcdef1!', at(14))).toThrow('無法儲存，目前讀不到瀏覽器裡的登入資料，請稍後再試')
    expect(real.getItem(LOGIN_STORAGE_KEY)).toBeNull()

    state.failing = false
    expect(service.changePassword(9, 'Passw0rd!', 'Abcdef1!', at(14)).ok).toBe(true)
    expect(service.signIn('user009', 'Abcdef1!', at(15)).status).toBe('ok')
  })

  it('does not overwrite the stored data with defaults written while unreadable', () => {
    const { state, storage, real } = flakyStorage()
    const service = createLoginService({ storage, events: null })
    expect(service.changePassword(9, 'Passw0rd!', 'Abcdef1!', at(14)).ok).toBe(true)
    const saved = real.getItem(LOGIN_STORAGE_KEY)

    state.failing = true
    // 讀不到時登入失敗會寫失敗次數：只寫進記憶體，不可蓋掉存檔裡的新密碼
    service.signIn('user009', 'wrong', at(15))
    expect(real.getItem(LOGIN_STORAGE_KEY)).toBe(saved)

    state.failing = false
    expect(service.signIn('user009', 'Abcdef1!', at(16)).status).toBe('ok')
  })

  it('notifies subscribers periodically until a read succeeds', () => {
    vi.useFakeTimers()
    const { state, storage } = flakyStorage()
    const service = createLoginService({ storage, events: null })
    const listener = vi.fn()
    const unsubscribe = service.subscribe(listener)

    state.failing = true
    service.passwordStatus(9, at(15))
    vi.advanceTimersByTime(READ_RETRY_MS)
    expect(listener).toHaveBeenCalledTimes(1)
    // 重讀仍失敗：繼續排下一次
    service.passwordStatus(9, at(15))
    vi.advanceTimersByTime(READ_RETRY_MS)
    expect(listener).toHaveBeenCalledTimes(2)

    state.failing = false
    service.passwordStatus(9, at(15))
    vi.advanceTimersByTime(READ_RETRY_MS * 3)
    expect(listener).toHaveBeenCalledTimes(2)
    unsubscribe()
  })

  it('stops retrying when nobody is subscribed', () => {
    vi.useFakeTimers()
    const { state, storage } = flakyStorage()
    const service = createLoginService({ storage, events: null })
    const listener = vi.fn()
    const unsubscribe = service.subscribe(listener)
    state.failing = true
    service.passwordStatus(9, at(15))
    unsubscribe()
    vi.advanceTimersByTime(READ_RETRY_MS * 3)
    expect(listener).not.toHaveBeenCalled()
  })
})
