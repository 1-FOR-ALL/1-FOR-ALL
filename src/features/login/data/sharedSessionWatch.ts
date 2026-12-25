import { readApiSessionState, subscribeApiSession } from '../../../auth/apiSession'

/** 目前的登入憑證是哪一份（token）；沒有、已到期或讀不到時為 null */
function currentToken(): string | null {
  const state = readApiSessionState()
  return state.status === 'ok' ? state.session.token : null
}

export interface SharedSessionWatch {
  /** 從開始監看到現在，共用的登入狀態有沒有被改過 */
  changed: () => boolean
  /** 結束監看；結束後 changed() 的結果不再更新 */
  stop: () => void
}

/**
 * 開始監看共用的登入狀態，用在「送出請求到寫入登入憑證」之間：這期間其他分頁登入、換人或登出時，
 * 以其他分頁的為準，這次的結果不可寫入（否則會蓋掉對方的登入，或把已登出的狀態又登入回去）。
 * 同時用兩種方式判斷：
 * - 期間收到的變動通知：登入後又登出時，頭尾都是「沒有憑證」，只比對頭尾看不出來
 * - 頭尾的憑證是否相同：其他分頁剛寫入、通知還沒送到這個頁面時，只靠通知會漏掉
 */
export function watchSharedSession(): SharedSessionWatch {
  const before = currentToken()
  let notified = false
  const unsubscribe = subscribeApiSession(() => {
    notified = true
  })
  return {
    changed: () => notified || currentToken() !== before,
    stop: unsubscribe,
  }
}
