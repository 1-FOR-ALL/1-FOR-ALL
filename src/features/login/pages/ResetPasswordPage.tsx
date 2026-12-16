import { useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { LinkExpired } from '../components/LinkExpired'
import { NewPasswordForm } from '../components/NewPasswordForm'
import { AuthCard, AuthScreen, CardTitle } from '../components/ui'
import { useLoginService } from '../data/loginServiceContext'
import { useResetLink } from '../data/useResetLink'
import { fromOf, loginPaths, type FromState } from '../paths'

/** 設定新密碼：成功後請使用者用新密碼重新登入（不會自動登入） */
export function ResetPasswordPage() {
  const service = useLoginService()
  const navigate = useNavigate()
  const from = fromOf(useLocation().state)
  const token = useSearchParams()[0].get('token') ?? ''
  // 填寫期間跟著到期與其他分頁更新：連結被取代或到期時直接顯示失效，不必等到按下「確認重設」
  const live = useResetLink(token)
  // 進入頁面時的連結：本頁重設成功後，對話框後面的表單仍用它顯示帳號
  const [initial] = useState(live)
  const [done, setDone] = useState(false)
  const [expired, setExpired] = useState(false)
  // 已成功重設過的連結（重設完成後重新整理，或另一個分頁用這個連結重設）：顯示「密碼已重設」
  const showDone = done || live?.status === 'used'
  const info = live ?? initial

  if (!info || expired || (!live && !done)) return <LinkExpired />

  return (
    <AuthScreen>
      <AuthCard wide inert={showDone}>
        <CardTitle title="設定新密碼" subtitle={`帳號：${info.username}`} />
        <NewPasswordForm
          history={service.passwordHistory(info.userId)}
          submitLabel="確認重設"
          onSave={(next) => {
            const result = service.resetPassword(token, next, new Date())
            if (result.ok) {
              setDone(true)
              return 'ok'
            }
            if (result.reason === 'history') return 'history'
            setExpired(true)
            return 'invalid'
          }}
        />
      </AuthCard>
      {showDone && (
        <Dialog
          title="密碼已重設"
          actions={
            // 對話框開啟時焦點移到「返回登入」，按 Enter 即可回登入頁
            // 回登入頁時帶著原本要去的頁面：用新密碼登入後回到那一頁
            <Button autoFocus onClick={() => navigate(loginPaths.signIn, { replace: true, state: { from } satisfies FromState })}>
              返回登入
            </Button>
          }
        >
          <p className="text-[15px] leading-6">請使用新密碼重新登入。</p>
        </Dialog>
      )}
    </AuthScreen>
  )
}
