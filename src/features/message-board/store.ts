import type { BoardScope, Post, PostFormValues, Reply } from './types'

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

/** 永久刪除留言與其回覆 */
export function deletePost(posts: Post[], postId: string): Post[] {
  return posts.filter((post) => post.id !== postId)
}

/** 在留言最後加一則回覆 */
export function addReply(posts: Post[], postId: string, body: string, { authorId, now }: { authorId: number; now: Date }): Post[] {
  const reply: Reply = { id: newId('r'), author_id: authorId, body: body.trim(), created_at: now.toISOString() }
  return mapPost(posts, postId, (post) => ({ ...post, replies: [...post.replies, reply] }))
}

export function updateReply(posts: Post[], postId: string, replyId: string, body: string): Post[] {
  return mapPost(posts, postId, (post) => ({
    ...post,
    replies: post.replies.map((reply) => (reply.id === replyId ? { ...reply, body: body.trim() } : reply)),
  }))
}

/** 永久刪除一則回覆 */
export function deleteReply(posts: Post[], postId: string, replyId: string): Post[] {
  return mapPost(posts, postId, (post) => ({ ...post, replies: post.replies.filter((reply) => reply.id !== replyId) }))
}

/** 點擊數 +1 */
export function incrementView(posts: Post[], postId: string): Post[] {
  return mapPost(posts, postId, (post) => ({ ...post, view_count: post.view_count + 1 }))
}

/** 欄位檢查：回傳每個欄位的錯誤訊息，沒有錯誤時回傳空物件 */
export function validatePostForm(values: PostFormValues): Partial<Record<keyof PostFormValues, string>> {
  const errors: Partial<Record<keyof PostFormValues, string>> = {}
  if (!values.title.trim()) errors.title = '請輸入標題'
  if (!values.body.trim()) errors.body = '請輸入內文'
  return errors
}
