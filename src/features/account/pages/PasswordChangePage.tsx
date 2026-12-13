import { Check, X } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { TextField } from '../../../components/ui/TextField'
import { Card, ErrorBanner, Page } from '../components/ui'
import { AccountStorageError, pushPassword } from '../data/accountStore'
import { useAccount } from '../data/useAccount'
import { formatDate, nowIso, passwordDueDate } from '../dates'
import { PASSWORD_CHANGED_ACTION } from '../logout'
import { accountPaths } from '../routes'
import { useIsActiveTab } from '../tabs/activeTab'
import {
  OLD_PASSWORD_BANNER,
  OLD_PASSWORD_ERROR,
  PASSWORD_RULES,
  hasErrors,
  isCurrentPassword,
  passwordRules,
  validatePasswordForm,
  type PasswordForm,
  type PasswordFormErrors,
} from '../validation'

const EMPTY_FORM: PasswordForm = { current: '', next: '', confirm: '' }

/** 變更密碼：三個欄位、即時密碼規則、送出檢查；成功後不登出（登入機制尚未完成） */
export function PasswordChangePage() {
  const navigate = useNavigate()
  const active = useIsActiveTab()
  const { currentUser } = useCurrentUser()
  const { account, update } = useAccount(currentUser.id)
  const [form, setForm] = useState<PasswordForm>(EMPTY_FORM)
  const [errors, setErrors] = useState<PasswordFormErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  /** 變更成功、等使用者按確定：下次到期日與送出前的密碼紀錄 */
  const [success, setSuccess] = useState<{ dueDate: string; history: string[] } | null>(null)

  // 成功後新密碼已寫進紀錄；規則面板仍以送出前的紀錄判斷，避免在對話框後面顯示紅色 ✕
  const rules = passwordRules(form.next, success ? success.history : account.passwords)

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
    const formErrors = validatePasswordForm(form, account.passwords)
    if (hasErrors(formErrors)) {
      setErrors(formErrors)
      return
    }
    if (!isCurrentPassword(form.current, account.passwords)) {
      setErrors({ current: OLD_PASSWORD_ERROR, banner: OLD_PASSWORD_BANNER })
      return
    }
    const changedAt = nowIso(new Date())
    try {
      update({ passwords: pushPassword(account.passwords, form.next), passwordChangedAt: changedAt })
    } catch (error) {
      if (error instanceof AccountStorageError) {
        setSaveError(error.message)
        return
      }
      throw error
    }
    setErrors({})
    setSaveError(null)
    setSuccess({ dueDate: passwordDueDate(changedAt), history: account.passwords })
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
        <div className="flex gap-8">
          <div className="flex flex-1 flex-col gap-4">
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
          <div className="w-[360px] shrink-0 rounded-lg bg-paper-soft p-6">
            <h2 className="text-[16px] leading-6 font-bold">密碼規則</h2>
            <ul className="mt-3 flex flex-col gap-3 text-[15px] leading-6" aria-label="密碼規則">
              {PASSWORD_RULES.map((rule) => {
                const state = form.next === '' ? 'neutral' : rules[rule.id] ? 'met' : 'unmet'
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
        {saveError && <ErrorBanner title="儲存失敗" message={saveError} />}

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
        <Dialog title="密碼已變更" actions={<Button onClick={leave}>{PASSWORD_CHANGED_ACTION}</Button>}>
          <p className="text-[15px] leading-6">新密碼已生效，下次須變更日期為 {formatDate(success.dueDate)}。</p>
        </Dialog>
      )}
    </Page>
  )
}
