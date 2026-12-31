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

/** 姓名與 id（回覆者、可提及的人） */
export interface Person {
  id: number
  name: string
}

/**
 * 列表用的留言摘要：沒有回覆內容，只有回覆的統計；未讀與被提及已經算好。
 * 示範模式由 selectors 的 toSummary 算出，後端模式由 api.ts 從後端的回應轉出。
 */
export interface PostSummary {
  id: string
  scope: BoardScope
  title: string
  body: string
  author_id: number
  author_name: string
  /** ISO 8601 時間字串 */
  created_at: string
  /** ISO 8601 時間字串 */
  updated_at: string
  is_pinned: boolean
  status: PostStatus
  /** 刪除前的狀態；只有 status 為 deleted 時有值 */
  status_before_delete?: 'normal' | 'archived'
  view_count: number
  /** 未刪除的回覆數 */
  reply_count: number
  /** 不重複的回覆者人數（只算未刪除的回覆） */
  replier_count: number
  /** 最近回覆的人，最近的在前，最多 3 位 */
  latest_repliers: Person[]
  /** 對目前使用者未讀 */
  is_unread: boolean
  /** 目前使用者上次打開之後又被提及 */
  has_new_mention: boolean
  /** 內文中要以醒目樣式顯示的「@姓名」 */
  mention_names: string[]
}

/** 詳情頁的一則回覆 */
export interface ReplyView {
  id: string
  author_id: number
  author_name: string
  body: string
  /** ISO 8601 時間字串 */
  created_at: string
  deleted: boolean
  deleted_by?: ReplyDeleter
  /** 回覆中要以醒目樣式顯示的「@姓名」 */
  mention_names: string[]
}

/** 單則留言：摘要加上回覆（由舊到新） */
export interface PostDetail extends PostSummary {
  replies: ReplyView[]
}

/** 「@」選單的一位同事；detail 是姓名後面的小字（部門名稱或「管理員」，沒有時為空字串） */
export interface Member extends Person {
  detail: string
}
