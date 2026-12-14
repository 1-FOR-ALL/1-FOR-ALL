import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../../auth/authContext'
import { safeRedirectTarget } from '../../../auth/signInRedirect'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { NewPasswordForm } from '../components/NewPasswordForm'
import { AuthCard, AuthScreen, CardTitle, Notice } from '../components/ui'
import { usernameOf } from '../data/accounts'
import { LoginStorageError } from '../data/loginService'
import { useLoginService } from '../data/loginServiceContext'
import { formatDate } from '../dates'
import { loginPaths, type SignInFlowState, type SignInNotice, type SignInPageState } from '../paths'

/**
 * 密碼過期：設定新密碼後才能進入系統。
 * 「進入系統」以 useAuth().signIn 登入並回到原本要去的頁面；「登出」只丟棄臨時通行，不影響任何人的登入狀態。
 */
export function ForceChangePasswordPage() {
  const service = useLoginService()
  const navigate = useNavigate()
  const { signIn } = useAuth()
  const flow = useLocation().state as Partial<SignInFlowState> | null
  const ticket = flow?.ticket
  // 只在進入頁面時查一次：按「進入系統」後臨時通行會失效，頁面不能因此跳回登入頁
  const [userId] = useState(() => (typeof ticket === 'string' ? service.ticketUserId(ticket, new Date()) : null))
  // 已變更密碼、還沒按「進入系統」就重新整理：從臨時通行紀錄恢復「密碼已更新」對話框，不再顯示改密碼表單
  const [dueDate, setDueDate] = useState<string | null>(() =>
    typeof ticket === 'string' ? service.changedTicketDueDate(ticket, new Date()) : null,
  )
  // 「登出」與「進入系統」各自的寫入失敗提示：對話框只顯示「進入系統」本身的失敗
  const [signOutError, setSignOutError] = useState<string | null>(null)
  const [enterError, setEnterError] = useState<string | null>(null)

  if (typeof ticket !== 'string') return <Navigate to={loginPaths.signIn} replace />
  if (userId === null) {
    // 臨時通行已失效（例如過期後重新整理）：和頁面開著時失效一樣，說明原因並保留原本要去的頁面。
    // 已完成密碼變更時（記在網址的 state，重新整理仍在）提醒改用新密碼登入
    const state: SignInPageState = { from: flow?.from, notice: flow?.changed === true ? 'passwordChanged' : 'timeout' }
    return <Navigate to={loginPaths.signIn} replace state={state} />
  }

  /** 臨時通行在頁面開著時失效：回登入頁說明原因，並保留原本要去的頁面 */
  const backToSignIn = (notice: SignInNotice) =>
    navigate(loginPaths.signIn, { replace: true, state: { from: flow?.from, notice } satisfies SignInPageState })

  /** 寫入失敗時顯示提示列並停在原頁；每次操作先清掉上一次的提示 */
  const attempt = (setError: (message: string | null) => void, action: () => void) => {
    setError(null)
    try {
      action()
    } catch (error) {
      if (error instanceof LoginStorageError) setError(error.message)
      else throw error
    }
  }

  const enter = () =>
    attempt(setEnterError, () => {
      // 先作廢臨時通行（寫入失敗會停在原頁、不登入），成功後才登入
      const completed = service.completeSignIn(ticket, new Date())
      if (completed === null) {
        // 密碼已經改好，只是臨時通行過期：提醒改用新密碼登入
        backToSignIn('passwordChanged')
        return
      }
      signIn(completed)
      navigate(safeRedirectTarget({ from: flow?.from }), { replace: true })
    })

  const signOut = () =>
    attempt(setSignOutError, () => {
      service.discardTicket(ticket)
      navigate(loginPaths.signIn, { replace: true })
    })

  return (
    <AuthScreen>
      <AuthCard wide inert={dueDate !== null}>
        <CardTitle title="請變更密碼" subtitle={`帳號：${usernameOf(userId)}`} />
        {signOutError && !dueDate && <Notice tone="error" title={signOutError} />}
        <NewPasswordForm
          history={service.passwordHistory(userId)}
          submitLabel="變更密碼並登入"
          notice={<Notice tone="info" title="密碼已過期" message="密碼每 3 個月須變更，請設定新密碼後再繼續使用。" />}
          onSave={(next) => {
            setSignOutError(null)
            const result = service.changeExpiredPassword(ticket, next, new Date())
            if (result.ok) {
              setDueDate(result.dueDate)
              // 記下「已完成密碼變更」：之後臨時通行過期再重新整理，登入頁仍提示「密碼已更新」
              navigate(loginPaths.changePassword, { replace: true, state: { ...flow, ticket, changed: true } satisfies SignInFlowState })
              return 'ok'
            }
            if (result.reason === 'history') return 'history'
            backToSignIn('timeout')
            return 'invalid'
          }}
        >
          <Button variant="text" onClick={signOut}>
            登出
          </Button>
        </NewPasswordForm>
      </AuthCard>
      {dueDate && (
        <Dialog
          title="密碼已更新"
          actions={
            <Button autoFocus onClick={enter}>
              進入系統
            </Button>
          }
        >
          {enterError && <Notice tone="error" title={enterError} />}
          <p className="text-[15px] leading-6">新密碼已生效，下次須變更日期為 {formatDate(dueDate)}。</p>
        </Dialog>
      )}
    </AuthScreen>
  )
}
