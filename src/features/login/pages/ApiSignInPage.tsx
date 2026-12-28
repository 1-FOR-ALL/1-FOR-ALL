import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { readApiSession, writeApiSession } from '../../../auth/apiSession'
import { expiresAtOf, fetchCurrentUser, login } from '../../../auth/authApi'
import { useAuth } from '../../../auth/authContext'
import { safeRedirectTarget } from '../../../auth/signInRedirect'
import { Button } from '../../../components/ui/Button'
import { TextField } from '../../../components/ui/TextField'
import { ApiError } from '../../../lib/api/client'
import type { User } from '../../../types'
import { AuthCard, AuthScreen, Brand, Notice } from '../components/ui'
import { setPendingSignIn } from '../data/pendingSignIn'
import { watchSharedSession } from '../data/sharedSessionWatch'
import { loginPaths, type FromState, type SignInNotice, type SignInPageState } from '../paths'
import { emailFormatError } from '../validation'

type Banner = { title: string; message?: string }

const NOTICES: Record<SignInNotice, Banner> = {
  passwordChanged: { title: '密碼已更新', message: '請以新密碼重新登入。' },
  timeout: { title: '操作逾時', message: '請重新登入後再變更密碼。' },
}

const CHANGED_ELSEWHERE: Banner = { title: '登入狀態已在其他分頁變更', message: '請重新登入。' }
const UNCERTAIN: Banner = { title: '暫時無法確認登入狀態', message: '瀏覽器暫時讀不到這個網站的登入資料，請稍後再試。' }

/** 後端回應 → 提示列；wrongPassword 時另外在密碼欄位下方顯示錯誤並清空密碼 */
function bannerOf(error: unknown): Banner & { wrongPassword?: true } {
  if (!(error instanceof ApiError)) return { title: '登入失敗', message: '請稍後再試。' }
  if (error.status === 401) return { title: 'Email 或密碼錯誤', message: '連續輸入錯誤多次，帳號會暫時鎖定。', wrongPassword: true }
  if (error.status === 423) return { title: '帳號已暫時鎖定', message: '連續輸入錯誤次數過多，請稍後再試，或請管理員協助解除。' }
  if (error.status === 403) return { title: '帳號已停用', message: '請聯絡管理員。' }
  if (error.status === 429) return { title: '嘗試次數過多', message: '請稍後再試。' }
  if (error.status === 400) return { title: 'Email 或密碼的格式不正確', message: '請確認後再試一次。' }
  if (error.status === 0) return { title: '無法連線到伺服器', message: '請確認網路連線，稍後再試。' }
  return { title: '登入失敗', message: '伺服器發生錯誤，請稍後再試。' }
}

/** 密碼已通過、取得登入者（GET /api/auth/me）失敗時的提示：這時的 401 是剛拿到的登入憑證被拒絕，不是帳號或密碼錯誤 */
function meBannerOf(error: unknown): Banner {
  if (error instanceof ApiError && error.status === 401) return { title: '登入憑證已失效', message: '請重新登入。' }
  if (error instanceof ApiError && error.status === 0) return { title: '無法連線到伺服器', message: '請確認網路連線，稍後再試。' }
  return { title: '登入失敗', message: '無法取得登入者資料，請稍後再試。' }
}

/**
 * 登入（後端 API）：Email、密碼，送到 POST /api/auth/login。
 * 成功後取得登入者（GET /api/auth/me）、存下登入憑證，再以共用外框的 useAuth().signIn 登入，回到 location state 的 from。
 * 等待後端回應的期間其他分頁改了共用的登入狀態時，以其他分頁為準，這次的登入不寫入（見 watchSharedSession）。
 * 後端要求先改密碼（must_change_password）時改到強制改密碼頁。鎖定與嘗試次數由後端決定，這裡只顯示結果。
 */
export function ApiSignInPage() {
  const navigate = useNavigate()
  const { userId: signedInUserId, signIn, sessionEnded } = useAuth()
  const location = useLocation()
  const pageState = location.state as SignInPageState | null
  const from = pageState?.from
  const notice = pageState?.notice && Object.hasOwn(NOTICES, pageState.notice) ? NOTICES[pageState.notice] : null
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [banner, setBanner] = useState<Banner | null>(null)
  const [submitting, setSubmitting] = useState(false)
  // 離開頁面後才回來的回應不再處理
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const toForgot = () => navigate(loginPaths.forgot, { state: { from } satisfies FromState })

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting) return
    setBanner(null)
    const fieldErrors = { email: emailFormatError(email) ?? undefined, password: password ? undefined : '請輸入密碼' }
    if (fieldErrors.email || fieldErrors.password) {
      setErrors(fieldErrors)
      return
    }
    setErrors({})
    setSubmitting(true)
    // 送出登入之前就開始監看共用的登入狀態：等待期間其他分頁登入、換人或登出時以其他分頁為準，這次的登入不寫入
    const watch = watchSharedSession()
    /** 監看交給強制改密碼頁沿用：這裡不結束 */
    let handedOver = false
    // 寫入登入憑證、或進入強制改密碼流程前的共用判斷（兩條路用同一套）：
    // 等待期間其他分頁改了共用的登入狀態：不繼續（會蓋掉對方的登入，或把已登出的狀態又登入回去）。
    // 對方已登入時，這個頁面收到通知後會跟著進入；已登出時留在這裡，請使用者再按一次。
    // 共用的登入憑證讀不到時會先補讀幾次；仍無法確認有沒有其他分頁的登入也不繼續。
    // 回傳 false 表示不繼續（已顯示提示，或這一頁已經離開）
    const canProceed = async (): Promise<boolean> => {
      const verdict = await watch.verdict()
      if (!mounted.current) return false
      if (verdict === 'changed') setBanner(CHANGED_ELSEWHERE)
      else if (verdict === 'uncertain') setBanner(UNCERTAIN)
      return verdict === 'unchanged'
    }
    try {
      const data = await login(email.trim(), password)
      // 回應沒有可用的有效期限（缺 expires_in、不是數字——字串的 "3600" 也不算——或不是正數）：
      // 算不出可信的到期時間，不能存成登入憑證，也不進入改密碼流程
      const validExpiry = typeof data.expires_in === 'number' && Number.isFinite(data.expires_in) && data.expires_in > 0
      const expiresAt = validExpiry ? expiresAtOf(data) : Number.NaN
      if (!Number.isFinite(expiresAt)) {
        if (mounted.current) setBanner({ title: '登入失敗', message: '伺服器回應的格式不正確，請稍後再試。' })
        return
      }
      if (data.must_change_password) {
        // 等待登入回應的期間其他分頁改了共用的登入狀態、或無法確認：和一般登入用同一套判斷，不進改密碼流程
        if (!(await canProceed())) return
        // 監看一路沿用到改完密碼：停在改密碼頁的期間其他分頁登入，改完後也不可蓋掉對方
        handedOver = true
        setPendingSignIn({ email: email.trim().toLowerCase(), currentPassword: password, token: data.access_token, expiresAt, watch })
        // 原本要去的頁面一路帶到強制改密碼頁，完成後再回去
        navigate(loginPaths.changePassword, { state: { from } satisfies FromState })
        return
      }
      let user: User
      try {
        user = await fetchCurrentUser(data.access_token)
      } catch (error) {
        // 兩支請求都成功才寫入登入憑證；這裡失敗時維持未登入，輸入的內容保留
        if (mounted.current) setBanner(meBannerOf(error))
        return
      }
      if (!mounted.current) return
      if (!(await canProceed())) return
      // 等待期間登入憑證到期了：不寫入已過期的憑證（共用外框不會接受），留在登入頁，原本要去的頁面保留
      if (expiresAt <= Date.now()) {
        setBanner({ title: '登入憑證已失效', message: '請重新登入。' })
        return
      }
      // 先存登入憑證再登入：signIn 只接受憑證裡的登入者
      writeApiSession({ token: data.access_token, expiresAt, user })
      signIn(user.id)
      navigate(safeRedirectTarget(location.state), { replace: true })
    } catch (error) {
      if (!mounted.current) return
      const { wrongPassword, ...next } = bannerOf(error)
      setBanner(next)
      if (wrongPassword) {
        setPassword('')
        setErrors({ password: 'Email 或密碼錯誤，請重新輸入' })
      }
    } finally {
      if (!handedOver) watch.stop()
      if (mounted.current) setSubmitting(false)
    }
  }

  // 已登入的人不顯示登入表單；登入憑證已經不在（剛到期，還沒登出）時照常顯示表單，不來回導向
  if (signedInUserId !== null && readApiSession()?.user.id === signedInUserId) {
    return <Navigate to={safeRedirectTarget(location.state)} replace />
  }

  return (
    <AuthScreen>
      <AuthCard>
        <Brand />
        {banner && <Notice tone="error" title={banner.title} message={banner.message} />}
        {!banner && notice && <Notice tone="info" title={notice.title} message={notice.message} />}
        {!banner && !notice && sessionEnded && <Notice tone="info" title="登入已逾時" message="請重新登入。" />}
        <form className="flex flex-col gap-6" onSubmit={submit} noValidate>
          <div className="flex flex-col gap-4">
            <TextField
              label="Email"
              type="email"
              placeholder="name@company.com"
              autoComplete="username"
              value={email}
              disabled={submitting}
              error={errors.email}
              onChange={(event) => {
                setEmail(event.target.value)
                setErrors((current) => ({ ...current, email: undefined }))
              }}
            />
            <TextField
              label="密碼"
              type="password"
              placeholder="請輸入密碼"
              autoComplete="current-password"
              value={password}
              disabled={submitting}
              error={errors.password}
              onChange={(event) => {
                setPassword(event.target.value)
                setErrors((current) => ({ ...current, password: undefined }))
              }}
            />
            <div className="flex justify-end">
              <Button variant="text" onClick={toForgot}>
                忘記密碼？
              </Button>
            </div>
          </div>
          <Button type="submit" className="h-11 w-full" disabled={submitting}>
            {submitting ? '登入中…' : '登入'}
          </Button>
        </form>
      </AuthCard>
    </AuthScreen>
  )
}
