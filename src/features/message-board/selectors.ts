import type { User } from '../../types'
import type { BoardScope, Post, ReadMarks } from './types'

/** 使用者看得到的留言板：公司留言板，加上自己的部門（管理員沒有部門） */
export function visibleScopes(user: User): BoardScope[] {
  return user.department ? ['company', user.department] : ['company']
}

export function canSeePost(user: User, post: Post): boolean {
  return visibleScopes(user).includes(post.scope)
}

/** 置頂在前，其餘依建立時間由新到舊；置頂之間也由新到舊 */
function comparePosts(a: Post, b: Post): number {
  if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1
  return b.created_at.localeCompare(a.created_at)
}

/** 某個留言板的列表：依搜尋文字篩選（標題或內文、不分大小寫、不搜回覆）並排序 */
export function listPosts(posts: Post[], scope: BoardScope, query: string): Post[] {
  const needle = query.trim().toLowerCase()
  return posts
    .filter((post) => post.scope === scope)
    .filter((post) => !needle || post.title.toLowerCase().includes(needle) || post.body.toLowerCase().includes(needle))
    .sort(comparePosts)
}

/** 不重複的回覆者 id，最近回覆的在前 */
export function latestRepliers(post: Post): number[] {
  const ids: number[] = []
  for (let index = post.replies.length - 1; index >= 0; index -= 1) {
    const id = post.replies[index].author_id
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
  return post.body.includes(tag) || post.replies.some((reply) => reply.body.includes(tag))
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
