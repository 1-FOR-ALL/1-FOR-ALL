import { useCallback, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { MessagesContext } from './messagesContext'
import { initialRooms, type Room } from './messagesData'

export function MessagesProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const [roomsByUser, setRoomsByUser] = useState<Record<number, Room[]>>({})
  const rooms = roomsByUser[currentUser.id] ?? initialRooms(currentUser)

  const updateRooms = useCallback(
    (update: (rooms: Room[]) => Room[]) => {
      setRoomsByUser((previous) => {
        const existing = previous[currentUser.id] ?? initialRooms(currentUser)
        const next = update(existing)
        return next === existing ? previous : { ...previous, [currentUser.id]: next }
      })
    },
    [currentUser],
  )

  return <MessagesContext.Provider value={{ rooms, updateRooms }}>{children}</MessagesContext.Provider>
}
