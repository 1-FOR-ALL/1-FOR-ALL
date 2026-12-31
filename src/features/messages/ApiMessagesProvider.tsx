import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { ApiError } from '../../lib/api/client'
import {
  fetchDirectory,
  fetchMessages,
  fetchRooms,
  loadFailureReason,
  MESSAGES_CATCH_UP_SIZE,
  postDirect,
  postMessage,
  putMute,
  putRead,
} from './api'
import { MessagesContext, type MessageDraft, type MessagesContextValue } from './messagesContext'
import type { DirectoryContact, Message, MessagesFeatures, MessagesLoadState, Room, RoomSettings } from './messagesData'

/** 重新讀取聊天室清單的間隔：使用者停在通訊管理時 */
const FAST_REFRESH_MS = 5_000
/** 重新讀取聊天室清單的間隔：使用者在其他頁面時（只為了側欄未讀數） */
const SLOW_REFRESH_MS = 30_000

/** 還沒串接後端的功能先不顯示入口；每串接好一項就改成 true */
const features: MessagesFeatures = { groups: false, attachments: false, pins: false, search: false }

type MessagesDrafts = Partial<Record<string, MessageDraft>>
const noDrafts: MessagesDrafts = {}
const unsupported = async () => false

/**
 * 後端模式的資料層：聊天室清單、訊息、通訊錄、已讀與靜音都讀寫後端。
 * 清單定時重新讀取；訊息只讀開過的聊天室，有新訊息時才補抓。登入者換人時整個重來。
 */
export function ApiMessagesProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const userId = currentUser.id
  // 草稿只存在記憶體裡，依登入者分開，換人再換回來時仍在
  const [draftsByUser, setDraftsByUser] = useState<Partial<Record<number, MessagesDrafts>>>({})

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

  return (
    <ApiSession key={userId} userId={userId} drafts={draftsByUser[userId] ?? noDrafts} updateDraft={updateDraft}>
      {children}
    </ApiSession>
  )
}

function ApiSession({
  userId,
  drafts,
  updateDraft,
  children,
}: {
  userId: number
  drafts: MessagesDrafts
  updateDraft: MessagesContextValue['updateDraft']
  children: ReactNode
}) {
  const [session] = useState(() => createSession(userId))
  useEffect(() => session.start(), [session])
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot)

  const value = useMemo<MessagesContextValue>(
    () => ({
      rooms: snapshot.rooms,
      loadState: snapshot.loadState,
      loadError: snapshot.loadError,
      syncFailed: snapshot.syncFailed,
      reload: session.reload,
      saving: snapshot.saving,
      writeError: snapshot.writeError || (snapshot.readFailed ? '無法儲存已讀狀態，離開後未讀數可能會恢復。' : ''),
      clearWriteError: session.clearWriteError,
      drafts,
      updateDraft,
      directory: snapshot.directory,
      directoryState: snapshot.directoryState,
      refreshDirectory: session.refreshDirectory,
      features,
      homeRoomId: undefined,
      watch: session.watch,
      openRoom: session.openRoom,
      loadEarlier: session.loadEarlier,
      reloadMessages: session.reloadMessages,
      sendMessage: session.sendMessage,
      addFriend: session.addFriend,
      addRoom: unsupported,
      updateRoom: unsupported,
      leaveGroup: unsupported,
      setRoomSettings: session.setRoomSettings,
      markRead: session.markRead,
    }),
    [snapshot, session, drafts, updateDraft],
  )

  return <MessagesContext.Provider value={value}>{children}</MessagesContext.Provider>
}

interface Snapshot {
  rooms: Room[]
  loadState: MessagesLoadState
  loadError: string
  syncFailed: boolean
  saving: boolean
  writeError: string
  readFailed: boolean
  directory: DirectoryContact[]
  directoryState: MessagesLoadState
}

/** 一個開過的聊天室已讀取的訊息 */
interface Thread {
  messages: Message[]
  hasEarlier: boolean
  state: MessagesLoadState
  /**
   * 從後端連續讀到哪一則：補抓新訊息時從這裡往後讀。
   * 自己剛傳出去的訊息會先加進 messages，但不會推進這個位置，別人在那之前傳的訊息才不會被跳過。
   */
  synced?: string
  /** 上一次載入更早的訊息沒有成功的原因 */
  earlierError?: string
}

/** 後端的訊息 id 是遞增的整數（以字串回傳） */
const newer = (a: string, b: string) => Number(a) > Number(b)

function mergeMessages(current: Message[], incoming: Message[]) {
  const known = new Set(current.map(({ id }) => id))
  const fresh = incoming.filter(({ id }) => !known.has(id))
  return fresh.length ? [...current, ...fresh].sort((a, b) => Number(a.id) - Number(b.id)) : current
}

/** 一位登入者的聊天資料與它的讀寫；不依賴 React，畫面用 subscribe／getSnapshot 讀取 */
function createSession(userId: number) {
  let snapshot: Snapshot = {
    rooms: [],
    loadState: 'loading',
    loadError: '',
    syncFailed: false,
    saving: false,
    writeError: '',
    readFailed: false,
    directory: [],
    directoryState: 'loading',
  }
  const listeners = new Set<() => void>()

  /** 後端回傳的聊天室清單（不含訊息） */
  let summaries: Room[] = []
  let hasSummaries = false
  let threads: Partial<Record<string, Thread>> = {}
  /** 已經回報已讀到哪一則：後端的未讀數還沒跟上之前，先把未讀數當成 0 */
  const readUpTo = new Map<string, string>()
  /** 每個聊天室最後一次回報的訊息 id：相同的不重複送 */
  const reportedReads = new Map<string, string>()
  const failedReads = new Set<string>()
  /** 每個聊天室上一次傳送沒有成功的原因：回應多晚回來都記在送出的那個聊天室，不受其他操作影響 */
  const sendErrors = new Map<string, string>()
  const busyThreads = new Set<string>()

  let controller = new AbortController()
  /** start() 之後、停止之前才排定下一次重新讀取 */
  let running = false
  let timer: number | undefined
  let requestCount = 0
  let appliedRequest = 0
  /** 這個序號（含）之前送出的清單讀取，是在某次寫入成功之前送出的：回來時不採用 */
  let staleRequest = 0
  let watchers = 0
  let openId: string | undefined
  let directoryLoaded = false
  let directoryLoading = false

  function mergedRooms(): Room[] {
    return summaries.map((room) => {
      const thread = threads[room.id]
      const read = readUpTo.get(room.id)
      const last = room.lastMessage?.id
      return {
        ...room,
        messages: thread?.messages ?? [],
        hasEarlier: thread?.hasEarlier ?? false,
        messagesState: thread?.state ?? 'loading',
        sendError: sendErrors.get(room.id),
        earlierError: thread?.earlierError,
        unread: read && (!last || !newer(last, read)) ? 0 : room.unread,
      }
    })
  }

  function emit(patch: Partial<Omit<Snapshot, 'rooms'>> = {}) {
    snapshot = { ...snapshot, ...patch, rooms: mergedRooms() }
    listeners.forEach((listener) => listener())
  }

  function setThread(id: string, thread: Thread) {
    threads = { ...threads, [id]: thread }
  }

  function schedule() {
    window.clearTimeout(timer)
    if (!running || document.visibilityState !== 'visible') return
    timer = window.setTimeout(() => void refresh(), watchers > 0 ? FAST_REFRESH_MS : SLOW_REFRESH_MS)
  }

  /** 寫入成功後呼叫：還在路上的清單讀取是寫入之前的資料，回來時丟棄，再立即讀一次 */
  function refreshAfterWrite() {
    staleRequest = requestCount
    void refresh()
  }

  /** 重新讀取聊天室清單；較早送出的讀取比較晚才回來時丟棄 */
  async function refresh() {
    window.clearTimeout(timer)
    const request = ++requestCount
    const { signal } = controller
    try {
      const rooms = await fetchRooms(userId, signal)
      if (signal.aborted || request < appliedRequest || request <= staleRequest) return
      appliedRequest = request
      summaries = rooms
      hasSummaries = true
      const ids = new Set(rooms.map(({ id }) => id))
      threads = Object.fromEntries(Object.entries(threads).filter(([id]) => ids.has(id)))
      // 上一次沒存成功的已讀：下一次捲到底時可以再送
      failedReads.forEach((id) => reportedReads.delete(id))
      failedReads.clear()
      // 已經不在清單裡的聊天室：它的傳送提示一併清掉，不搬到別的聊天室
      sendErrors.forEach((_, id) => {
        if (!ids.has(id)) sendErrors.delete(id)
      })
      emit({ loadState: 'ready', loadError: '', syncFailed: false })
      if (openId) syncThread(openId)
    } catch (error) {
      if (signal.aborted || request < appliedRequest || request <= staleRequest) return
      if (hasSummaries) emit({ syncFailed: true })
      else emit({ loadState: 'failed', loadError: loadFailureReason(error) })
    } finally {
      if (request === requestCount) schedule()
    }
  }

  /** 開著的聊天室：還沒讀過就讀最新一頁；清單上的最後一則比已讀取的新才補抓 */
  function syncThread(id: string) {
    const room = summaries.find((entry) => entry.id === id)
    if (!room) return
    const thread = threads[id]
    // 還沒讀過，或上一次的讀取被取消而停在載入中：讀最新一頁
    if (!thread || (thread.state === 'loading' && !busyThreads.has(id))) return void loadLatest(id)
    if (thread.state !== 'ready') return
    const last = room.lastMessage?.id
    if (!last) return
    if (!thread.synced) return void loadLatest(id)
    if (newer(last, thread.synced)) void catchUp(id)
  }

  async function loadLatest(id: string) {
    if (busyThreads.has(id)) return
    busyThreads.add(id)
    const { signal } = controller
    const before = threads[id]
    // 已經有訊息在畫面上時在背景重讀，不切回「載入中」
    if (before?.state !== 'ready') {
      setThread(id, { messages: before?.messages ?? [], hasEarlier: before?.hasEarlier ?? false, state: 'loading' })
      emit()
    }
    try {
      const page = await fetchMessages(id, {}, signal)
      // 讀取期間聊天室從清單消失就不用了；讀取期間傳出去的訊息已經在畫面上，和讀到的這一頁合併，不整個取代
      const current = threads[id]
      if (signal.aborted || !current) return
      setThread(id, {
        messages: mergeMessages(page.messages, current.messages),
        hasEarlier: page.hasMore,
        state: 'ready',
        // 只推進到後端連續讀到的位置：這一頁之後、自己那一則之前別人傳的訊息，下一次補抓才不會被跳過
        synced: page.messages.at(-1)?.id,
      })
      emit()
    } catch (error) {
      if (signal.aborted) return
      const current = threads[id]
      if (before?.state === 'ready') {
        emit({ syncFailed: true })
      } else if (current) {
        // 讀取期間傳出去的訊息留在畫面上
        setThread(id, { ...current, state: 'failed' })
        emit()
      }
      // 聊天室已不存在或已不是成員：重新讀取清單，讓它從列表消失
      if (error instanceof ApiError && error.status === 404) void refresh()
    } finally {
      busyThreads.delete(id)
    }
  }

  async function catchUp(id: string) {
    if (busyThreads.has(id)) return
    busyThreads.add(id)
    const { signal } = controller
    try {
      for (;;) {
        const after = threads[id]?.synced
        if (!after) return
        const page = await fetchMessages(id, { after, limit: MESSAGES_CATCH_UP_SIZE }, signal)
        const thread = threads[id]
        if (signal.aborted || !thread) return
        const last = page.messages.at(-1)?.id
        setThread(id, { ...thread, messages: mergeMessages(thread.messages, page.messages), synced: last ?? thread.synced })
        emit()
        if (!page.hasMore || !last) return
      }
    } catch {
      if (!signal.aborted) emit({ syncFailed: true })
    } finally {
      busyThreads.delete(id)
    }
  }

  async function loadEarlier(id: string) {
    const oldest = threads[id]?.messages[0]?.id
    if (!oldest || threads[id]?.state !== 'ready' || busyThreads.has(id)) return
    busyThreads.add(id)
    const { signal } = controller
    const before = threads[id]
    if (before?.earlierError) {
      setThread(id, { ...before, earlierError: undefined })
      emit()
    }
    try {
      const page = await fetchMessages(id, { before: oldest }, signal)
      const thread = threads[id]
      if (signal.aborted || !thread) return
      setThread(id, {
        ...thread,
        messages: mergeMessages(thread.messages, page.messages),
        hasEarlier: page.hasMore,
        earlierError: undefined,
      })
      emit()
    } catch {
      // 原因記在這個聊天室：回應多晚回來都不會顯示在別的聊天室
      const thread = threads[id]
      if (signal.aborted || !thread) return
      setThread(id, { ...thread, earlierError: '無法載入更早的訊息，請稍後再試。' })
      emit()
    } finally {
      busyThreads.delete(id)
    }
  }

  async function loadDirectory() {
    if (directoryLoading) return
    directoryLoading = true
    const { signal } = controller
    if (!directoryLoaded) emit({ directoryState: 'loading' })
    try {
      const directory = await fetchDirectory(signal)
      if (signal.aborted) return
      directoryLoaded = true
      emit({ directory, directoryState: 'ready' })
    } catch {
      if (!signal.aborted) emit({ directoryState: 'failed' })
    } finally {
      directoryLoading = false
    }
  }

  async function sendMessage(id: string, text: string) {
    if (snapshot.saving) return false
    const { signal } = controller
    sendErrors.delete(id)
    emit({ saving: true, writeError: '' })
    // 等回應的期間清單可能已經更新、這個聊天室已不在裡面，所以名稱要在送出前先記下來
    const sentRoomTitle = summaries.find((entry) => entry.id === id)?.title
    const result = await postMessage(id, text.trim())
    if (signal.aborted) return false
    if (!result.ok) {
      if (result.roomGone) {
        // 聊天室會從清單消失、畫面回到列表：原因顯示在頁面上方，並標出是哪個聊天室
        emit({ saving: false, writeError: sentRoomTitle ? `聊天室「${sentRoomTitle}」已不存在，或你已不是成員。` : result.error })
      } else {
        if (result.error) sendErrors.set(id, result.error)
        emit({ saving: false })
      }
      if (result.refresh) void refresh()
      return false
    }
    const { message } = result
    const thread = threads[id]
    if (thread) setThread(id, { ...thread, messages: mergeMessages(thread.messages, [message]) })
    // 後端在傳訊息時會把傳送者的已讀位置往前推。
    // 等回應的期間可能已經讀到並回報了更新的訊息：已讀位置和列表預覽都只往前推，不退回這一則
    const reported = reportedReads.get(id)
    if (!reported || newer(message.id, reported)) reportedReads.set(id, message.id)
    const read = readUpTo.get(id)
    if (!read || newer(message.id, read)) readUpTo.set(id, message.id)
    const room = summaries.find((entry) => entry.id === id)
    if (room && (!room.lastMessage?.id || newer(message.id, room.lastMessage.id))) {
      const lastMessage = { id: message.id, text: message.text || message.attachmentName || '', sentAt: message.sentAt }
      summaries = [{ ...room, lastMessage }, ...summaries.filter((entry) => entry !== room)]
    }
    emit({ saving: false })
    refreshAfterWrite()
    // 訊息還沒讀到（例如開啟時讀取失敗）就先傳了一則：把歷史訊息補回來，不要停在只有這一則
    if (thread && thread.state !== 'ready') void loadLatest(id)
    return true
  }

  async function addFriend(contactId: number) {
    if (snapshot.saving) return null
    const { signal } = controller
    emit({ saving: true, writeError: '' })
    const result = await postDirect(userId, contactId)
    if (signal.aborted) return null
    if (!result.ok) {
      emit({ saving: false, writeError: result.error })
      if (result.refreshDirectory) void loadDirectory()
      return null
    }
    if (!summaries.some(({ id }) => id === result.room.id)) summaries = [result.room, ...summaries]
    emit({ saving: false })
    refreshAfterWrite()
    return result.room.id
  }

  async function setRoomSettings(id: string, settings: RoomSettings) {
    const { muted } = settings
    if (muted === undefined) return true
    if (snapshot.saving) return false
    const { signal } = controller
    emit({ saving: true, writeError: '' })
    const result = await putMute(id, muted)
    if (signal.aborted) return false
    if (!result.ok) {
      emit({ saving: false, writeError: result.error })
      return false
    }
    summaries = summaries.map((room) =>
      room.id === id ? { ...room, settings: { ...room.settings, [userId]: { ...room.settings[userId], muted } } } : room,
    )
    emit({ saving: false })
    refreshAfterWrite()
    return true
  }

  function markRead(id: string) {
    const newest = threads[id]?.messages.at(-1)?.id
    if (!newest || reportedReads.get(id) === newest) return
    const { signal } = controller
    reportedReads.set(id, newest)
    readUpTo.set(id, newest)
    emit()
    void putRead(id, newest).then((saved) => {
      if (signal.aborted) return
      if (saved) {
        if (snapshot.readFailed) emit({ readFailed: false })
        return
      }
      failedReads.add(id)
      if (readUpTo.get(id) === newest) readUpTo.delete(id)
      emit({ readFailed: true })
    })
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'visible') void refresh()
    else window.clearTimeout(timer)
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    getSnapshot: () => snapshot,
    /** 開始定時重新讀取；回傳停止的函式（取消進行中的請求） */
    start() {
      running = true
      document.addEventListener('visibilitychange', onVisibilityChange)
      void refresh()
      return () => {
        running = false
        // 取消進行中的請求（它們的結果不再採用）。換一個新的 controller：
        // 開發模式的 StrictMode 會先停止再重新開始，頁面的 watch() 可能在重新開始之前就先發出請求
        controller.abort()
        controller = new AbortController()
        // 被取消的請求不會再回來更新狀態，把「進行中」的記號清掉，重新開始後才能再讀
        busyThreads.clear()
        directoryLoading = false
        window.clearTimeout(timer)
        document.removeEventListener('visibilitychange', onVisibilityChange)
      }
    },
    reload() {
      if (snapshot.loadState === 'failed') emit({ loadState: 'loading' })
      void refresh()
    },
    clearWriteError() {
      if (snapshot.writeError) emit({ writeError: '' })
    },
    refreshDirectory: () => void loadDirectory(),
    watch() {
      watchers += 1
      if (!directoryLoaded) void loadDirectory()
      void refresh()
      return () => {
        watchers -= 1
        schedule()
      }
    },
    openRoom(id: string | undefined) {
      openId = id
      if (!id) return
      if (threads[id]?.state === 'failed') void loadLatest(id)
      else syncThread(id)
    },
    loadEarlier,
    reloadMessages: (id: string) => void loadLatest(id),
    sendMessage,
    addFriend,
    setRoomSettings,
    markRead,
  }
}
