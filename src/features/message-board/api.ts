import type { FeatureNotification } from '../../app/featureModules'
import { authorizedRequest } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'
import { departmentLabels, type Department } from '../../types'
import type { BoardScope, Member, Person, PostDetail, PostStatus, PostSummary, ReplyView } from './types'

/**
 * 後端 /api/message-board 與 /api/notifications 的呼叫（後端模式的資料層 ApiMessageBoardProvider 使用）。
 * 讀取：回傳轉成前端格式的資料，失敗時丟出 ApiError。
 * 寫入：把後端的回應轉成頁面看得懂的結果（messageBoardContext 的 WriteResult），不丟出例外；頁面不直接看狀態碼。
 */

const BASE = '/api/message-board'
const BAD_FORMAT = '伺服器回應的格式不正確'

const SCOPES: readonly BoardScope[] = ['company', ...(Object.keys(departmentLabels) as Department[])]
const STATUSES: readonly PostStatus[] = ['normal', 'archived', 'deleted']

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value))
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0
const isScope = (value: unknown): value is BoardScope => SCOPES.includes(value as BoardScope)
const badFormat = () => new ApiError(0, BAD_FORMAT)

/** 後端的 id（bigint 以字串回傳）轉成字串；不是字串或數字時回傳 null */
function idText(value: unknown): string | null {
  if (typeof value === 'string' && value !== '') return value
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : null
}

/** 後端的員工 id 轉成數字；轉不了時回傳 null */
function idNumber(value: unknown): number | null {
  const text = idText(value)
  if (text === null) return null
  const id = Number(text)
  return Number.isFinite(id) ? id : null
}

function toPerson(raw: unknown): Person | null {
  if (!isRecord(raw) || typeof raw.name !== 'string') return null
  const id = idNumber(raw.id)
  return id === null ? null : { id, name: raw.name }
}

/** 姓名與 id 的陣列（latest_repliers、mentions）；格式不對時回傳 null */
function toPeople(raw: unknown): Person[] | null {
  if (!Array.isArray(raw)) return null
  const people = raw.map(toPerson)
  return people.every((person): person is Person => person !== null) ? people : null
}

/**
 * 後端的一則留言轉成列表用的摘要；缺欄位、scope 或 status 不認得時回傳 null（不顯示殘缺的留言）。
 * id 保留字串、author_id 與回覆者的 id 轉數字；未讀與被提及直接用後端算好的 is_unread、has_new_mention。
 */
function toSummary(raw: unknown): PostSummary | null {
  if (!isRecord(raw)) return null
  const id = idText(raw.id)
  const authorId = idNumber(raw.author_id)
  const repliers = toPeople(raw.latest_repliers)
  const mentions = toPeople(raw.mentions)
  if (id === null || authorId === null || repliers === null || mentions === null) return null
  const { scope, status, title, body, author_name, created_at, updated_at } = raw
  if (!isScope(scope) || !STATUSES.includes(status as PostStatus)) return null
  if (typeof title !== 'string' || typeof body !== 'string' || typeof author_name !== 'string') return null
  if (!isTime(created_at) || !isTime(updated_at)) return null
  if (typeof raw.is_pinned !== 'boolean' || typeof raw.is_unread !== 'boolean' || typeof raw.has_new_mention !== 'boolean') return null
  if (!isCount(raw.view_count) || !isCount(raw.reply_count) || !isCount(raw.replier_count)) return null
  const before = raw.status_before_delete
  return {
    id,
    scope,
    title,
    body,
    author_id: authorId,
    author_name,
    created_at,
    updated_at,
    is_pinned: raw.is_pinned,
    status: status as PostStatus,
    status_before_delete: before === 'normal' || before === 'archived' ? before : undefined,
    view_count: raw.view_count,
    reply_count: raw.reply_count,
    replier_count: raw.replier_count,
    latest_repliers: repliers.slice(0, 3),
    is_unread: raw.is_unread,
    has_new_mention: raw.has_new_mention,
    mention_names: mentions.map((person) => person.name),
  }
}

function toReply(raw: unknown): ReplyView | null {
  if (!isRecord(raw)) return null
  const id = idText(raw.id)
  const authorId = idNumber(raw.author_id)
  const mentions = toPeople(raw.mentions)
  if (id === null || authorId === null || mentions === null) return null
  if (typeof raw.author_name !== 'string' || typeof raw.body !== 'string' || !isTime(raw.created_at)) return null
  if (typeof raw.deleted !== 'boolean') return null
  const deletedBy = raw.deleted_by
  return {
    id,
    author_id: authorId,
    author_name: raw.author_name,
    body: raw.body,
    created_at: raw.created_at,
    deleted: raw.deleted,
    deleted_by: deletedBy === 'author' || deletedBy === 'admin' ? deletedBy : undefined,
    mention_names: mentions.map((person) => person.name),
  }
}

function toDetail(raw: unknown): PostDetail | null {
  const summary = toSummary(raw)
  if (!summary || !isRecord(raw) || !Array.isArray(raw.replies)) return null
  const replies = raw.replies.map(toReply)
  return replies.every((reply): reply is ReplyView => reply !== null) ? { ...summary, replies } : null
}

function toSummaries(raw: unknown): PostSummary[] {
  if (!Array.isArray(raw)) throw badFormat()
  return raw.map((item) => {
    const post = toSummary(item)
    if (!post) throw badFormat()
    return post
  })
}

/** 一般留言列表：目前登入者看得到的所有留言板的一般留言（後端最多回 200 則）；範圍、搜尋與分頁在前端處理 */
export async function fetchPosts(signal?: AbortSignal): Promise<PostSummary[]> {
  return toSummaries(await authorizedRequest<unknown>(`${BASE}/posts`, { signal }))
}

/** 管理列表：某個狀態的所有留言（管理員）；範圍與搜尋在前端處理 */
export async function fetchManagedPosts(status: PostStatus, signal?: AbortSignal): Promise<PostSummary[]> {
  return toSummaries(await authorizedRequest<unknown>(`${BASE}/manage?status=${status}`, { signal }))
}

/**
 * 單則留言與它的回覆；includeDeleted 為真時連同已刪除的回覆（管理詳情）。
 * 後端回 404（已不存在，或目前登入者看不到）時回傳 null；其他失敗丟出 ApiError，呼叫端才能分辨「找不到」與「讀取失敗」。
 */
export async function fetchPost(postId: string, includeDeleted = false, signal?: AbortSignal): Promise<PostDetail | null> {
  let raw: unknown
  try {
    raw = await authorizedRequest<unknown>(`${BASE}/posts/${encodeURIComponent(postId)}${includeDeleted ? '?include_deleted=true' : ''}`, {
      signal,
    })
  } catch (error) {
    // 400：網址裡的 id 不是後端認得的格式，一樣是找不到
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null
    throw error
  }
  const post = toDetail(raw)
  if (!post) throw badFormat()
  return post
}

/** 各留言板的未讀留言數（只有目前登入者看得到的留言板） */
export type UnreadCounts = Partial<Record<BoardScope, number>>

/** GET /boards：各留言板的未讀數。不認得的留言板略過（前端沒有地方顯示）；形狀不對時視為格式不正確 */
export async function fetchUnreadCounts(signal?: AbortSignal): Promise<UnreadCounts> {
  const raw = await authorizedRequest<unknown>(`${BASE}/boards`, { signal })
  if (!Array.isArray(raw)) throw badFormat()
  const counts: UnreadCounts = {}
  for (const item of raw) {
    if (!isRecord(item) || !isCount(item.unread_count)) throw badFormat()
    if (isScope(item.scope)) counts[item.scope] = item.unread_count
  }
  return counts
}

/** 部門名稱：後端回傳部門代碼時轉成中文，其他文字照原樣，沒有部門（null）時為空字串 */
function departmentText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return departmentLabels[value as Department] ?? value
}

/** 可以在某個留言板被提及的同事（不含自己，後端最多回 20 位）；query 是「@」之後的文字 */
export async function fetchMembers(scope: BoardScope, query: string, signal?: AbortSignal): Promise<Member[]> {
  const raw = await authorizedRequest<unknown>(`${BASE}/boards/${scope}/members?q=${encodeURIComponent(query)}`, { signal })
  if (!Array.isArray(raw)) throw badFormat()
  return raw.map((item) => {
    const person = toPerson(item)
    if (!person) throw badFormat()
    return { ...person, detail: departmentText((item as Record<string, unknown>).department) }
  })
}

/**
 * 鈴鐺的提及通知：GET /api/notifications 之中 type 為 message_board_mentioned 的項目，其他類型不在這裡顯示。
 * id 加上 mention: 前綴（共用鈴鐺用 id 記已讀，避免和其他模組的通知撞號）；留言中提及與回覆中提及用 data.reply_id 分辨。
 * 認不得的項目略過，不讓一則壞資料擋掉整份清單。
 */
export async function fetchMentionNotifications(signal?: AbortSignal): Promise<FeatureNotification[]> {
  const raw = await authorizedRequest<unknown>('/api/notifications?limit=100', { signal })
  if (!Array.isArray(raw)) throw badFormat()
  return raw.flatMap((item) => {
    if (!isRecord(item) || item.type !== 'message_board_mentioned') return []
    const id = idText(item.id)
    const actor = isRecord(item.actor) && typeof item.actor.name === 'string' ? item.actor.name : null
    if (id === null || actor === null || typeof item.title !== 'string' || !isTime(item.created_at)) return []
    const inReply = isRecord(item.data) && item.data.reply_id !== null && item.data.reply_id !== undefined
    return [{ id: `mention:${id}`, title: `${actor} 在${inReply ? '回覆' : '留言'}中提及了你`, detail: item.title, time: item.created_at }]
  })
}
