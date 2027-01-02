import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { TextField } from '../../../components/ui/TextField'
import { passwordError } from '../data/rules'
import type { AdminUser } from '../data/types'
import type { ResetPasswordResult } from '../data/usersStore'

/**
 * 停用帳號確認。示範模式只改後臺的狀態，不影響登入；後端模式（apiMode）停用後對方無法登入。
 * gone 為 true 代表開啟後這位人員已不存在（存檔被其他分頁重設），只能關閉；saving 時按鈕暫停操作
 */
export function DisableDialog({
  user,
  gone = false,
  saving = false,
  apiMode = false,
  onCancel,
  onConfirm,
}: {
  user: AdminUser
  gone?: boolean
  saving?: boolean
  apiMode?: boolean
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
      ) : apiMode ? (
        <p className="text-[15px] leading-6">停用後，{user.name} 將無法登入，在後臺會列為「已停用」。</p>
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

/**
 * 後端模式的重設密碼：管理者輸入新密碼與確認密碼，送出後對方下次登入時必須改密碼。
 * 輸入的密碼只放在這個對話框的狀態裡，不寫進任何儲存。送出中按鈕與欄位都停用、不能關閉；失敗時原因顯示在對話框內
 */
export function ApiResetPasswordDialog({
  user,
  onReset,
  onDone,
  onClose,
}: {
  user: AdminUser
  onReset: (password: string) => Promise<ResetPasswordResult>
  /** 重設成功：關閉對話框並提示 */
  onDone: () => void
  onClose: () => void
}) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({})
  const [reason, setReason] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    if (saving) return
    const next = { password: passwordError(password, '請輸入新密碼'), confirm: password === confirm ? undefined : '兩次輸入的密碼不一致' }
    setErrors(next)
    setReason(null)
    if (next.password || next.confirm) return
    setSaving(true)
    const result = await onReset(password)
    setSaving(false)
    if (result.ok) onDone()
    else {
      setErrors(result.errors ?? {})
      setReason(result.reason)
    }
  }

  return (
    <Dialog
      title="重設密碼"
      onClose={() => {
        if (!saving) onClose()
      }}
      actions={
        <>
          <Button variant="secondary" disabled={saving} onClick={onClose}>
            取消
          </Button>
          <Button disabled={saving} onClick={() => void submit()}>
            重設密碼
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-[15px] leading-6">設定新密碼後，{user.name} 下次登入時必須改密碼。</p>
        <TextField
          label="新密碼"
          type="password"
          autoComplete="new-password"
          value={password}
          error={errors.password}
          disabled={saving}
          onChange={(event) => setPassword(event.target.value)}
        />
        <TextField
          label="確認新密碼"
          type="password"
          autoComplete="new-password"
          value={confirm}
          error={errors.confirm}
          disabled={saving}
          onChange={(event) => setConfirm(event.target.value)}
        />
        {reason && (
          <p role="alert" className="text-[13px] leading-5 font-bold text-warning wrap-anywhere">
            {reason}
          </p>
        )}
      </div>
    </Dialog>
  )
}
