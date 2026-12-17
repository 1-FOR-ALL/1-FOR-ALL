import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../../auth/authContext'
import { safeRedirectTarget } from '../../../auth/signInRedirect'
import { Button } from '../../../components/ui/Button'
import { TextField } from '../../../components/ui/TextField'
import { AuthCard, AuthScreen, Brand, Notice } from '../components/ui'
import { LOCK_MINUTES, LoginStorageError, MAX_ATTEMPTS, type SignInResult } from '../data/loginService'
import { useLoginService } from '../data/loginServiceContext'
import { loginPaths, type FromState, type SignInFlowState, type SignInNotice, type SignInPageState } from '../paths'

/** storage：儲存失敗的提示，下一次送出時就清掉（其他提示，例如剩餘次數，留到有新結果再換） */
type Banner = { title: string; message?: string; storage?: true }

/** 這次讀不到登入資料：沒有比對密碼、沒有計入失敗次數，下一次送出時清掉 */
const UNREADABLE_BANNER: Banner = { title: '讀取失敗', message: '目前讀不到瀏覽器裡的登入資料，請稍後再試。', storage: true }

const LOCKED_BANNER: Banner = { title: '帳號已暫時鎖定', message: `連續輸入錯誤 ${MAX_ATTEMPTS} 次，請於 ${LOCK_MINUTES} 分鐘後再試。` }

/** 強制改密碼途中臨時通行失效時，登入頁的說明 */
const NOTICES: Record<SignInNotice, Banner> = {
  passwordChanged: { title: '密碼已更新', message: '請以新密碼重新登入。' },
  timeout: { title: '操作逾時', message: '請重新登入後再變更密碼。' },
}

/**
 * 登入：帳號、密碼；連續錯 5 次鎖定 1 分鐘，時間到自動恢復。
 * 成功後以共用外框的 useAuth().signIn 登入，回到 location state 的 from（無效時回首頁）；已登入的人打開本頁直接導走。
 */
export function SignInPage() {
  const service = useLoginService()
  const navigate = useNavigate()
  const { userId: signedInUserId, signIn } = useAuth()
  const location = useLocation()
  const pageState = location.state as SignInPageState | null
  const from = pageState?.from
  const notice = pageState?.notice && Object.hasOwn(NOTICES, pageState.notice) ? NOTICES[pageState.notice] : null
  // 在這一頁被鎖定後重新整理：鎖定仍有效時直接顯示鎖定畫面，不先顯示可輸入的表單。
  // 這時讀不到登入資料（不知道是否仍鎖定）也先維持鎖定，讀得到時由下面的每秒檢查決定是否解除
  // expired：開頁這次讀取就確認鎖定已到期（讀不到時不算），由下面的 effect 拿掉網址 state 的 lockedUsername
  const [{ restored, expired }] = useState(() => {
    const lockedUsername = pageState?.lockedUsername
    if (typeof lockedUsername !== 'string') return { restored: null, expired: false }
    const lock = service.lockState(lockedUsername, new Date())
    return { restored: lock ? lockedUsername : null, expired: lock === null }
  })
  const [username, setUsername] = useState(restored ?? '')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ username?: string; password?: string }>({})
  const [banner, setBanner] = useState<Banner | null>(restored !== null ? LOCKED_BANNER : null)
  const [locked, setLocked] = useState(restored !== null)
  // 已確認鎖定解除、還沒拿掉網址 state 的 lockedUsername：用確認解除的那一次讀取結果，不再重讀
  // （重讀剛好讀不到時會留下舊的 state，下次重新整理又讀不到就再次鎖住）
  const [unlockConfirmed, setUnlockConfirmed] = useState(expired)

  // 鎖定期間每秒檢查一次登入資料：鎖定到期，或其他分頁重設密碼解除鎖定後，恢復可輸入。讀不到時維持鎖定
  useEffect(() => {
    if (!locked) return
    const timer = setInterval(() => {
      if (service.lockState(username, new Date()) === null) {
        setLocked(false)
        setBanner(null)
        setUnlockConfirmed(true)
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [locked, service, username])

  // 確認鎖定已解除（開頁時就已到期，或上面的每秒檢查解除）：拿掉網址 state 的 lockedUsername，
  // 之後重新整理剛好讀不到時不會又顯示鎖定。讀不到（不知道是否仍鎖定）時不會走到這裡，state 保留
  useEffect(() => {
    if (!unlockConfirmed || pageState?.lockedUsername === undefined) return
    navigate(loginPaths.signIn, { replace: true, state: { ...pageState, lockedUsername: undefined } satisfies SignInPageState })
  }, [unlockConfirmed, pageState, navigate])

  // 忘記密碼流程帶著原本要去的頁面，重設後用新密碼登入仍回到那一頁
  const toForgot = () => navigate(loginPaths.forgot, { state: { from } satisfies FromState })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (locked) return
    // 上一次的儲存失敗不再適用：在欄位檢查之前清掉，這次失敗會重新顯示
    setBanner((current) => (current?.storage ? null : current))
    const fieldErrors = { username: username.trim() ? undefined : '請輸入帳號', password: password ? undefined : '請輸入密碼' }
    if (fieldErrors.username || fieldErrors.password) {
      setErrors(fieldErrors)
      return
    }
    let result: SignInResult
    try {
      result = service.signIn(username, password, new Date())
    } catch (error) {
      if (error instanceof LoginStorageError) {
        setBanner({ title: error.message, storage: true })
        return
      }
      throw error
    }
    if (result.status === 'ok') {
      signIn(result.userId)
      navigate(safeRedirectTarget(location.state), { replace: true })
    } else if (result.status === 'expired') {
      // 原本要去的頁面一路帶到強制改密碼頁，完成後再回去
      const state: SignInFlowState = { ticket: result.ticket, from }
      navigate(loginPaths.changePassword, { state })
    } else if (result.status === 'unreadable') {
      // 沒有比對密碼：輸入保留，讀取恢復後可直接再送出
      setErrors({})
      setBanner(UNREADABLE_BANNER)
    } else if (result.status === 'invalid') {
      setPassword('')
      setErrors({ password: '帳號或密碼錯誤，請重新輸入' })
      setBanner({
        title: '帳號或密碼錯誤',
        message: `剩餘嘗試次數 ${result.remaining} 次，連續錯誤 ${MAX_ATTEMPTS} 次將暫時鎖定 ${LOCK_MINUTES} 分鐘。`,
      })
    } else {
      setPassword('')
      setErrors({})
      setLocked(true)
      setUnlockConfirmed(false)
      setBanner(LOCKED_BANNER)
      // 記在網址的 state（重新整理仍在），原本要去的頁面與說明照樣保留
      navigate(loginPaths.signIn, { replace: true, state: { ...pageState, lockedUsername: username } satisfies SignInPageState })
    }
  }

  // 已登入的人不顯示登入表單
  if (signedInUserId !== null) return <Navigate to={safeRedirectTarget(location.state)} replace />

  return (
    <AuthScreen>
      <AuthCard>
        <Brand />
        {banner && <Notice tone="error" title={banner.title} message={banner.message} />}
        {!banner && notice && <Notice tone="info" title={notice.title} message={notice.message} />}
        <form className="flex flex-col gap-6" onSubmit={submit} noValidate>
          <div className="flex flex-col gap-4">
            <TextField
              label="帳號"
              placeholder="請輸入帳號"
              autoComplete="username"
              value={username}
              disabled={locked}
              error={errors.username}
              onChange={(event) => {
                setUsername(event.target.value)
                setErrors((current) => ({ ...current, username: undefined }))
              }}
            />
            <TextField
              label="密碼"
              type="password"
              placeholder="請輸入密碼"
              autoComplete="current-password"
              value={password}
              disabled={locked}
              error={errors.password}
              onChange={(event) => {
                setPassword(event.target.value)
                setErrors((current) => ({ ...current, password: undefined }))
              }}
            />
            {!locked && (
              <div className="flex justify-end">
                <Button variant="text" onClick={toForgot}>
                  忘記密碼？
                </Button>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Button type="submit" className="h-11 w-full" disabled={locked}>
              登入
            </Button>
            {locked && (
              <Button variant="secondary" className="h-11 w-full" onClick={toForgot}>
                改用 Email 重設密碼
              </Button>
            )}
          </div>
        </form>
      </AuthCard>
    </AuthScreen>
  )
}
