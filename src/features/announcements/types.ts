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
  /** 每次寫入時同步（後端模式是後端用它的時間算出的）；畫面一律用 getAnnouncementStatus 的結果 */
  status: AnnouncementStatus
  /** 後端模式讀到的公告：status 是後端用它的時間判斷的，直接採用，不用這台電腦的時間推導 */
  status_from_server?: boolean
  is_pinned: boolean
  created_by: number
  created_at: string
  updated_at: string
  /** 後端回傳的建立者姓名；示範模式沒有，改從示範人員名單查 */
  created_by_name?: string
  /** 後端判斷的「目前登入者能不能編輯、下架、刪除」；示範模式沒有，改由前端依角色判斷 */
  can_manage?: boolean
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

/** 標題搜尋字的長度上限（後端的 q 最多 100 字，超過會回 400） */
export const SEARCH_MAX = 100
