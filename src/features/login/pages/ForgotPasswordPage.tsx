import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { TextField } from '../../../components/ui/TextField'
import { AuthCard, AuthScreen, CardTitle, Notice } from '../components/ui'
import { LoginStorageError } from '../data/loginService'
import { useLoginService } from '../data/loginServiceContext'
import { fromOf, loginPaths, type FromState } from '../paths'
import { emailFormatError } from '../validation'

/** 已寄出頁需要的資料（放在網址的 state，重新整理仍保留）；from 是登入後要回去的頁面 */
export interface ResetRequestState extends FromState {
  email: string
  maskedEmail: string
  token: string
}

/** 忘記密碼：輸入公司 Email 建立示範重設連結（示範版本不寄真實郵件） */
export function ForgotPasswordPage() {
  const service = useLoginService()
  const navigate = useNavigate()
  // 從登入頁帶來的原本頁面：一路帶到設定新密碼後的「返回登入」
  const from = fromOf(useLocation().state)
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    // 上一次的儲存失敗不再適用：在格式檢查之前清掉，這次失敗會重新顯示
    setSaveError(null)
    const formatError = emailFormatError(email)
    if (formatError) {
      setError(formatError)
      return
    }
    try {
      const result = service.requestReset(email, new Date())
      if (!result.ok) {
        setError('此 Email 未綁定任何帳號')
        return
      }
      const state: ResetRequestState = { email: email.trim(), maskedEmail: result.maskedEmail, token: result.token, from }
      navigate(loginPaths.sent, { state })
    } catch (failure) {
      if (failure instanceof LoginStorageError) setSaveError(failure.message)
      else throw failure
    }
  }

  return (
    <AuthScreen>
      <AuthCard>
        <CardTitle title="忘記密碼" subtitle="輸入帳號綁定的公司 Email。示範版本不會寄出真實郵件，送出後可在站內開啟重設信件。" />
        {saveError && <Notice tone="error" title={saveError} />}
        <form className="flex flex-col gap-6" onSubmit={submit} noValidate>
          <TextField
            label="公司 Email *"
            type="email"
            placeholder="name@company.com"
            autoComplete="email"
            value={email}
            error={error ?? undefined}
            onChange={(event) => {
              setEmail(event.target.value)
              setError(null)
            }}
          />
          <div className="flex flex-col items-center gap-2">
            <Button type="submit" className="h-11 w-full">
              建立示範重設連結
            </Button>
            <Button variant="text" onClick={() => navigate(loginPaths.signIn, { state: { from } satisfies FromState })}>
              返回登入
            </Button>
          </div>
        </form>
      </AuthCard>
    </AuthScreen>
  )
}
