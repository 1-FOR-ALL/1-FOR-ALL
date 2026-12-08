import { departmentLabels, type Department, type User } from '../../types'
import type { BoardScope, Post, PostStatus, ReadMarks, ScopeFilter } from './types'

/** 5 個部門 */
export const ALL_DEPARTMENTS = Object.keys(departmentLabels) as Department[]

/** 使用者看得到的留言板：公司留言板，加上自己的部門；管理員看得到所有部門 */
export function visibleScopes(user: User): BoardScope[] {
  if (user.role === 'admin') return ['company', ...ALL_DEPARTMENTS]
  return user.department ? ['company', user.department] : ['company']
}

/** 一般留言板只顯示狀態為「一般」、且在自己看得到的留言板裡的留言 */
export function canSeePost(user: User, post: Post): boolean {
  return post.status === 'normal' && visibleScopes(user).includes(post.scope)
}

/** 沒被管理員刪除的回覆；一般留言板與回覆數都只算這些 */
export function visibleReplies(post: Post): Post['replies'] {
  return post.replies.filter((reply) => !reply.deleted)
}

/** 置頂在前，其餘依建立時間由新到舊；置頂之間也由新到舊 */
function comparePosts(a: Post, b: Post): number {
  if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1
  return b.created_at.localeCompare(a.created_at)
}

/** 某個（或多個）留言板的列表：依搜尋文字篩選（標題或內文、不分大小寫、不搜回覆）並排序 */
export function listPosts(posts: Post[], scope: BoardScope | BoardScope[], query: string): Post[] {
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

export function mentionsUser(post: Post, user: User): boolean {
  const tag = `@${user.name}`
  return post.body.includes(tag) || visibleReplies(post).some((reply) => reply.body.includes(tag))
}

/** 對使用者未讀：看得到、作者不是自己、且從沒打開過 */
export function isUnread(post: Post, user: User, readMarks: ReadMarks): boolean {
  return canSeePost(user, post) && post.author_id !== user.id && !(readMarks[user.id] ?? []).includes(post.id)
}

function unreadPostsOf(posts: Post[], user: User, readMarks: ReadMarks): Post[] {
  return posts.filter((post) => isUnread(post, user, readMarks))
}

/** 未讀＝作者不是自己且從沒打開過；被提及＝未讀之中內文或回覆含「@姓名」 */
export function unreadStats(posts: Post[], user: User, readMarks: ReadMarks): { unread: number; mentioned: number } {
  const unreadPosts = unreadPostsOf(posts, user, readMarks)
  return { unread: unreadPosts.length, mentioned: unreadPosts.filter((post) => mentionsUser(post, user)).length }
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
export function canArchiveAsManager(user: User, post: Post): boolean {
  return user.role === 'manager' && user.department !== null && post.scope === user.department
}

/** 作者可以刪除自己的留言（移到已刪除區）；主管在自己部門的留言改用封存，不顯示刪除 */
export function canDeleteOwn(user: User, post: Post): boolean {
  return canEdit(user, post) && !canArchiveAsManager(user, post)
}

/** 管理列表的篩選條件 */
export interface ManageFilter {
  status: PostStatus
  scope: ScopeFilter
  query: string
}

/** 管理列表：依狀態、範圍篩選，搜尋標題、內文或發文者姓名（不分大小寫、不搜回覆），排序同一般留言板 */
export function listManagedPosts(posts: Post[], { status, scope, query }: ManageFilter, nameOf: (userId: number) => string): Post[] {
  const needle = query.trim().toLowerCase()
  return posts
    .filter((post) => post.status === status && (scope === 'all' || post.scope === scope))
    .filter(
      (post) =>
        !needle ||
        post.title.toLowerCase().includes(needle) ||
        post.body.toLowerCase().includes(needle) ||
        nameOf(post.author_id).toLowerCase().includes(needle),
    )
    .sort(comparePosts)
}
