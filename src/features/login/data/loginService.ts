import { addMinutes, isPasswordExpired, parseLocal, passwordDueDate, toLocalIso } from '../dates'
import { maskEmail } from '../validation'
import {
  INITIAL_PASSWORD,
  defaultPasswordChangedAt,
  emailOf,
  normalizeUsername,
  userIdOfEmail,
  userIdOfUsername,
  usernameOf,
} from './accounts'

/**
 * 登入功能的介面：頁面只透過它讀寫資料。
 * 目前由 createLoginService 以瀏覽器儲存空間示範；共用外框（issue #23）完成後改由 src/auth/ 提供同名功能。
 */
export type SignInResult =
  | { status: 'ok'; userId: number }
  | { status: 'expired'; userId: number; ticket: string }
  | { status: 'invalid'; remaining: number }
  | { status: 'locked'; lockedUntil: string }

export interface LoginService {
  signIn(username: string, password: string, now: Date): SignInResult
  lockState(username: string, now: Date): { lockedUntil: string } | null
  /** 強制變更密碼用的臨時通行對應的使用者；無效時回傳 null */
  ticketUserId(ticket: string): number | null
  /** 臨時通行已完成密碼變更（還沒按「進入系統」）時，回傳新密碼的下次須變更日期；否則回傳 null */
  changedTicketDueDate(ticket: string): string | null
  changeExpiredPassword(
    ticket: string,
    next: string,
    now: Date,
  ): { ok: true; dueDate: string } | { ok: false; reason: 'ticket' | 'history' }
  completeSignIn(ticket: string): number | null
  requestReset(email: string, now: Date): { ok: true; token: string; maskedEmail: string } | { ok: false; reason: 'unknown' }
  resetInfo(token: string, now: Date): { userId: number; username: string; email: string } | null
  resetPassword(token: string, next: string, now: Date): { ok: true } | { ok: false; reason: 'token' | 'history' }
  /** 最近的密碼（最多 3 筆，第一筆是目前密碼） */
  passwordHistory(userId: number): string[]
  signedInUserId(): number | null
  /** 登出：清除登入狀態與尚未完成的強制變更 */
  signOut(): void
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const LOGIN_STORAGE_KEY = 'eip.login.v1'
export const LOGIN_TICKET_STORAGE_KEY = 'eip.login.ticket.v1'
export const MAX_ATTEMPTS = 5
export const LOCK_MINUTES = 1
export const RESET_VALID_MINUTES = 30
export const PASSWORD_HISTORY_SIZE = 3

export class LoginStorageError extends Error {
  constructor() {
    super('無法儲存，瀏覽器儲存空間不足')
    this.name = 'LoginStorageError'
  }
}

interface StoredAccount {
  passwords: string[]
  passwordChangedAt: string
}

interface StoredLogin {
  accounts: Record<string, StoredAccount>
  failures: Record<string, { count: number; lockedUntil: string | null }>
  resets: Record<string, { userId: number; expiresAt: string; used: boolean }>
  session: { userId: number } | null
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * 沒有原型的紀錄：查 constructor、toString、__proto__ 這類鍵時不會拿到物件內建的屬性，
 * 帳號、token、ticket 都是使用者可控制的字串，一律用它保存。
 */
function dict<T>(entries: [string, T][] = []): Record<string, T> {
  const record = Object.create(null) as Record<string, T>
  for (const [key, value] of entries) record[key] = value
  return record
}

interface StoredTicket {
  userId: number
  /** 已完成密碼變更；completeSignIn 只接受 true */
  changed: boolean
}

/** 讀不到或格式不對的部分一律回到預設值 */
export function parseStoredLogin(raw: string | null): StoredLogin {
  const empty = (): StoredLogin => ({ accounts: dict(), failures: dict(), resets: dict(), session: null })
  if (!raw) return empty()
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return empty()
  }
  if (!isRecord(data)) return empty()
  const pick = <T>(value: unknown, valid: (item: unknown) => item is T): Record<string, T> =>
    dict(isRecord(value) ? Object.entries(value).filter((entry): entry is [string, T] => valid(entry[1])) : [])
  const session = isRecord(data.session) && typeof data.session.userId === 'number' ? { userId: data.session.userId } : null
  return {
    accounts: pick(
      data.accounts,
      (item): item is StoredAccount =>
        isRecord(item) &&
        Array.isArray(item.passwords) &&
        item.passwords.length > 0 &&
        item.passwords.every((p) => typeof p === 'string') &&
        typeof item.passwordChangedAt === 'string',
    ),
    failures: pick(
      data.failures,
      (item): item is StoredLogin['failures'][string] =>
        isRecord(item) && typeof item.count === 'number' && (item.lockedUntil === null || typeof item.lockedUntil === 'string'),
    ),
    resets: pick(
      data.resets,
      (item): item is StoredLogin['resets'][string] =>
        isRecord(item) && typeof item.userId === 'number' && typeof item.expiresAt === 'string' && typeof item.used === 'boolean',
    ),
    session,
  }
}

function memoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) }
}

export interface LoginServiceOptions {
  /** 登入資料；預設存在記憶體 */
  storage?: StorageLike | null
  /** 強制變更密碼的臨時通行；預設存在記憶體 */
  session?: StorageLike | null
  createToken?: () => string
}

export function createLoginService({ storage, session, createToken = () => crypto.randomUUID() }: LoginServiceOptions = {}): LoginService {
  const local = storage ?? memoryStorage()
  const tickets = session ?? memoryStorage()

  const read = () => parseStoredLogin(local.getItem(LOGIN_STORAGE_KEY))
  const write = (data: StoredLogin) => {
    try {
      local.setItem(LOGIN_STORAGE_KEY, JSON.stringify(data))
    } catch {
      throw new LoginStorageError()
    }
  }

  const readTickets = (): Record<string, StoredTicket> => {
    try {
      const data: unknown = JSON.parse(tickets.getItem(LOGIN_TICKET_STORAGE_KEY) ?? '{}')
      if (!isRecord(data)) return dict()
      return dict(
        Object.entries(data).filter(
          (entry): entry is [string, StoredTicket] =>
            isRecord(entry[1]) && typeof entry[1].userId === 'number' && typeof entry[1].changed === 'boolean',
        ),
      )
    } catch {
      return dict()
    }
  }
  const writeTickets = (data: Record<string, StoredTicket>) => {
    try {
      tickets.setItem(LOGIN_TICKET_STORAGE_KEY, JSON.stringify(data))
    } catch {
      throw new LoginStorageError()
    }
  }

  const accountOf = (data: StoredLogin, userId: number): StoredAccount =>
    data.accounts[String(userId)] ?? { passwords: [INITIAL_PASSWORD], passwordChangedAt: defaultPasswordChangedAt(userId) }

  /** 回傳仍有效的鎖定；鎖定已過期時順便清掉失敗次數 */
  const activeLock = (data: StoredLogin, key: string, now: Date): string | null => {
    const entry = data.failures[key]
    if (!entry?.lockedUntil) return null
    if (now.getTime() < parseLocal(entry.lockedUntil).getTime()) return entry.lockedUntil
    delete data.failures[key]
    return null
  }

  const savePassword = (data: StoredLogin, userId: number, next: string, now: Date) => {
    const account = accountOf(data, userId)
    data.accounts[String(userId)] = {
      passwords: [next, ...account.passwords].slice(0, PASSWORD_HISTORY_SIZE),
      passwordChangedAt: toLocalIso(now),
    }
  }

  const validReset = (data: StoredLogin, token: string, now: Date) => {
    const reset = data.resets[token]
    if (!reset || reset.used || now.getTime() >= parseLocal(reset.expiresAt).getTime()) return null
    return reset
  }

  return {
    signIn(username, password, now) {
      const data = read()
      const key = normalizeUsername(username)
      const lockedUntil = activeLock(data, key, now)
      if (lockedUntil) return { status: 'locked', lockedUntil }

      const userId = userIdOfUsername(username)
      const account = userId === null ? null : accountOf(data, userId)
      if (userId === null || account === null || account.passwords[0] !== password) {
        const count = (data.failures[key]?.count ?? 0) + 1
        if (count >= MAX_ATTEMPTS) {
          const until = toLocalIso(addMinutes(now, LOCK_MINUTES), true)
          data.failures[key] = { count, lockedUntil: until }
          write(data)
          return { status: 'locked', lockedUntil: until }
        }
        data.failures[key] = { count, lockedUntil: null }
        write(data)
        return { status: 'invalid', remaining: MAX_ATTEMPTS - count }
      }

      delete data.failures[key]
      if (isPasswordExpired(account.passwordChangedAt, now)) {
        write(data)
        const ticket = createToken()
        // 同一位使用者只保留最新的臨時通行
        const all = dict(Object.entries(readTickets()).filter(([, item]) => item.userId !== userId))
        all[ticket] = { userId, changed: false }
        writeTickets(all)
        return { status: 'expired', userId, ticket }
      }
      data.session = { userId }
      write(data)
      return { status: 'ok', userId }
    },

    lockState(username, now) {
      const entry = read().failures[normalizeUsername(username)]
      if (!entry?.lockedUntil || now.getTime() >= parseLocal(entry.lockedUntil).getTime()) return null
      return { lockedUntil: entry.lockedUntil }
    },

    ticketUserId(ticket) {
      return readTickets()[ticket]?.userId ?? null
    },

    changedTicketDueDate(ticket) {
      const entry = readTickets()[ticket]
      if (!entry?.changed) return null
      return passwordDueDate(accountOf(read(), entry.userId).passwordChangedAt)
    },

    changeExpiredPassword(ticket, next, now) {
      const all = readTickets()
      const entry = all[ticket]
      if (!entry) return { ok: false, reason: 'ticket' }
      const data = read()
      if (accountOf(data, entry.userId).passwords.includes(next)) return { ok: false, reason: 'history' }
      savePassword(data, entry.userId, next, now)
      write(data)
      all[ticket] = { ...entry, changed: true }
      writeTickets(all)
      return { ok: true, dueDate: passwordDueDate(toLocalIso(now)) }
    },

    completeSignIn(ticket) {
      const all = readTickets()
      // 必須先完成密碼變更才能登入
      if (!all[ticket]?.changed) return null
      const { userId } = all[ticket]
      const data = read()
      data.session = { userId }
      write(data)
      delete all[ticket]
      writeTickets(all)
      return userId
    },

    requestReset(email, now) {
      const userId = userIdOfEmail(email)
      if (userId === null) return { ok: false, reason: 'unknown' }
      const data = read()
      // 同一帳號只保留最新的連結
      for (const [token, reset] of Object.entries(data.resets)) if (reset.userId === userId) delete data.resets[token]
      const token = createToken()
      data.resets[token] = { userId, expiresAt: toLocalIso(addMinutes(now, RESET_VALID_MINUTES), true), used: false }
      write(data)
      return { ok: true, token, maskedEmail: maskEmail(emailOf(userId)) }
    },

    resetInfo(token, now) {
      const reset = validReset(read(), token, now)
      if (!reset) return null
      return { userId: reset.userId, username: usernameOf(reset.userId), email: emailOf(reset.userId) }
    },

    resetPassword(token, next, now) {
      const data = read()
      const reset = validReset(data, token, now)
      if (!reset) return { ok: false, reason: 'token' }
      if (accountOf(data, reset.userId).passwords.includes(next)) return { ok: false, reason: 'history' }
      savePassword(data, reset.userId, next, now)
      reset.used = true
      delete data.failures[usernameOf(reset.userId)]
      write(data)
      return { ok: true }
    },

    passwordHistory(userId) {
      return accountOf(read(), userId).passwords
    },

    signedInUserId() {
      return read().session?.userId ?? null
    },

    signOut() {
      const data = read()
      data.session = null
      write(data)
      writeTickets(dict())
    },
  }
}
