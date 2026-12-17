import { createContext, useContext } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { unreadCount, type Room, type RoomSettings } from './messagesData'

export interface MessageDraft {
  text: string
  attachment?: File
}

export interface MessagesContextValue {
  rooms: Room[]
  loadState: 'loading' | 'ready' | 'failed'
  loadError: string
  syncFailed: boolean
  reload: () => void
  saving: boolean
  writeError: string
  clearWriteError: () => void
  drafts: Partial<Record<string, MessageDraft>>
  updateDraft: (id: string, update: (draft: MessageDraft) => MessageDraft) => void
  addRoom: (room: Room) => Promise<boolean>
  updateRoom: (id: string, update: (room: Room) => Room | null) => Promise<boolean>
  leaveGroup: (id: string) => Promise<boolean>
  setRoomSettings: (id: string, settings: RoomSettings) => Promise<boolean>
  markRead: (id: string, count: number) => void
}

export const MessagesContext = createContext<MessagesContextValue | null>(null)

export function useMessages() {
  const context = useContext(MessagesContext)
  if (!context) throw new Error('useMessages 必須在 MessagesProvider 裡使用')
  return context
}

export function useMessagesPendingCount() {
  const context = useContext(MessagesContext)
  const { currentUser } = useCurrentUser()
  const id = currentUser.id
  const total = context?.rooms.reduce((sum, room) => (room.settings[id]?.muted ? sum : sum + unreadCount(room, id)), 0)
  return { '/messages': total ?? 0 }
}
