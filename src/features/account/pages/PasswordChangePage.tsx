import { Check, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { TextField } from '../../../components/ui/TextField'
import { LoginStorageError } from '../../login/data/loginService'
import { useLoginService } from '../../login/data/loginServiceContext'
import { Card, ErrorBanner, Page } from '../components/ui'
import { PASSWORD_UNREADABLE, usePasswordStatus } from '../data/usePasswordStatus'
import { formatDate } from '../dates'
import { accountPaths } from '../routes'
import { useIsActiveTab } from '../tabs/activeTab'
import {
  OLD_PASSWORD_BANNER,
  OLD_PASSWORD_ERROR,
  PASSWORD_RULES,
  hasErrors,
  passwordRules,
  validatePasswordForm,
  type PasswordForm,
  type PasswordFormErrors,
} from '../validation'

const EMPTY_FORM: PasswordForm = { current: '', next: '', confirm: '' }

/**
 * 變更密碼：三個欄位、即時密碼規則、送出檢查；成功後維持登入。
 * 密碼資料由登入模組管理（localStorage `eip.login.v1`），變更後登入頁就要用新密碼。
 */
export function PasswordChangePage() {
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
    setErrors((current) => {
      const next = { ...current, [field]: undefined }
      // 提示列只跟著造成它的欄位一起消失
      if (current.banner?.field === field) next.banner = undefined
      return next
    })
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

  return (
    <Page title="變更密碼">
      <Card className="flex flex-col gap-6">
        {/* 欄位與密碼規則並排；內容區放不下時密碼規則換到欄位下方 */}
        <div className="flex flex-wrap gap-8">
          <div className="flex min-w-[min(15rem,100%)] flex-1 flex-col gap-4">
            <TextField
              label="舊密碼 *"
              type="password"
              autoComplete="current-password"
              value={form.current}
              error={errors.current}
              onChange={(event) => edit('current', event.target.value)}
            />
            <TextField
              label="新密碼 *"
              type="password"
              autoComplete="new-password"
              value={form.next}
              error={errors.next}
              onChange={(event) => edit('next', event.target.value)}
            />
            <TextField
              label="確認新密碼 *"
              type="password"
              autoComplete="new-password"
              value={form.confirm}
              error={errors.confirm}
              hint="請再次輸入新密碼"
              onChange={(event) => edit('confirm', event.target.value)}
            />
          </div>
          <div className="w-[360px] max-w-full shrink-0 rounded-lg bg-paper-soft p-6">
            <h2 className="text-[16px] leading-6 font-bold">密碼規則</h2>
            <ul className="mt-3 flex flex-col gap-3 text-[15px] leading-6" aria-label="密碼規則">
              {PASSWORD_RULES.map((rule) => {
                // 讀不到密碼紀錄時，「不可與前 3 次密碼相同」沒有可靠的資料可判斷，先顯示中性；恢復後用實際的紀錄重新判斷。
                // 只看目前輸入的規則（長度、字元種類）照常更新
                const unknown = rule.id === 'history' && unreadable && !success
                const state = form.next === '' || unknown ? 'neutral' : rules[rule.id] ? 'met' : 'unmet'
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
        {showUnreadable && <ErrorBanner title="讀取失敗" message={PASSWORD_UNREADABLE} />}
        {!showUnreadable && saveError && <ErrorBanner title="儲存失敗" message={saveError} />}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" className="h-11 px-4" onClick={leave}>
            取消
          </Button>
          <Button className="h-11 px-4" onClick={submit}>
            送出
          </Button>
        </div>
      </Card>

      {active && success && (
        <Dialog title="密碼已變更" actions={<Button onClick={leave}>確定</Button>}>
          <p className="text-[15px] leading-6">新密碼已生效，下次須變更日期為 {formatDate(success.dueDate)}。</p>
        </Dialog>
      )}
    </Page>
  )
}
