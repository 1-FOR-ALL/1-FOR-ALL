import { useState } from 'react'
import {
  validateBroadcastForm,
  type BroadcastFormErrors,
  type BroadcastFormField,
  type BroadcastFormValues,
  type ValidateOptions,
} from './validation'

export const EMPTY_FORM: BroadcastFormValues = {
  message: '',
  button_text: '',
  link_url: '',
  start_mode: 'now',
  start_at: '',
  end_at: '',
}

export function sameValues(a: BroadcastFormValues, b: BroadcastFormValues): boolean {
  return (Object.keys(a) as (keyof BroadcastFormValues)[]).every((key) => a[key] === b[key])
}

/**
 * 表單狀態：值、錯誤、送出時檢查。
 * onChange 在每次修改後呼叫（頁籤用來保存草稿與是否有變更）。
 */
export function useBroadcastForm({
  initial,
  draft,
  onChange,
}: {
  initial: BroadcastFormValues
  draft?: BroadcastFormValues
  onChange?: (values: BroadcastFormValues, dirty: boolean) => void
}) {
  const [values, setValues] = useState<BroadcastFormValues>(draft ?? initial)
  const [errors, setErrors] = useState<BroadcastFormErrors>({})

  const setField = <K extends keyof BroadcastFormValues>(key: K, value: BroadcastFormValues[K]) => {
    const next = { ...values, [key]: value }
    setValues(next)
    // 修改某欄位後，該欄位的錯誤消失
    const errorKey: BroadcastFormField | null = key === 'start_mode' ? 'start_at' : (key as BroadcastFormField)
    if (errorKey && errors[errorKey]) {
      const rest = { ...errors }
      delete rest[errorKey]
      setErrors(rest)
    }
    onChange?.(next, !sameValues(next, initial))
  }

  /** 送出時檢查；全部通過回傳 true */
  const validate = (options: ValidateOptions): boolean => {
    const result = validateBroadcastForm(values, options)
    setErrors(result)
    return Object.keys(result).length === 0
  }

  return { values, errors, setField, validate, showErrors: setErrors, dirty: !sameValues(values, initial) }
}
