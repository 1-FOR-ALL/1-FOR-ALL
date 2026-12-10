import { useEffect, useRef, useState } from 'react'
import type { Department } from '../../types'
import { toLocalInputValue } from './format'
import type { Announcement } from './types'
import {
  validateAnnouncementForm,
  type AnnouncementFormErrors,
  type AnnouncementFormField,
  type AnnouncementFormValues,
  type ValidateOptions,
} from './validation'

/** 空白表單；主管的部門預先選好自己的部門 */
export function emptyForm(user: { role: string; department: Department | null }): AnnouncementFormValues {
  return {
    title: '',
    scope: 'company',
    department_id: user.role === 'manager' && user.department ? user.department : '',
    publish_mode: 'now',
    publish_at: '',
    expire_at: '',
    is_pinned: false,
    content: '',
  }
}

export function sameValues(a: AnnouncementFormValues, b: AnnouncementFormValues): boolean {
  return (Object.keys(a) as (keyof AnnouncementFormValues)[]).every((key) => a[key] === b[key])
}

/**
 * 把表單值換到新的原始值上：使用者改過的欄位（和 base 不同）保留，沒改過的改用 latest。
 * 其他分頁已經存過同一則公告時，用來只套用這份表單實際修改的欄位。
 */
export function rebaseFormValues(
  values: AnnouncementFormValues,
  base: AnnouncementFormValues,
  latest: AnnouncementFormValues,
): AnnouncementFormValues {
  const next: Record<string, unknown> = { ...latest }
  for (const key of Object.keys(values) as (keyof AnnouncementFormValues)[]) {
    if (values[key] !== base[key]) next[key] = values[key]
  }
  return next as unknown as AnnouncementFormValues
}

/** 改哪個值時要清掉哪個欄位的錯誤 */
const errorFieldOf: Partial<Record<keyof AnnouncementFormValues, AnnouncementFormField>> = {
  title: 'title',
  scope: 'department_id',
  department_id: 'department_id',
  publish_mode: 'publish_at',
  publish_at: 'publish_at',
  expire_at: 'expire_at',
  content: 'content',
}

/**
 * 表單狀態：值、錯誤、送出時檢查。
 * onChange 在每次修改後呼叫（頁籤用來保存草稿、草稿根據的原始值與是否有變更）。
 * initial 是目前的原始值；編輯時其他分頁改過同一則公告，initial 會跟著變，
 * 這時沒改過的欄位換成新的值，改過的欄位保留。
 */
export function useAnnouncementForm({
  initial,
  draft,
  draftBase,
  onChange,
  onRebase,
}: {
  initial: AnnouncementFormValues
  draft?: AnnouncementFormValues
  /** 草稿當初根據的原始值；沒有時視為 initial */
  draftBase?: AnnouncementFormValues
  onChange?: (values: AnnouncementFormValues, dirty: boolean, base: AnnouncementFormValues) => void
  /** 原始值被其他分頁改過、表單換好之後呼叫（不是使用者的修改）；沒給時用 onChange */
  onRebase?: (values: AnnouncementFormValues, dirty: boolean, base: AnnouncementFormValues) => void
}) {
  /** 目前表單值所根據的原始值，用來判斷哪些欄位是使用者改過的 */
  const [base, setBase] = useState<AnnouncementFormValues>(draft ? (draftBase ?? initial) : initial)
  const [values, setValues] = useState<AnnouncementFormValues>(draft ?? initial)
  const [errors, setErrors] = useState<AnnouncementFormErrors>({})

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

  const setField = <K extends keyof AnnouncementFormValues>(key: K, value: AnnouncementFormValues[K]) => {
    const next = { ...values, [key]: value }
    setValues(next)
    // 修改某欄位後，該欄位的錯誤消失
    const errorKey = errorFieldOf[key]
    if (errorKey && errors[errorKey]) {
      const rest = { ...errors }
      delete rest[errorKey]
      setErrors(rest)
    }
    onChange?.(next, !sameValues(next, base), base)
  }

  /** 送出時檢查；全部通過回傳 true */
  const validate = (options: ValidateOptions): boolean => {
    const result = validateAnnouncementForm(values, options)
    setErrors(result)
    return Object.keys(result).length === 0
  }

  return {
    values,
    errors,
    setField,
    validate,
    /** 顯示寫入時檢查出的錯誤（例如部門權限） */
    showErrors: setErrors,
    /** 表單值所根據的原始值；儲存時用來判斷哪些欄位是使用者改過的 */
    base,
    dirty: !sameValues(values, base),
  }
}

/** 既有公告轉成表單值（編輯用）：發布時間一律以排程顯示原時間 */
export function announcementToForm(announcement: Announcement): AnnouncementFormValues {
  return {
    title: announcement.title,
    scope: announcement.scope,
    department_id: announcement.department_id ?? '',
    publish_mode: 'scheduled',
    publish_at: toLocalInputValue(new Date(announcement.publish_at)),
    expire_at: toLocalInputValue(new Date(announcement.expire_at)),
    is_pinned: announcement.is_pinned,
    content: announcement.content,
  }
}
