import { departmentLabels, type Department, type User } from '../../types'
import { userName, userNames } from './format'
import { mentionsName } from './mentions'
import type { BoardScope, Post, PostDetail, PostStatus, PostSummary, ReadMarks, ReplyView, ScopeFilter } from './types'

/** 5 個部門 */
export const ALL_DEPARTMENTS = Object.keys(departmentLabels) as Department[]

/** 使用者看得到的留言板：公司留言板，加上自己的部門；管理員看得到所有部門 */
export function visibleScopes(user: User): BoardScope[] {
  if (user.role === 'admin') return ['company', ...ALL_DEPARTMENTS]
  return user.department ? ['company', user.department] : ['company']
}

/** 一般留言板只顯示狀態為「一般」、且在自己看得到的留言板裡的留言 */
export function canSeePost(user: User, post: Pick<Post, 'status' | 'scope'>): boolean {
  return post.status === 'normal' && visibleScopes(user).includes(post.scope)
}

/** 未刪除的回覆（作者或管理員刪除的都排除）；一般留言板與回覆數都只算這些 */
export function visibleReplies(post: Post): Post['replies'] {
  return post.replies.filter((reply) => !reply.deleted)
}

/** 列表篩選與排序用到的欄位；留言（Post）與留言摘要（PostSummary）都符合 */
type Listable = Pick<Post, 'status' | 'scope' | 'title' | 'body' | 'is_pinned' | 'created_at'>

/** 置頂在前，其餘依建立時間由新到舊；置頂之間也由新到舊 */
function comparePosts(a: Listable, b: Listable): number {
  if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1
  return b.created_at.localeCompare(a.created_at)
}

/** 某個（或多個）留言板的列表：依搜尋文字篩選（標題或內文、不分大小寫、不搜回覆）並排序 */
export function listPosts<T extends Listable>(posts: T[], scope: BoardScope | BoardScope[], query: string): T[] {
  const needle = query.trim().toLowerCase()
  const scopes: BoardScope[] = Array.isArray(scope) ? scope : [scope]
  return posts
    .filter((post) => post.status === 'normal' && scopes.includes(post.scope))
    .filter((post) => !needle || post.title.toLowerCase().includes(needle) || post.body.toLowerCase().includes(needle))
    .sort(comparePosts)
}

/** 不重複的回覆者 id，最近回覆的在前 */
export function latestRepliers(post: Post): number[] {
  const replies = visibleReplies(post)
  const ids: number[] = []
  for (let index = replies.length - 1; index >= 0; index -= 1) {
    const id = replies[index].author_id
    if (!ids.includes(id)) ids.push(id)
  }
  return ids
}

/** 留言卡的最新回覆文字；沒有回覆時回傳 null */
export function latestRepliersText(post: Post, nameOf: (userId: number) => string): string | null {
  const ids = latestRepliers(post)
  if (ids.length === 0) return null
  if (ids.length === 1) return `${nameOf(ids[0])} 已回覆`
  return `${nameOf(ids[0])}、${nameOf(ids[1])}等 ${ids.length} 人已回覆`
}

/** 把存檔轉成 ReadMarks；舊格式（使用者 id → 留言 id 陣列）視為在 now 讀過，格式不符的部分略過 */
export function parseReadMarks(raw: unknown, now: Date): ReadMarks {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const marks: ReadMarks = {}
  for (const [userId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(value)) {
      marks[Number(userId)] = Object.fromEntries(value.filter((id) => typeof id === 'string').map((id) => [id, now.toISOString()]))
    } else if (value && typeof value === 'object') {
      marks[Number(userId)] = Object.fromEntries(Object.entries(value).filter(([, time]) => typeof time === 'string')) as Record<
        string,
        string
      >
    }
  }
  return marks
}

/** 使用者最後一次打開這則留言的時間；沒打開過回傳 undefined */
export function readAt(post: Post, user: User, readMarks: ReadMarks): string | undefined {
  return readMarks[user.id]?.[post.id]
}

/** 一次提及：誰在什麼時間、在內文或哪則回覆裡寫了「@姓名」 */
export interface MentionEvent {
  postId: string
  /** 回覆裡的提及才有 */
  replyId?: string
  by: number
  /** ISO 8601；內文用 updated_at（編輯後重新提醒），回覆用 created_at */
  at: string
}

/**
 * 別人在這則留言的內文或回覆中提及使用者的紀錄（自己寫的不算），由舊到新。
 * names 是所有可被提及的姓名，判斷方式和畫面上的醒目標示一致（見 mentionsName）。
 */
export function mentionEvents(post: Post, user: User, names: string[] = userNames): MentionEvent[] {
  const mentioned = (text: string) => mentionsName(text, user.name, names)
  const events: MentionEvent[] = []
  if (post.author_id !== user.id && mentioned(post.body)) events.push({ postId: post.id, by: post.author_id, at: post.updated_at })
  // 已刪除的回覆（作者或管理員刪除）不算提及
  for (const reply of visibleReplies(post)) {
    if (reply.author_id !== user.id && mentioned(reply.body)) {
      events.push({ postId: post.id, replyId: reply.id, by: reply.author_id, at: reply.created_at })
    }
  }
  return events.sort((a, b) => a.at.localeCompare(b.at))
}

/** 被提及且還沒看過：看得到這則留言，且有提及晚於最後一次打開（沒打開過就是全部） */
export function hasNewMention(post: Post, user: User, readMarks: ReadMarks): boolean {
  if (!canSeePost(user, post)) return false
  const lastRead = readAt(post, user, readMarks)
  return mentionEvents(post, user).some((event) => !lastRead || event.at > lastRead)
}

/**
 * 對使用者未讀：看得到，且符合其一——
 * 作者不是自己且從沒打開過；或打開之後又有人提及自己（自己發的留言也算）。
 */
export function isUnread(post: Post, user: User, readMarks: ReadMarks): boolean {
  if (!canSeePost(user, post)) return false
  if (post.author_id !== user.id && !readAt(post, user, readMarks)) return true
  return hasNewMention(post, user, readMarks)
}

function unreadPostsOf(posts: Post[], user: User, readMarks: ReadMarks): Post[] {
  return posts.filter((post) => isUnread(post, user, readMarks))
}

/** 未讀留言數（見 isUnread）；被提及＝其中有還沒看過的提及 */
export function unreadStats(posts: Post[], user: User, readMarks: ReadMarks): { unread: number; mentioned: number } {
  const unreadPosts = unreadPostsOf(posts, user, readMarks)
  return { unread: unreadPosts.length, mentioned: unreadPosts.filter((post) => hasNewMention(post, user, readMarks)).length }
}

/** 內容頁籤紅點：公司留言板、自己部門的留言板各自是否還有未讀（不受搜尋影響） */
export function unreadByScope(posts: Post[], user: User, readMarks: ReadMarks): { company: boolean; dept: boolean } {
  const unreadPosts = unreadPostsOf(posts, user, readMarks)
  return {
    company: unreadPosts.some((post) => post.scope === 'company'),
    dept: unreadPosts.some((post) => post.scope !== 'company'),
  }
}

/** 只有作者本人能編輯、刪除自己的留言或回覆 */
export function canEdit(user: User, item: { author_id: number }): boolean {
  return item.author_id === user.id
}

/** 主管在一般留言板可以封存自己部門的留言（不論作者）；公司留言板與回覆不行 */
export function canArchiveAsManager(user: User, post: Pick<Post, 'scope'>): boolean {
  return user.role === 'manager' && user.department !== null && post.scope === user.department
}

/** 作者可以刪除自己的留言（移到已刪除區）；主管在自己部門的留言改用封存，不顯示刪除 */
export function canDeleteOwn(user: User, post: Pick<Post, 'scope' | 'author_id'>): boolean {
  return canEdit(user, post) && !canArchiveAsManager(user, post)
}

/** 管理列表的篩選條件 */
export interface ManageFilter {
  status: PostStatus
  scope: ScopeFilter
  query: string
}

/** 管理列表：依狀態、範圍篩選，搜尋標題、內文或發文者姓名（不分大小寫、不搜回覆），排序同一般留言板 */
export function listManagedPosts<T extends Listable>(posts: T[], { status, scope, query }: ManageFilter, nameOf: (post: T) => string): T[] {
  const needle = query.trim().toLowerCase()
  return posts
    .filter((post) => post.status === status && (scope === 'all' || post.scope === scope))
    .filter(
      (post) =>
        !needle ||
        post.title.toLowerCase().includes(needle) ||
        post.body.toLowerCase().includes(needle) ||
        nameOf(post).toLowerCase().includes(needle),
    )
    .sort(comparePosts)
}

/** 留言摘要卡片的最新回覆文字；沒有回覆時回傳 null。人數用 replier_count（latest_repliers 最多只有 3 位） */
export function repliersText(post: Pick<PostSummary, 'latest_repliers' | 'replier_count'>): string | null {
  const [first, second] = post.latest_repliers
  if (!first) return null
  if (!second) return `${first.name} 已回覆`
  return `${first.name}、${second.name}等 ${post.replier_count} 人已回覆`
}

/** 示範模式：把存檔的留言轉成列表用的摘要（回覆統計、未讀、被提及都依目前使用者算好） */
export function toSummary(post: Post, user: User, readMarks: ReadMarks): PostSummary {
  const repliers = latestRepliers(post)
  return {
    id: post.id,
    scope: post.scope,
    title: post.title,
    body: post.body,
    author_id: post.author_id,
    author_name: userName(post.author_id),
    created_at: post.created_at,
    updated_at: post.updated_at,
    is_pinned: post.is_pinned,
    status: post.status,
    status_before_delete: post.status_before_delete,
    view_count: post.view_count,
    reply_count: visibleReplies(post).length,
    replier_count: repliers.length,
    latest_repliers: repliers.slice(0, 3).map((id) => ({ id, name: userName(id) })),
    is_unread: isUnread(post, user, readMarks),
    has_new_mention: hasNewMention(post, user, readMarks),
    mention_names: userNames,
  }
}

/** 示範模式：單則留言與回覆；includeDeleted 為 true 時包含已刪除的回覆（管理詳情用） */
export function toDetail(post: Post, user: User, readMarks: ReadMarks, includeDeleted: boolean): PostDetail {
  const replies: ReplyView[] = (includeDeleted ? post.replies : visibleReplies(post)).map((reply) => ({
    id: reply.id,
    author_id: reply.author_id,
    author_name: userName(reply.author_id),
    body: reply.body,
    created_at: reply.created_at,
    deleted: reply.deleted,
    deleted_by: reply.deleted_by,
    mention_names: userNames,
  }))
  return { ...toSummary(post, user, readMarks), replies }
}
