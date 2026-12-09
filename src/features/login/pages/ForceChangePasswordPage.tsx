import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { NewPasswordForm } from '../components/NewPasswordForm'
import { AuthCard, AuthScreen, CardTitle, Notice } from '../components/ui'
import { usernameOf } from '../data/accounts'
import { LoginStorageError } from '../data/loginService'
import { useLoginService } from '../data/loginServiceContext'
import { formatDate } from '../dates'
import { HOME_PATH, loginPaths } from '../paths'

/** 密碼過期：設定新密碼後才能進入系統 */
export function ForceChangePasswordPage() {
  const service = useLoginService()
  const navigate = useNavigate()
  const ticket = (useLocation().state as { ticket?: unknown } | null)?.ticket
  // 只在進入頁面時查一次：按「進入系統」後臨時通行會失效，頁面不能因此跳回登入頁
  const [userId] = useState(() => (typeof ticket === 'string' ? service.ticketUserId(ticket) : null))
  // 已變更密碼、還沒按「進入系統」就重新整理：從臨時通行紀錄恢復「密碼已更新」對話框，不再顯示改密碼表單
  const [dueDate, setDueDate] = useState<string | null>(() => (typeof ticket === 'string' ? service.changedTicketDueDate(ticket) : null))
  const [saveError, setSaveError] = useState<string | null>(null)

  if (typeof ticket !== 'string' || userId === null) return <Navigate to={loginPaths.signIn} replace />

  /** 寫入失敗時顯示提示列並停在原頁 */
  const attempt = (action: () => void) => {
    try {
      action()
    } catch (error) {
      if (error instanceof LoginStorageError) setSaveError(error.message)
      else throw error
    }
  }

  const enter = () =>
    attempt(() => {
      service.completeSignIn(ticket)
      navigate(HOME_PATH, { replace: true })
    })

  const signOut = () =>
    attempt(() => {
      service.signOut()
      navigate(loginPaths.signIn, { replace: true })
    })

  return (
    <AuthScreen>
      <AuthCard wide>
        <CardTitle title="請變更密碼" subtitle={`帳號：${usernameOf(userId)}`} />
        {saveError && !dueDate && <Notice tone="error" title={saveError} />}
        <NewPasswordForm
          history={service.passwordHistory(userId)}
          submitLabel="變更密碼並登入"
          notice={<Notice tone="info" title="密碼已過期" message="密碼每 3 個月須變更，請設定新密碼後再繼續使用。" />}
          onSave={(next) => {
            const result = service.changeExpiredPassword(ticket, next, new Date())
            if (result.ok) {
              setDueDate(result.dueDate)
              return 'ok'
            }
            if (result.reason === 'history') return 'history'
            navigate(loginPaths.signIn, { replace: true })
            return 'invalid'
          }}
        >
          <Button variant="text" onClick={signOut}>
            登出
          </Button>
        </NewPasswordForm>
      </AuthCard>
      {dueDate && (
        <Dialog title="密碼已更新" actions={<Button onClick={enter}>進入系統</Button>}>
          {saveError && <Notice tone="error" title={saveError} />}
          <p className="text-[15px] leading-6">新密碼已生效，下次須變更日期為 {formatDate(dueDate)}。</p>
        </Dialog>
      )}
    </AuthScreen>
  )
}
