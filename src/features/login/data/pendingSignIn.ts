/**
 * 改用後端 API 登入時，「密碼正確、但要先改密碼才能進入系統」的暫存：登入頁寫入，強制改密碼頁讀取。
 * 只放在這個頁面的記憶體裡（裡面有剛輸入的密碼，不寫進任何儲存空間或網址）；重新整理後就沒有了，要重新登入。
 * 強制改密碼頁顯示後就把暫存交給那一次的表單並清掉這裡的副本：離開後再回來（上一頁再下一頁、重開網址）要重新登入。
 */
import type { SharedSessionWatch } from './sharedSessionWatch'

export interface PendingSignIn {
  email: string
  /** 登入時輸入的密碼；PUT /api/auth/password 需要目前的密碼 */
  currentPassword: string
  token: string
  /** token 到期時間（毫秒） */
  expiresAt: number
  /**
   * 從送出登入那一刻開始的共用登入狀態監看，交給強制改密碼頁沿用到改完密碼：
   * 停在改密碼頁的期間其他分頁登入、換人或登出，改完後也不可用這次的憑證蓋掉
   */
  watch?: SharedSessionWatch
}

let pending: PendingSignIn | null = null

export function setPendingSignIn(value: PendingSignIn) {
  // 上一筆暫存沒被改密碼頁接手就被換掉：它的監看不會再有人結束
  if (pending && pending !== value) pending.watch?.stop()
  pending = value
}

/** 還沒到期的暫存；沒有或已到期時回傳 null */
export function getPendingSignIn(now: number = Date.now()): PendingSignIn | null {
  if (pending && pending.expiresAt <= now) pending = null
  return pending
}

/**
 * 清掉暫存。有給 only 時只在暫存仍是那一筆時才清：
 * 舊流程較晚回來的回應，不會清掉之後重新登入產生的新暫存。
 */
export function clearPendingSignIn(only?: PendingSignIn) {
  if (only === undefined || pending === only) pending = null
}
