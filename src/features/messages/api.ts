import { authorizedRequest } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'
import { departmentLabels } from '../../types'
import type { DirectoryContact, Message, MessageFile, Room, RoomMember } from './messagesData'

/**
 * 後端 /api/conversations 與 /api/directory 的呼叫（後端模式的資料層 ApiMessagesProvider 使用）。
 * 讀取：回傳轉好的資料，失敗時丟出 ApiError（回應格式不符時 status 為 0）。
 * 寫入：把後端的回應轉成結果物件（error 是給使用者看的中文提示），不丟出例外；頁面不直接看狀態碼。
 */

const BASE = '/api/conversations'
const BAD_FORMAT = '伺服器回應的格式不正確'

export const MESSAGES_PAGE_SIZE = 50
/** 補抓新訊息時一次最多拿幾則（後端的上限） */
export const MESSAGES_CATCH_UP_SIZE = 100

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value))
const badFormat = () => new ApiError(0, BAD_FORMAT)

/** 後端的 bigint id（字串或數字）轉成字串；不是正整數時丟出格式錯誤 */
function idText(value: unknown): string {
  if ((typeof value !== 'string' && typeof value !== 'number') || !/^[1-9]\d*$/.test(String(value))) throw badFormat()
  return String(value)
}

/** 員工 id 轉成數字（和登入者的 id 比對用）；不是正的安全整數時丟出格式錯誤 */
function employeeId(value: unknown): number {
  const id = Number(idText(value))
  if (!Number.isSafeInteger(id)) throw badFormat()
  return id
}

function departmentName(code: unknown): string | undefined {
  if (typeof code !== 'string' || !code.trim()) return undefined
  const key = code.trim().toLowerCase()
  return Object.hasOwn(departmentLabels, key) ? departmentLabels[key as keyof typeof departmentLabels] : code
}

const kinds = { self: 'notes', department: 'department', direct: 'direct', group: 'group' } as const

function roomTitle(type: keyof typeof kinds, name: unknown): string {
  if (type === 'self') return '我的記事'
  const text = typeof name === 'string' ? name : ''
  if (type !== 'department') return text
  const key = text.trim().toLowerCase()
  return Object.hasOwn(departmentLabels, key) ? `${departmentLabels[key as keyof typeof departmentLabels]}群組` : text
}

/** 後端的一個聊天室轉成 Room：訊息另外讀取（messages 為空），未讀數、最後一則訊息與靜音直接採用後端的 */
function toRoom(raw: unknown, userId: number): Room {
  if (!isRecord(raw) || typeof raw.type !== 'string' || !Object.hasOwn(kinds, raw.type)) throw badFormat()
  const type = raw.type as keyof typeof kinds
  if (!Array.isArray(raw.members)) throw badFormat()
  const unread = raw.unread_count
  if (typeof unread !== 'number' || !Number.isInteger(unread) || unread < 0) throw badFormat()
  const members: RoomMember[] = raw.members.map((member) => {
    if (!isRecord(member)) throw badFormat()
    return {
      id: employeeId(member.employee_id),
      name: typeof member.name === 'string' ? member.name : '',
      department: departmentName(member.department) ?? '',
      active: member.is_active !== false,
    }
  })
  const last = raw.last_message
  if (last !== null && last !== undefined && (!isRecord(last) || !isTime(last.created_at))) throw badFormat()
  return {
    id: idText(raw.id),
    title: roomTitle(type, raw.name),
    kind: kinds[type],
    memberIds: members.map(({ id }) => id),
    members,
    avatarUrl: typeof raw.avatar_url === 'string' && /^https?:\/\//.test(raw.avatar_url) ? raw.avatar_url : undefined,
    managerId: raw.manager_id === null || raw.manager_id === undefined ? undefined : employeeId(raw.manager_id),
    messages: [],
    settings: { [userId]: { muted: raw.is_muted === true } },
    // 釘選的訊息，順序照後端（新釘的在前）
    pinnedIds: Array.isArray(raw.pinned_message_ids) ? raw.pinned_message_ids.map(idText) : [],
    unread,
    lastMessage: last
      ? {
          id: idText(last.id),
          text: (typeof last.content === 'string' && last.content) || (typeof last.file_name === 'string' && last.file_name) || '',
          sentAt: last.created_at as string,
        }
      : undefined,
  }
}

function toFile(attachment: Record<string, unknown>): MessageFile {
  const size = Number(attachment.file_size)
  return {
    name: attachment.file_name as string,
    mimeType: typeof attachment.mime_type === 'string' ? attachment.mime_type : '',
    size: Number.isFinite(size) && size > 0 ? size : 0,
  }
}

function toMessage(raw: unknown): Message {
  if (!isRecord(raw) || typeof raw.content !== 'string' || !isTime(raw.created_at)) throw badFormat()
  const attachment = raw.attachment
  if (attachment !== null && attachment !== undefined && (!isRecord(attachment) || typeof attachment.file_name !== 'string'))
    throw badFormat()
  return {
    id: idText(raw.id),
    authorId: employeeId(raw.sender_id),
    authorName: typeof raw.sender_name === 'string' && raw.sender_name ? raw.sender_name : undefined,
    text: raw.content,
    sentAt: raw.created_at,
    automated: raw.is_automated === true ? true : undefined,
    file: attachment ? toFile(attachment) : undefined,
  }
}

/** GET /api/conversations：我的聊天室，順序照後端（最近有訊息的在前） */
export async function fetchRooms(userId: number, signal?: AbortSignal): Promise<Room[]> {
  const data = await authorizedRequest<unknown>(BASE, { signal })
  if (!Array.isArray(data)) throw badFormat()
  return data.map((item) => toRoom(item, userId))
}

export interface MessagesPage {
  /** 由舊到新 */
  messages: Message[]
  /** before 或不帶參數時：還有更早的；after 時：還有更新的 */
  hasMore: boolean
}

/** GET /api/conversations/:id/messages：不帶 before、after 是最新一頁；before 往前、after 往後 */
export async function fetchMessages(
  roomId: string,
  options: { before?: string; after?: string; limit?: number; /** 搜尋關鍵字：後端比對文字、檔名與發送者姓名 */ q?: string } = {},
  signal?: AbortSignal,
): Promise<MessagesPage> {
  const query = new URLSearchParams()
  if (options.before) query.set('before', options.before)
  if (options.after) query.set('after', options.after)
  if (options.q) query.set('q', options.q)
  query.set('limit', String(options.limit ?? MESSAGES_PAGE_SIZE))
  const data = await authorizedRequest<unknown>(`${BASE}/${encodeURIComponent(roomId)}/messages?${query}`, { signal })
  if (!isRecord(data) || !Array.isArray(data.messages) || typeof data.has_more !== 'boolean') throw badFormat()
  return { messages: data.messages.map(toMessage), hasMore: data.has_more }
}

/**
 * GET /api/directory：通訊錄，所有登入者都能讀，後端已排除停用的帳號。
 * （GET /api/employees 只有 admin 與人資主管能讀，一般員工會被拒絕，不能用來當通訊錄。）
 */
export async function fetchDirectory(signal?: AbortSignal): Promise<DirectoryContact[]> {
  const data = await authorizedRequest<unknown>('/api/directory', { signal })
  if (!Array.isArray(data)) throw badFormat()
  return data.map((raw) => {
    if (!isRecord(raw) || typeof raw.name !== 'string') throw badFormat()
    return {
      id: employeeId(raw.id),
      name: raw.name,
      employeeNumber: typeof raw.employee_no === 'string' ? raw.employee_no : '',
      department: departmentName(raw.department) ?? '公司管理',
      email: typeof raw.email === 'string' ? raw.email : '',
    }
  })
}

/** 第一次讀取失敗時給使用者看的原因 */
export function loadFailureReason(error: unknown): string {
  return error instanceof ApiError && error.status === 0 && error.message !== BAD_FORMAT
    ? '無法連線到伺服器，請稍後再試。'
    : '伺服器暫時無法提供聊天室資料，請稍後再試。'
}

const statusOf = (error: unknown) => (error instanceof ApiError ? error.status : -1)
const ROOM_GONE = '這個聊天室已不存在，或你已不是成員。'

export type SendResult =
  | { ok: true; message: Message }
  | {
      ok: false
      error: string
      /** 連不上、逾時或閘道錯誤（408、502、503、504）：不知道後端有沒有收到，可以用同一個識別碼再送 */
      unknown: boolean
      /** 後端回 404：聊天室已不存在，或登入者已不是成員 */
      roomGone: boolean
    }

/**
 * POST /api/conversations/:id/messages：傳訊息。error 是顯示在那則訊息上的原因。
 * 只有文字時送 JSON；有附件時送 multipart/form-data（欄位 content、file）。
 * key 是這則訊息的識別碼（UUID），放在 Idempotency-Key：同一個 key 再送一次時後端不會重複建立，
 * 回 200 與第一次建立的訊息（第一次是 201），兩者都算成功。
 * 連不上、逾時或閘道錯誤（408、502、503、504）時訊息可能已經寫進後端（unknown），資料層會用同一個 key 重送。
 * 401 由 authorizedRequest 處理登出，這裡不給提示（error 為空字串）。
 */
export async function postMessage(roomId: string, text: string, attachment: File | undefined, key: string): Promise<SendResult> {
  try {
    let body: FormData | { content: string } = { content: text }
    if (attachment) {
      body = new FormData()
      body.append('content', text)
      body.append('file', attachment, attachment.name)
    }
    const data = await authorizedRequest<unknown>(`${BASE}/${encodeURIComponent(roomId)}/messages`, {
      method: 'POST',
      body,
      headers: { 'Idempotency-Key': key },
    })
    return { ok: true, message: toMessage(data) }
  } catch (error) {
    if (error instanceof ApiError && error.status === 400 && error.code === 'VIDEO_TOO_LONG') {
      return { ok: false, error: '影片超過 1 分鐘。', unknown: false, roomGone: false }
    }
    switch (statusOf(error)) {
      case 413:
        return { ok: false, error: '檔案超過大小上限（影片 20 MB、其他檔案 10 MB）。', unknown: false, roomGone: false }
      case 401:
        return { ok: false, error: '', unknown: false, roomGone: false }
      // 408、502、503、504 是逾時或中間的閘道回的：後端可能其實已經收到，和連不上一樣當成結果不明
      case 0:
      case 408:
      case 502:
      case 503:
      case 504:
        return { ok: false, error: '無法確認訊息是否送出，請確認聊天室後再試。', unknown: true, roomGone: false }
      case 400:
        return { ok: false, error: '訊息內容不符合規定，請修改後再試。', unknown: false, roomGone: false }
      case 404:
        return { ok: false, error: ROOM_GONE, unknown: false, roomGone: true }
      default:
        return { ok: false, error: '無法傳送訊息，請稍後再試。', unknown: false, roomGone: false }
    }
  }
}

export type DirectResult = { ok: true; room: Room } | { ok: false; error: string; refreshDirectory: boolean }

/** POST /api/conversations/direct：加入好友。已經是好友時後端回 200 與原本的聊天室，一樣算成功 */
export async function postDirect(userId: number, contactId: number): Promise<DirectResult> {
  try {
    const data = await authorizedRequest<unknown>(`${BASE}/direct`, { method: 'POST', body: { employee_id: contactId } })
    return { ok: true, room: toRoom(data, userId) }
  } catch (error) {
    if (statusOf(error) === 401) return { ok: false, error: '', refreshDirectory: false }
    if (error instanceof ApiError && error.code === 'INVALID_MEMBER') {
      return { ok: false, error: '這位員工不存在或帳號已停用，無法加入好友。', refreshDirectory: true }
    }
    return { ok: false, error: '無法加入好友，請稍後再試。', refreshDirectory: false }
  }
}

/** PUT /api/conversations/:id/read：已讀到哪一則。回傳 false 表示沒有存成功（401 交給登入流程，不算） */
export async function putRead(roomId: string, messageId: string): Promise<boolean> {
  try {
    await authorizedRequest<void>(`${BASE}/${encodeURIComponent(roomId)}/read`, { method: 'PUT', body: { message_id: Number(messageId) } })
    return true
  } catch (error) {
    return statusOf(error) === 401
  }
}

export type MuteResult = { ok: true } | { ok: false; error: string }

/** PUT /api/conversations/:id/mute：開關靜音，只影響自己 */
export async function putMute(roomId: string, muted: boolean): Promise<MuteResult> {
  try {
    await authorizedRequest<void>(`${BASE}/${encodeURIComponent(roomId)}/mute`, { method: 'PUT', body: { muted } })
    return { ok: true }
  } catch (error) {
    return { ok: false, error: statusOf(error) === 401 ? '' : '無法儲存通知設定，請稍後再試。' }
  }
}

export interface AttachmentLink {
  url: string
  /** 後端允許直接在頁面裡顯示（圖片、影片、PDF 等）；false 時只能下載 */
  inline: boolean
}

/**
 * GET /api/conversations/:id/messages/:messageId/attachment：附件的短效網址（5 分鐘），每次要用時才取，不保存。
 * inline 為 true 是要在頁面裡預覽；後端判斷這個類型不能預覽時回傳的 inline 會是 false。失敗時回傳 null。
 */
export async function fetchAttachmentUrl(
  roomId: string,
  messageId: string,
  inline: boolean,
  signal?: AbortSignal,
): Promise<AttachmentLink | null> {
  try {
    const data = await authorizedRequest<unknown>(
      `${BASE}/${encodeURIComponent(roomId)}/messages/${encodeURIComponent(messageId)}/attachment?inline=${inline}`,
      { signal },
    )
    if (!isRecord(data) || typeof data.url !== 'string' || !/^https?:\/\//.test(data.url)) return null
    return { url: data.url, inline: data.inline === true }
  } catch {
    return null
  }
}

/** 群組、釘選、頭貼這類寫入的結果。error 是給使用者看的中文提示（401 時為空字串，由登入流程處理） */
export type WriteResult<T = undefined> =
  | { ok: true; value: T }
  | { ok: false; error: string; /** 重新讀取聊天室清單 */ refresh: boolean; /** 重新讀取通訊錄 */ refreshDirectory: boolean }

type WriteFailure = Extract<WriteResult, { ok: false }>

/** 後端的錯誤轉成提示；無法確認有沒有成功（連不上、逾時）時不重送，只重新讀取 */
function writeFailure(error: unknown): WriteFailure {
  const fail = (message: string, refresh = false, refreshDirectory = false): WriteFailure => ({
    ok: false,
    error: message,
    refresh,
    refreshDirectory,
  })
  const code = error instanceof ApiError ? error.code : undefined
  switch (statusOf(error)) {
    case 401:
      return fail('')
    case 0:
      return fail('無法確認是否儲存成功，請確認後再試。', true)
    case 400:
      return code === 'INVALID_MEMBER'
        ? fail('選擇的成員中有人不存在或帳號已停用，請重新選擇。', true, true)
        : fail('輸入的內容不符合規定，請修改後再試。')
    case 403:
      return fail('只有群組管理者可以執行這個操作。', true)
    case 404:
      return fail('聊天室、成員或訊息已不存在。', true)
    case 409:
      return code === 'MANAGER_MUST_TRANSFER'
        ? fail('請先把管理權限交接給其他成員，再離開群組。', true)
        : fail('這個聊天室無法執行這個操作。', true)
    case 413:
      return fail('圖片超過 10 MB。')
    case 415:
      return fail('頭貼只接受 JPEG 或 PNG 圖片。')
    default:
      return fail('無法儲存，請稍後再試。')
  }
}

const roomUrl = (roomId: string) => `${BASE}/${encodeURIComponent(roomId)}`

/** PUT／DELETE /api/conversations/:id/messages/:messageId/pin：釘選或取消釘選，對聊天室所有人生效 */
export async function putPin(roomId: string, messageId: string, pinned: boolean): Promise<WriteResult> {
  try {
    await authorizedRequest<void>(`${roomUrl(roomId)}/messages/${encodeURIComponent(messageId)}/pin`, { method: pinned ? 'PUT' : 'DELETE' })
    return { ok: true, value: undefined }
  } catch (error) {
    return writeFailure(error)
  }
}

/** GET /api/conversations/:id/messages/pinned：釘選的訊息，新釘的在前 */
export async function fetchPinned(roomId: string, signal?: AbortSignal): Promise<Message[]> {
  const data = await authorizedRequest<unknown>(`${roomUrl(roomId)}/messages/pinned`, { signal })
  if (!Array.isArray(data)) throw badFormat()
  return data.map(toMessage)
}

/** GET /api/conversations/:id/messages?q=：搜尋整個聊天室；before 是上一頁最舊一則的 id。失敗時回傳 null */
export async function searchRoomMessages(roomId: string, query: string, before?: string): Promise<MessagesPage | null> {
  try {
    return await fetchMessages(roomId, { q: query, before })
  } catch {
    return null
  }
}

/** GET /api/conversations/:id：重新讀取單一聊天室（成員、管理者、頭貼）。聊天室不存在或已不是成員時丟出 404 */
export async function fetchRoom(userId: number, roomId: string, signal?: AbortSignal): Promise<Room> {
  return toRoom(await authorizedRequest<unknown>(roomUrl(roomId), { signal }), userId)
}

/** 回傳聊天室的寫入：成功但回應格式不符時當成無法確認，請資料層重新讀取 */
async function writeRoom(userId: number, path: string, options: Parameters<typeof authorizedRequest>[1]): Promise<WriteResult<Room>> {
  try {
    return { ok: true, value: toRoom(await authorizedRequest<unknown>(path, options), userId) }
  } catch (error) {
    return writeFailure(error)
  }
}

async function writeNothing(path: string, method: 'POST' | 'DELETE'): Promise<WriteResult> {
  try {
    await authorizedRequest<void>(path, { method })
    return { ok: true, value: undefined }
  } catch (error) {
    return writeFailure(error)
  }
}

/** POST /api/conversations：建立群組，建立者是管理者 */
export function postGroup(userId: number, name: string, memberIds: number[]) {
  return writeRoom(userId, BASE, { method: 'POST', body: { name, member_ids: memberIds } })
}

/** POST /api/conversations/:id/members：邀請成員（管理者） */
export function postMembers(userId: number, roomId: string, memberIds: number[]) {
  return writeRoom(userId, `${roomUrl(roomId)}/members`, { method: 'POST', body: { member_ids: memberIds } })
}

/** DELETE /api/conversations/:id/members/:employeeId：移除成員（管理者） */
export function deleteMember(roomId: string, memberId: number) {
  return writeNothing(`${roomUrl(roomId)}/members/${memberId}`, 'DELETE')
}

/** PUT /api/conversations/:id/manager：把管理權限交接給另一位成員 */
export function putManager(userId: number, roomId: string, memberId: number) {
  return writeRoom(userId, `${roomUrl(roomId)}/manager`, { method: 'PUT', body: { employee_id: memberId } })
}

/** POST /api/conversations/:id/leave：離開群組（管理者要先交接） */
export function postLeave(roomId: string) {
  return writeNothing(`${roomUrl(roomId)}/leave`, 'POST')
}

/** PUT /api/conversations/:id/avatar：更換群組頭貼（管理者；multipart/form-data 欄位 file，只收 JPEG、PNG，10 MB 以內） */
export function putAvatar(userId: number, roomId: string, file: File) {
  const body = new FormData()
  body.append('file', file, file.name)
  return writeRoom(userId, `${roomUrl(roomId)}/avatar`, { method: 'PUT', body })
}
