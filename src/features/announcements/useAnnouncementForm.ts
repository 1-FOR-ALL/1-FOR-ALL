import { useState } from 'react'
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
 * onChange 在每次修改後呼叫（頁籤用來保存草稿與是否有變更）。
 */
export function useAnnouncementForm({
  initial,
  draft,
  onChange,
}: {
  initial: AnnouncementFormValues
  draft?: AnnouncementFormValues
  onChange?: (values: AnnouncementFormValues, dirty: boolean) => void
}) {
  const [values, setValues] = useState<AnnouncementFormValues>(draft ?? initial)
  const [errors, setErrors] = useState<AnnouncementFormErrors>({})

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
    onChange?.(next, !sameValues(next, initial))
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
    dirty: !sameValues(values, initial),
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
