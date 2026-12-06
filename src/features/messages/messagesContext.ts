import { createContext, useContext } from 'react'
import type { Room } from './messagesData'

export interface MessagesContextValue {
  rooms: Room[]
  updateRooms: (update: (rooms: Room[]) => Room[]) => void
}

export const MessagesContext = createContext<MessagesContextValue | null>(null)

export function useMessages() {
  const context = useContext(MessagesContext)
  if (!context) throw new Error('useMessages 必須在 MessagesProvider 裡使用')
  return context
}

export function useMessagesPendingCount() {
  const context = useContext(MessagesContext)
  return { '/messages': context?.rooms.reduce((total, room) => total + room.unread, 0) ?? 0 }
}
