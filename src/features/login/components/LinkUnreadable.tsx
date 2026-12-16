import { AuthCard, AuthScreen, CardTitle, Notice } from './ui'

/** 這次讀不到登入資料，還不知道重設連結（或強制變更密碼的臨時通行）是否有效：讀取恢復後頁面自動換成實際的狀態 */
export const LINK_UNREADABLE_TEXT = '目前讀不到瀏覽器裡的登入資料，讀取恢復後會自動更新。'

export function LinkUnreadable({ title = '正在確認連結' }: { title?: string }) {
  return (
    <AuthScreen>
      <AuthCard>
        <CardTitle title={title} />
        <Notice tone="error" title="讀取失敗" message={LINK_UNREADABLE_TEXT} />
      </AuthCard>
    </AuthScreen>
  )
}
