import type { BoardScope, Post, PostFormValues, PostStatus, Reply, ReplyDeleter } from './types'

/**
 * 留言資料的純函式操作：輸入目前清單，回傳新清單，不直接讀寫 storage。
 * MessageBoardProvider 負責保存；之後串 API 時這些操作改成呼叫後端。
 */

function newId(prefix: string): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function mapPost(posts: Post[], postId: string, update: (post: Post) => Post): Post[] {
  return posts.map((post) => (post.id === postId ? update(post) : post))
}

/** 新增一則留言（呼叫前需已通過 validatePostForm）；新留言不置頂、沒有回覆、點擊數 0 */
export function createPost(
  posts: Post[],
  values: PostFormValues,
  { scope, authorId, now }: { scope: BoardScope; authorId: number; now: Date },
): { posts: Post[]; created: Post } {
  const time = now.toISOString()
  const created: Post = {
    id: newId('p'),
    scope,
    title: values.title.trim(),
    body: values.body.trim(),
    author_id: authorId,
    created_at: time,
    updated_at: time,
    is_pinned: false,
    status: 'normal',
    view_count: 0,
    replies: [],
  }
  return { posts: [...posts, created], created }
}

/** 只更新標題與內文，回覆、置頂、點擊數不變 */
export function updatePost(posts: Post[], postId: string, values: PostFormValues, now: Date): Post[] {
  return mapPost(posts, postId, (post) => ({
    ...post,
    title: values.title.trim(),
    body: values.body.trim(),
    updated_at: now.toISOString(),
  }))
}

/** 在留言最後加一則回覆 */
export function addReply(posts: Post[], postId: string, body: string, { authorId, now }: { authorId: number; now: Date }): Post[] {
  const reply: Reply = { id: newId('r'), author_id: authorId, body: body.trim(), created_at: now.toISOString(), deleted: false }
  return mapPost(posts, postId, (post) => ({ ...post, replies: [...post.replies, reply] }))
}

export function updateReply(posts: Post[], postId: string, replyId: string, body: string): Post[] {
  return mapPost(posts, postId, (post) => ({
    ...post,
    replies: post.replies.map((reply) => (reply.id === replyId ? { ...reply, body: body.trim() } : reply)),
  }))
}

/** 點擊數 +1 */
export function incrementView(posts: Post[], postId: string): Post[] {
  return mapPost(posts, postId, (post) => ({ ...post, view_count: post.view_count + 1 }))
}

/** 舊版存檔缺欄位時補預設值：留言狀態 'normal'、回覆未刪除；已刪除但沒記錄刪除者的回覆視為管理員刪除 */
export function normalizePosts(raw: Post[]): Post[] {
  return raw.map((post) => ({
    ...post,
    status: post.status ?? 'normal',
    replies: (post.replies ?? []).map((reply) => {
      const deleted = reply.deleted ?? false
      return deleted ? { ...reply, deleted, deleted_by: reply.deleted_by ?? 'admin' } : { ...reply, deleted }
    }),
  }))
}

/** 置頂或取消置頂；只有一般狀態的留言可以改（和後端相同），封存或已刪除的留言不變更（回傳原陣列） */
export function setPinned(posts: Post[], postId: string, pinned: boolean): Post[] {
  const target = posts.find((post) => post.id === postId)
  if (!target || target.status !== 'normal' || target.is_pinned === pinned) return posts
  return mapPost(posts, postId, (post) => ({ ...post, is_pinned: pinned }))
}

/** 允許的狀態轉換：目前狀態 → 可以變成的狀態；已刪除的留言只能用 restorePost 還原 */
const ALLOWED: Record<PostStatus, PostStatus[]> = {
  normal: ['archived', 'deleted'],
  archived: ['normal', 'deleted'],
  deleted: [],
}

/** 變更留言狀態；刪除時記下原本的狀態。不允許的轉換不變更（回傳原陣列），其他欄位一律保留 */
export function setStatus(posts: Post[], postId: string, next: PostStatus): Post[] {
  const target = posts.find((post) => post.id === postId)
  if (!target || !ALLOWED[target.status].includes(next)) return posts
  return mapPost(posts, postId, (post) => {
    if (next === 'deleted') return { ...post, status: next, status_before_delete: post.status === 'archived' ? 'archived' : 'normal' }
    return { ...post, status: next }
  })
}

/** 還原已刪除的留言，回到刪除前的狀態（舊資料沒有記錄時回到 'normal'）；不是已刪除的留言不變更 */
export function restorePost(posts: Post[], postId: string): Post[] {
  const target = posts.find((post) => post.id === postId)
  if (!target || target.status !== 'deleted') return posts
  return mapPost(posts, postId, ({ status_before_delete: before, ...post }) => ({ ...post, status: before ?? 'normal' }))
}

/** 刪除（記錄刪除者）或還原一則回覆；保留內容，只切換標記。已經是目標狀態時不變更（回傳原陣列） */
export function setReplyDeleted(posts: Post[], postId: string, replyId: string, deleted: boolean, by: ReplyDeleter = 'admin'): Post[] {
  // 回覆不存在，或已經是目標狀態（例如別的分頁已先刪除）：不變更，保留第一次刪除時記下的刪除者
  const target = posts.find((post) => post.id === postId)?.replies.find((reply) => reply.id === replyId)
  if (!target || target.deleted === deleted) return posts
  return mapPost(posts, postId, (post) => ({
    ...post,
    replies: post.replies.map((reply) => {
      if (reply.id !== replyId) return reply
      if (deleted) return { ...reply, deleted, deleted_by: by }
      return { ...reply, deleted, deleted_by: undefined }
    }),
  }))
}

/** 字數上限（和後端相同）：去掉前後空白後，以 Unicode 字元計算，一個表情符號算 1 個字 */
export const TITLE_MAX = 100
export const BODY_MAX = 5000
export const REPLY_MAX = 2000

/** 去掉前後空白後的字數（Unicode 字元） */
export function charCount(text: string): number {
  return [...text.trim()].length
}

/** 欄位檢查：回傳每個欄位的錯誤訊息，沒有錯誤時回傳空物件 */
export function validatePostForm(values: PostFormValues): Partial<Record<keyof PostFormValues, string>> {
  const errors: Partial<Record<keyof PostFormValues, string>> = {}
  if (!values.title.trim()) errors.title = '請輸入標題'
  else if (charCount(values.title) > TITLE_MAX) errors.title = `標題最多 ${TITLE_MAX} 個字`
  if (!values.body.trim()) errors.body = '請輸入內文'
  else if (charCount(values.body) > BODY_MAX) errors.body = `內文最多 ${BODY_MAX} 個字`
  return errors
}

/** 回覆的字數檢查：超過上限時回傳錯誤訊息，否則回傳 undefined（空白由送出按鈕停用處理） */
export function validateReply(body: string): string | undefined {
  return charCount(body) > REPLY_MAX ? `回覆最多 ${REPLY_MAX} 個字` : undefined
}
