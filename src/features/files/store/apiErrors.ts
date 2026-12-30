import { ApiError } from '../../../lib/api/client'
import { DOC_CONFLICT, FILE_NAME_TAKEN, FOLDER_NAME_TAKEN, MISSING_FOLDER, MISSING_SOURCE, PROJECT_ARCHIVED } from '../domain/messages'

/** 後端模式的錯誤訊息（Backend error messages） */
export const NOT_ALLOWED = '您沒有權限執行此操作'
export const FOLDER_NOT_DELETABLE = '資料夾內有您無法刪除的項目，無法刪除整個資料夾'
export const INVALID_RECIPIENT = '部分對象已停用或不存在，請重新選擇派發對象'
export const FOLDER_NOT_COPYABLE = '資料夾不能複製'
export const ITEM_NOT_FOUND = '找不到此項目，可能已被刪除'
export const NO_CONNECTION = '無法連線到伺服器，請稍後再試'
export const ACTION_FAILED = '操作失敗，請稍後再試'

/** 後端欄位驗證失敗時的欄位名稱（後端的訊息是英文，不直接顯示） */
const FIELD_LABELS: Record<string, string> = {
  name: '名稱',
  title: '主題名稱',
  body: '內文',
  date: '日期',
  version: '版本號',
  category: '分類',
}

/** 400 欄位驗證失敗：顯示是哪個欄位，不顯示後端的英文訊息 */
export function invalidFieldMessage(field: string): string {
  const label = FIELD_LABELS[field]
  return label ? `資料格式不正確：${label}不符合規定，請檢查後再試` : '資料格式不正確，請檢查後再試'
}

export interface ErrorContext {
  /** 同名衝突時用來選訊息：資料夾或檔案（含文件） */
  target?: 'folder' | 'file'
  /** 派發時找不到的是來源檔案 */
  during?: 'dispatch'
}

/**
 * 後端錯誤 → 顯示給使用者的訊息。401 回傳 null：交給登入機制處理，不另外顯示。
 */
export function fileErrorMessage(error: unknown, context: ErrorContext = {}): string | null {
  if (!(error instanceof ApiError)) return ACTION_FAILED
  if (error.status === 401) return null
  if (error.status === 0) return NO_CONNECTION
  switch (error.code) {
    case 'NAME_TAKEN':
      return context.target === 'folder' ? FOLDER_NAME_TAKEN : FILE_NAME_TAKEN
    case 'FOLDER_NOT_FOUND':
      return MISSING_FOLDER
    case 'PROJECT_ARCHIVED':
      return PROJECT_ARCHIVED
    case 'STALE_DATA':
      return DOC_CONFLICT
    case 'NOT_ALLOWED':
      return NOT_ALLOWED
    case 'FOLDER_NOT_COPYABLE':
      return FOLDER_NOT_COPYABLE
    case 'FOLDER_NOT_DELETABLE':
      return FOLDER_NOT_DELETABLE
    case 'INVALID_RECIPIENT':
      return INVALID_RECIPIENT
  }
  if (error.status === 404) return context.during === 'dispatch' ? MISSING_SOURCE : ITEM_NOT_FOUND
  if (error.status === 400 && error.errors.length > 0) return invalidFieldMessage(error.errors[0].field)
  return ACTION_FAILED
}
