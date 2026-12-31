import { mockUsers } from '../../mocks/users'
import { departmentLabels, type User } from '../../types'
import type { PendingMessage } from './outbox'

export interface DirectoryContact {
  id: number
  name: string
  employeeNumber: string
  department: string
  email: string
}

export interface Message {
  id: string
  authorId: number
  text: string
  sentAt: string
  attachment?: File
  automated?: boolean
  /** 後端回傳的發送者姓名；沒有時用 contactName(authorId) */
  authorName?: string
  /** 後端模式的附件：只有檔案資訊，內容要另外向後端取得網址（attachment 不填） */
  file?: MessageFile
}

export interface MessageFile {
  name: string
  mimeType: string
  /** 位元組 */
  size: number
}

export type MessagesLoadState = 'loading' | 'ready' | 'failed'

export interface RoomSettings {
  readCount?: number
  muted?: boolean
}

export interface Room {
  id: string
  title: string
  kind: 'notes' | 'department' | 'direct' | 'group'
  memberIds: number[]
  messages: Message[]
  settings: Partial<Record<number, RoomSettings>>
  managerId?: number
  pinnedIds?: string[]
  pinnedId?: string
  avatar?: File
  /** 後端的群組頭貼網址（後端模式）：有簽章、幾分鐘後失效 */
  avatarUrl?: string
  /** 後端回傳的成員（後端模式），含帳號已停用的人；沒有時成員的姓名與部門從通訊錄查 */
  members?: RoomMember[]
  /** 後端回傳的未讀數；沒有時由 messages 與 readCount 計算 */
  unread?: number
  /** 後端回傳的最後一則訊息（列表預覽用）；沒有時用 messages 的最後一則 */
  lastMessage?: MessagePreview
  /** 後端還有更早的訊息沒讀進來 */
  hasEarlier?: boolean
  /** 釘選的訊息內容（後端模式）：可能包含還沒讀進 messages 的舊訊息；沒有時從 messages 裡找 */
  pinnedMessages?: Message[]
  /** 這個聊天室的訊息讀取狀態（後端模式）；沒有時視為已讀取完成 */
  messagesState?: MessagesLoadState
  /** 還沒由後端確認的訊息（後端模式）：傳送中、未送出、無法確認是否送出，照送出的順序 */
  pending?: PendingMessage[]
  /** 上一次載入更早的訊息沒有成功的原因（後端模式）：顯示在「載入更早的訊息」旁，成功後清除 */
  earlierError?: string
}

export interface RoomMember {
  id: number
  name: string
  /** 部門代碼或名稱；沒有部門時是空字串 */
  department: string
  /** false：帳號已停用 */
  active: boolean
}

export interface MessagePreview {
  /** 後端的訊息 id：用來判斷開著的聊天室有沒有還沒讀進來的新訊息 */
  id?: string
  text: string
  sentAt: string
}

export type RoomAction = 'info' | 'search' | 'notifications' | 'transfer' | 'leave'

export function roomActions(room: Room, userId: number): RoomAction[] {
  const actions: RoomAction[] = ['info']
  actions.push('search')
  if (room.kind !== 'notes') {
    actions.push('notifications')
    if (room.kind === 'group') {
      if (room.managerId === userId) actions.push('transfer')
      actions.push('leave')
    }
  }
  return actions
}

export function newRoom(options: Pick<Room, 'id' | 'title' | 'kind' | 'memberIds' | 'managerId' | 'avatar'>): Room {
  return { ...options, messages: [], settings: {} }
}

export function notesRoomId(userId: number) {
  return `notes-${userId}`
}

export function initialRooms() {
  const notes = mockUsers.map(({ id }) => newRoom({ id: notesRoomId(id), title: '我的記事', kind: 'notes', memberIds: [id] }))
  const departments = Object.entries(departmentLabels).map(([key, title]) =>
    newRoom({
      id: `department-${key}`,
      title: `${title}群組`,
      kind: 'department',
      memberIds: mockUsers.filter((user) => user.department === key).map(({ id }) => id),
    }),
  )
  const project = newRoom({ id: 'project', title: '入口網站專案', kind: 'group', memberIds: [8, 9, 10], managerId: 8 })
  project.messages.push({
    id: 'project-welcome',
    authorId: 8,
    text: '首頁線稿已經更新，請大家有空時看一下。',
    sentAt: '2026-12-06T09:30:00+08:00',
  })
  return [...notes, ...departments, project]
}

export function directRoom(user: User, contactId: number) {
  const memberIds = [user.id, contactId].sort((a, b) => a - b)
  const room = newRoom({ id: `friend-${memberIds.join('-')}`, title: '', kind: 'direct', memberIds })
  const sentAt = new Date().toISOString()
  room.messages = [
    {
      id: `${room.id}-welcome-${user.id}`,
      authorId: user.id,
      text: `嗨，${contactName(contactId)}！很高興和你成為好友。`,
      sentAt,
      automated: true,
    },
    {
      id: `${room.id}-welcome-${contactId}`,
      authorId: contactId,
      text: `你好，${user.name}！有事可以在這裡聯絡。`,
      sentAt,
      automated: true,
    },
  ]
  return room
}

export function contactName(id: number) {
  return mockUsers.find((user) => user.id === id)?.name ?? '員工'
}

export function roomTitle(room: Room, userId: number) {
  // 後端模式的一對一聊天室已帶對方姓名；示範模式的 title 是空字串，照舊查姓名
  if (room.kind !== 'direct' || room.title) return room.title
  return contactName(room.memberIds.find((id) => id !== userId) ?? userId)
}

export function unreadCount(room: Room, userId: number) {
  if (room.unread !== undefined) return room.unread
  return room.messages.slice(room.settings[userId]?.readCount ?? 0).filter((entry) => entry.authorId !== userId).length
}

export function messagePreview(message: Message) {
  return message.text || message.attachment?.name || message.file?.name || ''
}

/** 聊天室列表顯示的最後一則訊息：後端有回傳就用它，否則用已讀取的最後一則 */
export function latestMessage(room: Room): MessagePreview | undefined {
  if (room.lastMessage) return room.lastMessage
  const last = room.messages.at(-1)
  return last && { text: messagePreview(last), sentAt: last.sentAt }
}

export function pinnedMessageIds(room: Room) {
  // 舊版的模擬聊天室可能仍帶有單則釘選。
  return room.pinnedIds ?? (room.pinnedId ? [room.pinnedId] : [])
}
