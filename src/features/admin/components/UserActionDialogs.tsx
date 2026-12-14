import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import type { AdminUser } from '../data/types'

/** 停用帳號確認 */
export function DisableDialog({ user, onCancel, onConfirm }: { user: AdminUser; onCancel: () => void; onConfirm: () => void }) {
  return (
    <Dialog
      title="停用帳號"
      onClose={onCancel}
      actions={
        <>
          <Button variant="secondary" onClick={onCancel}>
            取消
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            停用
          </Button>
        </>
      }
    >
      <p className="text-[15px] leading-6">停用後，{user.name} 將無法登入系統。</p>
    </Dialog>
  )
}

/** 重設密碼確認：目前只顯示完成提示，後端提供 API 後在確認時呼叫 */
export function ResetPasswordDialog({ user, onCancel, onConfirm }: { user: AdminUser; onCancel: () => void; onConfirm: () => void }) {
  return (
    <Dialog
      title="重設密碼"
      onClose={onCancel}
      actions={
        <>
          <Button variant="secondary" onClick={onCancel}>
            取消
          </Button>
          <Button onClick={onConfirm}>寄送</Button>
        </>
      }
    >
      <p className="text-[15px] leading-6">將寄送重設密碼信至 {user.email}。</p>
    </Dialog>
  )
}
