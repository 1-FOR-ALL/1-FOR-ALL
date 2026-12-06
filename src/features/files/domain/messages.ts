import { fullName } from './format'
import type { FileItem } from './types'
import { userWithDepartment } from './users'

/** 「權限不足」：開啟檔案（Permission rules） */
export function openDeniedLines(item: FileItem): string[] {
  return [`您沒有開啟「${fullName(item)}」的權限。`, `如需存取，請聯絡檔案擁有者（${userWithDepartment(item.uploaderId)}）。`]
}

/** 「權限不足」：派發檔案（Dispatch files to colleagues） */
export function dispatchDeniedLines(item: FileItem): string[] {
  return [`您沒有派發「${fullName(item)}」的權限。`, '部門機密檔案僅限部門主管派發。']
}
