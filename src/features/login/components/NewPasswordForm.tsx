import { useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '../../../components/ui/Button'
import { TextField } from '../../../components/ui/TextField'
import { LoginStorageError } from '../data/loginService'
import { hasErrors, RULES_FIELD_ERROR, validateNewPassword, type NewPasswordErrors, type NewPasswordForm as Form } from '../validation'
import { PasswordRulesPanel } from './PasswordRulesPanel'
import { Notice } from './ui'

/** unreadable：送出時讀不到登入資料，由頁面以 notice 與 unreadable 顯示提示，表單不另外顯示錯誤 */
export type SaveResult = 'ok' | 'history' | 'invalid' | 'unreadable'

/**
 * 新密碼＋確認新密碼＋密碼規則＋送出按鈕（強制變更密碼、設定新密碼共用）。
 * onSave 回傳 ok 後，規則面板固定以送出前的密碼紀錄判斷，避免在成功對話框後面顯示 ✕。
 */
export function NewPasswordForm({
  history,
  submitLabel,
  onSave,
  notice,
  unreadable = false,
  children,
}: {
  history: string[]
  submitLabel: string
  onSave: (next: string) => SaveResult
  /** 表單上方固定顯示的提示列 */
  notice?: ReactNode
  /**
   * 這次讀不到登入資料：停用送出，「不可與前 3 次密碼相同」顯示中性（history 是預設值，不可拿來判斷）。
   * 輸入的內容保留，讀取恢復後照常判斷與送出
   */
  unreadable?: boolean
  /** 送出按鈕下方的其他按鈕 */
  children?: ReactNode
}) {
  const [form, setForm] = useState<Form>({ next: '', confirm: '' })
  const [errors, setErrors] = useState<NewPasswordErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedHistory, setSavedHistory] = useState<string[] | null>(null)
  const ruleHistory = savedHistory ?? history

  const edit = (field: keyof Form, value: string) => {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined, banner: field === 'next' ? undefined : current.banner }))
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (unreadable) return
    // 上一次的「無法儲存」只對上一次送出有效
    setSaveError(null)
    const formErrors = validateNewPassword(form, history)
    if (hasErrors(formErrors)) {
      setErrors(formErrors)
      return
    }
    let result: SaveResult
    try {
      result = onSave(form.next)
    } catch (error) {
      if (error instanceof LoginStorageError) {
        setSaveError(error.message)
        return
      }
      throw error
    }
    if (result === 'history') {
      setErrors({ next: RULES_FIELD_ERROR, banner: { title: '新密碼不符合規則', message: '尚未符合：不可與前 3 次密碼相同' } })
      return
    }
    if (result === 'ok') {
      setSavedHistory(history)
      setErrors({})
      setSaveError(null)
    }
  }

  return (
    <form className="flex flex-col gap-6" onSubmit={submit} noValidate>
      {notice}
      {errors.banner && <Notice tone="error" title={errors.banner.title} message={errors.banner.message} />}
      {saveError && <Notice tone="error" title={saveError} />}
      <div className="flex flex-col gap-4">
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
      <PasswordRulesPanel password={form.next} history={ruleHistory} historyUnknown={unreadable && savedHistory === null} />
      <div className="flex flex-col items-center gap-2">
        <Button type="submit" className="h-11 w-full" disabled={unreadable}>
          {submitLabel}
        </Button>
        {children}
      </div>
    </form>
  )
}
