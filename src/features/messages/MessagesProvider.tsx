import { useCallback, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { MessagesContext } from './messagesContext'
import { initialRooms, type Room, type RoomSettings } from './messagesData'

export function MessagesProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const userId = currentUser.id
  const [allRooms, setAllRooms] = useState(initialRooms)
  const rooms = allRooms.filter((room) => room.memberIds.includes(userId))

  const addRoom = useCallback((room: Room) => {
    setAllRooms((rooms) => (rooms.some(({ id }) => id === room.id) ? rooms : [...rooms, room]))
  }, [])

  const updateRoom = useCallback(
    (id: string, update: (room: Room) => Room) => {
      setAllRooms((rooms) => rooms.map((room) => (room.id === id && room.memberIds.includes(userId) ? update(room) : room)))
    },
    [userId],
  )

  const setRoomSettings = useCallback(
    (id: string, settings: RoomSettings) => {
      updateRoom(id, (room) => ({ ...room, settings: { ...room.settings, [userId]: { ...room.settings[userId], ...settings } } }))
    },
    [updateRoom, userId],
  )

  const leaveGroup = useCallback(
    (id: string) => {
      setAllRooms((rooms) =>
        rooms.flatMap((room) => {
          if (room.id !== id || room.kind !== 'group' || !room.memberIds.includes(userId)) return [room]
          const memberIds = room.memberIds.filter((memberId) => memberId !== userId)
          if (!memberIds.length) return []
          if (room.managerId === userId) return [room]
          return [{ ...room, memberIds }]
        }),
      )
    },
    [userId],
  )

  return <MessagesContext.Provider value={{ rooms, addRoom, updateRoom, leaveGroup, setRoomSettings }}>{children}</MessagesContext.Provider>
}
