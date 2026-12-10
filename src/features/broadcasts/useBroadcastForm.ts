import { useEffect, useRef, useState } from 'react'
import { rebaseFormValues, sameValues } from './formValues'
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

/**
 * 表單狀態：值、錯誤、送出時檢查。
 * onChange 在每次修改後呼叫（頁籤用來保存草稿、草稿根據的原始值與是否有變更）。
 * initial 是目前的原始值；編輯時其他分頁改過同一則廣播，initial 會跟著變，
 * 這時沒改過的欄位換成新的值，改過的欄位保留。
 */
export function useBroadcastForm({
  initial,
  draft,
  draftBase,
  onChange,
  onRebase,
}: {
  initial: BroadcastFormValues
  draft?: BroadcastFormValues
  /** 草稿當初根據的原始值；沒有時視為 initial */
  draftBase?: BroadcastFormValues
  onChange?: (values: BroadcastFormValues, dirty: boolean, base: BroadcastFormValues) => void
  /** 原始值被其他分頁改過、表單換好之後呼叫（不是使用者的修改）；沒給時用 onChange */
  onRebase?: (values: BroadcastFormValues, dirty: boolean, base: BroadcastFormValues) => void
}) {
  /** 目前表單值所根據的原始值，用來判斷哪些欄位是使用者改過的 */
  const [base, setBase] = useState<BroadcastFormValues>(draft ? (draftBase ?? initial) : initial)
  const [values, setValues] = useState<BroadcastFormValues>(draft ?? initial)
  const [errors, setErrors] = useState<BroadcastFormErrors>({})

  if (!sameValues(base, initial)) {
    setValues(rebaseFormValues(values, base, initial))
    setBase(initial)
  }

  // 原始值換過之後，把換好的草稿存回頁籤
  const savedBase = useRef(base)
  useEffect(() => {
    if (savedBase.current === base) return
    savedBase.current = base
    ;(onRebase ?? onChange)?.(values, !sameValues(values, base), base)
  })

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
    onChange?.(next, !sameValues(next, base), base)
  }

  /** 送出時檢查；全部通過回傳 true */
  const validate = (options: ValidateOptions): boolean => {
    const result = validateBroadcastForm(values, options)
    setErrors(result)
    return Object.keys(result).length === 0
  }

  return { values, errors, setField, validate, showErrors: setErrors, base, dirty: !sameValues(values, base) }
}
