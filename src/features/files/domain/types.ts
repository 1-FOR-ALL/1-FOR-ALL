import type { Department } from '../../../types'

/** 三個檔案區：個人（依擁有者）、專案（依專案）、部門（依部門） */
export type FileArea =
  { type: 'personal'; ownerId: number } | { type: 'project'; projectId: string } | { type: 'department'; department: Department }

export type AreaType = FileArea['type']

/** 用「新增文件」建立的文件（DOCS）可選的模板 */
export type DocTemplate = 'blank' | 'meeting' | 'report' | 'notice'

/** DOCS 的內容 */
export interface DocContent {
  template: DocTemplate
  title: string
  /** YYYY-MM-DD */
  date: string
  body: string
}

/**
 * 檔案管理的一個項目：一般檔案、資料夾或 DOCS。
 * name 不含副檔名，完整檔名見 fullName()；資料夾的 ext 為空字串。
 */
export interface FileItem {
  id: string
  kind: 'file' | 'folder' | 'doc'
  area: FileArea
  /** 所在資料夾 id；在檔案區根目錄時為 null */
  parentId: string | null
  name: string
  /** 含點的副檔名，例如 '.pdf'；資料夾為 '' */
  ext: string
  category: string
  /** v主版本.次版本，例如 'v1.0'；資料夾為 '' */
  version: string
  /** YYYY-MM-DD */
  date: string
  /** bytes；資料夾為 0 */
  size: number
  uploaderId: number
  /** 部門機密檔：只有上傳者與該部門主管可開啟，只有該部門主管可派發 */
  confidential: boolean
  /** IndexedDB 中檔案內容的 key；示範資料沒有 */
  blobKey?: string
  /** 上傳檔案的 MIME type，預覽與下載時使用 */
  mimeType?: string
  doc?: DocContent
  /**
   * 派發時勾選「同時發送通知」才有：同一次派發給同一人的檔案共用 batchId，鈴鐺依 batchId 合成一則通知。
   * 複製或再派發出去的檔案不帶這個欄位。
   */
  dispatchNotice?: DispatchNotice
  /** 後端模式的項目（來自 /api/files）；示範模式的項目沒有這個欄位 */
  remote?: true
  /**
   * 後端模式：後端回傳的這個項目的權限（can_open、can_edit、can_dispatch）。
   * open = 預覽、下載、列印、複製；edit = 重新命名、刪除、編輯；dispatch = 派發。示範模式沒有
   */
  access?: { open: boolean; edit: boolean; dispatch: boolean }
}

export interface DispatchNotice {
  batchId: string
  senderId: number
  /** ISO 8601 */
  at: string
}

export interface Project {
  id: string
  name: string
}
