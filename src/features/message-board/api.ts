import type { FeatureNotification } from '../../app/featureModules'
import { authorizedRequest } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'
import { departmentLabels, type Department } from '../../types'
import { clipSearch } from './format'
import type { WriteResult } from './messageBoardContext'
import type { BoardScope, Member, Person, PostDetail, PostFormValues, PostStatus, PostSummary, ReplyView, ScopeFilter } from './types'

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

/** 後端的列表一次最多回傳的則數（沒有分頁）；剛好回這麼多時，可能還有更舊的留言沒有回來 */
export const LIST_LIMIT = 200

/** 列表的查詢參數：範圍與搜尋字交給後端篩選，才不會被 LIST_LIMIT 擋在外面；搜尋字超過後端上限的部分不送（否則整個列表讀取失敗） */
function listParams(scope: ScopeFilter, query: string, status?: PostStatus): string {
  const params = new URLSearchParams()
  if (status) params.set('status', status)
  if (scope !== 'all') params.set('scope', scope)
  const q = clipSearch(query)
  if (q) params.set('q', q)
  return params.toString()
}

/** 一般留言列表：某個留言板的一般留言，query 比對標題與內文（不分大小寫）；置頂在前、由新到舊，最多 LIST_LIMIT 則 */
export async function fetchPosts(scope: BoardScope, query = '', signal?: AbortSignal): Promise<PostSummary[]> {
  return toSummaries(await authorizedRequest<unknown>(`${BASE}/posts?${listParams(scope, query)}`, { signal }))
}

/** 管理列表（管理員）：某個狀態的留言，可以限定範圍；query 另外比對發文者姓名。最多 LIST_LIMIT 則 */
export async function fetchManagedPosts(
  status: PostStatus,
  scope: ScopeFilter = 'all',
  query = '',
  signal?: AbortSignal,
): Promise<PostSummary[]> {
  return toSummaries(await authorizedRequest<unknown>(`${BASE}/manage?${listParams(scope, query, status)}`, { signal }))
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

// ---- 寫入 ----

type Failure = Extract<WriteResult<never>, { ok: false }>
const DONE: WriteResult = { ok: true, value: undefined }
const failed = (message: string, field?: keyof PostFormValues): Failure => ({
  ok: false,
  uncertain: false,
  message,
  ...(field && { field }),
})
/** 請求可能已經送到後端，無法確認有沒有完成：提醒先查看目前的留言，避免重複送出 */
const uncertain = (cause: string): Failure => ({
  ok: false,
  uncertain: true,
  message: `${cause}，無法確認是否已經完成，請先查看目前的留言，再決定要不要重試`,
})

/** 狀態 0 之中確定還沒送出請求的情況（訊息來自共用的 API 層） */
const NOT_SENT = ['登入憑證', '尚未設定後端網址']
const SERVER_ERROR = '伺服器發生錯誤，請稍後再試'
const GONE = '這則留言或回覆已不存在，或你已經看不到'
const STATE_CHANGED = '這則留言或回覆的狀態已經改變，請查看更新後的內容'

/** 後端以代碼說明拒絕原因時顯示的文字（後端的訊息是英文，不直接顯示） */
const CODE_MESSAGES: Record<string, string> = {
  BOARD_NOT_ACCESSIBLE: '你不能在這個留言板發文，這則留言沒有發布',
  NOT_AUTHOR: '沒有權限，這次的修改沒有儲存',
  ARCHIVE_INSTEAD: '主管在自己部門的留言請改用封存',
  POST_NOT_NORMAL: '這則留言已被封存或刪除，無法完成這個操作',
  NOT_ARCHIVED: STATE_CHANGED,
  ALREADY_DELETED: STATE_CHANGED,
  NOT_DELETED: STATE_CHANGED,
}

/** 400（內容不符規定）時的文字依寫入的對象決定：留言表單指出欄位，回覆只有一個輸入框 */
type Subject = 'post' | 'reply' | 'other'

/** 後端的失敗回應轉成寫入結果 */
function writeFailure(error: unknown, subject: Subject): Failure {
  if (!(error instanceof ApiError)) return failed(SERVER_ERROR)
  // 狀態 0 的訊息已經是中文。暫時讀不到登入憑證時請求還沒送出；
  // 連線中斷、逾時、回應看不懂時後端可能已經完成，認不出來的情況也當成無法確認
  if (error.status === 0) return NOT_SENT.some((text) => error.message.includes(text)) ? failed(error.message) : uncertain(error.message)
  // 登出與導向登入頁由共用登入狀態處理，這裡只負責提示
  if (error.status === 401) return failed('登入已失效，請重新登入')
  if (error.status === 400) {
    if (subject === 'reply') return failed('回覆內容不符規定')
    if (subject === 'post') {
      if (error.errors.some((item) => item.field === 'title')) return failed('標題不符規定', 'title')
      if (error.errors.some((item) => item.field === 'body')) return failed('內文不符規定', 'body')
      return failed('留言內容不符規定')
    }
    // 其他操作沒有內容可以不符規定，400 只會是網址裡的 id 不是後端認得的格式
    return failed(GONE)
  }
  const byCode = error.code ? CODE_MESSAGES[error.code] : undefined
  if (byCode) return failed(byCode)
  if (error.status === 403) return failed('沒有權限執行這個操作')
  if (error.status === 404) return failed(GONE)
  if (error.status === 409) return failed(STATE_CHANGED)
  return failed(SERVER_ERROR)
}

const postPath = (postId: string) => `${BASE}/posts/${encodeURIComponent(postId)}`
const replyPath = (postId: string, replyId: string) => `${postPath(postId)}/replies/${encodeURIComponent(replyId)}`

/** 送出不需要看回應內容的寫入 */
async function send(path: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', subject: Subject, body?: unknown): Promise<WriteResult> {
  try {
    await authorizedRequest<unknown>(path, body === undefined ? { method } : { method, body })
    return DONE
  } catch (error) {
    return writeFailure(error, subject)
  }
}

/** 發布留言（標題與內文去掉頭尾空白後送出）；成功時帶回後端建立的留言 */
export async function createPost(values: PostFormValues, scope: BoardScope): Promise<WriteResult<PostSummary>> {
  try {
    const raw = await authorizedRequest<unknown>(`${BASE}/posts`, {
      method: 'POST',
      body: { scope, title: values.title.trim(), body: values.body.trim() },
    })
    const post = toSummary(raw)
    // 後端已經回覆成功但內容看不懂：留言可能已經發布，不能說沒有發布
    return post ? { ok: true, value: post } : uncertain(BAD_FORMAT)
  } catch (error) {
    return writeFailure(error, 'post')
  }
}

/** 編輯留言：只送出和原始值不同的欄位；兩個欄位都沒改時不發出請求，視為成功 */
export function updatePost(postId: string, values: PostFormValues, original?: PostFormValues): Promise<WriteResult> {
  const changes: Partial<PostFormValues> = {}
  // 不知道原本的內容時（還沒讀到）兩個欄位都送
  if (values.title.trim() !== original?.title) changes.title = values.title.trim()
  if (values.body.trim() !== original?.body) changes.body = values.body.trim()
  if (Object.keys(changes).length === 0) return Promise.resolve(DONE)
  return send(postPath(postId), 'PATCH', 'post', changes)
}

/** 刪除留言（作者刪自己的，或管理員刪任何一則）：移到已刪除區 */
export const deletePost = (postId: string) => send(postPath(postId), 'DELETE', 'other')
/** 封存（管理員，或主管封存自己部門的留言） */
export const archivePost = (postId: string) => send(`${postPath(postId)}/archive`, 'PUT', 'other')
/** 取消封存（管理員） */
export const unarchivePost = (postId: string) => send(`${postPath(postId)}/unarchive`, 'PUT', 'other')
/** 置頂或取消置頂（管理員，只限一般狀態的留言） */
export const setPinned = (postId: string, pinned: boolean) => send(`${postPath(postId)}/pin`, 'PUT', 'other', { is_pinned: pinned })

/** 還原已刪除的留言（管理員）；成功時帶回後端還原後的狀態，提示列用它決定顯示「至一般留言」或「至封存區」 */
export async function restorePost(postId: string): Promise<WriteResult<'normal' | 'archived'>> {
  try {
    const raw = await authorizedRequest<unknown>(`${postPath(postId)}/restore`, { method: 'PUT' })
    const status = isRecord(raw) ? raw.status : undefined
    return status === 'normal' || status === 'archived' ? { ok: true, value: status } : uncertain(BAD_FORMAT)
  } catch (error) {
    return writeFailure(error, 'other')
  }
}

export const addReply = (postId: string, body: string) => send(`${postPath(postId)}/replies`, 'POST', 'reply', { body: body.trim() })
export const updateReply = (postId: string, replyId: string, body: string) =>
  send(replyPath(postId, replyId), 'PATCH', 'reply', { body: body.trim() })
/** 刪除回覆（作者刪自己的，或管理員刪任何一則） */
export const deleteReply = (postId: string, replyId: string) => send(replyPath(postId, replyId), 'DELETE', 'other')
/** 還原回覆（管理員） */
export const restoreReply = (postId: string, replyId: string) => send(`${replyPath(postId, replyId)}/restore`, 'PUT', 'other')

/** 新開頁籤：點擊數 +1 並標為已讀，回傳新的點擊數；失敗時丟出 ApiError（呼叫端不顯示錯誤，下次再送） */
export async function viewPost(postId: string): Promise<number> {
  const raw = await authorizedRequest<unknown>(`${postPath(postId)}/view`, { method: 'PUT' })
  if (!isRecord(raw) || !isCount(raw.view_count)) throw badFormat()
  return raw.view_count
}

/** 標為已讀（不加點擊數）；失敗時丟出 ApiError */
export async function markPostRead(postId: string): Promise<void> {
  await authorizedRequest<unknown>(`${postPath(postId)}/read`, { method: 'PUT' })
}
