import { AuthCard, AuthScreen, CardTitle, Notice } from './ui'

/** 這次讀不到登入資料，還不知道重設連結是否有效：讀取恢復後頁面自動換成實際的連結狀態 */
export const LINK_UNREADABLE_TEXT = '目前讀不到瀏覽器裡的登入資料，讀取恢復後會自動更新。'

export function LinkUnreadable() {
  return (
    <AuthScreen>
      <AuthCard>
        <CardTitle title="正在確認連結" />
        <Notice tone="error" title="讀取失敗" message={LINK_UNREADABLE_TEXT} />
      </AuthCard>
    </AuthScreen>
  )
}
