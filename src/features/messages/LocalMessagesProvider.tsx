import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { MessagesContext, type MessageDraft } from './messagesContext'
import {
  MessageDatabaseOpenError,
  messageStorage,
  notifyMessageChanges,
  openMessageChangesChannel,
  type RoomChange,
} from './messageStorage'
import { directRoom, newRoom, notesRoomId, pinnedMessageIds, type Message, type Room, type RoomSettings } from './messagesData'
import { useMessagesDirectory } from './useMessagesDirectory'

const noop = () => {}
const stopWatching = () => noop
const loaded = async () => {}

/** 示範模式的資料層：聊天室整包存在瀏覽器的 IndexedDB（eip-messages），同一個瀏覽器的分頁之間同步 */
const noAttachment = async () => null
const alwaysFound = async () => 'found' as const

export function LocalMessagesProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const userId = currentUser.id
  const directory = useMessagesDirectory()
  const [allRooms, setAllRooms] = useState<Room[]>([])
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [loadError, setLoadError] = useState('')
  const [syncFailed, setSyncFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [writeError, setWriteError] = useState('')
  const [readError, setReadError] = useState<{ userId: number; roomId: string; count: number }>()
  const [draftsByUser, setDraftsByUser] = useState<Partial<Record<number, MessagesDrafts>>>({})
  const writeInProgress = useRef(false)
  const pendingReads = useRef(new Map<string, number>())
  const changesChannel = useRef<BroadcastChannel>(undefined)
  const refreshRooms = useRef<() => void>(undefined)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const rooms = allRooms.filter((room) => room.memberIds.includes(userId))
  const latestRooms = useRef(allRooms)
  // 用 layout effect：頁面在自己的 effect 裡回報已讀時，要讀得到這一次畫面的訊息數
  useLayoutEffect(() => {
    latestRooms.current = allRooms
  }, [allRooms])

  const enqueue = useCallback(<T,>(run: () => Promise<T>) => {
    const operation = queue.current.then(run)
    queue.current = operation.catch(() => undefined)
    return operation
  }, [])

  const applySnapshot = useCallback((rooms: Room[]) => {
    setAllRooms(rooms)
    setSyncFailed(false)
    setReadError((error) => {
      if (!error) return error
      const room = rooms.find(({ id }) => id === error.roomId)
      return (room?.settings[error.userId]?.readCount ?? 0) >= error.count ? undefined : error
    })
  }, [])

  useEffect(() => {
    let active = true
    let refreshQueued = false
    let hasSnapshot = false
    const channel = openMessageChangesChannel()
    changesChannel.current = channel

    function refresh() {
      if (refreshQueued) return
      refreshQueued = true
      // 同一分頁的讀寫依序執行，避免較早讀取的快照覆蓋剛完成的寫入。
      void enqueue(async () => {
        refreshQueued = false
        if (!active) return
        try {
          const saved = await messageStorage.read()
          if (!active) return
          hasSnapshot = true
          applySnapshot(saved)
          setLoadState('ready')
        } catch (error) {
          if (!active) return
          if (hasSnapshot) {
            setSyncFailed(true)
          } else {
            setLoadError(error instanceof MessageDatabaseOpenError ? error.message : '請確認瀏覽器允許本機儲存，再重新讀取。')
            setLoadState('failed')
          }
        }
      })
    }

    function refreshWhenVisible() {
      if (document.visibilityState === 'visible') refresh()
    }

    if (channel) channel.onmessage = refresh
    refreshRooms.current = refresh
    document.addEventListener('visibilitychange', refreshWhenVisible)
    window.addEventListener('focus', refreshWhenVisible)
    refresh()
    return () => {
      active = false
      changesChannel.current = undefined
      refreshRooms.current = undefined
      channel?.close()
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      window.removeEventListener('focus', refreshWhenVisible)
    }
  }, [applySnapshot, enqueue])

  const reload = useCallback(() => {
    setLoadState((state) => (state === 'failed' ? 'loading' : state))
    refreshRooms.current?.()
  }, [])
  const clearWriteError = useCallback(() => setWriteError(''), [])

  const updateDraft = useCallback(
    (id: string, update: (draft: MessageDraft) => MessageDraft) => {
      setDraftsByUser((drafts) => {
        const userDrafts = drafts[userId]
        const previous = userDrafts?.[id] ?? { text: '' }
        const next = update(previous)
        if (next.text === previous.text && next.attachment === previous.attachment) return drafts
        return { ...drafts, [userId]: { ...userDrafts, [id]: next } }
      })
    },
    [userId],
  )

  const persist = useCallback(
    (change: RoomChange) =>
      enqueue(async () => {
        const result = await messageStorage.update(change)
        applySnapshot(result.rooms)
        if (result.changed) notifyMessageChanges(changesChannel.current)
        return result.applied
      }),
    [applySnapshot, enqueue],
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

  const setPinned = useCallback(
    (id: string, messageId: string, pinned: boolean) =>
      updateRoom(id, (room) => {
        if (!room.messages.some((entry) => entry.id === messageId)) return null
        const pins = pinnedMessageIds(room)
        if (pins.includes(messageId) === pinned) return room
        return { ...room, pinnedIds: pinned ? [messageId, ...pins] : pins.filter((pin) => pin !== messageId) }
      }),
    [updateRoom],
  )

  const createGroup = useCallback(
    async (name: string, memberIds: number[], avatar?: File) => {
      const room = newRoom({
        id: `group-${crypto.randomUUID()}`,
        title: name,
        kind: 'group',
        managerId: userId,
        memberIds: [userId, ...memberIds],
        avatar,
      })
      return (await addRoom(room)) ? room.id : null
    },
    [addRoom, userId],
  )

  /** 只有管理者能改群組：不是管理者時不儲存 */
  const manage = useCallback(
    (id: string, change: (room: Room) => Room | null) =>
      updateRoom(id, (room) => (room.kind === 'group' && room.managerId === userId ? change(room) : null)),
    [updateRoom, userId],
  )

  const inviteMembers = useCallback(
    (id: string, memberIds: number[]) => manage(id, (room) => ({ ...room, memberIds: [...new Set([...room.memberIds, ...memberIds])] })),
    [manage],
  )

  const removeMember = useCallback(
    (id: string, memberId: number) => manage(id, (room) => ({ ...room, memberIds: room.memberIds.filter((entry) => entry !== memberId) })),
    [manage],
  )

  const transferManager = useCallback(
    (id: string, memberId: number) =>
      manage(id, (room) => (memberId !== userId && room.memberIds.includes(memberId) ? { ...room, managerId: memberId } : null)),
    [manage, userId],
  )

  const setGroupAvatar = useCallback((id: string, file: File) => manage(id, (room) => ({ ...room, avatar: file })), [manage])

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

  const sendMessage = useCallback(
    (id: string, text: string, attachment?: File) => {
      const message: Message = {
        id: crypto.randomUUID(),
        authorId: userId,
        text: text.trim(),
        sentAt: new Date().toISOString(),
        attachment,
      }
      return updateRoom(id, (room) => ({ ...room, messages: [...room.messages, message] }))
    },
    [updateRoom, userId],
  )

  const addFriend = useCallback(
    async (contactId: number) => {
      const room = directRoom(currentUser, contactId)
      return (await addRoom(room)) ? room.id : null
    },
    [addRoom, currentUser],
  )

  const markRead = useCallback(
    (id: string) => {
      if (loadState !== 'ready') return
      const count = latestRooms.current.find((room) => room.id === id)?.messages.length ?? 0
      const key = `${userId}:${id}`
      const pending = pendingReads.current
      if ((pending.get(key) ?? 0) >= count) return
      pending.set(key, count)

      void persist((rooms) =>
        changeMemberRoom(rooms, id, userId, (room) => {
          const settings = room.settings[userId]
          const readCount = Math.max(settings?.readCount ?? 0, Math.min(count, room.messages.length))
          if (readCount === settings?.readCount) return room
          return { ...room, settings: { ...room.settings, [userId]: { ...settings, readCount } } }
        }),
      )
        .catch(() => setReadError({ userId, roomId: id, count }))
        .finally(() => {
          if (pending.get(key) === count) pending.delete(key)
        })
    },
    [loadState, persist, userId],
  )

  return (
    <MessagesContext.Provider
      value={{
        rooms,
        loadState,
        loadError,
        syncFailed,
        reload,
        saving,
        writeError: writeError || (readError?.userId === userId ? '無法儲存已讀狀態，離開後未讀數可能會恢復。' : ''),
        clearWriteError,
        drafts: draftsByUser[userId] ?? {},
        updateDraft,
        directory,
        directoryState: 'ready',
        refreshDirectory: noop,
        homeRoomId: notesRoomId(userId),
        watch: stopWatching,
        openRoom: noop,
        loadEarlier: loaded,
        reloadMessages: noop,
        sendMessage,
        retrySend: noop,
        discardPending: noop,
        openAttachment: noAttachment,
        addFriend,
        createGroup,
        inviteMembers,
        removeMember,
        transferManager,
        setGroupAvatar,
        refreshRoom: noop,
        setPinned,
        searchMessages: null,
        revealMessage: alwaysFound,
        leaveGroup,
        setRoomSettings,
        markRead,
      }}
    >
      {children}
    </MessagesContext.Provider>
  )
}

type MessagesDrafts = Partial<Record<string, MessageDraft>>

function changeMemberRoom(rooms: Room[], id: string, userId: number, update: (room: Room) => Room | null) {
  const room = rooms.find((entry) => entry.id === id && entry.memberIds.includes(userId))
  if (!room) return null
  const next = update(room)
  if (!next) return null
  return next === room ? rooms : rooms.map((entry) => (entry === room ? next : entry))
}
