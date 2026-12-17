import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { useLoginService } from '../../login/data/loginServiceContext'

/** 讀不到密碼資料時顯示的訊息 */
export const PASSWORD_UNREADABLE = '目前讀不到密碼資料，請稍後再試；讀取恢復後會自動更新'

export interface PasswordStatus {
  /** 最近的密碼（最多 3 筆，第一筆是目前密碼） */
  passwords: string[]
  /** 上次變更時間（本地時間 ISO，到分鐘） */
  changedAt: string
  /** 這次讀不到密碼資料（暫時的讀取錯誤）：passwords、changedAt 是預設值，不可顯示或拿來判斷；讀取恢復後自動更新 */
  unreadable: boolean
}

/**
 * 讀取一位使用者的密碼紀錄與上次變更時間，並在資料改變時（這個頁面或其他分頁變更密碼）重新渲染。
 * 密碼資料由登入模組管理（localStorage `eip.login.v1`），登入頁判斷密碼過期也用同一份。
 */
export function usePasswordStatus(userId: number): PasswordStatus {
  const service = useLoginService()
  // 從未變更過密碼時，預設的上次變更時間依開啟頁面的時間計算；固定下來，畫面才不會跟著時鐘跳動
  const [openedAt] = useState(() => new Date())
  // 回傳字串讓快照可以直接比較，資料沒變時不重新渲染
  const getSnapshot = useCallback(() => JSON.stringify(service.passwordStatus(userId, openedAt)), [service, userId, openedAt])
  const snapshot = useSyncExternalStore(service.subscribe, getSnapshot, getSnapshot)
  return useMemo(() => JSON.parse(snapshot) as PasswordStatus, [snapshot])
}
