import type { Department } from '../../types.ts'

export type ProjectRole = 'owner' | 'member'

export interface ProjectMember {
  userId: number
  role: ProjectRole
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
}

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

export type ProjectFormErrors = Partial<Record<'name' | 'department' | 'startDate' | 'endDate', string>>

export type ProjectPhase = 'active' | 'ended'
