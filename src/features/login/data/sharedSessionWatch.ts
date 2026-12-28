import { readApiSessionState, subscribeApiSession } from '../../../auth/apiSession'

/**
 * 共用的登入憑證這一刻是哪一份：token 為 null 表示確定沒有可用的（沒有或已到期）。
 * unknown 表示這次讀不到存檔（或手上只有先前讀到的那一份）：不知道裡面現在是誰的憑證，不可當成「沒有」
 */
type Snapshot = { known: true; token: string | null } | { known: false }

function snapshot(): Snapshot {
  const state = readApiSessionState()
  if (state.status === 'unreadable' || (state.status === 'ok' && !state.verified)) return { known: false }
  return { known: true, token: state.status === 'ok' ? state.session.token : null }
}

/** 讀不到共用的登入憑證時，下結論前再讀幾次、每次間隔多久（毫秒） */
export const SHARED_READ_RETRIES = 3
export const SHARED_READ_RETRY_MS = 150

const PROBE_KEY = 'eip.auth.session.probe'

/** 本機儲存寫不寫得進去（用另一個鍵試寫，不動登入憑證） */
function storageWritable(): boolean {
  try {
    window.localStorage.setItem(PROBE_KEY, '1')
    window.localStorage.removeItem(PROBE_KEY)
    return true
  } catch {
    return false
  }
}

/**
 * 寫入登入憑證前的結論：
 * - unchanged：共用的登入狀態沒有被改過，可以寫入
 * - changed：其他分頁改過了，以其他分頁為準，不寫入
 * - uncertain：讀不到共用的登入憑證、本機儲存卻寫得進去：寫入可能蓋掉其他分頁的登入，不寫入，請使用者稍後再試
 */
export type SharedSessionVerdict = 'unchanged' | 'changed' | 'uncertain'

export interface SharedSessionWatch {
  /** 從開始監看到現在，確定共用的登入狀態被改過（收到變動通知，或頭尾都讀得到而憑證不同）。讀不到時不算 */
  changed: () => boolean
  /** 寫入登入憑證前呼叫：讀不到時會先補讀幾次再下結論 */
  verdict: () => Promise<SharedSessionVerdict>
  /** 結束監看；結束後不再收到變動通知 */
  stop: () => void
  /** 結束後重新開始收變動通知（已記下的起點與通知都保留）；監看跨頁面沿用、元件重新掛載時用 */
  resume: () => void
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * 開始監看共用的登入狀態，用在「送出請求到寫入登入憑證」之間：這期間其他分頁登入、換人或登出時，
 * 以其他分頁的為準，這次的結果不可寫入（否則會蓋掉對方的登入，或把已登出的狀態又登入回去）。
 * 同時用兩種方式判斷：
 * - 期間收到的變動通知：登入後又登出時，頭尾都是「沒有憑證」，只比對頭尾看不出來
 * - 頭尾的憑證是否相同：其他分頁剛寫入、通知還沒送到這個頁面時，只靠通知會漏掉
 * 「讀不到」和「沒有憑證」分開：頭或尾讀不到時不能說沒有變（見 verdict）。
 */
export function watchSharedSession(): SharedSessionWatch {
  const before = snapshot()
  let notified = false
  let unsubscribe: (() => void) | null = null
  const resume = () => {
    unsubscribe ??= subscribeApiSession(() => {
      notified = true
    })
  }
  resume()
  const differs = (now: Snapshot) => before.known && now.known && now.token !== before.token
  return {
    changed: () => notified || differs(snapshot()),
    verdict: async () => {
      if (notified) return 'changed'
      let now = snapshot()
      // 暫時讀不到：補讀幾次，讀得到再判斷
      for (let i = 0; i < SHARED_READ_RETRIES && !now.known; i += 1) {
        await delay(SHARED_READ_RETRY_MS)
        if (notified) return 'changed'
        now = snapshot()
      }
      if (now.known) {
        if (before.known) return now.token === before.token ? 'unchanged' : 'changed'
        // 開始時讀不到、現在讀得到：裡面有可用的憑證時分不出是不是這期間才登入的，當成其他分頁的登入，不蓋掉
        return now.token === null ? 'unchanged' : 'changed'
      }
      // 一直讀不到。本機儲存整個被封鎖（也寫不進去）時，登入憑證只會放在這個頁面，蓋不到別人，照常登入；
      // 寫得進去就可能蓋掉其他分頁的登入，不寫入
      return storageWritable() ? 'uncertain' : 'unchanged'
    },
    stop: () => {
      unsubscribe?.()
      unsubscribe = null
    },
    resume,
  }
}
