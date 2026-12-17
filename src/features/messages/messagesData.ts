import { mockUsers } from '../../mocks/users'
import { departmentLabels, type User } from '../../types'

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
}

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
}

export type RoomAction = 'info' | 'search' | 'notifications' | 'transfer' | 'leave'

export function roomActions(room: Room, userId: number): RoomAction[] {
  const actions: RoomAction[] = ['info', 'search']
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
  if (room.kind !== 'direct') return room.title
  return contactName(room.memberIds.find((id) => id !== userId) ?? userId)
}

export function unreadCount(room: Room, userId: number) {
  return room.messages.slice(room.settings[userId]?.readCount ?? 0).filter((entry) => entry.authorId !== userId).length
}

export function messagePreview(message: Message) {
  return message.text || message.attachment?.name || ''
}

export function pinnedMessageIds(room: Room) {
  // 舊版的模擬聊天室可能仍帶有單則釘選。
  return room.pinnedIds ?? (room.pinnedId ? [room.pinnedId] : [])
}
