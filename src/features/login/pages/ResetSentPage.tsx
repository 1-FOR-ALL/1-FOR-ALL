import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { AuthCard, AuthScreen, CardTitle, Notice } from '../components/ui'
import { LoginStorageError, RESET_VALID_MINUTES } from '../data/loginService'
import { useLoginService } from '../data/loginServiceContext'
import { loginPaths, withToken } from '../paths'
import type { ResetRequestState } from './ForgotPasswordPage'

const isRequest = (value: unknown): value is ResetRequestState =>
  typeof value === 'object' &&
  value !== null &&
  ['email', 'maskedEmail', 'token'].every((key) => typeof (value as Record<string, unknown>)[key] === 'string')

/** 重設信已寄出：開啟信件（demo）、重新寄送、返回登入 */
export function ResetSentPage() {
  const service = useLoginService()
  const navigate = useNavigate()
  const request = useLocation().state
  const [saveError, setSaveError] = useState<string | null>(null)

  if (!isRequest(request)) return <Navigate to={loginPaths.forgot} replace />

  const resend = () => {
    try {
      const result = service.requestReset(request.email, new Date())
      if (result.ok) navigate(loginPaths.sent, { replace: true, state: { ...request, token: result.token } satisfies ResetRequestState })
    } catch (error) {
      if (error instanceof LoginStorageError) setSaveError(error.message)
      else throw error
    }
  }

  return (
    <AuthScreen>
      <AuthCard>
        <CardTitle title="請查看您的信箱" />
        {saveError && <Notice tone="error" title={saveError} />}
        <Notice tone="success" title="已寄出" message={`已寄至 ${request.maskedEmail}，連結 ${RESET_VALID_MINUTES} 分鐘內有效。`} />
        <p className="text-[13px] leading-5 text-ink-2">若幾分鐘內沒有收到，請檢查垃圾郵件匣，或重新寄送。</p>
        <div className="flex flex-col items-center gap-2">
          <Button className="h-11 w-full" onClick={() => navigate(withToken(loginPaths.mail, request.token))}>
            開啟重設信件（demo）
          </Button>
          <Button variant="secondary" className="h-11 w-full" onClick={resend}>
            重新寄送
          </Button>
          <Button variant="text" onClick={() => navigate(loginPaths.signIn)}>
            返回登入
          </Button>
        </div>
      </AuthCard>
    </AuthScreen>
  )
}
