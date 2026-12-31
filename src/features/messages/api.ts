import { authorizedRequest } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'
import { departmentLabels } from '../../types'
import type { DirectoryContact, Message, Room } from './messagesData'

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
  const last = raw.last_message
  if (last !== null && last !== undefined && (!isRecord(last) || !isTime(last.created_at))) throw badFormat()
  return {
    id: idText(raw.id),
    title: roomTitle(type, raw.name),
    kind: kinds[type],
    memberIds: raw.members.map((member) => {
      if (!isRecord(member)) throw badFormat()
      return employeeId(member.employee_id)
    }),
    managerId: raw.manager_id === null || raw.manager_id === undefined ? undefined : employeeId(raw.manager_id),
    messages: [],
    settings: { [userId]: { muted: raw.is_muted === true } },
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
    attachmentName: attachment ? (attachment.file_name as string) : undefined,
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
  options: { before?: string; after?: string; limit?: number } = {},
  signal?: AbortSignal,
): Promise<MessagesPage> {
  const query = new URLSearchParams()
  if (options.before) query.set('before', options.before)
  if (options.after) query.set('after', options.after)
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
  | { ok: false; error: string; refresh: boolean; /** 後端回 404：聊天室已不存在，或登入者已不是成員 */ roomGone: boolean }

/**
 * POST /api/conversations/:id/messages：傳文字訊息。
 * 連不上或逾時時訊息可能已經寫進後端，所以不重送，只請資料層重新讀取（refresh）。
 * 401 由 authorizedRequest 處理登出，這裡不給提示（error 為空字串）。
 */
export async function postMessage(roomId: string, text: string): Promise<SendResult> {
  try {
    const data = await authorizedRequest<unknown>(`${BASE}/${encodeURIComponent(roomId)}/messages`, {
      method: 'POST',
      body: { content: text },
    })
    return { ok: true, message: toMessage(data) }
  } catch (error) {
    switch (statusOf(error)) {
      case 401:
        return { ok: false, error: '', refresh: false, roomGone: false }
      case 0:
        return { ok: false, error: '無法確認訊息是否送出，請確認聊天室後再試。', refresh: true, roomGone: false }
      case 400:
        return {
          ok: false,
          error: '訊息內容不符合規定，請修改後再試（訊息最多 5000 字，表情符號可能算 2 字以上）。',
          refresh: false,
          roomGone: false,
        }
      case 404:
        return { ok: false, error: ROOM_GONE, refresh: true, roomGone: true }
      default:
        return { ok: false, error: '無法傳送訊息，請稍後再試。', refresh: false, roomGone: false }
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
