import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'

/*
 * 登出的暫時行為：登入機制還沒完成，按「登出」只提示建置中，目前使用者不變。
 * 登入機制分支完成後，改這個檔案即可（登出按鈕、變更密碼成功後的行為都集中在這裡）。
 */

export const LOGOUT_PENDING_TITLE = '登入功能建置中'
export const LOGOUT_PENDING_MESSAGE = '登入與登出功能將在登入機制完成後開放。'

/** 變更密碼成功對話框的按鈕文字（登入機制完成後改為「重新登入」並自動登出） */
export const PASSWORD_CHANGED_ACTION = '確定'

export function LogoutPendingDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title={LOGOUT_PENDING_TITLE} onClose={onClose} actions={<Button onClick={onClose}>確定</Button>}>
      <p className="text-[15px] leading-6">{LOGOUT_PENDING_MESSAGE}</p>
    </Dialog>
  )
}
