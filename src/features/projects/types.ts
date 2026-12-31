import type { Department } from '../../types.ts'

export type ProjectRole = 'owner' | 'member'

export interface ProjectMember {
  userId: number
  role: ProjectRole
  /** 後端回傳的姓名；示範模式沒有，姓名查示範人員名單 */
  name?: string
  /** 後端回傳的部門代碼；管理員沒有部門時為 null。示範模式沒有這個欄位 */
  department?: Department | null
}

/**
 * 一個專案。欄位用駝峰命名，和任務派發（Task.projectId）、檔案管理（FileItem.area.projectId）一致。
 * 日期是 YYYY-MM-DD；時間戳是 ISO 8601。
 */
export interface Project {
  id: string
  name: string
  department: Department
  description: string
  startDate: string
  endDate: string
  /** 剛好一位 owner（建立者） */
  members: ProjectMember[]
  createdBy: number
  createdAt: string
  updatedAt: string
  /** 封存時間；未封存為 null */
  archivedAt: string | null
  archivedBy: number | null
  /** 以下四個欄位只有後端模式有：建立者與封存者的姓名、後端判斷的管理權限、登入者在這個專案的角色（不是成員時為 null） */
  createdByName?: string
  archivedByName?: string
  canManage?: boolean
  myRole?: ProjectRole | null
}

/**
 * 專案清單的讀取狀態。示範模式一律是 ready。
 * loading：後端的清單還沒讀到；error：從未讀到而讀取失敗；denied：後端回應沒有權限。
 */
export type ProjectsStatus = 'loading' | 'ready' | 'error' | 'denied'

/** localStorage `eip.projects.v1` 的內容 */
export interface ProjectSnapshot {
  version: 1
  projects: Project[]
}

/** 新增專案、專案設定表單的值；還沒選部門時 department 為空字串 */
export interface ProjectFormValues {
  name: string
  department: Department | ''
  description: string
  startDate: string
  endDate: string
}

export type ProjectFormErrors = Partial<Record<'name' | 'department' | 'description' | 'startDate' | 'endDate', string>>

export type ProjectPhase = 'active' | 'ended'
