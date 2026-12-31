/** 文件簽核的資料形狀；後端 API 完成後，回傳資料應與這裡相同。 */

/** 請假由出缺勤模組申請與核准（會更新出勤紀錄），文件簽核不提供請假申請 */
export type FormType = 'purchase' | 'expense' | 'seal' | 'travel'

/** 可以新增的表單類型 */
export const formTypes: FormType[] = ['purchase', 'expense', 'seal', 'travel']

/** 舊版在文件簽核申請的請假；請假移到出缺勤模組後，這些舊申請保留為唯讀紀錄 */
export type LegacyFormType = 'leave'

/** 已存的申請可能出現的表單類型（含唯讀的舊請假申請） */
export type StoredFormType = FormType | LegacyFormType

export const storedFormTypes: readonly StoredFormType[] = [...formTypes, 'leave']

export const formTypeLabels: Record<StoredFormType, string> = {
  purchase: '採購申請',
  expense: '請款申請',
  seal: '用印申請',
  travel: '出差申請',
  leave: '請假申請',
}

/** 牽涉金錢、預設要加上財務審核的表單類型 */
export const financeFormTypes: readonly FormType[] = ['purchase', 'expense', 'travel']

export type RequestStatus = 'draft' | 'in_review' | 'returned' | 'approved' | 'rejected' | 'withdrawn'

export interface Stage {
  id: string
  name: string
  approverId: number
}

/** 只保存中繼資料；檔案內容不寫入 localStorage */
export interface Attachment {
  id: string
  name: string
  mimeType: string
  size: number
}

export type HistoryAction = 'submit' | 'approve' | 'return' | 'reject' | 'resubmit' | 'withdraw'

export interface HistoryEntry {
  id: string
  action: HistoryAction
  actorId: number
  /** ISO 8601 */
  at: string
  /** 從 0 起算的關卡索引；核准、退回、駁回時才有 */
  stageIndex?: number
  /** 當時的關卡名稱；重送時關卡可能被修改，歷程以這個名稱顯示。舊資料沒有這個欄位時改用目前的關卡名稱 */
  stageName?: string
  comment?: string
  notifyApplicant?: boolean
}

export interface ApprovalRequest {
  id: string
  /** 後端的版本號，每次異動加 1；只有後端模式的資料有，本機示範資料沒有這個欄位 */
  revision?: number
  /** SF-YYYYMMDD-NNN；草稿為 null */
  number: string | null
  applicantId: number
  formType: StoredFormType
  subject: string
  description: string
  attachments: Attachment[]
  stages: Stage[]
  status: RequestStatus
  /** 從 0 起算；只有 in_review 時有值 */
  currentStageIndex: number | null
  /** ISO 8601；第一次送出的時間，草稿為 null */
  submittedAt: string | null
  /** ISO 8601；最後一次變動的時間 */
  updatedAt: string
  history: HistoryEntry[]
}

/** 建立／修改表單送出的欄位 */
export interface DraftFields {
  formType: FormType | null
  subject: string
  description: string
  attachments: Attachment[]
  stages: Stage[]
}

/**
 * knownAttachmentIds：表單載入或上次存檔時看到的已存附件 id（後端模式用）。
 * 存檔時只刪除其中被使用者移除的附件，其他分頁之後新增、表單沒看過的附件不會被刪除；示範模式不使用。
 */
type FormAction<T extends 'saveDraft' | 'submit' | 'resubmit'> = { type: T; fields: DraftFields; knownAttachmentIds?: string[] }

export type WorkflowAction =
  | FormAction<'saveDraft'>
  | FormAction<'submit'>
  | { type: 'approve'; comment: string }
  | { type: 'return'; comment: string; notifyApplicant: boolean }
  | { type: 'reject'; comment: string; notifyApplicant: boolean }
  | FormAction<'resubmit'>
  | { type: 'withdraw' }

/** 欄位層級的錯誤會帶 field，讓表單顯示在對應欄位下方 */
export type WorkflowErrorField = 'formType' | 'subject' | 'description' | 'attachments' | 'stages' | 'comment'

export interface WorkflowError {
  message: string
  field?: WorkflowErrorField
  /** 同時有多個欄位的錯誤時（後端送出時檢查出的缺漏欄位），每個欄位各自的訊息 */
  fieldErrors?: Partial<Record<WorkflowErrorField, string>>
  /** 後端判定不能擔任簽核人的員工 id（帳號停用或就是申請人），表單用來標出對應的關卡 */
  invalidApproverIds?: number[]
}

export type WorkflowResult = { ok: true; request: ApprovalRequest } | { ok: false; error: WorkflowError }
