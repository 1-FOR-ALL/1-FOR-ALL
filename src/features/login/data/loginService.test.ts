import { describe, expect, it } from 'vitest'
import { memoryStorage } from '../test/memoryStorage'
import { createLoginService, LOGIN_STORAGE_KEY, LoginStorageError } from './loginService'

const at = (h: number, m = 0, s = 0) => new Date(2026, 11, 8, h, m, s)

function setup() {
  const storage = memoryStorage()
  const session = memoryStorage()
  let n = 0
  const service = createLoginService({ storage, session, createToken: () => `t${++n}` })
  return { storage, session, service }
}

describe('sign in', () => {
  it('correct password signs in', () => {
    const { service } = setup()
    expect(service.signIn('user009', 'Passw0rd!', at(10))).toEqual({ status: 'ok', userId: 9 })
    expect(service.signedInUserId()).toBe(9)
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

  it('Reload keeps the session', () => {
    const { storage, service } = setup()
    service.signIn('user009', 'Passw0rd!', at(10))
    const reloaded = createLoginService({ storage })
    expect(reloaded.signedInUserId()).toBe(9)
    reloaded.signOut()
    expect(reloaded.signedInUserId()).toBeNull()
  })

  it('malformed storage starts from the defaults', () => {
    const storage = memoryStorage()
    storage.setItem(LOGIN_STORAGE_KEY, '{broken')
    const service = createLoginService({ storage })
    expect(service.signedInUserId()).toBeNull()
    expect(service.passwordHistory(9)).toEqual(['Passw0rd!'])
  })

  it('a failed write throws LoginStorageError', () => {
    const storage = memoryStorage(true)
    const service = createLoginService({ storage })
    expect(() => service.signIn('user009', 'Passw0rd!', at(10))).toThrow(LoginStorageError)
  })
})

describe('expired password', () => {
  it('expired account gets a ticket instead of a session', () => {
    const { service } = setup()
    const result = service.signIn('user016', 'Passw0rd!', at(10))
    expect(result).toEqual({ status: 'expired', userId: 16, ticket: 't1' })
    expect(service.signedInUserId()).toBeNull()
    expect(service.ticketUserId('t1')).toBe(16)
  })

  it('change then complete sign-in', () => {
    const { service } = setup()
    service.signIn('user016', 'Passw0rd!', at(10))
    expect(service.changeExpiredPassword('t1', 'Passw0rd!', at(14))).toEqual({ ok: false, reason: 'history' })
    expect(service.changedTicketDueDate('t1')).toBeNull()
    expect(service.changeExpiredPassword('t1', 'Abcdef1!', at(14))).toEqual({ ok: true, dueDate: '2027-03-08T14:00' })
    // 重新整理後可從臨時通行紀錄恢復完成畫面
    expect(service.changedTicketDueDate('t1')).toBe('2027-03-08T14:00')
    expect(service.completeSignIn('t1')).toBe(16)
    expect(service.changedTicketDueDate('t1')).toBeNull()
    expect(service.ticketUserId('t1')).toBeNull()
    expect(service.signedInUserId()).toBe(16)
    expect(service.signIn('user016', 'Abcdef1!', at(15))).toEqual({ status: 'ok', userId: 16 })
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
    expect(service.completeSignIn('t1')).toBeNull()
    expect(service.signedInUserId()).toBeNull()
    expect(service.ticketUserId('t1')).toBe(16)
  })

  it('a new expired sign-in replaces the older ticket', () => {
    const { service } = setup()
    service.signIn('user016', 'Passw0rd!', at(10))
    service.signIn('user016', 'Passw0rd!', at(10))
    expect(service.ticketUserId('t1')).toBeNull()
    expect(service.ticketUserId('t2')).toBe(16)
    expect(service.changeExpiredPassword('t1', 'Abcdef1!', at(10))).toEqual({ ok: false, reason: 'ticket' })
  })

  it('signOut discards pending tickets', () => {
    const { service } = setup()
    service.signIn('user016', 'Passw0rd!', at(10))
    service.signOut()
    expect(service.ticketUserId('t1')).toBeNull()
    expect(service.changeExpiredPassword('t1', 'Abcdef1!', at(10))).toEqual({ ok: false, reason: 'ticket' })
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
    expect(service.resetInfo('t1', at(10, 29))).toEqual({ userId: 9, username: 'user009', email: 'xiaoming.wang@company.com' })
    expect(service.resetInfo('t1', at(10, 30))).toBeNull()

    service.requestReset('xiaoming.wang@company.com', at(10, 5))
    expect(service.resetInfo('t1', at(10, 5))).toBeNull()
    expect(service.resetInfo('t2', at(10, 5))).not.toBeNull()

    expect(service.resetPassword('t2', 'Abcdef1!', at(10, 10))).toEqual({ ok: true })
    expect(service.resetInfo('t2', at(10, 10))).toBeNull()
    expect(service.resetPassword('t2', 'Bcdefg2@', at(10, 10))).toEqual({ ok: false, reason: 'token' })
  })

  it('reset clears the lock and changes the password', () => {
    const { service } = setup()
    for (let i = 0; i < 5; i++) service.signIn('user009', 'x', at(10))
    const { token } = service.requestReset('xiaoming.wang@company.com', at(10)) as { token: string }
    expect(service.resetPassword(token, 'Passw0rd!', at(10))).toEqual({ ok: false, reason: 'history' })
    service.resetPassword(token, 'Abcdef1!', at(10))
    expect(service.signedInUserId()).toBeNull()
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
    expect(service.ticketUserId(key)).toBeNull()
    expect(service.completeSignIn(key)).toBeNull()
    expect(service.changeExpiredPassword(key, 'Abcdef1!', at(10))).toEqual({ ok: false, reason: 'ticket' })
  })

  it.each(['constructor', '__proto__'])('username %s is counted and locked like any other', (username) => {
    const { storage, service } = setup()
    for (let i = 0; i < 4; i++) service.signIn(username, 'x', at(10))
    expect(createLoginService({ storage }).signIn(username, 'x', at(10))).toEqual({ status: 'locked', lockedUntil: '2026-12-08T10:01:00' })
    expect(service.lockState(username, at(10))).toEqual({ lockedUntil: '2026-12-08T10:01:00' })
  })
})
