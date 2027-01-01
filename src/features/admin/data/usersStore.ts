import { isApiEnabled } from '../../../lib/api/client'
import type { Role } from '../../../types'
import { employeesApiBackend } from './employeesApi'
import {
  ADMIN_ONLY_TEXT,
  ADMIN_ROLE_ONLY_TEXT,
  applyDraft,
  canEnable,
  canManageUser,
  draftFromUser,
  mergeDraft,
  validateUserDraft,
  type DraftCheckOptions,
  type DraftErrors,
} from './rules'
import { newUserUid, nextUserId, toRecord, usersFromRecord } from './storage'
import type { AdminUser, AdminUserStatus, UserDraft } from './types'

/**
 * 人員資料的存放與寫入入口。資料存在 IndexedDB（資料庫 eip-admin、物件倉庫 users、一筆 key 為 list 的 { version: 1, users }）。
 * 新增、編輯、啟用、停用與第一次寫入種子資料都在同一筆 readwrite 交易裡「讀取最新存檔 → 檢查規則與操作目標 → 寫入」；
 * 瀏覽器讓同一個倉庫的 readwrite 交易依序執行，兩個分頁同時送出時，後執行的一方一定讀得到先執行的一方寫入的結果。
 * （localStorage 不行：各分頁的 localStorage 是各自的快取，其他分頁寫入後要過一下子才同步過來，就算加鎖也會讀到舊值。）
 * 寫入成功後以 BroadcastChannel 通知其他分頁重新讀取。瀏覽器沒有或封鎖 IndexedDB 時改用只存在這個分頁的記憶體。
 */

export const DB_NAME = 'eip-admin'
export const DB_STORE = 'users'
export const RECORD_KEY = 'list'
export const CHANNEL_NAME = 'eip-admin-users'

export const GONE_TEXT = '這位人員已不存在，或人員資料已被其他分頁重設，這次的變更沒有儲存'
export const OPEN_FAILED_TEXT = '無法開啟瀏覽器的資料庫，這次的變更沒有儲存，請稍後再試一次'
/** 重新開啟資料庫（連線被關閉後、或已用過 IndexedDB 的分頁再次進入後臺）的最多次數與間隔 */
export const REOPEN_TRIES = 10
export const REOPEN_DELAY_MS = 300
/**
 * 一次開啟最多等多久。資料庫刪除被其他分頁的舊連線擋住時，開啟要求會一直排隊、不回報成功也不回報錯誤，
 * 超過這個時間就當作這次開不了（不再重試：已經等得夠久），讓畫面顯示讀取失敗與「重試」
 */
export const OPEN_TIMEOUT_MS = REOPEN_TRIES * REOPEN_DELAY_MS
/**
 * 整段重連（含每次開啟的等待與重試間隔）最多等多久。每次開啟都要等很久才失敗時，只限制次數會讓整段拖到半分鐘以上，
 * 期間送出的儲存也跟著等；超過就當作開不了，讓畫面提供「重試」
 */
export const RECONNECT_LIMIT_MS = 2 * REOPEN_TRIES * REOPEN_DELAY_MS

export const LOADING_TEXT = '人員資料還在載入，請稍後再試一次'

/** 寫入失敗的原因（容量已滿與其他錯誤分開說明） */
export function saveFailedText(error: unknown): string {
  return error instanceof DOMException && error.name === 'QuotaExceededError'
    ? '瀏覽器儲存空間已滿，這次的變更沒有儲存，請清出空間後再試一次'
    : '瀏覽器拒絕寫入，這次的變更沒有儲存，請稍後再試一次'
}

/** 規則或目標檢查沒通過 */
export type UpdateRefusal =
  | { ok: false; kind: 'invalid'; errors: DraftErrors }
  /** 目標已不存在，或 id 已被重設後的另一位人員使用 */
  | { ok: false; kind: 'gone'; reason: string }
  /** 沒有權限、主管衝突等 */
  | { ok: false; kind: 'blocked'; reason: string }

/**
 * 一次更新：由最新資料算出新的清單，或拒絕。empty 代表還沒有存檔（latest 是種子資料）；
 * write 為 false 時不寫入（只讀取）
 */
export type UpdateStep<T> = (
  latest: AdminUser[],
  info: { empty: boolean },
) => { ok: true; users: AdminUser[]; value: T; write?: boolean } | UpdateRefusal

export type UpdateOutcome<T> = (
  | { ok: true; value: T }
  | UpdateRefusal
  /** 檢查通過但沒有寫進儲存，資料維持原樣 */
  | { ok: false; kind: 'saveFailed'; reason: string }
) & {
  /**
   * 畫面該顯示的最新資料，一定是成功讀到的完整名單（或這次交易寫入的新清單）：成功時是新清單，失敗時是儲存裡原本的資料；
   * 讀不到時沒有，不會用較早讀到的名單代替
   */
  latest?: AdminUser[]
  /**
   * 後端模式寫入已確認成功、但之後重讀名單失敗（沒有 latest）時，後端已確認的那一筆變更：
   * 版面把它套在畫面目前的名單上，並提示完整名單可能不是最新的
   */
  change?: ConfirmedChange
}

/** 編輯可以改的欄位（Email 不能改，狀態由停用、啟用改） */
export type EditedFields = Partial<Pick<AdminUser, 'name' | 'role' | 'department' | 'jobTitle' | 'phone'>>

/**
 * 後端已確認的一筆變更：新增帶後端回傳的人員；編輯只帶這次送出的欄位（值用後端回傳的）；停用、啟用只帶目標與新狀態。
 * 編輯不帶整筆人員：回傳的其他欄位（例如狀態）是編輯當時的值，期間若已套用較新的停用，不能被它蓋回去
 */
export type ConfirmedChange =
  | { kind: 'add'; user: AdminUser }
  | { kind: 'update'; id: number; uid: string; fields: EditedFields }
  | { kind: 'status'; id: number; uid: string; status: AdminUserStatus }

/**
 * 把已確認的變更套在名單上：新增依 id 取代或加在最後；編輯只改同一位人員（id 與 uid 都相同）這次送出的欄位；
 * 停用、啟用只改同一位人員的狀態
 */
export function applyChange(users: AdminUser[], change: ConfirmedChange): AdminUser[] {
  if (change.kind === 'add') {
    const { user } = change
    return users.some((item) => item.id === user.id) ? users.map((item) => (item.id === user.id ? user : item)) : [...users, user]
  }
  const patch = change.kind === 'update' ? change.fields : { status: change.status }
  return users.map((item) => (item.id === change.id && item.uid === change.uid ? { ...item, ...patch } : item))
}

/**
 * 通知訂閱者的事件：changed 代表資料可能變了（其他分頁寫入、資料庫被清除後重新連上），要重讀；
 * unreadable 代表連線被關閉後重連用完仍開不了，畫面上的資料可能已經不是最新的；
 * forbidden 代表後端拒絕讀取（403，只有後端模式會發生），畫面上不應再顯示人員資料
 */
export type BackendEvent = 'changed' | 'unreadable' | 'forbidden'

/**
 * 只有後端模式用得到、不屬於人員資料的寫入資訊：新增時的初始密碼（員工編號隨 AdminUser.employeeNo 送出）。
 * 只在這次請求裡使用，不寫進任何儲存
 */
export interface WriteExtras {
  password?: string
  /**
   * 後端模式每次要讀名單之前呼叫（寫入前、寫入後、失敗後的重讀）。
   * 後端的請求不保證依送出順序完成，版面用最後一次讀取送出的時間點判斷結果的新舊，而不是交易開始的時間
   */
  onRead?: () => void
}

/**
 * 重設密碼的結果；errors.password 顯示在新密碼欄下方，reason 顯示在對話框裡。
 * latest 是重設前重讀到的名單（讀不到時沒有），版面用它更新列表，例如移除已被刪除的人員
 */
export type ResetPasswordResult = ({ ok: true } | { ok: false; reason: string; errors?: { password?: string } }) & { latest?: AdminUser[] }

/** 存放人員資料的地方：IndexedDB，或只存在記憶體（瀏覽器封鎖時與測試） */
export interface UsersBackend {
  /** false 代表資料只存在這個分頁的記憶體 */
  persistent: boolean
  /** true 代表資料來自後端（後端模式，見 employeesApi），寫入會送到後端；沒設定視為 false */
  apiMode?: boolean
  /** 讀取目前的人員清單（沒有存檔時為種子資料） */
  read: () => Promise<AdminUser[]>
  /** 在一筆交易裡讀取最新存檔、執行 step、寫入；不會拋錯。extras 只有後端模式使用，其他 backend 忽略 */
  transact: <T>(step: UpdateStep<T>, extras?: WriteExtras) => Promise<UpdateOutcome<T>>
  /** 重設別人的密碼；只有後端模式提供，示範模式沒有（對話框顯示尚未開放） */
  resetPassword?: (target: { id: number; uid: string }, password: string) => Promise<ResetPasswordResult>
  /** 其他分頁寫入成功、或背景重連的結果出來時通知 */
  subscribe: (listener: (event: BackendEvent) => void) => () => void
  close: () => void
}

/** 由存檔與 step 算出結果與要寫入的存檔（undefined 代表不寫入） */
export function decide<T>(record: unknown, step: UpdateStep<T>): { outcome: UpdateOutcome<T>; write?: unknown } {
  const latest = usersFromRecord(record)
  const result = step(latest, { empty: record === undefined })
  if (!result.ok) return { outcome: { ...result, latest } }
  const outcome: UpdateOutcome<T> = { ok: true, value: result.value, latest: result.users }
  return result.write === false ? { outcome } : { outcome, write: toRecord(result.users) }
}

/** 第一次開啟、還沒有存檔時寫入種子資料，讓其他分頁讀到同一份；已有存檔時只讀取 */
export const seedStep: UpdateStep<null> = (latest, { empty }) => ({ ok: true, users: latest, value: null, write: empty })

/** 存在記憶體的存檔，可讓多個 backend 共用（測試用它模擬同一個瀏覽器的多個分頁） */
export interface RecordCell {
  record: unknown
  /** 設定時寫入以這個錯誤失敗（測試用） */
  failWrites?: unknown
}

/**
 * 記憶體版：交易依序執行。瀏覽器封鎖 IndexedDB 時以 persistent: false 使用；
 * 測試以共用的 cell 與 emit() 模擬其他分頁寫入後的通知
 */
export function recordBackend(
  cell: RecordCell = { record: undefined },
  persistent = false,
): UsersBackend & { emit: (event?: BackendEvent) => void } {
  const listeners = new Set<(event: BackendEvent) => void>()
  let queue: Promise<unknown> = Promise.resolve()
  const enqueue = <T>(task: () => T): Promise<T> => {
    const run = queue.then(task)
    queue = run.catch(() => undefined)
    return run
  }
  return {
    persistent,
    read: () => enqueue(() => usersFromRecord(cell.record)),
    transact: <T>(step: UpdateStep<T>) =>
      enqueue((): UpdateOutcome<T> => {
        const { outcome, write } = decide(cell.record, step)
        if (write === undefined) return outcome
        if (cell.failWrites) {
          return { ok: false, kind: 'saveFailed', reason: saveFailedText(cell.failWrites), latest: usersFromRecord(cell.record) }
        }
        cell.record = structuredClone(write)
        return outcome
      }),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    emit: (event = 'changed') => listeners.forEach((listener) => listener(event)),
    close: () => listeners.clear(),
  }
}

/** 開啟資料庫等太久（見 OPEN_TIMEOUT_MS） */
class OpenTimeoutError extends Error {}

/**
 * 確定開不了：瀏覽器封鎖 IndexedDB 時開啟會得到 SecurityError（例如封鎖網站資料、不允許儲存的來源），
 * 舊版 Firefox 無痕視窗會得到 InvalidStateError。只有這些才讓頁面改用記憶體；
 * 其他錯誤（逾時、清除網站資料還沒結束時的 AbortError、UnknownError 等）都可能等一下就能開，算暫時開不了
 */
function isRefusedOpenError(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'SecurityError' || error.name === 'InvalidStateError')
}

/** 經過時間用單調時鐘計算，系統時間被往回調時重連期限不會被拉長 */
const now = () => performance.now()

/** 第一次開啟只是暫時開不了：這次讀取失敗，由畫面提供「重試」，還不決定這個頁面用哪一種存放方式 */
export const FIRST_OPEN_PENDING_TEXT = '瀏覽器的資料庫暫時開不了'

/** 開啟資料庫。超過 timeout（預設 OPEN_TIMEOUT_MS）還沒結果就失敗；之後才開好的連線直接關掉，不留著擋住其他分頁 */
function openDatabase(factory: IDBFactory, timeout = OPEN_TIMEOUT_MS): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, 1)
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      reject(new OpenTimeoutError('開啟資料庫逾時'))
    }, timeout)
    request.onupgradeneeded = () => request.result.createObjectStore(DB_STORE)
    request.onsuccess = () => {
      clearTimeout(timer)
      if (timedOut) request.result.close()
      else resolve(request.result)
    }
    request.onerror = () => {
      clearTimeout(timer)
      reject(request.error ?? new Error('無法開啟資料庫'))
    }
  })
}

/**
 * 開啟資料庫，失敗時稍等再試，最多 tries 次，整段最多到 deadline（預設從現在起 RECONNECT_LIMIT_MS）。
 * Chrome 清除網站資料還沒結束前開啟會得到 AbortError，等一下就能開；每次開啟的等待不超過剩下的時間。
 * stop() 為 true 時不再重試（例如後臺已離開、也沒有等著完成的交易）
 */
function openWithRetry(
  factory: IDBFactory,
  tries: number,
  stop: () => boolean = () => false,
  deadline = now() + RECONNECT_LIMIT_MS,
): Promise<IDBDatabase> {
  return openDatabase(factory, Math.min(OPEN_TIMEOUT_MS, deadline - now())).catch((error: unknown) => {
    if (tries <= 1 || stop() || error instanceof OpenTimeoutError || now() + REOPEN_DELAY_MS >= deadline) throw error
    return new Promise<void>((resolve) => setTimeout(resolve, REOPEN_DELAY_MS)).then(() =>
      stop() ? Promise.reject(error) : openWithRetry(factory, tries - 1, stop, deadline),
    )
  })
}

/** BroadcastChannel 的最小介面 */
export type TabChannel = Pick<BroadcastChannel, 'postMessage' | 'addEventListener' | 'removeEventListener' | 'close'>

function openChannel(): TabChannel | null {
  try {
    return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME)
  } catch {
    return null
  }
}

/**
 * IndexedDB 版。資料庫被刪除（例如清除網站資料）時關閉連線並通知訂閱者重讀：重讀會等刪除完成後重新開啟，得到種子資料。
 * first 是已開好的連線；null 代表第一次讀寫時才開啟（開啟時同樣有限次數重試）
 */
export function indexedDbBackend(factory: IDBFactory, first: IDBDatabase | null, channel: TabChannel | null = openChannel()): UsersBackend {
  let database: Promise<IDBDatabase> | null = null
  /** 目前這一輪共用重連的期限（從它開始起算 RECONNECT_LIMIT_MS），跟哪一筆讀寫先觸發無關 */
  let roundDeadline = 0
  /**
   * 連線失效（close、versionchange，或開交易時才發現已關閉）後還沒通知訂閱者重讀：背景重連用完時通知 unreadable，
   * 但仍保留這個標記，之後任何一輪重連（例如儲存觸發的下一輪）開好時由 flushReread 通知 changed，
   * 畫面重讀後清掉「名單可能不是最新的」提示
   */
  let needsReread = false
  /** 目前使用的連線；舊連線晚到的事件不清掉新開的連線 */
  let current: IDBDatabase | null = null
  const listeners = new Set<(event: BackendEvent) => void>()
  const notify = (event: BackendEvent) => listeners.forEach((listener) => listener(event))
  const onMessage = () => notify('changed')
  channel?.addEventListener('message', onMessage)
  /** 還沒完成的交易數。close() 時還有交易在排隊（例如儲存中離開後臺），等最後一筆完成、送出通知後才關閉 channel 與連線 */
  let pending = 0
  let closed = false
  const shutdown = () => {
    channel?.removeEventListener('message', onMessage)
    channel?.close()
    void database?.then(
      (db) => db.close(),
      () => undefined,
    )
  }
  /** 通知其他分頁重讀。通知失敗（例如 channel 已關閉）不影響這筆交易的結果，其他分頁回到前景時仍會重讀 */
  const announce = () => {
    try {
      channel?.postMessage('changed')
    } catch {
      // 資料已經寫入，只是這次沒通知到
    }
  }
  /**
   * 丟掉失效的連線。只有它仍是目前的連線時才清除：其他操作可能已經開始重新連線，不能把進行中的重連蓋掉（否則會開出兩條連線）。
   * 回傳是否清除了目前的連線
   */
  const invalidate = (db: IDBDatabase) => {
    db.close()
    if (current !== db) return false
    current = null
    database = null
    return true
  }
  // 資料庫被刪除（versionchange），或連線被瀏覽器關閉（close：例如 Chrome 清除網站資料時直接中斷連線）時，
  // 關閉這條連線並在背景重新開啟、通知訂閱者重讀，讀到種子資料，不會拿已關閉的連線寫入而失敗。
  // 重連用完仍開不了時通知 unreadable，讓畫面說明名單可能不是最新的，不默默留著舊名單；重讀通知（changed）由開好連線的那一輪送出
  const watch = (db: IDBDatabase) => {
    const drop = () => {
      if (invalidate(db) && !closed) {
        needsReread = true
        connect().catch(() => notify('unreadable'))
      }
    }
    db.onversionchange = drop
    db.onclose = drop
    current = db
    return db
  }
  /**
   * 需要重讀、已經連上、而且沒有讀寫在等時才通知 changed。有讀寫在等（例如重連期間按下的儲存）時，等它們都完成才通知：
   * 畫面重讀的交易排在儲存之後，讀到的是存好的名單；先通知的話，重讀拿到較大的號碼卻讀到儲存前的資料，儲存的結果反而被畫面丟掉
   */
  const flushReread = () => {
    if (!needsReread || pending > 0 || current === null || closed) return
    needsReread = false
    notify('changed')
  }
  database = first ? Promise.resolve(watch(first)) : null
  /**
   * 取得連線。背景重連、讀取與儲存都等同一個 Promise，它涵蓋整段有限次數的重試（包含等待間隔），
   * 所以清除網站資料期間按下儲存，會等重連完成後才寫入，不會在第一次開啟失敗時就回報失敗。
   * 後臺已離開、也沒有等著完成的交易時不再重試。
   * 每一輪共用重連有自己的期限（roundDeadline）；deadline 是呼叫者自己最多等到什麼時候，超過就不再等（重連照常在背景繼續）。
   * 較晚加入的呼叫者，共用的這一輪可能比它的期限先結束：它還有時間的話馬上開始新的一輪（新一輪的第一次開啟不必等重試間隔），
   * 不被前一筆的期限提早中止。後臺已離開但這筆讀寫還在等（例如儲存中切到其他頁面）時照樣繼續，完成後才關閉連線與通知通道
   */
  const connect = (deadline = now() + RECONNECT_LIMIT_MS): Promise<IDBDatabase> => {
    const remaining = deadline - now()
    if (remaining <= 0) return Promise.reject(new OpenTimeoutError('開啟資料庫逾時'))
    if (!database) {
      roundDeadline = now() + RECONNECT_LIMIT_MS
      database = openWithRetry(factory, REOPEN_TRIES, () => closed && pending === 0, roundDeadline).then(
        (db) => {
          watch(db)
          flushReread()
          return db
        },
        (error: unknown) => {
          database = null
          throw error
        },
      )
    }
    const shared = database
    const joinedLater = deadline > roundDeadline
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new OpenTimeoutError('開啟資料庫逾時')), remaining)
      shared.then(
        (db) => {
          clearTimeout(timer)
          resolve(db)
        },
        (error: unknown) => {
          clearTimeout(timer)
          if (joinedLater && !(closed && pending === 0) && deadline - now() > 0) resolve(connect(deadline))
          else reject(error)
        },
      )
    })
  }

  /**
   * 一次讀寫。連線已被瀏覽器關閉、但還沒收到 close 事件時（例如剛清除網站資料），開交易會丟出 InvalidStateError：
   * 這時丟掉舊連線、走同一條重連（包含有限次數重試）再試一次，不讓使用者的第一次儲存白白失敗。
   * 再試一次沿用這筆讀寫剩下的等待時間（deadline），整筆最多等 RECONNECT_LIMIT_MS，不會因為再試而重新計時。
   * 拿到連線時已經超過這筆的期限（開好的事件比逾時計時器先被處理）就不開交易，超過期限的讀寫一律不再開始寫入。
   * 交易已經開始後失敗就不重送（可能已經寫入）
   */
  const attempt = <T>(mode: IDBTransactionMode, step: UpdateStep<T>, retry: boolean, deadline: number): Promise<UpdateOutcome<T>> =>
    connect(deadline).then(
      (db) =>
        new Promise<UpdateOutcome<T>>((resolve) => {
          if (now() >= deadline) {
            resolve({ ok: false, kind: 'saveFailed', reason: OPEN_FAILED_TEXT })
            return
          }
          let transaction: IDBTransaction
          try {
            transaction = db.transaction(DB_STORE, mode)
          } catch (error) {
            // 開交易時才發現連線已關閉（close 事件還沒到）：和收到 close 一樣，之後重連開好時要通知畫面重讀
            if (invalidate(db)) needsReread = true
            if (retry && error instanceof DOMException && error.name === 'InvalidStateError') resolve(attempt(mode, step, false, deadline))
            else resolve({ ok: false, kind: 'saveFailed', reason: saveFailedText(error) })
            return
          }
          const store = transaction.objectStore(DB_STORE)
          let outcome: UpdateOutcome<T> | undefined
          let latest: AdminUser[] | undefined
          let wrote = false
          const request = store.get(RECORD_KEY)
          request.onsuccess = () => {
            const decided = decide(request.result, step)
            latest = usersFromRecord(request.result)
            outcome = decided.outcome
            if (decided.write === undefined) return
            try {
              store.put(decided.write, RECORD_KEY)
              wrote = true
            } catch (error) {
              outcome = { ok: false, kind: 'saveFailed', reason: saveFailedText(error), latest }
              transaction.abort()
            }
          }
          transaction.oncomplete = () => {
            resolve(outcome ?? { ok: false, kind: 'saveFailed', reason: OPEN_FAILED_TEXT })
            if (wrote) announce()
          }
          transaction.onabort = () => {
            if (outcome && !outcome.ok && outcome.kind === 'saveFailed') resolve(outcome)
            else resolve({ ok: false, kind: 'saveFailed', reason: saveFailedText(transaction.error), latest })
          }
        }),
      (): UpdateOutcome<T> => ({ ok: false, kind: 'saveFailed', reason: OPEN_FAILED_TEXT }),
    )

  const run = <T>(mode: IDBTransactionMode, step: UpdateStep<T>): Promise<UpdateOutcome<T>> => {
    pending++
    return attempt(mode, step, true, now() + RECONNECT_LIMIT_MS).finally(() => {
      pending--
      if (closed && pending === 0) shutdown()
      else flushReread()
    })
  }

  const readStep: UpdateStep<AdminUser[]> = (latest) => ({ ok: true, users: latest, value: latest, write: false })
  return {
    persistent: true,
    read: () => run('readonly', readStep).then((outcome) => (outcome.ok ? outcome.value : Promise.reject(new Error(OPEN_FAILED_TEXT)))),
    transact: (step) => run('readwrite', step),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    close: () => {
      if (closed) return
      closed = true
      listeners.clear()
      if (pending === 0) shutdown()
    },
  }
}

function browserIndexedDb(): IDBFactory | null {
  try {
    return typeof indexedDB === 'undefined' ? null : indexedDB
  } catch {
    return null
  }
}

/**
 * 每次開啟時才取得瀏覽器的 IndexedDB。已成功用過 IndexedDB 的分頁再次進入後臺時使用：
 * 這時暫時取不到（例如存取 indexedDB 拋出 SecurityError）只算這次開啟失敗、照常有限次數重試，不改用記憶體
 */
const browserIndexedDbOnOpen = {
  open: (name: string, version?: number) => {
    const factory = browserIndexedDb()
    if (!factory) throw new DOMException('無法使用瀏覽器的資料庫', 'SecurityError')
    return factory.open(name, version)
  },
} as IDBFactory

/**
 * 瀏覽器沒有或封鎖 IndexedDB 時的資料：整個頁面共用一份，離開後臺再回來仍在，重新整理或關閉分頁才消失
 * （每次進入後臺都開新的記憶體會讓資料在切到其他模組後就不見）
 */
export const pageMemoryCell: RecordCell = { record: undefined }
export const pageMemoryBackend = () => recordBackend(pageMemoryCell)
/**
 * 這個頁面用哪一種存放方式，由第一次開啟的結果決定（firstOpen 為 true 代表 IndexedDB、false 代表記憶體；
 * null 代表第一次只是暫時開不了，還沒決定，下一次進入或按「重試」時重新判斷）。
 * 第一次就改用記憶體時維持到重新整理：之後 IndexedDB 就算能開了也不切回去，
 * 否則記憶體裡的修改會從清單消失，也和「只保留到關閉或重新整理這個分頁」的說明不符
 */
export const pageMemory: { active: boolean; firstOpen: Promise<boolean | null> | null } = { active: false, firstOpen: null }
const fallBackToMemory = () => {
  pageMemory.active = true
  return pageMemoryBackend()
}

/** 開啟瀏覽器的 IndexedDB；沒有或被封鎖時改用整個頁面共用的記憶體；第一次只是暫時開不了時拋錯（畫面顯示「重試」） */
export async function openBrowserBackend(): Promise<UsersBackend> {
  if (pageMemory.active) return pageMemoryBackend()
  // 同一個頁面由第一次開啟的結果決定：之後（包含同時發生的，例如開發模式 StrictMode 重複掛載）都等第一次的結果，
  // 第一次確定開不了（例如封鎖）就一律用記憶體，不會一個用記憶體、一個用 IndexedDB。
  // 第一次只是暫時開不了（逾時、清除網站資料還沒結束、UnknownError 等封鎖以外的錯誤）時不決定：這次讀取失敗、畫面顯示「重試」，
  // 否則一次暫時的失敗就讓整個分頁只改記憶體，重新整理後修改消失
  const first = pageMemory.firstOpen
  if (!first) {
    const factory = browserIndexedDb()
    if (!factory) return fallBackToMemory()
    const opening = openDatabase(factory)
    const decided = opening.then(
      () => true,
      (error: unknown) => (isRefusedOpenError(error) ? false : null),
    )
    pageMemory.firstOpen = decided
    void decided.then((result) => {
      if (result === null && pageMemory.firstOpen === decided) pageMemory.firstOpen = null
    })
    try {
      return indexedDbBackend(factory, await opening)
    } catch (error) {
      if (isRefusedOpenError(error)) return fallBackToMemory()
      throw new Error(FIRST_OPEN_PENDING_TEXT, { cause: error })
    }
  }
  const result = await first
  if (result === null) throw new Error(FIRST_OPEN_PENDING_TEXT)
  if (!result) return pageMemoryBackend()
  // 第一次成功過：再次進入時就算暫時開不了（例如清除網站資料還沒結束、存取 indexedDB 暫時拋錯）也不改用記憶體，
  // 在第一次讀寫時才開啟並有限次數重試，否則之後的修改都只存在記憶體，重新整理就消失
  return indexedDbBackend(browserIndexedDbOnOpen, null)
}

/** 設定了後端網址時讀後端的員工（唯讀），否則用瀏覽器的 IndexedDB */
export function openUsersBackend(): Promise<UsersBackend> {
  return isApiEnabled() ? Promise.resolve(employeesApiBackend()) : openBrowserBackend()
}

/** AdminLayout 取得 backend 的地方；測試換成共用記憶體的版本 */
export const usersBackendSource: { open: () => Promise<UsersBackend> } = { open: openUsersBackend }

/** 找出操作目標：id 相同且 uid 相同（uid 省略時只比 id）；找不到回傳 null */
export function findTarget(users: AdminUser[], id: number, uid?: string): AdminUser | null {
  const user = users.find((item) => item.id === id)
  return user && (!uid || user.uid === uid) ? user : null
}

/**
 * 新增人員：以最新資料檢查欄位與主管規則，通過時給新的 id 與 uid。
 * options 是後端模式的檢查（電話格式、員工編號、初始密碼）；後端模式的 id 與 uid 由後端回傳的員工取代
 */
export function addUserStep(draft: UserDraft, actorRole: Role, options?: DraftCheckOptions): UpdateStep<AdminUser> {
  return (latest) => {
    const errors = validateUserDraft(draft, latest, undefined, options)
    if (draft.role === 'admin' && actorRole !== 'admin') errors.role = ADMIN_ROLE_ONLY_TEXT
    if (Object.keys(errors).length > 0) return { ok: false, kind: 'invalid', errors }
    const user = applyDraft(draft, { id: nextUserId(latest), uid: newUserUid(), status: 'active' })
    return { ok: true, users: [...latest, user], value: user }
  }
}

/**
 * 編輯人員：目標要仍是同一位（uid 相同）且操作者能變更；只套用 draft 與 original 不同的欄位，
 * 不能變更自己的角色與部門（人資部主管改掉就會失去後臺權限）
 */
export function updateUserStep(
  target: { id: number; uid?: string },
  draft: UserDraft,
  original: UserDraft,
  actor: { id: number; role: Role },
  options?: DraftCheckOptions,
): UpdateStep<AdminUser> {
  return (latest) => {
    const existing = findTarget(latest, target.id, target.uid)
    if (!existing) return { ok: false, kind: 'gone', reason: GONE_TEXT }
    if (!canManageUser(actor.role, existing)) return { ok: false, kind: 'blocked', reason: ADMIN_ONLY_TEXT }
    const merged = mergeDraft(original, draft, draftFromUser(existing))
    // 後端模式的 Email 是登入帳號，不能修改：舊草稿（Email 欄唯讀前留下的）改過的 Email 也不採用
    if (options?.apiMode) merged.email = existing.email
    if (existing.id === actor.id) {
      merged.role = existing.role
      merged.department = existing.department ?? ''
    }
    const errors = validateUserDraft(merged, latest, existing, options)
    if (merged.role === 'admin' && actor.role !== 'admin') errors.role = ADMIN_ROLE_ONLY_TEXT
    if (Object.keys(errors).length > 0) return { ok: false, kind: 'invalid', errors }
    const user = applyDraft(merged, existing)
    return { ok: true, users: latest.map((item) => (item.id === existing.id ? user : item)), value: user }
  }
}

/** 停用或啟用：目標要仍是同一位且操作者能變更；啟用時套用主管唯一規則 */
export function statusStep(target: { id: number; uid: string }, status: AdminUserStatus, actorRole: Role): UpdateStep<null> {
  return (latest) => {
    const user = findTarget(latest, target.id, target.uid)
    if (!user) return { ok: false, kind: 'gone', reason: GONE_TEXT }
    if (!canManageUser(actorRole, user)) return { ok: false, kind: 'blocked', reason: ADMIN_ONLY_TEXT }
    if (status === 'active') {
      const result = canEnable(user, latest)
      if (!result.ok) return { ok: false, kind: 'blocked', reason: `${result.reason}，請先調整後再啟用` }
    }
    return { ok: true, users: latest.map((item) => (item.id === user.id ? { ...item, status } : item)), value: null }
  }
}
