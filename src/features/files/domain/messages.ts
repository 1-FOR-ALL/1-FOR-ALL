import { departmentLabels, type User } from '../../../types'
import { fullName } from './format'
import type { FileItem } from './types'

/** 派發的來源檔案已被刪除（例如其他分頁） */
export const MISSING_SOURCE = '部分檔案已不存在，請重新選取要派發的檔案'

/** 編輯中的文件已在其他地方存了新版本 */
export const DOC_CONFLICT = '這份文件已在其他地方儲存了新版本'

/** 檔案區所屬的專案已封存（例如對話框或文件編輯頁開著時，專案在其他分頁被封存） */
export const PROJECT_ARCHIVED = '專案已封存，檔案只能檢視；復原專案後才能異動。'

/** 後端模式：專案檔案區的權限（can_upload、can_create_folder）還沒讀到，或第一次讀取失敗 */
export const PROJECT_ACCESS_UNKNOWN = '還沒讀到這個專案的檔案權限，請稍後再試'

/** 存放位置的資料夾已被刪除（例如保持開著的上傳頁籤） */
export const MISSING_FOLDER = '存放位置的資料夾已不存在，請重新選擇存放位置'

/** 同一位置已有同名檔案或文件 */
export const FILE_NAME_TAKEN = '檔名已存在，請改用其他名稱'

/** 同一位置已有同名資料夾 */
export const FOLDER_NAME_TAKEN = '此位置已有同名資料夾，請改用其他名稱'

/** 「權限不足」：派發檔案（Dispatch files to colleagues） */
export function dispatchDeniedLines(item: FileItem): string[] {
  return [`您沒有派發「${fullName(item)}」的權限。`, '部門機密檔案僅限部門主管派發。']
}

/** 「陳大文（資訊部）」 */
export function personLabel(user: User): string {
  return user.department ? `${user.name}（${departmentLabels[user.department]}）` : user.name
}

/** 派發成功的說明：「已將 2 個檔案派發給陳大文、李美玲（資訊部）。」；不同部門時每人各自標示部門 */
export function dispatchSummary(count: number, recipients: readonly User[]): string {
  const departments = new Set(recipients.map((user) => user.department))
  const first = recipients[0]?.department
  const names =
    departments.size === 1 && first
      ? `${recipients.map((user) => user.name).join('、')}（${departmentLabels[first]}）`
      : recipients.map(personLabel).join('、')
  return `已將 ${count} 個檔案派發給${names}。`
}

/** 文件儲存遇到版本衝突，按「重新載入」卻讀不到最新內文 */
export const LATEST_UNAVAILABLE = '無法載入最新內容，您填寫的內容仍保留，請稍後再按「重新載入」'
