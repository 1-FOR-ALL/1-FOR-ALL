import { useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { LinkExpired } from '../components/LinkExpired'
import { NewPasswordForm } from '../components/NewPasswordForm'
import { AuthCard, AuthScreen, CardTitle } from '../components/ui'
import { useLoginService } from '../data/loginServiceContext'
import { fromOf, loginPaths, type FromState } from '../paths'

/** 設定新密碼：成功後請使用者用新密碼重新登入（不會自動登入） */
export function ResetPasswordPage() {
  const service = useLoginService()
  const navigate = useNavigate()
  const from = fromOf(useLocation().state)
  const token = useSearchParams()[0].get('token') ?? ''
  // 只在進入頁面時檢查：重設成功後連結會失效，對話框後面的表單仍要保留
  const [info] = useState(() => service.resetInfo(token, new Date()))
  // 已成功重設過的連結（例如重設完成後重新整理）：直接顯示「密碼已重設」
  const [done, setDone] = useState(info?.status === 'used')
  const [expired, setExpired] = useState(false)

  if (!info || expired) return <LinkExpired />

  return (
    <AuthScreen>
      <AuthCard wide inert={done}>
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
      {done && (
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
