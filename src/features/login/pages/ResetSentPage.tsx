import { useEffect, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { AuthCard, AuthScreen, CardTitle, Notice } from '../components/ui'
import { LoginStorageError, RESET_VALID_MINUTES } from '../data/loginService'
import { useLoginService } from '../data/loginServiceContext'
import { parseLocal } from '../dates'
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
  const [, setExpiredChecks] = useState(0)

  // 每次顯示都重新檢查：超過 30 分鐘、被重新寄送取代或已使用的連結不能再開啟
  const info = isRequest(request) ? service.resetInfo(request.token, new Date()) : null
  const linkValid = info?.status === 'valid'
  const expiresAt = linkValid ? info.expiresAt : null

  // 停在這頁直到連結到期：到期時重新顯示，改為「連結已失效」並停用「開啟重設信件」；重新寄送後依新連結重新計時
  useEffect(() => {
    if (!expiresAt) return
    // 多等 100 毫秒：計時器偶爾會比預定時間早一點觸發，那時連結仍有效，就不會再更新
    const delay = Math.max(0, parseLocal(expiresAt).getTime() - Date.now()) + 100
    const timer = setTimeout(() => setExpiredChecks((count) => count + 1), delay)
    return () => clearTimeout(timer)
  }, [expiresAt])

  if (!isRequest(request)) return <Navigate to={loginPaths.forgot} replace />

  const resend = () => {
    // 上一次的儲存錯誤不再適用：成功就不顯示，失敗會重新設定
    setSaveError(null)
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
        {linkValid ? (
          <Notice tone="success" title="已寄出" message={`已寄至 ${request.maskedEmail}，連結 ${RESET_VALID_MINUTES} 分鐘內有效。`} />
        ) : (
          <Notice tone="error" title="連結已失效" message="請重新寄送重設連結。" />
        )}
        <p className="text-[13px] leading-5 text-ink-2">若幾分鐘內沒有收到，請檢查垃圾郵件匣，或重新寄送。</p>
        <div className="flex flex-col items-center gap-2">
          <Button className="h-11 w-full" disabled={!linkValid} onClick={() => navigate(withToken(loginPaths.mail, request.token))}>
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
