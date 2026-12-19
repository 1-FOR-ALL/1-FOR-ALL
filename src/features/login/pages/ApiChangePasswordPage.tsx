import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { writeApiSession } from '../../../auth/apiSession'
import { changeOwnPassword, fetchCurrentUser } from '../../../auth/authApi'
import { useAuth } from '../../../auth/authContext'
import { safeRedirectTarget } from '../../../auth/signInRedirect'
import { Button } from '../../../components/ui/Button'
import { TextField } from '../../../components/ui/TextField'
import { ApiError } from '../../../lib/api/client'
import { PasswordRulesPanel } from '../components/PasswordRulesPanel'
import { AuthCard, AuthScreen, CardTitle, Notice } from '../components/ui'
import { clearPendingSignIn, getPendingSignIn, type PendingSignIn } from '../data/pendingSignIn'
import { fromOf, loginPaths, type SignInNotice, type SignInPageState } from '../paths'
import { hasErrors, validateNewPassword, type NewPasswordErrors, type NewPasswordForm } from '../validation'

/** 後端接受的密碼長度上限 */
const PASSWORD_MAX_LENGTH = 128

/**
 * 首次登入須變更密碼（後端 API）：由人資或管理員建立的帳號，改密碼之前後端只接受取得登入者與改密碼。
 * 送到 PUT /api/auth/password，成功後取得登入者、存下登入憑證並進入系統。
 * 重新整理後暫存的登入不在了（見 pendingSignIn），回登入頁重新登入。
 */
export function ApiChangePasswordPage() {
  const from = fromOf(useLocation().state)
  // 只在進入頁面時讀一次：完成後暫存會清掉，頁面不能因此在導向前先跳回登入頁
  const [pending] = useState(() => getPendingSignIn())
  if (!pending) {
    return <Navigate to={loginPaths.signIn} replace state={{ from, notice: 'timeout' } satisfies SignInPageState} />
  }
  return <ChangePasswordForm pending={pending} from={from} />
}

function ChangePasswordForm({ pending, from }: { pending: PendingSignIn; from: unknown }) {
  const navigate = useNavigate()
  const { signIn } = useAuth()
  const [form, setForm] = useState<NewPasswordForm>({ next: '', confirm: '' })
  const [errors, setErrors] = useState<NewPasswordErrors>({})
  const [saveError, setSaveError] = useState<{ title: string; message?: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  // 後端只要求新密碼不可與目前密碼相同；規則面板的「不可與前 3 次密碼相同」以目前密碼判斷
  const history = [pending.currentPassword]

  const edit = (field: keyof NewPasswordForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined, banner: field === 'next' ? undefined : current.banner }))
  }

  const backToSignIn = (notice?: SignInNotice) => {
    clearPendingSignIn()
    navigate(loginPaths.signIn, { replace: true, state: { from, notice } satisfies SignInPageState })
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting) return
    setSaveError(null)
    const formErrors = validateNewPassword(form, history)
    if (!formErrors.next && form.next.length > PASSWORD_MAX_LENGTH) formErrors.next = `密碼最多 ${PASSWORD_MAX_LENGTH} 個字元`
    if (hasErrors(formErrors)) {
      setErrors(formErrors)
      return
    }
    setErrors({})
    setSubmitting(true)
    try {
      await changeOwnPassword(pending.token, pending.currentPassword, form.next)
    } catch (error) {
      if (!mounted.current) return
      setSubmitting(false)
      if (error instanceof ApiError && error.status === 401) backToSignIn('timeout')
      else if (error instanceof ApiError && error.status === 0)
        setSaveError({ title: '無法連線到伺服器', message: '密碼尚未變更，請稍後再試。' })
      else setSaveError({ title: '無法變更密碼', message: '密碼尚未變更，請稍後再試，或重新登入後再變更。' })
      return
    }
    // 新密碼已生效：之後就算取不到登入者，也只需要用新密碼重新登入
    clearPendingSignIn()
    try {
      const user = await fetchCurrentUser(pending.token)
      if (!mounted.current) return
      writeApiSession({ token: pending.token, expiresAt: pending.expiresAt, user })
      signIn(user.id)
      navigate(safeRedirectTarget({ from }), { replace: true })
    } catch {
      if (mounted.current) backToSignIn('passwordChanged')
    }
  }

  return (
    <AuthScreen>
      <AuthCard wide>
        <CardTitle title="請變更密碼" subtitle={`帳號：${pending.email}`} />
        <form className="flex flex-col gap-6" onSubmit={submit} noValidate>
          <Notice tone="info" title="首次登入須變更密碼" message="請設定新密碼後再繼續使用。" />
          {errors.banner && <Notice tone="error" title={errors.banner.title} message={errors.banner.message} />}
          {saveError && <Notice tone="error" title={saveError.title} message={saveError.message} />}
          <div className="flex flex-col gap-4">
            <TextField
              label="新密碼 *"
              type="password"
              autoComplete="new-password"
              value={form.next}
              disabled={submitting}
              error={errors.next}
              onChange={(event) => edit('next', event.target.value)}
            />
            <TextField
              label="確認新密碼 *"
              type="password"
              autoComplete="new-password"
              value={form.confirm}
              disabled={submitting}
              error={errors.confirm}
              hint="請再次輸入新密碼"
              onChange={(event) => edit('confirm', event.target.value)}
            />
          </div>
          <PasswordRulesPanel password={form.next} history={history} />
          <div className="flex flex-col items-center gap-2">
            <Button type="submit" className="h-11 w-full" disabled={submitting}>
              {submitting ? '變更中…' : '變更密碼並登入'}
            </Button>
            <Button variant="text" disabled={submitting} onClick={() => backToSignIn()}>
              登出
            </Button>
          </div>
        </form>
      </AuthCard>
    </AuthScreen>
  )
}
