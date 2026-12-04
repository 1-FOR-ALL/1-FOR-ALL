import type { Department } from '../../types'

/** 依時間推導的公告狀態 */
export type AnnouncementStatus = 'scheduled' | 'published' | 'expired'

export type AnnouncementScope = 'company' | 'department'

/** 欄位沿用 Miro「announcements 資料表」；時間為 ISO 8601 字串 */
export interface Announcement {
  id: string
  title: string
  /** 純文字，保留換行 */
  content: string
  scope: AnnouncementScope
  /** scope 為 department 時必填 */
  department_id: Department | null
  publish_at: string
  expire_at: string
  /** 每次寫入時同步；畫面一律用 getAnnouncementStatus 的結果 */
  status: AnnouncementStatus
  is_pinned: boolean
  created_by: number
  created_at: string
  updated_at: string
}

export const statusLabels: Record<AnnouncementStatus, string> = {
  scheduled: '排程中',
  published: '已發布',
  expired: '已下架',
}

/** 區域篩選：全部區域、全公司或某個部門 */
export type RegionFilter = 'all' | 'company' | Department

/** 狀態篩選：全部、排程中、已發布 */
export type StatusFilter = 'all' | 'scheduled' | 'published'

export const PAGE_SIZE = 15
