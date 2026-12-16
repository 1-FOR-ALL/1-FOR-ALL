import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { MessagesContext } from './messagesContext'
import { messageStorage, notifyMessageChanges, openMessageChangesChannel, type RoomChange } from './messageStorage'
import type { Room, RoomSettings } from './messagesData'

export function MessagesProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const userId = currentUser.id
  const [allRooms, setAllRooms] = useState<Room[]>([])
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [writeError, setWriteError] = useState('')
  const [draftsByUser, setDraftsByUser] = useState<Partial<Record<number, MessagesDrafts>>>({})
  const writeInProgress = useRef(false)
  const changesChannel = useRef<BroadcastChannel>(undefined)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const rooms = allRooms.filter((room) => room.memberIds.includes(userId))

  const enqueue = useCallback(<T,>(run: () => Promise<T>) => {
    const operation = queue.current.then(run)
    queue.current = operation.catch(() => undefined)
    return operation
  }, [])

  useEffect(() => {
    let active = true
    const channel = openMessageChangesChannel()
    changesChannel.current = channel

    function refresh(initialLoad: boolean) {
      // 同一分頁的讀寫依序執行，避免較早讀取的快照覆蓋剛完成的寫入。
      void enqueue(async () => {
        if (!active) return
        try {
          const saved = await messageStorage.read()
          if (!active) return
          setAllRooms(saved)
          setLoadState('ready')
        } catch {
          if (active && initialLoad) setLoadState('failed')
        }
      })
    }

    if (channel) channel.onmessage = () => refresh(false)
    refresh(true)
    return () => {
      active = false
      changesChannel.current = undefined
      channel?.close()
    }
  }, [enqueue, loadAttempt])

  const reload = useCallback(() => {
    setLoadState('loading')
    setLoadAttempt((attempt) => attempt + 1)
  }, [])
  const clearWriteError = useCallback(() => setWriteError(''), [])

  const updateDraft = useCallback(
    (id: string, update: (draft: string) => string) => {
      setDraftsByUser((drafts) => {
        const userDrafts = drafts[userId]
        const previous = userDrafts?.[id] ?? ''
        const next = update(previous)
        return next === previous ? drafts : { ...drafts, [userId]: { ...userDrafts, [id]: next } }
      })
    },
    [userId],
  )

  const persist = useCallback(
    (change: RoomChange) =>
      enqueue(async () => {
        const result = await messageStorage.update(change)
        setAllRooms(result.rooms)
        if (result.changed) notifyMessageChanges(changesChannel.current)
        return result.applied
      }),
    [enqueue],
  )

  const save = useCallback(
    async (change: RoomChange) => {
      if (loadState !== 'ready' || writeInProgress.current) return false
      writeInProgress.current = true
      setSaving(true)
      setWriteError('')
      try {
        const applied = await persist(change)
        if (!applied) setWriteError('聊天室資料已變更，請確認後再試。')
        return applied
      } catch {
        setWriteError('無法儲存通訊資料。請確認瀏覽器允許本機儲存且有足夠空間，再試一次。')
        return false
      } finally {
        writeInProgress.current = false
        setSaving(false)
      }
    },
    [loadState, persist],
  )

  const addRoom = useCallback((room: Room) => save((rooms) => (rooms.some(({ id }) => id === room.id) ? rooms : [...rooms, room])), [save])

  const updateRoom = useCallback(
    (id: string, update: (room: Room) => Room | null) => save((rooms) => changeMemberRoom(rooms, id, userId, update)),
    [save, userId],
  )

  const setRoomSettings = useCallback(
    (id: string, settings: RoomSettings) =>
      updateRoom(id, (room) => ({ ...room, settings: { ...room.settings, [userId]: { ...room.settings[userId], ...settings } } })),
    [updateRoom, userId],
  )

  const leaveGroup = useCallback(
    (id: string) =>
      save((rooms) => {
        const room = rooms.find((entry) => entry.id === id)
        if (room?.kind !== 'group' || !room.memberIds.includes(userId)) return null
        const memberIds = room.memberIds.filter((memberId) => memberId !== userId)
        if (!memberIds.length) return rooms.filter((entry) => entry !== room)
        if (room.managerId === userId) return null
        return rooms.map((entry) => (entry === room ? { ...room, memberIds } : entry))
      }),
    [save, userId],
  )

  const markRead = useCallback(
    (id: string, count: number) => {
      if (loadState !== 'ready') return
      void persist((rooms) =>
        changeMemberRoom(rooms, id, userId, (room) => {
          const settings = room.settings[userId]
          const readCount = Math.max(settings?.readCount ?? 0, Math.min(count, room.messages.length))
          if (readCount === settings?.readCount) return room
          return { ...room, settings: { ...room.settings, [userId]: { ...settings, readCount } } }
        }),
      ).catch(() => {
        setWriteError('無法儲存已讀狀態，離開後未讀數可能會恢復。')
      })
    },
    [loadState, persist, userId],
  )

  return (
    <MessagesContext.Provider
      value={{
        rooms,
        loadState,
        reload,
        saving,
        writeError,
        clearWriteError,
        drafts: draftsByUser[userId] ?? {},
        updateDraft,
        addRoom,
        updateRoom,
        leaveGroup,
        setRoomSettings,
        markRead,
      }}
    >
      {children}
    </MessagesContext.Provider>
  )
}

type MessagesDrafts = Partial<Record<string, string>>

function changeMemberRoom(rooms: Room[], id: string, userId: number, update: (room: Room) => Room | null) {
  const room = rooms.find((entry) => entry.id === id && entry.memberIds.includes(userId))
  if (!room) return null
  const next = update(room)
  if (!next) return null
  return next === room ? rooms : rooms.map((entry) => (entry === room ? next : entry))
}
