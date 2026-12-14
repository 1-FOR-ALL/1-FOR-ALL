import { describe, expect, it } from 'vitest'
import { memoryStorage } from '../test/memoryStorage'
import { createLoginService, LOGIN_STORAGE_KEY, LoginStorageError } from './loginService'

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

  it('password history keeps the 3 most recent', () => {
    const { service } = setup()
    for (const password of ['Abcdef1!', 'Bcdefg2@', 'Cdefgh3#']) {
      const { token } = service.requestReset('xiaoming.wang@company.com', at(10)) as { token: string }
      expect(service.resetPassword(token, password, at(10))).toEqual({ ok: true })
    }
    expect(service.passwordHistory(9)).toEqual(['Cdefgh3#', 'Bcdefg2@', 'Abcdef1!'])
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

  // spectra-scenario: login-signin / Error clears after a successful retry / failure classification
  it.each([
    ['localStorage unavailable', () => createLoginService({ storage: null, createToken: () => 't1' })],
    [
      'getItem throws',
      () =>
        createLoginService({
          storage: {
            getItem: () => {
              throw new DOMException('The operation is insecure.', 'SecurityError')
            },
            setItem: () => undefined,
          },
          createToken: () => 't1',
        }),
    ],
  ])('%s: sign-in still works but password changes are refused as blocked', (_, create) => {
    const service = create()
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
})
