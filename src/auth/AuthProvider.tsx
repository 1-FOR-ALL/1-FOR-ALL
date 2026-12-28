import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ApiError, isApiEnabled } from '../lib/api/client'
import { readLocalPreference, writeLocalPreference } from '../lib/localPreferences'
import { mockUsers } from '../mocks/users'
import {
  API_SESSION_KEY,
  clearApiSession,
  clearApiSessionOnSignOut,
  dropUnpersistedApiSession,
  isApiSessionPersisted,
  readApiSession,
  readApiSessionState,
  readSharedApiSessionState,
  requestApiSessionCheck,
  subscribeApiSession,
  tokenFingerprint,
  updateApiSessionUser,
} from './apiSession'
import {
  fetchCurrentUser,
  onRejectionPending,
  onSessionRejected,
  reportRejectedToken,
  setRequestIdentity,
  settlePendingRejection,
} from './authApi'
import { AuthContext } from './authContext'
import { beginUnconfirmedRedirect, settleUnconfirmedRedirect } from './signInRedirect'
import {
  clearSignedOut,
  markSignedInThisPageOnly,
  markSignedOut,
  signOutRecord,
  signOutState,
  updateSignOutNote,
  type SignOutNote,
} from './signOutMarker'

/**
 * localStorage 裡存登入者 id 的鍵；舊的開發用切換鍵不再讀取。
 * 只有示範模式使用。改用後端 API 時，共用的登入狀態只看登入憑證那一筆（apiSession 的 API_SESSION_KEY），
 * 登入者 id 從憑證裡取，不讀也不寫這個鍵（登出時仍會順手清掉，避免留下示範模式的舊紀錄）
 */
export const AUTH_STORAGE_KEY = 'eip.auth.v1'

/**
 * 示範模式：id 對得到 mock 使用者。
 * 改用後端 API 時：id 必須是登入憑證（apiSession）裡的登入者，憑證不存在或已到期就視為未登入。
 */
function isKnownUserId(id: number): boolean {
  if (isApiEnabled()) return readApiSession()?.user.id === id
  return mockUsers.some((user) => user.id === id)
}

/** setTimeout 能接受的最長時間（毫秒） */
const MAX_TIMEOUT_MS = 2 ** 31 - 1

/** 存檔內容對應的登入者 id；沒有存檔、不是數字或對不到使用者時視為未登入 */
function userIdOf(stored: string | null): number | null {
  if (stored === null || !/^\d+$/.test(stored)) return null
  const id = Number(stored)
  return isKnownUserId(id) ? id : null
}

/** 共用的登入憑證裡的登入者（後端模式）；沒有、已到期或讀不到時為 null */
function sharedApiUserId(): number | null {
  const state = readSharedApiSessionState()
  return state.status === 'ok' ? state.session.user.id : null
}

/** 讀取存檔的登入者 id；讀不到（瀏覽器拒絕讀取）時也視為未登入 */
function readStoredUserId(): number | null {
  if (isApiEnabled()) return sharedApiUserId()
  return userIdOf(readLocalPreference(AUTH_STORAGE_KEY))
}

/** 這次讀取存檔拋錯：不知道存檔裡是誰，不可當成「沒有登入紀錄」 */
const UNREADABLE = Symbol('unreadable')

function tryReadStoredUserId(): number | null | typeof UNREADABLE {
  if (isApiEnabled()) {
    // 登入者就是共用憑證裡的人。這次沒有確實讀到存檔（讀取拋錯）就算讀不到，即使手上還有先前讀到、仍有效的那一份：
    // 存檔裡可能已是其他分頁換人登入或登出後的內容，不可把舊內容當成這次的讀取結果（呼叫端會維持目前的登入者並排補讀）
    const state = readSharedApiSessionState()
    if (state.status === 'unreadable' || (state.status === 'ok' && !state.verified)) return UNREADABLE
    return state.status === 'ok' ? state.session.user.id : null
  }
  let stored: string | null
  try {
    stored = window.localStorage.getItem(AUTH_STORAGE_KEY)
  } catch {
    return UNREADABLE
  }
  return userIdOf(stored)
}

/**
 * 清除登入存檔，讓其他分頁（storage 事件）與之後新開的分頁都讀到未登入。
 * 瀏覽器拒絕刪除時改寫成空字串（readStoredUserId 視為未登入）。兩種都不行時這個分頁靠登出標記維持登出；
 * 若舊存檔仍讀得到，其他分頁可能仍保持登入，由 otherTabsMayStillBeSignedIn 提示。
 */
function clearStoredUserId() {
  try {
    window.localStorage.removeItem(AUTH_STORAGE_KEY)
  } catch {
    writeLocalPreference(AUTH_STORAGE_KEY, '')
  }
}

/**
 * 這個分頁的登入者：在這個分頁登出過（有登出標記）時一律視為未登入。
 * 登出時刪除存檔可能失敗（瀏覽器拒絕寫入），存檔仍是登出前的人，重新整理不可因此恢復登入。
 */
function readUserIdForThisTab(): number | null {
  // 讀不到登出標記（unknown）時不知道這個分頁有沒有登出：先維持未登入（存檔裡可能是上一位），不寫下任何標記；
  // 載入時的 pageshow 會在讀得到後補讀
  return signOutState() === 'signedIn' ? readStoredUserId() : null
}

/**
 * 是不是 localStorage 的 storage 事件。sessionStorage 的事件（例如同源 iframe 清除 sessionStorage，key 也是 null）
 * 和共用的登入紀錄無關。取 window.localStorage 拋錯時無法確認（unknown）：可能是其他分頁的登入或登出，
 * 不可略過，呼叫端排定補讀，取得到後依存檔同步
 */
function isLocalStorageEvent(event: StorageEvent): boolean | 'unknown' {
  if (event.storageArea === null) return false
  try {
    return event.storageArea === window.localStorage
  } catch {
    return 'unknown'
  }
}

/** 載入時讀不到登入憑證（後端模式）：補讀幾次仍讀不到就不再讓需登入的頁面等，改導向登入頁（補讀仍會繼續） */
export const AUTH_INITIAL_READ_RETRIES = 3

/**
 * 載入時的登入者，以及「還不知道」：這個分頁沒登出過、共用的登入憑證卻讀不到（後端模式）。
 * 兩者出自同一次讀取：分開讀的話，讀取若剛好在兩次之間恢復，會得到「沒有登入者、也不用等」而直接被送去登入頁
 */
function readInitialSignIn(): { userId: number | null; token: string | null; unknown: boolean } {
  if (!isApiEnabled()) return { userId: readUserIdForThisTab(), token: null, unknown: false }
  if (signOutState() !== 'signedIn') return { userId: null, token: null, unknown: false }
  const state = readSharedApiSessionState()
  const session = state.status === 'ok' ? state.session : null
  return { userId: session?.user.id ?? null, token: session?.token ?? null, unknown: state.status === 'unreadable' }
}

/** 讀不到登入紀錄或登出標記時，每隔多久補讀一次（讀得到後照常同步，讀不到期間發生的登出或換人不會漏掉） */
export const AUTH_READ_RETRY_MS = 1000

/**
 * 這個分頁登出過，共用的登入紀錄卻仍是某位使用者：刪除與改寫空值都被拒絕，其他分頁可能仍保持登入。
 * 依存檔判斷，所以重新整理後仍成立；其他分頁登出或登入、在這個分頁再登入後就不成立。
 */
function otherTabsMayStillBeSignedIn(userId: number | null): boolean {
  return userId === null && signOutState() === 'signedOut' && readStoredUserId() !== null
}

/**
 * 後端模式的手動登出裡，還沒做完的部分：
 * - keep 為 false：共用存檔裡是 userId 這一位的憑證（或就是 token 這一份）才清除
 * - keep 為 true：登出的是只存在這個頁面的登入，共用存檔不動，只要記下裡面留著哪一份
 */
interface SignOutTask {
  token: string | null
  userId: number | null
  keep: boolean
}

/**
 * 做完手動登出對共用存檔的處理。回傳 pending 表示暫時讀不到存檔，讀得到後要再呼叫一次；
 * 否則回傳登出後留在共用存檔裡的那一份憑證的雜湊值（另一位的憑證、或清不掉的憑證），沒有留下時為 null
 */
function resolveSignOut(task: SignOutTask): 'pending' | { left: string | null } {
  if (task.keep) {
    const shared = readSharedApiSessionState()
    if (shared.status === 'unreadable' || (shared.status === 'ok' && !shared.verified)) return 'pending'
    return { left: shared.status === 'ok' ? tokenFingerprint(shared.session.token) : null }
  }
  const result = clearApiSessionOnSignOut(task.token, task.userId)
  if (result.status === 'pending') return 'pending'
  return { left: result.status === 'cleared' ? null : tokenFingerprint(result.token) }
}

/**
 * 後端模式：登入逾時發生在頁面還原後、還沒對過登出標記的期間（見 signOutRestored），只先結束了這個頁面的登入；
 * 剩下的部分（寫登出標記、記下或清除共用存檔裡的憑證）等讀到登出標記後再做。這裡記下當時的狀況：
 * - pageOnly：到期的是只存在這個頁面的憑證；keep、left 是當時的 pageOnlyKeepPending、sharedAtPageOnlySignIn
 * - token：到期（或被後端拒絕）的那一份憑證，共用存檔裡還是它才清除
 * 這期間導向登入頁時記下的原本頁面帶著識別值（見 signInRedirect）：確認其實是較新的登出或換人登入時作廢
 */
interface UnconfirmedTimeout {
  pageOnly: boolean
  keep: boolean
  left: string | null
  token: string | null
  /** 當時的登入者：之後改跟共用存檔時，存檔裡不是這一位就不把他原本的頁面帶給下一位 */
  userId: number | null
  /**
   * 不是真的到期：頁面還原後補讀幾次都讀不到登出標記，先結束了這個頁面的登入（見 giveUpRestore）。
   * 讀得到後沒有較新的登出就照常跟共用存檔（憑證還有效，同一位會直接恢復登入），不清除存檔、不寫登出標記
   */
  gaveUp?: boolean
}

/** 存進登出標記的備註：還沒做完的登出，或留在共用存檔裡的那一份憑證 */
function signOutNoteOf(task: SignOutTask | null, left: string | null): SignOutNote | undefined {
  if (task?.keep) return { pendingKeep: true }
  if (task && task.userId !== null) return { pendingUserId: task.userId }
  return left === null ? undefined : { left }
}

/**
 * 保存登入狀態，包在整個路由外層（src/main.tsx）。
 * 瀏覽器封鎖本機儲存時，登入與登出只在目前頁面有效，不會拋錯。
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(readInitialSignIn)
  const [userId, setUserId] = useState(initial.userId)
  const [othersMaySignedIn, setOthersMaySignedIn] = useState(() => otherTabsMayStillBeSignedIn(userId))
  /** 載入時讀不到登入憑證，還在補讀：需登入的頁面先不顯示也不導向登入頁；讀到結果、補讀次數用完、或這個頁面登入／登出後結束 */
  const [checking, setChecking] = useState(initial.unknown)
  /**
   * 後端模式：頁面還原（pageshow）後還沒對過登出標記，而這個頁面還是還原前的登入者（見 signOutRestored）。
   * 這期間需登入的頁面不顯示、API 不送出（和 checking 一起從 context 的 checking 給出去）；對過、或補讀幾次仍讀不到而
   * 先結束這個頁面的登入後結束
   */
  const [restoring, setRestoring] = useState(false)
  const initialReadFailures = useRef(0)
  /** 目前的登入者，給事件處理用（事件發生時 state 可能還沒重畫）；登入、登出時直接更新 */
  const userIdRef = useRef(userId)
  useLayoutEffect(() => {
    userIdRef.current = userId
    // authorizedRequest 送出前核對憑證屬於這個分頁的登入者（登入、登出、分頁同步時也直接更新，不等重畫）。
    // 載入時讀不到登入憑證、還在補讀（checking）：還不知道有沒有登入，不當成未登入（那是 401），也不可略過核對：
    // 讀取恢復後、這個頁面確認登入者之前的請求一律不送出（照「暫時讀不到」處理）
    setRequestIdentity(restoring || (userId === null && checking) ? 'checking' : userId)
  }, [userId, checking, restoring])
  useLayoutEffect(() => () => setRequestIdentity(undefined), [])
  /** signOut 正在清除存檔：這期間的憑證變動是登出造成的，不是憑證到期 */
  const signingOut = useRef(false)
  /** 這次登出是登入憑證到期或被後端拒絕（不是使用者自己登出）；再登入或自己登出後就不成立 */
  const [sessionEnded, setSessionEnded] = useState(false)
  /** 取消已排定的補讀：手動登入或登出發生在後面，以它為準，較早排定的補讀不可再依存檔改掉（例如撤銷剛按下的登出） */
  const cancelRetries = useRef<() => void>(() => {})
  /**
   * 後端模式：這個頁面最後一次採用的登入憑證是哪一份（載入、登入、分頁同步時記下）。
   * 手動登出時用來確認共用存檔裡還是這一份才清除：讀取存檔時拿到的永遠是最新內容，分不出是不是其他分頁剛換上的
   */
  const adoptedToken = useRef(initial.token)
  /** 有排定的分頁同步補讀（其他分頁改了共用的憑證，這個頁面還讀不到）：這期間只存在目前頁面的憑證到期，先等補讀的結果 */
  const pendingSharedSync = useRef(false)
  /**
   * 後端模式：手動登出時讀不到共用存檔，還沒做完的那次登出；讀得到後核對。at 是那次登出的序號（登出標記的序號）：
   * 核對前確認目前生效的還是那次登出。同一份內容也存在登出標記的備註裡，重新整理後接著核對
   */
  const pendingSignOut = useRef<(SignOutTask & { at: number }) | null>(null)
  /**
   * 後端模式：手動登出後留在共用存檔裡的那一份憑證（雜湊值）：另一位的（其他分頁在登出前就換人登入了）、
   * 清不掉的、或登出的是只存在這個頁面的登入時存檔裡原有的。存檔裡還是這一份時（事件晚到、對方只更新了姓名或角色），
   * 這個頁面維持登出；換成別的（登出之後的新登入）才跟上。同一份內容也存在登出標記的備註裡，重新整理後照樣比對
   */
  const leftAtSignOut = useRef<string | null>(null)
  /**
   * 這個頁面知不知道自己的登出狀態：載入時已登入、在這個頁面登入或登出過、或已讀到登出標記。
   * 還不知道（載入時是登出狀態、登出標記又讀不到）時不可依共用存檔同步。
   * 頁面還原（pageshow）時重新變成不知道，讀到登出標記才算數：從往返快取還原的舊頁面，同分頁較新的頁面可能已經登出或
   * 換人登入，舊頁面記憶體裡的登出狀態不能再用；登出標記讀不到的期間不依共用存檔同步、不核對舊頁面還沒做完的登出
   */
  const signOutRestored = useRef(initial.userId !== null)
  /**
   * 後端模式：頁面還原後登出標記對過了（目前是登入狀態），但共用的登入憑證這次讀不到，還沒核對現在登入的是誰：
   * 同分頁較新的頁面可能已經換人登入，這個頁面手上只有還原前的登入者和先前讀到的憑證。
   * 「已讀到登出標記」和「已核對目前登入者」是兩回事：核對完之前繼續還原後的等待（不顯示需登入的頁面、不送出 API）
   */
  const awaitingShared = useRef(false)
  /**
   * 這個頁面的登出狀態確認了（對過登出標記，或在這個頁面登入、登出）。
   * 還在等共用憑證核對登入者（awaitingShared）時不結束還原後的等待；settled 為 true 表示登入者也定了
   * （依確實讀到的存檔同步、在這個頁面登入或登出、結束了這個頁面的登入）
   */
  const confirmRestored = useCallback((settled = false) => {
    signOutRestored.current = true
    if (settled) awaitingShared.current = false
    if (!awaitingShared.current) setRestoring(false)
  }, [])
  /**
   * pendingSignOut、leftAtSignOut 是依哪一次登出（登出標記的序號）記下的；null 表示沒有。
   * 目前生效的登出標記不是這一次時（重新整理前的登出、同分頁另一份頁面之後的登出，例如從往返快取還原的舊頁面），改採用標記裡的備註
   */
  const knownSignOutAt = useRef<number | null>(null)
  /** 後端模式：這個頁面的登入只存在目前頁面時，登入當下共用存檔裡原有的那一份憑證（雜湊值）；這次登入到期時用來認出它 */
  const sharedAtPageOnlySignIn = useRef<string | null>(null)
  /**
   * 後端模式：只存在目前頁面的登入，登入當下讀不到共用存檔，還不知道裡面原有哪一份憑證（登出標記的備註是 pendingKeep）。
   * 和「確認沒有原有的憑證」（sharedAtPageOnlySignIn 為 null）是兩回事：這次登入到期時要把待核對帶到那次登出，
   * 讀得到後記下存檔裡留著的那一份，不可當成沒有而把備註蓋掉
   */
  const pageOnlyKeepPending = useRef(false)
  /** 排定核對 pendingSignOut（由下面的 effect 提供） */
  const settleSignOutLater = useRef<() => void>(() => {})
  /** 還沒做完的登入逾時（見 UnconfirmedTimeout）；讀到登出標記後由 restoreSignOut 接著做，在這個頁面登入或登出時作廢 */
  const unconfirmedTimeout = useRef<UnconfirmedTimeout | null>(null)
  /** 排定重讀登出標記（由下面的 effect 提供） */
  const recheckSignOutLater = useRef<() => void>(() => {})

  /**
   * 清掉登入狀態（手動登出與登入逾時共用），依登入憑證的來源決定清到哪裡。
   * resume：接著做完先前還沒做完的登入逾時（已讀到登出標記、確認目前生效的還是這個頁面自己的登入）
   */
  const clearSignIn = useCallback(
    (manual: boolean, resume?: UnconfirmedTimeout, rejected?: string) => {
      if (!manual && !resume && isApiEnabled() && !signOutRestored.current) {
        // 登入逾時（到期或被後端拒絕），但頁面還原後還沒對過登出標記：這可能是從往返快取還原的舊頁面，同分頁較新的頁面
        // 已經登出（標記裡記著留下的是哪一份憑證）或換人登入。只先結束這個頁面的登入，讓登入頁可以操作；
        // 不寫登出標記（會蓋掉較新的那一筆與它的備註）、不動共用存檔、不把登出狀態當成已確認，補讀照常繼續。
        // 計時器、守衛、API 發現的到期與後端的 401 都走到這裡
        unconfirmedTimeout.current = {
          pageOnly: !isApiSessionPersisted(),
          keep: pageOnlyKeepPending.current,
          left: sharedAtPageOnlySignIn.current,
          // 被後端拒絕的是哪一份就記哪一份：同一位換發的新憑證可以直接使用，被拒絕的不一定是這個頁面記下的那一份
          token: rejected ?? adoptedToken.current,
          userId: userIdRef.current,
        }
        beginUnconfirmedRedirect()
        awaitingShared.current = false
        setRestoring(false)
        setChecking(false)
        signingOut.current = true
        try {
          dropUnpersistedApiSession()
        } finally {
          signingOut.current = false
        }
        adoptedToken.current = null
        userIdRef.current = null
        setRequestIdentity(null)
        setUserId(null)
        recheckSignOutLater.current()
        return
      }
      unconfirmedTimeout.current = null
      // 確定是登入逾時（resume），或在這個頁面手動登出：先前導向登入頁時記下的原本頁面照常
      settleUnconfirmedRedirect(true)
      cancelRetries.current()
      setChecking(false)
      signingOut.current = true
      const pageOnly = resume ? resume.pageOnly : isApiEnabled() && !isApiSessionPersisted()
      /** 手動登出還沒做完的部分（暫時讀不到共用存檔） */
      let task: SignOutTask | null = null
      /** 手動登出後留在共用存檔裡的那一份憑證 */
      let left: string | null = null
      try {
        if (pageOnly) {
          // 這次登入的憑證只存在目前頁面（寫不進存檔）：只結束這個頁面的登入，
          // 存檔裡的憑證是別的分頁的（可能是另一位），不動。手動登出時記下存檔裡留著哪一份：
          // 它之後只是被更新（姓名、角色）時，這個頁面維持登出
          // 登入到期時（不是手動登出）記的是登入當下存檔裡原有的那一份：到期前其他分頁才剛登入的新憑證不算，照常跟上。
          // 登入當下讀不到存檔、到現在都還沒記下原有的是哪一份時，分不出存檔裡的是原有的還是新登入：比照手動登出，
          // 記下這時存檔裡留著的那一份（仍讀不到就繼續待核對），維持登出到它換成別的為止
          dropUnpersistedApiSession()
          if (manual || (resume ? resume.keep : pageOnlyKeepPending.current)) task = { token: null, userId: null, keep: true }
          else left = resume ? resume.left : sharedAtPageOnlySignIn.current
        } else if (isApiEnabled() && manual) {
          // 手動登出：共用存檔裡是這個頁面的憑證、或同一位換發的新憑證才清除（見 clearApiSessionOnSignOut）。
          // 是另一位的憑證、或清不掉時不動，並記下來：存檔裡還是那一份時這個頁面維持登出。
          // 暫時讀不到時先只結束這個頁面的登入，記下這次登出，讀得到後再核對
          task = { token: adoptedToken.current, userId: userIdRef.current, keep: false }
        } else {
          clearStoredUserId()
          clearApiSession()
          // 登入逾時也可能清不掉（瀏覽器拒絕刪除，也拒絕改寫成空值）：比照手動登出，記下還留在共用存檔裡的那一份。
          // 被後端拒絕的憑證留在存檔裡、之後只是被更新（姓名、角色）時，這個頁面維持登出，不可用它登入回去
          if (isApiEnabled()) task = { token: null, userId: null, keep: true }
        }
        if (task) {
          const resolved = resolveSignOut(task)
          if (resolved !== 'pending') {
            left = resolved.left
            task = null
          }
        }
      } finally {
        signingOut.current = false
      }
      // 還沒做完的登出、留下的那一份憑證跟登出標記存在一起：重新整理後接著核對、照樣比對
      const at = markSignedOut(signOutNoteOf(task, left))
      confirmRestored(true)
      knownSignOutAt.current = at
      sharedAtPageOnlySignIn.current = null
      pageOnlyKeepPending.current = false
      leftAtSignOut.current = left
      pendingSignOut.current = task ? { ...task, at } : null
      if (task) settleSignOutLater.current()
      adoptedToken.current = null
      userIdRef.current = null
      setRequestIdentity(null)
      setUserId(null)
      setOthersMaySignedIn(otherTabsMayStillBeSignedIn(null))
    },
    [confirmRestored],
  )

  const signOut = useCallback(() => {
    setSessionEnded(false)
    clearSignIn(true)
  }, [clearSignIn])

  /** rejected：被後端拒絕（401）的那一份 token；憑證到期時沒有 */
  const endSession = useCallback(
    (rejected?: string) => {
      clearSignIn(false, undefined, rejected)
      setSessionEnded(true)
    },
    [clearSignIn],
  )

  /**
   * 改用後端 API 時，對照目前的登入者和登入憑證（憑證變動、頁面還原、補讀、守衛發現對不起來時呼叫）：
   * - ended：這次確實讀到、已到期的憑證 → 當成登入逾時登出（記住原本的頁面）
   * - otherUser：憑證是另一位的（其他分頁換人登入）→ 不登出，由分頁同步換成新的登入者
   * - gone：確定沒有憑證了（其他分頁登出）→ 不算登入逾時，由分頁同步跟著登出
   * - unreadable：暫時讀不到（包含先前讀到的那一份已到期：存檔裡可能已是其他分頁的新憑證）→ 不登出、不清存檔，稍後補讀
   */
  const checkApiSession = useCallback((): 'fine' | 'ended' | 'otherUser' | 'gone' | 'unreadable' => {
    const current = userIdRef.current
    if (!isApiEnabled() || current === null || signingOut.current) return 'fine'
    const state = readApiSessionState()
    if (state.status === 'unreadable') return 'unreadable'
    if (state.status === 'ok') return state.session.user.id === current ? 'fine' : 'otherUser'
    if (state.status === 'none') return 'gone'
    // 只存在目前頁面的憑證到期了，但有分頁同步在等補讀（其他分頁剛改了共用的憑證）：先不登出，
    // 等補讀讀到共用的憑證再決定跟上新的登入或當成登入逾時（到期的憑證這期間本來就不能用，頁面暫停顯示）
    if (pendingSharedSync.current && !isApiSessionPersisted()) return 'unreadable'
    endSession()
    return 'ended'
  }, [endSession])

  // 依存檔重新決定登入者：
  // - 同一個瀏覽器的其他分頁登入、換人或登出時（storage 事件），舊分頁不會繼續以上一位登入者顯示與操作；
  //   這是其他分頁真的改了登入狀態，以存檔為準
  // - 按上一頁從瀏覽器的往返快取還原頁面時（pageshow，一般載入也會觸發），頁面裡還是還原前的狀態，例如登出前的登入者；
  //   和載入時一樣，這個分頁登出過就維持未登入；只在目前頁面登入（新的登入者沒存進去）時維持目前的登入者，存檔裡的是上一位
  useEffect(() => {
    const sync = (next: number | null) => {
      if (isApiEnabled()) {
        const shared = next === null ? null : readSharedApiSessionState()
        adoptedToken.current = shared?.status === 'ok' ? shared.session.token : null
      }
      userIdRef.current = next
      // 登入者依確實讀到的存檔（或已確認的登出）定下來了：結束還原後的等待
      awaitingShared.current = false
      setRestoring(false)
      setRequestIdentity(next)
      setUserId((current) => {
        if (current === next) {
          // 只在目前頁面登入的人，被其他分頁成功存進存檔了：改成一般登入，把保護用的「已登出」換成「未登出」，
          // 否則重新整理時仍被當成登出（pageshow 在這個狀態下不會走到這裡）
          if (next !== null && signOutState() === 'thisPageOnly') clearSignedOut()
          return current
        }
        // 已經有生效的「已登出」標記時不再寫一份新的（例如從往返快取還原的舊頁面，同分頁較新的頁面已登出）：
        // 新寫的標記沒有備註，會把那次登出留下的備註蓋掉
        if (next !== null) clearSignedOut()
        else if (signOutState() !== 'signedOut') markSignedOut()
        return next
      })
      // 依存檔同步成有人登入（其他分頁重新登入）：先前的「登入逾時」不再成立
      if (next !== null) setSessionEnded(false)
    }
    // 手動登出時讀不到存檔：讀得到後核對要不要清除。回傳 true 表示仍讀不到（已排定稍後再試）
    let signOutTimer: ReturnType<typeof setTimeout> | undefined
    const settleSignOutSoon = () => {
      signOutTimer ??= setTimeout(() => {
        signOutTimer = undefined
        settleSignOut()
      }, AUTH_READ_RETRY_MS)
    }
    const settleSignOut = (): boolean => {
      const pending = pendingSignOut.current
      if (pending === null) return false
      // 目前生效的已不是那次登出（同分頁的其他頁面之後登入或登出過）：作廢，不可清掉後來的登入。
      // 讀不到登出標記時無從確認：這個頁面的登出狀態還算數時照記得的繼續（在這個頁面重新登入時 pendingSignOut 已被清掉）；
      // 頁面還原後還沒對過登出標記時（可能是往返快取還原的舊頁面）先等，不動共用存檔
      const record = signOutRecord()
      if (record === 'unknown' && !signOutRestored.current) {
        settleSignOutSoon()
        return true
      }
      if (record !== 'unknown' && record?.at !== pending.at) {
        pendingSignOut.current = null
        return false
      }
      const resolved = resolveSignOut(pending)
      if (resolved === 'pending') {
        settleSignOutSoon()
        return true
      }
      pendingSignOut.current = null
      leftAtSignOut.current = resolved.left
      updateSignOutNote(pending.at, signOutNoteOf(null, resolved.left))
      setOthersMaySignedIn(otherTabsMayStillBeSignedIn(null))
      return false
    }
    settleSignOutLater.current = () => void settleSignOut()
    // 載入時已是登出狀態（重新整理、頁面還原）：把登出標記的備註讀回來，接著做完還沒核對的登出、照樣比對留下的憑證。
    // 回傳 false 表示讀不到登出標記，稍後再試。讀不到的期間這個頁面維持登出（登入頁照常可以操作），不依共用存檔同步：
    // 不知道登出時留下的是哪一份憑證，跟著存檔登入可能會登入成另一位。試幾次都讀不到也不放棄，
    // 直到讀得到、或使用者在這個頁面登入（signIn 會把 signOutRestored 設成 true）
    // 每次同步前都對一次登出序號：目前生效的登出不是這個頁面記得的那一次時（從往返快取還原的舊頁面，
    // 同分頁較新的頁面之後登出過），改採用標記裡的備註，不沿用舊頁面記憶體裡的內容
    // 還沒確認的登入逾時改成照常跟共用存檔：存檔裡還是原本那一位（重新登入、或只是等不到登出標記）時，導向登入頁時記下的
    // 原本頁面照常；是另一位或已經沒有憑證時作廢，也不再算登入逾時
    const followSharedAfterTimeout = (ended: UnconfirmedTimeout) => {
      const same = ended.userId !== null && sharedApiUserId() === ended.userId
      settleUnconfirmedRedirect(same)
      if (!same) setSessionEnded(false)
    }
    const restoreSignOut = (): boolean => {
      if (!isApiEnabled()) return true
      const record = signOutRecord()
      if (record === 'unknown') return signOutRestored.current
      // 還沒對過登出標記時發生的登入逾時（只先結束了這個頁面的登入）：現在讀得到了，接著做完
      const ended = unconfirmedTimeout.current
      if (ended) {
        const state = signOutState()
        if (state === 'unknown') return false
        if (state === 'signedOut') {
          // 同分頁較新的頁面已經手動登出：以那次登出為準（下面採用它的序號與備註），是一般登出，不是登入逾時。
          // 導向登入頁時記下的原本頁面是上一位登入者的，作廢
          unconfirmedTimeout.current = null
          settleUnconfirmedRedirect(false)
          setSessionEnded(false)
        } else if (ended.pageOnly) {
          unconfirmedTimeout.current = null
          // 目前生效的還是這個頁面自己那次只存在本頁的登入：完成登入逾時（寫登出標記、記下共用存檔裡原有的那一份）。
          // 已被較新頁面的登入取代（signedIn）時不寫，下面照常依共用存檔同步
          if (state === 'thisPageOnly') {
            confirmRestored()
            clearSignIn(false, ended)
            return true
          }
          followSharedAfterTimeout(ended)
        } else {
          // 到期的是共用存檔裡的憑證：存檔裡還是那一份（或已經沒有可用的）才清除並寫下登出；已換成別的就照常依存檔同步。
          // gaveUp（不是真的到期，只是等不到登出標記）：不清除，照常依存檔同步
          const shared = readSharedApiSessionState()
          if (shared.status === 'unreadable' || (shared.status === 'ok' && !shared.verified)) return false
          unconfirmedTimeout.current = null
          if (!ended.gaveUp && (shared.status !== 'ok' || shared.session.token === ended.token)) {
            confirmRestored()
            clearSignIn(false, ended)
            return true
          }
          followSharedAfterTimeout(ended)
        }
      }
      // 目前生效的是「已登出」，這個頁面卻還留著登入者（從往返快取還原的舊頁面，同分頁較新的頁面已登出）：
      // 先結束這個頁面的登入（登入者、只存在本頁的憑證、API 身分），再解除還原後的等待；不然等待一解除，
      // 下一次補讀之前舊頁面又會顯示、可以送出 API。不寫登出標記、不動共用存檔（以較新的那次登出為準）
      if (record !== null && userIdRef.current !== null) {
        adoptedToken.current = null
        userIdRef.current = null
        awaitingShared.current = false
        setRequestIdentity(null)
        setUserId(null)
        signingOut.current = true
        try {
          dropUnpersistedApiSession()
        } finally {
          signingOut.current = false
        }
      }
      confirmRestored()
      if (record === null) {
        // 目前不是已登出：這個頁面先前記下的登出已被之後的登入取代
        if (knownSignOutAt.current !== null) {
          knownSignOutAt.current = null
          pendingSignOut.current = null
          leftAtSignOut.current = null
        }
        return true
      }
      if (record.at === knownSignOutAt.current) return true
      knownSignOutAt.current = record.at
      const note = record.note
      if (note?.pendingKeep) pendingSignOut.current = { token: null, userId: null, keep: true, at: record.at }
      else if (note?.pendingUserId !== undefined)
        pendingSignOut.current = { token: null, userId: note.pendingUserId, keep: false, at: record.at }
      else pendingSignOut.current = null
      leftAtSignOut.current = note?.left ?? null
      return true
    }
    /** 只存在目前頁面的憑證在等共用存檔的補讀，連續幾次讀不到 */
    let sharedReadFailures = 0
    // 讀不到時維持目前的登入者與標記（當成登出會把「已登出」存下來），並排定補讀：讀得到後照常同步，
    // 讀不到期間其他分頁的登出或換人、同分頁新頁面的登出不會因此漏掉
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    /** 上一次讀取失敗：讀得到之後要請守衛重讀登入憑證（登入者沒變時不會重畫，守衛會一直停在暫停顯示） */
    let sawUnreadable = false
    const readable = () => {
      if (!sawUnreadable) return
      sawUnreadable = false
      requestApiSessionCheck()
    }
    // 載入時的補讀：讀到結果就結束等待；讀不到的次數用完也結束（守衛改導向登入頁，補讀照常繼續）
    const initialReadDone = () => setChecking(false)
    const initialReadFailed = () => {
      initialReadFailures.current += 1
      if (initialReadFailures.current >= AUTH_INITIAL_READ_RETRIES) setChecking(false)
    }
    let retryStorage = false
    let retryPageShow = false
    const retryLater = (kind: 'storage' | 'pageshow') => {
      if (kind === 'storage') retryStorage = pendingSharedSync.current = true
      else retryPageShow = true
      retryTimer ??= setTimeout(() => {
        retryTimer = undefined
        const storage = retryStorage
        const pageShow = retryPageShow
        retryStorage = retryPageShow = false
        if (storage) applyStorage()
        if (pageShow) applyPageShow()
      }, AUTH_READ_RETRY_MS)
    }
    // 其他分頁改了共用紀錄：以存檔為準（這個分頁登出過也跟著登入）
    const applyStorage = () => {
      // 這個頁面用的是只存在目前頁面的憑證，而共用的存檔裡確實有有效的憑證（其他分頁剛登入）：直接改以存檔為準，
      // 不先看這個頁面那一份有沒有到期（剛好到期時會被當成登入逾時送去登入頁，漏接新的登入）
      pendingSharedSync.current = false
      // 重新整理前的登出留下的備註還沒讀回來（讀不到登出標記）：先等它，不然會認不出登出時留下的那一份憑證
      if (!restoreSignOut()) {
        sawUnreadable = true
        return retryLater('storage')
      }
      // 這個頁面剛才的手動登出還沒核對完（當時讀不到存檔）：先核對，仍讀不到就等它，不依這次事件同步
      if (settleSignOut()) return
      const shared = isApiEnabled() && !isApiSessionPersisted() ? readSharedApiSessionState() : null
      // 共用的存檔還讀不到：繼續等補讀，不先判定這個頁面那一份到期（存檔裡可能是其他分頁的新登入）
      if (shared && (shared.status === 'unreadable' || (shared.status === 'ok' && !shared.verified))) {
        sawUnreadable = true
        sharedReadFailures += 1
        // 補讀幾次仍讀不到、這個頁面那一份也已到期：不再讓頁面空等，當成登入逾時（只結束這個頁面的登入，共用存檔不動）
        if (sharedReadFailures > AUTH_INITIAL_READ_RETRIES && readApiSessionState().status === 'expired') {
          sharedReadFailures = 0
          endSession()
          return
        }
        return retryLater('storage')
      }
      sharedReadFailures = 0
      const followShared = shared?.status === 'ok' && shared.verified
      // 補讀或同步時確認目前的憑證已到期：當成登入逾時（記住原本的頁面），不是其他分頁登出
      if (!followShared && checkApiSession() === 'ended') return
      const stored = tryReadStoredUserId()
      if (stored === UNREADABLE) {
        sawUnreadable = true
        return retryLater('storage')
      }
      initialReadDone()
      // 這個頁面登出時留在存檔裡的那一份憑證：存檔還是那一份時維持登出（事件晚到，或對方只更新了姓名、角色）；
      // 已換成別的就照常同步。這次讀不到存檔時先保留、稍後再比對
      if (leftAtSignOut.current !== null) {
        const left = readSharedApiSessionState()
        if (left.status === 'unreadable' || (left.status === 'ok' && !left.verified)) {
          sawUnreadable = true
          return retryLater('storage')
        }
        if (left.status === 'ok' && tokenFingerprint(left.session.token) === leftAtSignOut.current) return
        leftAtSignOut.current = null
        if (knownSignOutAt.current !== null) updateSignOutNote(knownSignOutAt.current, undefined)
      }
      // 其他分頁改得動共用紀錄：不論登入或登出，其他分頁都和存檔一致了
      setOthersMaySignedIn(false)
      sync(stored)
      // 這個頁面原本用的是只存在目前頁面的憑證：既然改以存檔為準，就丟掉那一份，之後用存檔裡的憑證
      if (isApiEnabled()) dropUnpersistedApiSession()
      readable()
    }
    // 頁面還原或載入：這個分頁登出過就維持未登入，只在目前頁面登入時維持目前的登入者，其他情況依存檔
    // countFailure：這次讀不到要不要算進載入時的補讀次數（掛載後馬上讀的那一次不算，之後每秒的補讀才算）
    /** 頁面還原後，連續幾次讀不到登出標記 */
    let restoreFailures = 0
    // 等不到登出標記（或對過標記後等不到共用憑證）：先結束這個頁面的登入、顯示登入頁。只存在這個頁面的憑證比照登入逾時
    // （那一份丟掉後無從恢復）；共用存檔裡的憑證不動、不寫登出標記，讀得到後沒有較新的登出就照常跟共用存檔
    const giveUpRestore = () => {
      awaitingShared.current = false
      if (!isApiSessionPersisted()) return endSession()
      unconfirmedTimeout.current = {
        pageOnly: false,
        keep: false,
        left: null,
        token: adoptedToken.current,
        userId: userIdRef.current,
        gaveUp: true,
      }
      beginUnconfirmedRedirect()
      setRestoring(false)
      adoptedToken.current = null
      userIdRef.current = null
      setRequestIdentity(null)
      setUserId(null)
      setSessionEnded(true)
    }
    const applyPageShow = (countFailure = true) => {
      // 重新整理前的登出還沒核對完：讀回來接著做（讀不到登出標記時，下面的 unknown 會排定補讀）
      if (restoreSignOut()) settleSignOut()
      const state = signOutState()
      if (state === 'thisPageOnly') return initialReadDone()
      if (state === 'unknown') {
        // 頁面還原後一直讀不到登出標記：不讓頁面一直空等，補讀幾次後先結束這個頁面的登入（補讀照常繼續）
        if (isApiEnabled() && !signOutRestored.current && userIdRef.current !== null) {
          restoreFailures += 1
          if (restoreFailures > AUTH_INITIAL_READ_RETRIES) giveUpRestore()
        }
        return retryLater('pageshow')
      }
      // 這個頁面手上還有只存在本頁的憑證，卻不是 thisPageOnly：那次登入已被同分頁較新頁面的登入或登出取代，之後以存檔為準。
      // 先丟掉那一份再往下判斷：不然它若已到期（例如頁面在往返快取裡放到過期），下面會把它當成登入逾時，
      // 寫下登出標記蓋掉較新的登入。丟掉時不觸發重新檢查（這裡接著就依存檔同步）
      if (isApiEnabled() && !isApiSessionPersisted()) {
        signingOut.current = true
        try {
          dropUnpersistedApiSession()
        } finally {
          signingOut.current = false
        }
      }
      // 還原的頁面仍是登入狀態、憑證卻已到期：當成登入逾時（記住原本的頁面），不是一般登出
      if (state === 'signedIn' && checkApiSession() === 'ended') return
      let next: number | null = null
      if (state === 'signedIn') {
        const stored = tryReadStoredUserId()
        if (stored === UNREADABLE) {
          sawUnreadable = true
          if (countFailure) initialReadFailed()
          // 登出標記對過了，共用憑證卻讀不到：還不知道現在登入的是誰（較新的頁面可能已換人登入），這個頁面手上只有還原前的
          // 登入者和先前讀到的憑證。核對完之前不顯示需登入的頁面、不送出 API（不等重畫，直接更新 API 身分）；
          // 補讀幾次仍讀不到就先結束這個頁面的登入，不讓頁面一直空等
          if (isApiEnabled() && userIdRef.current !== null) {
            awaitingShared.current = true
            setRequestIdentity('checking')
            setRestoring(true)
            restoreFailures += 1
            if (restoreFailures > AUTH_INITIAL_READ_RETRIES) giveUpRestore()
          }
          return retryLater('pageshow')
        }
        next = stored
      }
      initialReadDone()
      setOthersMaySignedIn(otherTabsMayStillBeSignedIn(next))
      sync(next)
      readable()
    }
    recheckSignOutLater.current = () => retryLater('pageshow')
    cancelRetries.current = () => {
      if (retryTimer !== undefined) clearTimeout(retryTimer)
      retryTimer = undefined
      retryStorage = retryPageShow = pendingSharedSync.current = false
    }
    // 共用的登入狀態存在哪個鍵：後端模式是登入憑證，示範模式是登入紀錄
    const sharedKey = isApiEnabled() ? API_SESSION_KEY : AUTH_STORAGE_KEY
    const onStorage = (event: StorageEvent) => {
      const fromLocalStorage = isLocalStorageEvent(event)
      if (!fromLocalStorage) return
      if (event.key !== null && event.key !== sharedKey) return
      // 取不到 window.localStorage、無法確認事件來源：這時也讀不到存檔，排定補讀，取得到後依存檔同步
      if (fromLocalStorage === 'unknown') {
        sawUnreadable = true
        return retryLater('storage')
      }
      applyStorage()
    }
    // 這個頁面的登入憑證變了，或守衛請求重新檢查（其他分頁改了憑證時也會通知，那由上面的 storage 事件同步）：
    // - 暫時讀不到：不登出，稍後補讀
    // - 憑證是另一位的：這個頁面正在換人登入（先存憑證、接著 signIn），等 signIn；一直沒等到就依存檔同步
    // - 憑證不見了：依存檔同步（跟著登出）
    const onSessionChange = () => {
      const result = checkApiSession()
      if (result === 'unreadable') sawUnreadable = true
      if (result === 'otherUser' || result === 'unreadable') retryLater('storage')
      else if (result === 'gone') applyStorage()
    }
    // storage 事件先由 onStorage 依存檔同步，再輪到 onSessionChange（subscribeApiSession 也聽同一個事件）：
    // 順序反過來時，只存在這個頁面的憑證剛好到期會先被當成登入逾時送去登入頁，才又跟上其他分頁的新登入
    window.addEventListener('storage', onStorage)
    const unsubscribeSession = subscribeApiSession(onSessionChange)
    // 載入時讀不到：不等 pageshow（可能在這之前就觸發過了），掛載後馬上補讀一次。
    // 依載入當下的判定決定，不在這裡重讀存檔來判斷：讀取若在這之間恢復，重讀會以為沒事而跳過補讀，
    // 剛才那次失敗卻已讓登入者是空的、頁面停在等待
    if (initial.unknown) applyPageShow(false)
    // 重新整理前的登出還沒核對完：不等 pageshow，掛載後馬上接著做；讀不到登出標記時排定補讀
    else if (restoreSignOut()) settleSignOut()
    else retryLater('pageshow')
    // 頁面還原：這個頁面記得的登出狀態要重新對過登出標記才算數（見 signOutRestored）
    const onPageShow = () => {
      if (isApiEnabled()) signOutRestored.current = false
      restoreFailures = 0
      applyPageShow()
      // 還是還原前的登入者、登出標記卻還沒對過（讀不到）：確認前不顯示需登入的頁面、不送出 API
      if (isApiEnabled() && !signOutRestored.current && userIdRef.current !== null) {
        setRequestIdentity('checking')
        setRestoring(true)
      }
    }
    window.addEventListener('pageshow', onPageShow)
    return () => {
      unsubscribeSession()
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', onPageShow)
      if (retryTimer !== undefined) clearTimeout(retryTimer)
      if (signOutTimer !== undefined) clearTimeout(signOutTimer)
      settleSignOutLater.current = () => {}
      recheckSignOutLater.current = () => {}
    }
  }, [checkApiSession, clearSignIn, confirmRestored, endSession, initial])

  // 改用後端 API 時，登入期間：
  // - 向後端確認一次登入憑證（重新整理後憑證可能已被後端拒絕），並更新登入者的姓名、角色、部門；連不上時沿用存下來的資料
  // - 憑證到期時登出；後端拒絕憑證（401）時登出
  useEffect(() => {
    if (userId === null || !isApiEnabled()) return
    const session = readApiSession()
    if (!session) return
    const controller = new AbortController()
    fetchCurrentUser(session.token, controller.signal)
      .then((user) => {
        const saved = readApiSession()?.user
        if (saved && saved.name === user.name && saved.role === user.role && saved.department === user.department) return
        // 只在目前的憑證仍是送出請求時的那一份、而且確實讀得到存檔時才寫回（見 updateApiSessionUser）
        updateApiSessionUser(session.token, user)
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) reportRejectedToken(session.token)
      })
    let timer: ReturnType<typeof setTimeout> | undefined
    // 排定到期時要做的檢查。憑證每次變動都重排：其他分頁以同一位重新登入時憑證會換新，到期時間可能更晚，也可能更早
    const scheduleExpiry = () => {
      clearTimeout(timer)
      timer = undefined
      const current = readApiSessionState()
      // 暫時讀不到時稍後再讀，不當成到期；讀得到後若真的到期，由 onExpiry 登出
      if (current.status === 'unreadable') timer = setTimeout(onExpiry, AUTH_READ_RETRY_MS)
      else if (current.status === 'ok') timer = setTimeout(onExpiry, Math.min(current.session.expiresAt - Date.now(), MAX_TIMEOUT_MS))
    }
    const onExpiry = () => {
      const current = readApiSessionState()
      // 到期了：請同步流程判定（一般是登入逾時；有分頁同步在等補讀時先等結果，不在這裡取消它）
      if (current.status === 'expired') requestApiSessionCheck()
      // 沒有憑證了（其他分頁登出而這裡沒收到通知）：請上面的同步流程處理，不算登入逾時
      else if (current.status === 'none') requestApiSessionCheck()
      else scheduleExpiry()
    }
    scheduleExpiry()
    const unsubscribeSession = subscribeApiSession(scheduleExpiry)
    const unsubscribeRejected = onSessionRejected(endSession)
    // 讀不到存檔時收到的 401：讀得到後核對，存檔仍是被拒絕的那一份才登出
    let pendingTimer: ReturnType<typeof setTimeout> | undefined
    const settlePending = () => {
      clearTimeout(pendingTimer)
      pendingTimer = undefined
      if (settlePendingRejection() === 'pending') pendingTimer = setTimeout(settlePending, AUTH_READ_RETRY_MS)
    }
    const unsubscribePending = onRejectionPending(settlePending)
    settlePending()
    return () => {
      controller.abort()
      clearTimeout(timer)
      clearTimeout(pendingTimer)
      unsubscribeSession()
      unsubscribeRejected()
      unsubscribePending()
    }
  }, [userId, endSession])

  const value = useMemo(
    () => ({
      userId,
      signIn: (id: number) => {
        if (!isKnownUserId(id)) return
        setSessionEnded(false)
        setChecking(false)
        cancelRetries.current()
        // 在這個頁面重新登入：先前登出留下的待核對與略過都不再成立（不可把新的登入清掉）
        pendingSignOut.current = null
        leftAtSignOut.current = null
        // 還沒確認的登入逾時期間記下的原本頁面：原本那一位自己重新登入才照常；換人登入（或認不出原本是誰）時
        // 那是上一位的頁面，不採用
        const unconfirmed = unconfirmedTimeout.current
        settleUnconfirmedRedirect(unconfirmed !== null && unconfirmed.userId !== null && unconfirmed.userId === id)
        unconfirmedTimeout.current = null
        confirmRestored(true)
        knownSignOutAt.current = null
        sharedAtPageOnlySignIn.current = null
        pageOnlyKeepPending.current = false
        // 新的登入者已存檔，才把「未登出」存下來；寫不進去時（瀏覽器拒絕寫入），存檔可能仍是上一位，
        // 重新整理不可因此以上一位的身分恢復登入。寫入成功就不再讀回確認（讀取偶爾失敗時不會誤判成沒存進去）；
        // 寫入失敗時讀回比對，存檔本來就是同一位的話照樣算已存檔
        // 改用後端 API 時看這次的登入憑證有沒有存進去：憑證只存在目前頁面時，存檔裡是別人或同一位的舊憑證，
        // 重新整理不可用它恢復登入。這時只更新這個頁面，共用的存檔完全不動
        if (isApiEnabled()) {
          // 共用的登入狀態就是登入憑證那一筆，這裡不再另外寫登入紀錄
          if (isApiSessionPersisted()) clearSignedOut()
          else {
            // 記下這時共用存檔裡原有的那一份：這次登入結束後（重新整理、到期、登出），它只是被更新時不可變成那一位
            const shared = resolveSignOut({ token: null, userId: null, keep: true })
            sharedAtPageOnlySignIn.current = shared === 'pending' ? null : shared.left
            pageOnlyKeepPending.current = shared === 'pending'
            markSignedInThisPageOnly(shared === 'pending' ? { pendingKeep: true } : signOutNoteOf(null, shared.left))
          }
        } else {
          const saved = writeLocalPreference(AUTH_STORAGE_KEY, String(id))
          if (saved || readStoredUserId() === id) clearSignedOut()
          else markSignedInThisPageOnly()
        }
        const signedInWith = isApiEnabled() ? readApiSessionState() : null
        adoptedToken.current = signedInWith?.status === 'ok' ? signedInWith.session.token : null
        userIdRef.current = id
        setRequestIdentity(id)
        setUserId(id)
        setOthersMaySignedIn(false)
      },
      signOut,
      otherTabsMayStillBeSignedIn: othersMaySignedIn,
      sessionEnded,
      checking: checking || restoring,
    }),
    [userId, othersMaySignedIn, signOut, sessionEnded, checking, restoring, confirmRestored],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
