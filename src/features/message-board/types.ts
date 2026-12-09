import type { Department } from '../../types'

/** 留言所屬的留言板：公司留言板或某個部門的留言板 */
export type BoardScope = 'company' | Department

export interface Reply {
  id: string
  author_id: number
  body: string
  /** ISO 8601 時間字串 */
  created_at: string
}

export interface Post {
  id: string
  scope: BoardScope
  title: string
  body: string
  author_id: number
  /** ISO 8601 時間字串 */
  created_at: string
  /** ISO 8601 時間字串 */
  updated_at: string
  is_pinned: boolean
  view_count: number
  /** 由舊到新 */
  replies: Reply[]
}

/** 已讀紀錄：使用者 id → 留言 id → 最後一次打開的時間（ISO 8601） */
export type ReadMarks = Record<number, Record<string, string>>

/** 新增／編輯留言表單的值 */
export interface PostFormValues {
  title: string
  body: string
}
