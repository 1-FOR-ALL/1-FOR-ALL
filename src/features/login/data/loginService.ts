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
 * 登入功能的介面：頁面只透過它讀寫帳號、密碼、鎖定與重設連結。
 * 誰已登入不由這裡保存：登入成功後由頁面呼叫共用外框的 useAuth().signIn。
 */
/**
 * 這次讀不到存檔（暫時的讀取錯誤）：讀到的是記憶體裡的預設資料，不可拿來判斷（例如把臨時通行判成失效）；
 * 讀取恢復時會通知訂閱者重讀
 */
export type Unreadable = { status: 'unreadable' }

export const UNREADABLE: Unreadable = { status: 'unreadable' }

export const isUnreadable = (value: unknown): value is Unreadable =>
  typeof value === 'object' && value !== null && (value as { status?: unknown }).status === 'unreadable'

/** unreadable：這次讀不到存檔，沒有比對密碼、也沒有計入失敗次數 */
export type SignInResult =
  | { status: 'ok'; userId: number }
  | { status: 'expired'; userId: number; ticket: string }
  | { status: 'invalid'; remaining: number }
  | { status: 'locked'; lockedUntil: string }
  | Unreadable

export interface LoginService {
  signIn(username: string, password: string, now: Date): SignInResult
  /** 仍有效的鎖定；沒有鎖定時回傳 null，這次讀不到存檔時回傳 UNREADABLE（不知道是否仍鎖定） */
  lockState(username: string, now: Date): { lockedUntil: string } | Unreadable | null
  /** 強制變更密碼用的臨時通行對應的使用者；不存在或已過期時回傳 null，這次讀不到存檔時回傳 UNREADABLE（不可當成失效） */
  ticketUserId(ticket: string, now: Date): number | Unreadable | null
  /** 臨時通行已完成密碼變更（還沒按「進入系統」）時，回傳新密碼的下次須變更日期；否則回傳 null，這次讀不到存檔時回傳 UNREADABLE */
  changedTicketDueDate(ticket: string, now: Date): string | Unreadable | null
  changeExpiredPassword(
    ticket: string,
    next: string,
    now: Date,
  ): { ok: true; dueDate: string } | { ok: false; reason: 'ticket' | 'history' }
  /**
   * 完成強制變更：作廢臨時通行並回傳使用者 id（之後由頁面呼叫 useAuth().signIn）；尚未變更密碼或臨時通行已失效時回傳 null。
   * 這次讀不到存檔時丟 LoginStorageError（reason 為 unreadable），不當成臨時通行失效
   */
  completeSignIn(ticket: string, now: Date): number | null
  /** 丟棄臨時通行（強制改密碼頁的「登出」）；不影響任何人的登入狀態 */
  discardTicket(ticket: string): void
  requestReset(email: string, now: Date): { ok: true; token: string; maskedEmail: string } | { ok: false; reason: 'unknown' }
  /**
   * 重設連結的資訊：valid＝可以設定新密碼，used＝已成功重設過；不存在、被重新寄送取代或過期時回傳 null。
   * 這次讀不到存檔（暫時的讀取錯誤）時回傳 { status: 'unreadable' }：還不知道連結是否有效，不可當成失效；讀取恢復時會通知訂閱者重讀
   */
  resetInfo(token: string, now: Date): ResetLink | { status: 'unreadable' } | null
  resetPassword(token: string, next: string, now: Date): { ok: true } | { ok: false; reason: 'token' | 'history' }
  /** 新密碼不可相同的密碼：只有目前密碼一筆（與後端一致，不比對更早的密碼） */
  passwordHistory(userId: number): string[]
  /**
   * 目前密碼（passwords 只有一筆）與上次變更時間（本地時間 ISO，到分鐘）；在這個瀏覽器從未變更過時，變更時間依 now 計算。
   * unreadable 為 true 時這次讀不到存檔（暫時的讀取錯誤），passwords 與 changedAt 是預設值，不可拿來判斷；
   * 讀取恢復時會通知訂閱者重讀
   */
  passwordStatus(userId: number, now: Date): { passwords: string[]; changedAt: string; unreadable: boolean }
  /**
   * 已登入的使用者變更密碼（帳號資訊的「變更密碼」頁）：current 不是目前密碼回 current，next 與目前密碼相同回 history，
   * 兩者都不寫入；無法儲存時丟 LoginStorageError，資料不變（這次讀不到存檔時在比對前就丟，reason 為 unreadable）。成功時作廢這位使用者的強制改密碼通行，回傳新密碼的下次須變更日期。
   */
  changePassword(
    userId: number,
    current: string,
    next: string,
    now: Date,
  ): { ok: true; dueDate: string } | { ok: false; reason: 'current' | 'history' }
  /** 這個頁面寫入成功，或其他分頁改了登入資料時通知；回傳取消訂閱的函式 */
  subscribe(listener: () => void): () => void
}

/** 查得到的重設連結 */
export interface ResetLink {
  status: 'valid' | 'used'
  userId: number
  username: string
  email: string
  /** 連結到期時間（本地時間 ISO，到秒） */
  expiresAt: string
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const LOGIN_STORAGE_KEY = 'eip.login.v1'
export const MAX_ATTEMPTS = 5
export const LOCK_MINUTES = 1
export const RESET_VALID_MINUTES = 30
/** 強制變更密碼的臨時通行有效分鐘數 */
export const TICKET_VALID_MINUTES = 30
/** 讀不到存檔時，每隔多久通知訂閱者重讀一次（有訂閱者時才重試） */
export const READ_RETRY_MS = 1000

/**
 * 無法儲存的原因：full＝儲存空間不足，blocked＝瀏覽器封鎖本機儲存（或其他無法寫入的情況），
 * unreadable＝這次讀不到存檔（暫時的讀取錯誤），沒有可靠的資料可以比對或在上面修改
 */
export type StorageFailure = 'full' | 'blocked' | 'unreadable'

const STORAGE_FAILURE_MESSAGES: Record<StorageFailure, string> = {
  full: '無法儲存，瀏覽器儲存空間不足',
  blocked: '無法儲存，瀏覽器已封鎖本機儲存',
  unreadable: '無法儲存，目前讀不到瀏覽器裡的登入資料，請稍後再試',
}

/** 無法儲存；message 是給使用者看的提示 */
export class LoginStorageError extends Error {
  readonly reason: StorageFailure

  constructor(reason: StorageFailure) {
    super(STORAGE_FAILURE_MESSAGES[reason])
    this.name = 'LoginStorageError'
    this.reason = reason
  }
}

/** 各瀏覽器表示容量不足的例外名稱 */
function isQuotaError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
}

interface StoredAccount {
  /** 目前密碼（只有一筆；舊版最多存 3 筆，第一筆是目前密碼） */
  passwords: string[]
  passwordChangedAt: string
}

interface StoredFailure {
  count: number
  lockedUntil: string | null
  /**
   * 每次寫入都換新的識別碼，用來分辨「同一筆紀錄」：清除後又輸錯，count 與 lockedUntil 可能和舊紀錄一樣。
   * 舊版存下的紀錄沒有這個欄位。
   */
  id?: string
}

interface StoredLogin {
  accounts: Record<string, StoredAccount>
  failures: Record<string, StoredFailure>
  resets: Record<string, { userId: number; expiresAt: string; used: boolean }>
  /** 強制變更密碼的臨時通行：和密碼存在同一筆資料，變更密碼時一次寫入，不會只成功一半 */
  tickets: Record<string, StoredTicket>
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
  /** 到期時間（本地時間 ISO，到秒） */
  expiresAt: string
}

/** 讀不到或格式不對的部分一律回到預設值；舊版留下的 session 欄位不讀取（登入狀態由 useAuth() 保存） */
export function parseStoredLogin(raw: string | null): StoredLogin {
  const empty = (): StoredLogin => ({ accounts: dict(), failures: dict(), resets: dict(), tickets: dict() })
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
        isRecord(item) &&
        typeof item.count === 'number' &&
        (item.lockedUntil === null || typeof item.lockedUntil === 'string') &&
        (item.id === undefined || typeof item.id === 'string'),
    ),
    resets: pick(
      data.resets,
      (item): item is StoredLogin['resets'][string] =>
        isRecord(item) && typeof item.userId === 'number' && typeof item.expiresAt === 'string' && typeof item.used === 'boolean',
    ),
    tickets: pick(
      data.tickets,
      (item): item is StoredTicket =>
        isRecord(item) && typeof item.userId === 'number' && typeof item.changed === 'boolean' && typeof item.expiresAt === 'string',
    ),
  }
}

/** 失敗紀錄的識別碼：只用來分辨是不是同一筆紀錄，不需要安全的亂數 */
const newFailureId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

function memoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) }
}

export interface LoginServiceOptions {
  /**
   * 登入資料存放處（瀏覽器的 localStorage）。沒有（null 或未提供，例如瀏覽器封鎖本機儲存）時改在記憶體運作：
   * 登入、失敗次數、鎖定、臨時通行、重設連結只在目前頁面有效，變更密碼一律以「已封鎖」失敗。
   */
  storage?: StorageLike | null
  createToken?: () => string
  /** 收到其他分頁 storage 事件的對象；預設為瀏覽器的 window（沒有時不接收） */
  events?: EventTarget | null
}

export function createLoginService({
  storage,
  createToken = () => crypto.randomUUID(),
  events = typeof window === 'undefined' ? null : window,
}: LoginServiceOptions = {}): LoginService {
  /**
   * 讀不到存檔時改用的記憶體：沒有 storage（瀏覽器封鎖本機儲存）時一直用它；
   * 有 storage 但這次讀取拋錯時，這次的讀寫用它，下一次讀取再試 storage（#54：暫時的讀取錯誤不可讓整個頁面停在預設資料）。
   * 每段連續讀不到的期間各用一份新的記憶體：讀取恢復時丟掉，下一次讀不到從空的開始，
   * 否則上一段期間記下的失敗次數（之後可能已登入成功並清除）會在下一次讀不到時又出現
   */
  let fallback = memoryStorage()
  /** 最近一次讀取存檔失敗；下一次讀取成功時恢復 */
  let unreadable = false
  /** 讀不到存檔時，定時通知訂閱者重讀，讓開著的畫面在讀取恢復後換回已存的資料 */
  let retryTimer: ReturnType<typeof setTimeout> | null = null

  const listeners = new Set<() => void>()
  const emit = () => {
    for (const listener of [...listeners]) listener()
  }
  const scheduleRetry = () => {
    if (retryTimer || listeners.size === 0) return
    retryTimer = setTimeout(() => {
      retryTimer = null
      emit()
    }, READ_RETRY_MS)
  }
  const stopRetry = () => {
    if (retryTimer) clearTimeout(retryTimer)
    retryTimer = null
  }
  const onStorage = (event: Event) => {
    const key = (event as StorageEvent).key
    if (key === null || key === LOGIN_STORAGE_KEY) emit()
  }

  /**
   * 登入成功、但「清除失敗次數」沒能存下來的帳號，對應登入成功當時讀到的那筆失敗紀錄（序列化後的字串）。
   * 儲存裡仍是同一筆時，這個頁面讀取時當作已清除，下一次任何寫入成功時（儲存恢復後）連同其他修改一起存回；
   * 已經換成其他分頁（或這個分頁之後）寫入的新紀錄就保留，不再清除。
   */
  const pendingClears = new Map<string, string>()

  const parse = () => {
    if (!storage) return parseStoredLogin(fallback.getItem(LOGIN_STORAGE_KEY))
    try {
      const raw = storage.getItem(LOGIN_STORAGE_KEY)
      // 讀取恢復：改回使用存檔，讀不到期間只存在記憶體的資料丟掉（結束這段期間）。已排定的重讀通知照常送出，
      // 讓讀取失敗時顯示提示的畫面知道已經恢復
      if (unreadable) fallback = memoryStorage()
      unreadable = false
      return parseStoredLogin(raw)
    } catch {
      // 讀取時拋錯：這次改用記憶體，下一次讀取再試；開著的畫面定時重讀
      unreadable = true
      scheduleRetry()
      return parseStoredLogin(fallback.getItem(LOGIN_STORAGE_KEY))
    }
  }
  const read = () => {
    const data = parse()
    // 讀不到存檔時，記憶體裡沒有要比對的紀錄：保留待清除的標記，等讀得到存檔時再用實際的紀錄比對
    if (unreadable) return data
    for (const [key, cleared] of pendingClears) {
      const entry = data.failures[key]
      if (entry && JSON.stringify(entry) === cleared) delete data.failures[key]
      // 舊紀錄已不在儲存裡（被清掉或換成新紀錄）：之後不需要再清除
      else pendingClears.delete(key)
    }
    return data
  }
  const write = (data: StoredLogin) => {
    try {
      ;(storage && !unreadable ? storage : fallback).setItem(LOGIN_STORAGE_KEY, JSON.stringify(data))
    } catch (error) {
      throw new LoginStorageError(isQuotaError(error) ? 'full' : 'blocked')
    }
    // 寫入的資料是 read() 從存檔讀出來的，已套用待清除的紀錄；只寫進讀不到期間的記憶體時還沒存回，標記保留
    if (!(storage && unreadable)) pendingClears.clear()
    emit()
  }
  /**
   * 要拿存檔比對或修改、而且結果必須存下來的操作（變更密碼、重設、申請重設連結、完成強制變更）：這次讀不到存檔時，
   * 讀到的是記憶體裡的預設資料，比對結果不可靠（例如正確的舊密碼被判成錯誤），在比對前就回報暫時的讀取錯誤
   */
  const readStored = () => {
    const data = read()
    if (storage && unreadable) throw new LoginStorageError('unreadable')
    return data
  }
  /** 變更密碼必須真的存下來：沒有可用的 storage、或這次讀不到存檔時拒絕，不假裝成功 */
  const requirePersistence = () => {
    if (!storage || unreadable) throw new LoginStorageError('blocked')
  }

  /** 刪除已過期的臨時通行（只改記憶體中的資料，隨下一次寫入保存） */
  const purgeExpiredTickets = (data: StoredLogin, now: Date) => {
    for (const [key, entry] of Object.entries(data.tickets)) {
      if (now.getTime() >= parseLocal(entry.expiresAt).getTime()) delete data.tickets[key]
    }
  }

  /** 仍有效的臨時通行；會先清掉所有過期的臨時通行 */
  const validTicket = (data: StoredLogin, ticket: string, now: Date): StoredTicket | null => {
    purgeExpiredTickets(data, now)
    return data.tickets[ticket] ?? null
  }

  /** 帳號資料；在這個瀏覽器從未變更過密碼時，上次變更時間依 now 計算 */
  const accountOf = (data: StoredLogin, userId: number, now: Date): StoredAccount =>
    data.accounts[String(userId)] ?? { passwords: [INITIAL_PASSWORD], passwordChangedAt: defaultPasswordChangedAt(userId, now) }

  /**
   * 目前密碼（陣列只有一筆）。新密碼只要求不可與目前密碼相同（與後端一致）；
   * 舊版存下的前 3 次密碼仍讀得進來，只取第一筆（目前密碼），下次變更密碼時只存新密碼
   */
  const passwordsOf = (data: StoredLogin, userId: number): string[] =>
    (data.accounts[String(userId)]?.passwords ?? [INITIAL_PASSWORD]).slice(0, 1)

  /** 回傳仍有效的鎖定；鎖定已過期時順便清掉失敗次數 */
  const activeLock = (data: StoredLogin, key: string, now: Date): string | null => {
    const entry = data.failures[key]
    if (!entry?.lockedUntil) return null
    if (now.getTime() < parseLocal(entry.lockedUntil).getTime()) return entry.lockedUntil
    delete data.failures[key]
    return null
  }

  /**
   * 刪除鎖定已到期的失敗紀錄（只改記憶體中的資料，隨下一次寫入保存）。
   * 任何帳號名稱（包含不存在的帳號）都會留下失敗紀錄，鎖定到期後就不再需要，不讓它一直累積。
   */
  const purgeExpiredLocks = (data: StoredLogin, now: Date) => {
    for (const [key, entry] of Object.entries(data.failures)) {
      if (entry.lockedUntil && now.getTime() >= parseLocal(entry.lockedUntil).getTime()) delete data.failures[key]
    }
  }

  const savePassword = (data: StoredLogin, userId: number, next: string, now: Date) => {
    data.accounts[String(userId)] = {
      passwords: [next],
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
      // 讀不到存檔：記憶體裡是預設密碼、沒有鎖定與臨時通行的紀錄，比對結果不可靠（正確的新密碼會被判錯、預設密碼反而通過），
      // 不比對、不計入失敗次數，請使用者稍後再試（#57）
      if (storage && unreadable) return UNREADABLE
      const key = normalizeUsername(username)
      const lockedUntil = activeLock(data, key, now)
      if (lockedUntil) return { status: 'locked', lockedUntil }
      purgeExpiredLocks(data, now)

      const userId = userIdOfUsername(username)
      const account = userId === null ? null : accountOf(data, userId, now)
      if (userId === null || account === null || account.passwords[0] !== password) {
        const count = (data.failures[key]?.count ?? 0) + 1
        if (count >= MAX_ATTEMPTS) {
          const until = toLocalIso(addMinutes(now, LOCK_MINUTES), true)
          data.failures[key] = { count, lockedUntil: until, id: newFailureId() }
          write(data)
          return { status: 'locked', lockedUntil: until }
        }
        data.failures[key] = { count, lockedUntil: null, id: newFailureId() }
        write(data)
        return { status: 'invalid', remaining: MAX_ATTEMPTS - count }
      }

      const cleared = data.failures[key]
      delete data.failures[key]
      if (isPasswordExpired(account.passwordChangedAt, now)) {
        const ticket = createToken()
        // 同一位使用者只保留最新的臨時通行，過期的一併清掉
        purgeExpiredTickets(data, now)
        for (const [key, item] of Object.entries(data.tickets)) if (item.userId === userId) delete data.tickets[key]
        data.tickets[ticket] = { userId, changed: false, expiresAt: toLocalIso(addMinutes(now, TICKET_VALID_MINUTES), true) }
        write(data)
        return { status: 'expired', userId, ticket }
      }
      // 清除失敗次數只是整理資料：寫不進去（例如儲存空間已滿）也照常登入，不能讓正確的密碼登不進去
      try {
        write(data)
      } catch {
        // 這個頁面先從零計算，下次寫入成功時一併存回；只清除這一筆，其他分頁之後寫入的新紀錄要保留
        if (cleared) pendingClears.set(key, JSON.stringify(cleared))
      }
      return { status: 'ok', userId }
    },

    lockState(username, now) {
      const data = read()
      if (storage && unreadable) return UNREADABLE
      const entry = data.failures[normalizeUsername(username)]
      if (!entry?.lockedUntil || now.getTime() >= parseLocal(entry.lockedUntil).getTime()) return null
      return { lockedUntil: entry.lockedUntil }
    },

    ticketUserId(ticket, now) {
      const data = read()
      if (storage && unreadable) return UNREADABLE
      return validTicket(data, ticket, now)?.userId ?? null
    },

    changedTicketDueDate(ticket, now) {
      const data = read()
      if (storage && unreadable) return UNREADABLE
      const entry = validTicket(data, ticket, now)
      if (!entry?.changed) return null
      // 完成變更後帳號一定有儲存的變更時間
      const changedAt = data.accounts[String(entry.userId)]?.passwordChangedAt
      return changedAt ? passwordDueDate(changedAt) : null
    },

    changeExpiredPassword(ticket, next, now) {
      const data = readStored()
      const entry = validTicket(data, ticket, now)
      if (!entry) return { ok: false, reason: 'ticket' }
      if (passwordsOf(data, entry.userId).includes(next)) return { ok: false, reason: 'history' }
      requirePersistence()
      // 新密碼與「已完成變更」在同一次寫入生效：寫入失敗時兩者都不變，可用同一組密碼重試
      savePassword(data, entry.userId, next, now)
      data.tickets[ticket] = { ...entry, changed: true }
      write(data)
      return { ok: true, dueDate: passwordDueDate(toLocalIso(now)) }
    },

    completeSignIn(ticket, now) {
      // 讀不到存檔時記憶體裡沒有臨時通行：不可回報失效（頁面會要求重新登入），先回報暫時的讀取錯誤
      const data = readStored()
      const entry = validTicket(data, ticket, now)
      // 必須先完成密碼變更才能登入
      if (!entry?.changed) return null
      delete data.tickets[ticket]
      write(data)
      return entry.userId
    },

    discardTicket(ticket) {
      const data = read()
      if (!(ticket in data.tickets)) return
      delete data.tickets[ticket]
      write(data)
    },

    requestReset(email, now) {
      const userId = userIdOfEmail(email)
      if (userId === null) return { ok: false, reason: 'unknown' }
      // 讀不到存檔時不建立連結：只寫進記憶體的連結在讀取恢復後就查不到，不能回報已寄出
      const data = readStored()
      // 同一帳號只保留最新的連結
      for (const [token, reset] of Object.entries(data.resets)) if (reset.userId === userId) delete data.resets[token]
      const token = createToken()
      data.resets[token] = { userId, expiresAt: toLocalIso(addMinutes(now, RESET_VALID_MINUTES), true), used: false }
      write(data)
      return { ok: true, token, maskedEmail: maskEmail(emailOf(userId)) }
    },

    resetInfo(token, now) {
      const data = read()
      // 讀不到存檔：讀不到期間不會建立連結（requestReset 會拒絕），記憶體裡查不到不代表連結失效
      if (storage && unreadable) return { status: 'unreadable' }
      // 已成功重設過的連結：重新整理時讓頁面恢復「密碼已重設」
      const used = data.resets[token]?.used ? data.resets[token] : null
      const reset = used ?? validReset(data, token, now)
      if (!reset) return null
      return {
        status: used ? 'used' : 'valid',
        userId: reset.userId,
        username: usernameOf(reset.userId),
        email: emailOf(reset.userId),
        expiresAt: reset.expiresAt,
      }
    },

    resetPassword(token, next, now) {
      const data = readStored()
      const reset = validReset(data, token, now)
      if (!reset) return { ok: false, reason: 'token' }
      if (passwordsOf(data, reset.userId).includes(next)) return { ok: false, reason: 'history' }
      requirePersistence()
      savePassword(data, reset.userId, next, now)
      reset.used = true
      delete data.failures[usernameOf(reset.userId)]
      // 已用新密碼重設：這個帳號還沒完成或已完成的強制改密碼通行都作廢（和新密碼同一次寫入，失敗時都不變）
      for (const [key, ticket] of Object.entries(data.tickets)) if (ticket.userId === reset.userId) delete data.tickets[key]
      write(data)
      return { ok: true }
    },

    passwordHistory(userId) {
      return passwordsOf(read(), userId)
    },

    passwordStatus(userId, now) {
      const account = accountOf(read(), userId, now)
      return { passwords: account.passwords.slice(0, 1), changedAt: account.passwordChangedAt, unreadable }
    },

    changePassword(userId, current, next, now) {
      const data = readStored()
      const passwords = passwordsOf(data, userId)
      if (passwords[0] !== current) return { ok: false, reason: 'current' }
      if (passwords.includes(next)) return { ok: false, reason: 'history' }
      requirePersistence()
      savePassword(data, userId, next, now)
      // 密碼已換新：這位使用者還沒完成的強制改密碼通行一併作廢（同一次寫入，失敗時都不變）
      for (const [key, ticket] of Object.entries(data.tickets)) if (ticket.userId === userId) delete data.tickets[key]
      write(data)
      return { ok: true, dueDate: passwordDueDate(toLocalIso(now)) }
    },

    subscribe(listener) {
      if (listeners.size === 0) events?.addEventListener('storage', onStorage)
      listeners.add(listener)
      // 讀不到存檔時才開始看的畫面，也要定時重讀
      if (unreadable) scheduleRetry()
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) {
          events?.removeEventListener('storage', onStorage)
          stopRetry()
        }
      }
    },
  }
}
