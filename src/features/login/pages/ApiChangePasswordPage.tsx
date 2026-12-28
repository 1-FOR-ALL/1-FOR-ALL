import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { writeApiSession } from '../../../auth/apiSession'
import { changeOwnPassword, fetchCurrentUser } from '../../../auth/authApi'
import { useAuth } from '../../../auth/authContext'
import { safeRedirectTarget } from '../../../auth/signInRedirect'
import { Button } from '../../../components/ui/Button'
import { TextField } from '../../../components/ui/TextField'
import { ApiError } from '../../../lib/api/client'
import type { User } from '../../../types'
import { PasswordRulesPanel } from '../components/PasswordRulesPanel'
import { AuthCard, AuthScreen, CardTitle, Notice } from '../components/ui'
import { clearPendingSignIn, getPendingSignIn, type PendingSignIn } from '../data/pendingSignIn'
import { watchSharedSession } from '../data/sharedSessionWatch'
import { fromOf, loginPaths, type SignInNotice, type SignInPageState } from '../paths'
import { CURRENT_PASSWORD_RULE_LABEL, hasErrors, validateNewPassword, type NewPasswordErrors, type NewPasswordForm } from '../validation'

/** 後端接受的密碼長度上限 */
const PASSWORD_MAX_LENGTH = 128

/**
 * 變更密碼的請求失敗、卻無法確定後端有沒有存下新密碼：
 * 連不上或回應中斷（狀態 0），以及伺服器或閘道錯誤（5xx，例如後端已存下新密碼、閘道回 502／504）。
 * 後端明確拒絕（4xx，例如目前密碼不正確的 400）才是確定沒有變更。
 */
function isOutcomeUnknown(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status === 0 || error.status >= 500
}

/**
 * 首次登入須變更密碼（後端 API）：由人資或管理員建立的帳號，改密碼之前後端只接受取得登入者與改密碼。
 * 送到 PUT /api/auth/password，成功後取得登入者、存下登入憑證並進入系統。
 * 重新整理、或離開這一頁再回來（上一頁再下一頁）後暫存的登入不在了（見 pendingSignIn），回登入頁重新登入。
 */
export function ApiChangePasswordPage() {
  const from = fromOf(useLocation().state)
  // 只在進入頁面時讀一次：完成後暫存會清掉，頁面不能因此在導向前先跳回登入頁
  const [pending] = useState(() => getPendingSignIn())
  // 暫存（含剛輸入的密碼與暫時的 token）已交給這一次的表單：清掉模組裡的副本，離開後不能再用它打開這一頁
  useEffect(() => {
    if (pending) clearPendingSignIn(pending)
  }, [pending])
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
  /** 變更密碼的請求送出後斷線，或伺服器回了錯誤（5xx）：不知道後端有沒有存下新密碼，不可再用原本的密碼重送 */
  const [outcomeUnknown, setOutcomeUnknown] = useState(false)
  /**
   * 密碼已經改好，但等待期間其他分頁改了共用的登入狀態（登入了別人、同一位重新登入或登出）：以其他分頁為準，這次不登入。
   * 留在這一頁說明，不直接回登入頁：其他分頁已登入時，登入頁會馬上導走，使用者看不到密碼已經改好
   */
  const [changedElsewhere, setChangedElsewhere] = useState(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  // 共用登入狀態的監看：沿用登入頁從送出登入那一刻開始的那一份（沒有時從這一頁顯示開始），一路到改完密碼。
  // 只在送出後才開始的話，停在這一頁的期間其他分頁登入了別人，改完密碼會把對方蓋掉
  const [watch] = useState(() => pending.watch ?? watchSharedSession())
  useEffect(() => {
    watch.resume()
    return () => watch.stop()
  }, [watch])
  // 後端只要求新密碼不可與目前密碼相同：規則以目前密碼判斷，文字也改成「不可與目前密碼相同」
  const history = [pending.currentPassword]

  const edit = (field: keyof NewPasswordForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined, banner: field === 'next' ? undefined : current.banner }))
  }

  const backToSignIn = (notice?: SignInNotice) => {
    clearPendingSignIn(pending)
    navigate(loginPaths.signIn, { replace: true, state: { from, notice } satisfies SignInPageState })
  }

  // 瀏覽器從往返快取還原整頁（離開後按上一頁）：元件沒有重新掛載，表單還拿著先前的密碼與暫時的 token。
  // 和重新整理一樣讓它失效，帶著原本要去的頁面回登入頁
  const expire = useRef(() => {})
  useEffect(() => {
    expire.current = () => backToSignIn('timeout')
  })
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) expire.current()
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting || outcomeUnknown) return
    setSaveError(null)
    const formErrors = validateNewPassword(form, history, CURRENT_PASSWORD_RULE_LABEL)
    if (!formErrors.next && form.next.length > PASSWORD_MAX_LENGTH) formErrors.next = `密碼最多 ${PASSWORD_MAX_LENGTH} 個字元`
    if (hasErrors(formErrors)) {
      setErrors(formErrors)
      return
    }
    setErrors({})
    // 暫時的 token 已經到期：後端不會接受，不送出（送出後若剛好斷線，會被誤報成「無法確認是否已變更」）
    if (pending.expiresAt <= Date.now()) return backToSignIn('timeout')
    setSubmitting(true)
    try {
      await changeOwnPassword(pending.token, pending.currentPassword, form.next)
    } catch (error) {
      if (!mounted.current) return
      setSubmitting(false)
      if (error instanceof ApiError && error.status === 401) backToSignIn('timeout')
      else if (isOutcomeUnknown(error)) {
        // 請求可能已經送到後端：新密碼也許已經生效，這時再用原本的密碼重送只會失敗
        setOutcomeUnknown(true)
        setSaveError({
          title: '無法確認密碼是否已變更',
          message: '伺服器未能確認結果，新密碼可能已經生效。請返回登入，先用新密碼登入；登不進去時再用原本的密碼。',
        })
      } else setSaveError({ title: '無法變更密碼', message: '密碼尚未變更，請稍後再試，或重新登入後再變更。' })
      return
    }
    // 新密碼已生效：之後就算取不到登入者，也只需要用新密碼重新登入
    clearPendingSignIn(pending)
    const doneElsewhere = () => {
      setSubmitting(false)
      setChangedElsewhere(true)
    }
    try {
      // 共用的登入狀態被其他分頁改掉（從送出登入、停在這一頁到現在）：以其他分頁的為準，不用這次的憑證蓋掉，也不必再取登入者
      if (watch.changed()) return doneElsewhere()
      let user: User
      try {
        user = await fetchCurrentUser(pending.token)
      } catch {
        // 取不到登入者：一樣先看其他分頁有沒有改過登入狀態。改過的話登入頁會馬上導走，要留在這一頁說明密碼已經改好
        if (!mounted.current) return
        return watch.changed() ? doneElsewhere() : backToSignIn('passwordChanged')
      }
      if (!mounted.current) return
      const verdict = await watch.verdict()
      if (!mounted.current) return
      if (verdict === 'changed') return doneElsewhere()
      // 共用的登入憑證讀不到、無法確認有沒有其他分頁的登入：不寫入，回登入頁用新密碼重新登入
      if (verdict === 'uncertain') return backToSignIn('passwordChanged')
      // 等待期間登入憑證到期了：不寫入已過期的憑證，回登入頁用新密碼重新登入
      if (pending.expiresAt <= Date.now()) return backToSignIn('passwordChanged')
      writeApiSession({ token: pending.token, expiresAt: pending.expiresAt, user })
      signIn(user.id)
      navigate(safeRedirectTarget({ from }), { replace: true })
    } catch {
      if (mounted.current) backToSignIn('passwordChanged')
    }
  }

  if (changedElsewhere) {
    return (
      <AuthScreen>
        <AuthCard wide>
          <CardTitle title="密碼已更新" subtitle={`帳號：${pending.email}`} />
          <div className="flex flex-col gap-6">
            <Notice
              tone="success"
              title="密碼已更新"
              message="這個瀏覽器的登入狀態已在其他分頁變更，這次不會自動登入。之後請用新密碼登入。"
            />
            {/* 其他分頁已登入時，登入頁會直接帶到原本要去的頁面；已登出時留在登入頁，用新密碼登入 */}
            <Button className="h-11 w-full" onClick={() => backToSignIn('passwordChanged')}>
              繼續
            </Button>
          </div>
        </AuthCard>
      </AuthScreen>
    )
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
              disabled={submitting || outcomeUnknown}
              error={errors.next}
              onChange={(event) => edit('next', event.target.value)}
            />
            <TextField
              label="確認新密碼 *"
              type="password"
              autoComplete="new-password"
              value={form.confirm}
              disabled={submitting || outcomeUnknown}
              error={errors.confirm}
              hint="請再次輸入新密碼"
              onChange={(event) => edit('confirm', event.target.value)}
            />
          </div>
          <PasswordRulesPanel password={form.next} history={history} historyLabel={CURRENT_PASSWORD_RULE_LABEL} />
          {outcomeUnknown ? (
            <Button className="h-11 w-full" onClick={() => backToSignIn()}>
              返回登入
            </Button>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <Button type="submit" className="h-11 w-full" disabled={submitting}>
                {submitting ? '變更中…' : '變更密碼並登入'}
              </Button>
              <Button variant="text" disabled={submitting} onClick={() => backToSignIn()}>
                登出
              </Button>
            </div>
          )}
        </form>
      </AuthCard>
    </AuthScreen>
  )
}
