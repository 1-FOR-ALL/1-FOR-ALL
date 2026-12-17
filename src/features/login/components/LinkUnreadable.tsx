import type { ReactNode } from 'react'
import { AuthCard, AuthScreen, CardTitle, Notice } from './ui'

/** 這次讀不到登入資料，還不知道重設連結（或強制變更密碼的臨時通行）是否有效：讀取恢復後頁面自動換成實際的狀態 */
export const LINK_UNREADABLE_TEXT = '目前讀不到瀏覽器裡的登入資料，讀取恢復後會自動更新。'

/** children：讀取失敗提示下方的操作（例如「返回登入」），讀取一直失敗時使用者仍能離開這一頁 */
export function LinkUnreadable({ title = '正在確認連結', children }: { title?: string; children?: ReactNode }) {
  return (
    <AuthScreen>
      <AuthCard>
        <CardTitle title={title} />
        <Notice tone="error" title="讀取失敗" message={LINK_UNREADABLE_TEXT} />
        {children}
      </AuthCard>
    </AuthScreen>
  )
}
