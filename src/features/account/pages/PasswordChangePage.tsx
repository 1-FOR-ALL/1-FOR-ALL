import { Check, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { TextField } from '../../../components/ui/TextField'
import { ApiError, isApiEnabled } from '../../../lib/api/client'
import { LoginStorageError } from '../../login/data/loginService'
import { useLoginService } from '../../login/data/loginServiceContext'
import { Card, ErrorBanner, Page } from '../components/ui'
import {
  API_OLD_PASSWORD_BANNER,
  API_OUTCOME_UNKNOWN,
  API_PASSWORD_MAX_LENGTH,
  changePasswordViaApi,
  fetchPasswordChangedAt,
  isOutcomeUnknown,
  isWrongCurrentPassword,
  notifyPasswordChanged,
} from '../data/passwordApi'
import { useApiPasswordStatus } from '../data/useApiPasswordStatus'
import { PASSWORD_UNREADABLE, usePasswordStatus } from '../data/usePasswordStatus'
import { formatDate } from '../dates'
import { accountPaths } from '../routes'
import { useIsActiveTab } from '../tabs/activeTab'
import {
  CURRENT_PASSWORD_RULE_LABEL,
  NEW_PASSWORD_RULE_ERROR,
  OLD_PASSWORD_BANNER,
  OLD_PASSWORD_ERROR,
  hasErrors,
  passwordRuleList,
  passwordRules,
  validatePasswordForm,
  type PasswordForm,
  type PasswordFormErrors,
} from '../validation'

const EMPTY_FORM: PasswordForm = { current: '', next: '', confirm: '' }

/** 變更密碼：設定了後端網址（VITE_API_BASE_URL）時送到後端，否則改瀏覽器裡的示範資料 */
export function PasswordChangePage() {
  return isApiEnabled() ? <ApiPasswordChangePage /> : <DemoPasswordChangePage />
}

interface FormViewProps {
  form: PasswordForm
  errors: PasswordFormErrors
  /** 每條規則的狀態（新密碼尚未輸入時為 neutral） */
  ruleStates: Record<string, 'neutral' | 'met' | 'unmet'>
  historyLabel?: string
  /** 欄位下方、按鈕上方的提示列 */
  banners: ReactNode
  /** 送出中或結果不明時，欄位與送出鈕不可操作 */
  locked?: boolean
  submitLabel?: string
  onEdit: (field: keyof PasswordForm, value: string) => void
  onSubmit: () => void
  onCancel: () => void
}

/** 三個欄位、密碼規則與按鈕；示範模式與後端模式共用 */
function PasswordFormView({
  form,
  errors,
  ruleStates,
  historyLabel,
  banners,
  locked,
  submitLabel,
  onEdit,
  onSubmit,
  onCancel,
}: FormViewProps) {
  return (
    <Card className="flex flex-col gap-6">
      {/* 欄位與密碼規則並排；內容區放不下時密碼規則換到欄位下方 */}
      <div className="flex flex-wrap gap-8">
        <div className="flex min-w-[min(15rem,100%)] flex-1 flex-col gap-4">
          <TextField
            label="舊密碼 *"
            type="password"
            autoComplete="current-password"
            value={form.current}
            disabled={locked}
            error={errors.current}
            onChange={(event) => onEdit('current', event.target.value)}
          />
          <TextField
            label="新密碼 *"
            type="password"
            autoComplete="new-password"
            value={form.next}
            disabled={locked}
            error={errors.next}
            onChange={(event) => onEdit('next', event.target.value)}
          />
          <TextField
            label="確認新密碼 *"
            type="password"
            autoComplete="new-password"
            value={form.confirm}
            disabled={locked}
            error={errors.confirm}
            hint="請再次輸入新密碼"
            onChange={(event) => onEdit('confirm', event.target.value)}
          />
        </div>
        <div className="w-[360px] max-w-full shrink-0 rounded-lg bg-paper-soft p-6">
          <h2 className="text-[16px] leading-6 font-bold">密碼規則</h2>
          <ul className="mt-3 flex flex-col gap-3 text-[15px] leading-6" aria-label="密碼規則">
            {passwordRuleList(historyLabel).map((rule) => {
              const state = ruleStates[rule.id]
              return (
                <li
                  key={rule.id}
                  data-rule={rule.id}
                  data-state={state}
                  className={`flex items-center gap-2 ${state === 'unmet' ? 'font-bold text-warning' : ''}`}
                >
                  {state === 'neutral' && (
                    <span className="flex size-4 items-center justify-center" aria-hidden="true">
                      •
                    </span>
                  )}
                  {state === 'met' && <Check className="size-4" strokeWidth={2} aria-label="符合" />}
                  {state === 'unmet' && <X className="size-4" strokeWidth={2} aria-label="未符合" />}
                  {rule.label}
                </li>
              )
            })}
          </ul>
        </div>
      </div>

      {errors.banner && <ErrorBanner title={errors.banner.title} message={errors.banner.message} />}
      {banners}

      <div className="flex justify-end gap-2">
        <Button variant="secondary" className="h-11 px-4" onClick={onCancel}>
          取消
        </Button>
        <Button className="h-11 px-4" disabled={locked} onClick={onSubmit}>
          {submitLabel ?? '送出'}
        </Button>
      </div>
    </Card>
  )
}

/** 編輯欄位：清掉該欄位的錯誤，提示列只跟著造成它的欄位一起消失 */
function clearFieldError(current: PasswordFormErrors, field: keyof PasswordForm): PasswordFormErrors {
  const next = { ...current, [field]: undefined }
  if (current.banner?.field === field) next.banner = undefined
  return next
}

/**
 * 示範模式的變更密碼：三個欄位、即時密碼規則、送出檢查；成功後維持登入。
 * 密碼資料由登入模組管理（localStorage `eip.login.v1`），變更後登入頁就要用新密碼。
 */
function DemoPasswordChangePage() {
  const navigate = useNavigate()
  const active = useIsActiveTab()
  const { currentUser } = useCurrentUser()
  const login = useLoginService()
  const { passwords, unreadable } = usePasswordStatus(currentUser.id)
  const [form, setForm] = useState<PasswordForm>(EMPTY_FORM)
  const [errors, setErrors] = useState<PasswordFormErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  /** 變更成功、等使用者按確定：下次到期日與送出前的密碼紀錄 */
  const [success, setSuccess] = useState<{ dueDate: string; history: string[] } | null>(null)

  // 成功後新密碼已寫進紀錄；規則面板仍以送出前的紀錄判斷，避免在對話框後面顯示紅色 ✕
  const rules = passwordRules(form.next, success ? success.history : passwords)
  /** 送出時讀不到密碼資料；登入模組通知重讀、而且讀得到時清除（輸入的內容保留，恢復後可直接再送出） */
  const [readFailed, setReadFailed] = useState(false)
  useEffect(() => {
    if (!readFailed) return
    return login.subscribe(() => {
      if (!login.passwordStatus(currentUser.id, new Date()).unreadable) setReadFailed(false)
    })
  }, [readFailed, login, currentUser.id])
  const showUnreadable = unreadable || readFailed

  const edit = (field: keyof PasswordForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => clearFieldError(current, field))
  }

  const submit = () => {
    // 讀不到密碼資料時，舊密碼與前 3 次密碼都沒有可靠的資料可比對，不送出
    if (unreadable) {
      setSaveError(null)
      setReadFailed(true)
      return
    }
    const formErrors = validatePasswordForm(form, passwords)
    if (hasErrors(formErrors)) {
      setErrors(formErrors)
      return
    }
    let result: ReturnType<typeof login.changePassword>
    try {
      // 舊密碼與前 3 次密碼由登入模組以最新的資料再檢查一次（其他分頁可能剛改過密碼）
      result = login.changePassword(currentUser.id, form.current, form.next, new Date())
    } catch (error) {
      if (error instanceof LoginStorageError) {
        // 這次讀取剛好失敗：顯示讀不到的提示，跟容量不足、寫入被拒的「儲存失敗」分開
        if (error.reason === 'unreadable') {
          setSaveError(null)
          setReadFailed(true)
        } else setSaveError(error.message)
        return
      }
      throw error
    }
    if (!result.ok) {
      setErrors(
        result.reason === 'current'
          ? { current: OLD_PASSWORD_ERROR, banner: OLD_PASSWORD_BANNER }
          : validatePasswordForm(form, login.passwordHistory(currentUser.id)),
      )
      return
    }
    setErrors({})
    setSaveError(null)
    setReadFailed(false)
    setSuccess({ dueDate: result.dueDate, history: passwords })
  }

  const leave = () => {
    setForm(EMPTY_FORM)
    setErrors({})
    setSuccess(null)
    navigate(accountPaths.security)
  }

  const ruleStates = Object.fromEntries(
    Object.entries(rules).map(([id, met]) => {
      // 讀不到密碼紀錄時，「不可與前 3 次密碼相同」沒有可靠的資料可判斷，先顯示中性；恢復後用實際的紀錄重新判斷。
      // 只看目前輸入的規則（長度、字元種類）照常更新
      const unknown = id === 'history' && unreadable && !success
      return [id, form.next === '' || unknown ? 'neutral' : met ? 'met' : 'unmet'] as const
    }),
  )

  return (
    <Page title="變更密碼">
      <PasswordFormView
        form={form}
        errors={errors}
        ruleStates={ruleStates}
        banners={
          <>
            {showUnreadable && <ErrorBanner title="讀取失敗" message={PASSWORD_UNREADABLE} />}
            {!showUnreadable && saveError && <ErrorBanner title="儲存失敗" message={saveError} />}
          </>
        }
        onEdit={edit}
        onSubmit={submit}
        onCancel={leave}
      />

      {active && success && (
        <Dialog title="密碼已變更" actions={<Button onClick={leave}>確定</Button>}>
          <p className="text-[15px] leading-6">新密碼已生效，下次須變更日期為 {formatDate(success.dueDate)}。</p>
        </Dialog>
      )}
    </Page>
  )
}

/**
 * 後端模式的變更密碼：送到 PUT /api/auth/password，成功後維持登入。
 * 後端只要求新密碼不可與目前密碼相同（以輸入的舊密碼判斷），沒有到期規則，成功後不顯示下次須變更日期。
 * 送出後連不上或伺服器錯誤時，先向後端查上次變更時間：有變就是已改好，沒變就是確定沒改、可以再送一次；
 * 查不到時說明結果不明，不讓使用者用同一組舊密碼重送（新密碼若已生效，重送會被算成輸錯舊密碼）。
 */
function ApiPasswordChangePage() {
  const navigate = useNavigate()
  const active = useIsActiveTab()
  const { state: status } = useApiPasswordStatus(active)
  const [form, setForm] = useState<PasswordForm>(EMPTY_FORM)
  const [errors, setErrors] = useState<PasswordFormErrors>({})
  const [saveError, setSaveError] = useState<{ title: string; message: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [outcomeUnknown, setOutcomeUnknown] = useState(false)
  const [success, setSuccess] = useState(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const history = form.current === '' ? [] : [form.current]
  const rules = passwordRules(form.next, history)

  const edit = (field: keyof PasswordForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => clearFieldError(current, field))
  }

  /** 送出前取得的上次變更時間；沒取到（還在讀、讀不到、後端沒提供）時無法用來核對結果 */
  const baseline = status.status === 'ok' ? status.changedAt : undefined
  const canVerify = status.status === 'ok' && status.changedAt !== undefined

  const submit = async () => {
    if (submitting || outcomeUnknown) return
    setSaveError(null)
    const formErrors = validatePasswordForm(form, history, CURRENT_PASSWORD_RULE_LABEL)
    if (!formErrors.next && form.next.length > API_PASSWORD_MAX_LENGTH) formErrors.next = `密碼最多 ${API_PASSWORD_MAX_LENGTH} 個字元`
    if (!formErrors.current && form.current.length > API_PASSWORD_MAX_LENGTH) formErrors.current = OLD_PASSWORD_ERROR
    if (hasErrors(formErrors)) {
      setErrors(formErrors)
      return
    }
    setErrors({})
    setSubmitting(true)
    // 送出當下的上次變更時間：結果不明時用來核對後端有沒有存下新密碼
    const before = baseline
    const verifiable = canVerify
    try {
      await changePasswordViaApi(form.current, form.next)
    } catch (error) {
      if (!mounted.current) return
      if (isOutcomeUnknown(error)) {
        const changed = verifiable ? await checkChanged(before) : 'unknown'
        if (!mounted.current) return
        setSubmitting(false)
        if (changed === 'changed') return done()
        if (changed === 'unchanged') setSaveError({ title: '無法變更密碼', message: '密碼尚未變更，請稍後再送出一次。' })
        else {
          setOutcomeUnknown(true)
          setSaveError(API_OUTCOME_UNKNOWN)
        }
        return
      }
      setSubmitting(false)
      if (isWrongCurrentPassword(error)) setErrors({ current: OLD_PASSWORD_ERROR, banner: API_OLD_PASSWORD_BANNER })
      else if (error instanceof ApiError && error.status === 400) setErrors(fieldErrorsOf(error))
      else if (error instanceof ApiError && error.status === 401)
        setSaveError({ title: '登入已失效', message: '密碼尚未變更，請重新登入後再變更。' })
      else setSaveError({ title: '無法變更密碼', message: '密碼尚未變更，請稍後再試。' })
      return
    }
    if (!mounted.current) return
    setSubmitting(false)
    done()
  }

  const done = () => {
    setErrors({})
    setSaveError(null)
    setSuccess(true)
    notifyPasswordChanged()
  }

  const leave = () => {
    setForm(EMPTY_FORM)
    setErrors({})
    setSaveError(null)
    setOutcomeUnknown(false)
    setSuccess(false)
    navigate(accountPaths.security)
  }

  const ruleStates = Object.fromEntries(
    Object.entries(rules).map(([id, met]) => [id, form.next === '' ? 'neutral' : met ? 'met' : 'unmet'] as const),
  )

  return (
    <Page title="變更密碼">
      <PasswordFormView
        form={form}
        errors={errors}
        ruleStates={ruleStates}
        historyLabel={CURRENT_PASSWORD_RULE_LABEL}
        banners={saveError && <ErrorBanner title={saveError.title} message={saveError.message} />}
        locked={submitting || outcomeUnknown || success}
        submitLabel={submitting ? '送出中…' : undefined}
        onEdit={edit}
        onSubmit={() => void submit()}
        onCancel={leave}
      />

      {active && success && (
        <Dialog title="密碼已變更" actions={<Button onClick={leave}>確定</Button>}>
          <p className="text-[15px] leading-6">新密碼已生效，下次登入請使用新密碼。</p>
        </Dialog>
      )}
    </Page>
  )
}

/** 向後端查上次變更時間，和送出前的比對：有變表示新密碼已存下；查不到時結果仍不明 */
async function checkChanged(before: string | null | undefined): Promise<'changed' | 'unchanged' | 'unknown'> {
  try {
    const after = await fetchPasswordChangedAt()
    if (after === undefined) return 'unknown'
    return after !== before ? 'changed' : 'unchanged'
  } catch {
    return 'unknown'
  }
}

/** 後端驗證失敗（400 附欄位明細）：對應到欄位；新密碼的規則前端已先檢查過，這裡只會遇到前後端規則不一致的情況 */
function fieldErrorsOf(error: ApiError): PasswordFormErrors {
  const errors: PasswordFormErrors = {}
  for (const item of error.errors) {
    if (item.field === 'current_password') errors.current = OLD_PASSWORD_ERROR
    else if (item.field === 'new_password') errors.next = NEW_PASSWORD_RULE_ERROR
  }
  if (!errors.current && !errors.next) errors.next = NEW_PASSWORD_RULE_ERROR
  errors.banner = { title: '新密碼不符合規則', message: '請確認新密碼符合密碼規則後重新送出', field: errors.next ? 'next' : 'current' }
  return errors
}
