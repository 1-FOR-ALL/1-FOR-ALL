import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import type { AdminUser } from '../data/types'

/**
 * 停用帳號確認。後臺資料是示範資料，停用只改後臺的狀態，不影響登入。
 * gone 為 true 代表開啟後這位人員已不存在（存檔被其他分頁重設），只能關閉；saving 時按鈕暫停操作
 */
export function DisableDialog({
  user,
  gone = false,
  saving = false,
  onCancel,
  onConfirm,
}: {
  user: AdminUser
  gone?: boolean
  saving?: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <Dialog
      title="停用帳號"
      onClose={onCancel}
      actions={
        gone ? (
          <Button variant="secondary" onClick={onCancel}>
            關閉
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onCancel}>
              取消
            </Button>
            <Button variant="danger" disabled={saving} onClick={onConfirm}>
              停用
            </Button>
          </>
        )
      }
    >
      {gone ? (
        <p className="text-[15px] leading-6">{user.name} 已不存在，或人員資料已被其他分頁重設，無法停用。</p>
      ) : (
        <p className="text-[15px] leading-6">停用後，{user.name} 在後臺會列為「已停用」。這只變更後臺的示範狀態，帳號仍可登入。</p>
      )}
    </Dialog>
  )
}

/** 重設密碼：功能尚未開放（後端完成前不會寄信），只說明狀態，不改任何資料。後端的員工可能沒有 Email，這時不寫出空白的地址 */
export function ResetPasswordDialog({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  return (
    <Dialog
      title="重設密碼（尚未開放）"
      onClose={onClose}
      actions={
        <Button variant="secondary" onClick={onClose}>
          知道了
        </Button>
      }
    >
      <p className="text-[15px] leading-6 wrap-anywhere">
        {user.email
          ? `重設密碼尚未開放：後端完成後，才會寄送重設密碼信至 ${user.email}。目前不會寄出任何信件，也不會變更資料。`
          : '重設密碼尚未開放：這位人員沒有 Email。目前不會寄出任何信件，也不會變更資料。'}
      </p>
    </Dialog>
  )
}
