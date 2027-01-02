import { dateOutOfRange, DATE_OUT_OF_RANGE, NAME_TOO_LONG, nameTooLong } from './limits'
import { formatSizeCompact, sameName, splitFileName } from './format'
import { FILE_NAME_TAKEN } from './messages'
import { fileNameTaken } from './listing'
import type { StorageLocation } from './locations'
import type { FileItem } from './types'

export const MAX_FILE_BYTES = 52_428_800
export const MAX_FILES = 10
export const SELECTED_PAGE_SIZE = 5
export const CARD_PAGE_SIZE = 3

/** 上傳時可選的分類 */
export const UPLOAD_CATEGORIES = ['企劃', '報告', '報表', '會議記錄', '合約', '簡報', '規格', '手冊', '範本', '文件', '其他']

export const VERSION_HINT = '格式：v主版本.次版本（每段最多 4 位數），例：v1.0、v2.1'
// 和後端相同：每段 1–4 位數
const VERSION_PATTERN = /^v\d{1,4}\.\d{1,4}$/

export function validVersion(version: string): boolean {
  return VERSION_PATTERN.test(version.trim())
}

/** 選擇檔案：超過 50MB 的不加入，其餘接在已選清單後面 */
export function addSelected<T extends { name: string; size: number }>(
  current: readonly T[],
  incoming: readonly T[],
): { selected: T[]; oversized: T[] } {
  const oversized = incoming.filter((file) => file.size > MAX_FILE_BYTES)
  return { selected: [...current, ...incoming.filter((file) => file.size <= MAX_FILE_BYTES)], oversized }
}

/** 拖進資料夾時（網頁不能上傳資料夾） */
export function folderMessage(name: string): string {
  return `「${name}」是資料夾，無法上傳。請選擇資料夾裡的檔案，或先壓縮成 .zip 再上傳。`
}

export function oversizeMessage(size: number): string {
  return `檔案過大，無法上傳：單檔上限 50MB，此檔案為 ${formatSizeCompact(size)}。請壓縮或分割檔案後再重新選擇。`
}

/** 超過 10 個時的錯誤文字；未超過為 null */
export function countError(count: number): string | null {
  if (count <= MAX_FILES) return null
  return `已選擇 ${count} 個檔案，超過一次最多 ${MAX_FILES} 個的上限。請移除 ${count - MAX_FILES} 個檔案後再繼續。`
}

export function canGoNext(count: number): boolean {
  return count > 0 && count <= MAX_FILES
}

/** 每張卡的填寫內容 */
export interface UploadForm {
  name: string
  locationKey: string
  category: string
  version: string
  date: string
}

export type UploadFormErrors = Partial<Record<keyof UploadForm, string>>

/** 依原始檔名預填：名稱去掉副檔名、版本 v1.0、日期今天、分類留空 */
export function initialForm(fileName: string, locationKey: string, date: string): UploadForm {
  return { name: splitFileName(fileName).name, locationKey, category: '', version: 'v1.0', date }
}

/**
 * 驗證所有卡片：必填（版本號選填）、版本號格式、存放位置已有同名檔案、同一批內同位置同名。
 * 回傳每張卡的錯誤（沒有錯誤為空物件）。
 */
export function validateForms(
  forms: readonly UploadForm[],
  fileNames: readonly string[],
  items: readonly FileItem[],
  locations: readonly StorageLocation[],
): UploadFormErrors[] {
  return forms.map((form, index) => {
    const errors: UploadFormErrors = {}
    const ext = splitFileName(fileNames[index]).ext
    const location = locations.find((option) => option.key === form.locationKey)
    if (!form.name.trim()) errors.name = '請輸入檔案名稱'
    else if (nameTooLong(form.name)) errors.name = NAME_TOO_LONG
    else if (location) {
      const taken = fileNameTaken(items, location.area, location.parentId, form.name.trim(), ext)
      const takenInBatch = forms.some(
        (other, otherIndex) =>
          otherIndex < index &&
          other.locationKey === form.locationKey &&
          sameName(other.name, form.name) &&
          sameName(splitFileName(fileNames[otherIndex]).ext, ext),
      )
      if (taken || takenInBatch) errors.name = FILE_NAME_TAKEN
    }
    if (!location) errors.locationKey = '請選擇存放位置'
    if (!form.category) errors.category = '請選擇分類'
    // 版本號選填：有填才檢查格式
    if (form.version.trim() && !validVersion(form.version)) errors.version = VERSION_HINT
    if (!form.date) errors.date = '請選擇日期'
    else if (dateOutOfRange(form.date)) errors.date = DATE_OUT_OF_RANGE
    return errors
  })
}

export function hasErrors(errors: UploadFormErrors): boolean {
  return Object.keys(errors).length > 0
}

/** 第一張有錯誤的卡所在頁（1 起算）；全部正確為 null */
export function firstErrorPage(errors: readonly UploadFormErrors[], pageSize = CARD_PAGE_SIZE): number | null {
  const index = errors.findIndex(hasErrors)
  return index < 0 ? null : Math.floor(index / pageSize) + 1
}
