import type { Department } from '../../types'

/** 留言所屬的留言板：公司留言板或某個部門的留言板 */
export type BoardScope = 'company' | Department

/** 留言狀態：一般、封存、已刪除（已刪除可由管理員還原） */
export type PostStatus = 'normal' | 'archived' | 'deleted'

/** 回覆的刪除者 */
export type ReplyDeleter = 'author' | 'admin'

/** 管理頁的範圍篩選：全部範圍或某個留言板 */
export type ScopeFilter = 'all' | BoardScope

export interface Reply {
  id: string
  author_id: number
  body: string
  /** ISO 8601 時間字串 */
  created_at: string
  /** 已刪除（管理員可還原） */
  deleted: boolean
  /** 誰刪除的：作者本人或管理員；未刪除時沒有值 */
  deleted_by?: ReplyDeleter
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
  status: PostStatus
  /** 刪除前的狀態，還原時回到這裡；只有 status 為 deleted 時有值 */
  status_before_delete?: 'normal' | 'archived'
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
