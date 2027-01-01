import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { ApiError } from '../../lib/api/client'
import {
  deleteMember,
  fetchRoom,
  postGroup,
  postLeave,
  postMembers,
  putAvatar,
  putManager,
  fetchAttachmentUrl,
  fetchDirectory,
  fetchMessages,
  fetchPinned,
  fetchRooms,
  loadFailureReason,
  MESSAGES_CATCH_UP_SIZE,
  postDirect,
  postMessage,
  putMute,
  putPin,
  putRead,
  searchRoomMessages,
  type WriteResult,
} from './api'
import { MessagesContext, type RevealResult, type MessageDraft, type MessagesContextValue } from './messagesContext'
import type { DirectoryContact, Message, MessagesLoadState, Room, RoomSettings } from './messagesData'
import * as pendingQueue from './outbox'
import type { Outbox, PendingMessage } from './outbox'
import { connectRealtime } from './realtime'

/** 以下兩個間隔用在即時通知沒有連線的時候。重新讀取聊天室清單的間隔：使用者停在通訊管理時 */
const FAST_REFRESH_MS = 5_000
/** 重新讀取聊天室清單的間隔：使用者在其他頁面時（只為了側欄未讀數） */
const SLOW_REFRESH_MS = 30_000
/** 即時通知連線期間的保險讀取：通知漏掉時最晚這麼久補上 */
const LIVE_REFRESH_MS = 60_000

/** 傳訊息連不上或逾時時，自動重送前各等多久；用完仍然沒有結果才標示「無法確認是否送出」 */
const AUTO_RESEND_DELAYS_MS = [2_000, 5_000, 10_000]
/** 無法確認的訊息：清單讀取成功、而且距離上一次送出超過這麼久，就再自動送一次 */
const UNKNOWN_RESEND_AFTER_MS = 30_000

/** 跳到較早的訊息時每次往前讀幾則、最多讀幾次（上限 2,000 則） */
const REVEAL_PAGE_SIZE = 100
const REVEAL_MAX_ROUNDS = 20

const roomGoneMessage = (title?: string) =>
  title ? `聊天室「${title}」已不存在，或你已不是成員。` : '這個聊天室已不存在，或你已不是成員。'
/** 頭貼網址沿用多久（後端的網址 5 分鐘失效） */
const AVATAR_KEEP_MS = 4 * 60_000
const withoutQuery = (url: string) => url.split('?')[0]

const AVATAR_NOT_SAVED = '群組已建立，但頭貼沒有上傳成功，可以到聊天室資訊重新上傳。'

type MessagesDrafts = Partial<Record<string, MessageDraft>>
const noDrafts: MessagesDrafts = {}

/**
 * 後端模式的資料層：聊天室清單、訊息、通訊錄、已讀與靜音都讀寫後端。
 * 清單在收到後端的即時通知時重新讀取，沒有連線時改為定時重新讀取；訊息只讀開過的聊天室，有新訊息時才補抓。登入者換人時整個重來。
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
      homeRoomId: undefined,
      watch: session.watch,
      openRoom: session.openRoom,
      loadEarlier: session.loadEarlier,
      reloadMessages: session.reloadMessages,
      sendMessage: session.sendMessage,
      retrySend: session.retrySend,
      discardPending: session.discardPending,
      openAttachment: fetchAttachmentUrl,
      addFriend: session.addFriend,
      setPinned: session.setPinned,
      searchMessages: searchRoomMessages,
      revealMessage: session.revealMessage,
      leaveGroup: session.leaveGroup,
      createGroup: session.createGroup,
      inviteMembers: session.inviteMembers,
      removeMember: session.removeMember,
      transferManager: session.transferManager,
      setGroupAvatar: session.setGroupAvatar,
      refreshRoom: session.refreshRoom,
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
  /** 釘選的訊息內容（新釘的在前），以及它對應的釘選名單：名單變了才重新讀取 */
  pinned?: Message[]
  pinnedKey?: string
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
  /** 還沒由後端確認的訊息（傳送中、未送出、無法確認）；只存在這個頁面，登入者換人時跟著這個物件一起丟掉 */
  let outbox: Outbox = {}
  let localCount = 0
  const busyThreads = new Set<string>()
  /** 等某個聊天室的讀取結束的人 */
  const idleWaiters = new Map<string, (() => void)[]>()
  /**
   * 讀取訊息期間又被要求同步的聊天室：那一次同步被跳過，讀取結束後要再比對一次，
   * 否則讀取期間才出現在清單上的新訊息要等到下一次清單讀取才補得到。同一間的多次要求只補做一次
   */
  const resyncThreads = new Set<string>()
  function release(id: string) {
    busyThreads.delete(id)
    const waiters = idleWaiters.get(id)
    idleWaiters.delete(id)
    waiters?.forEach((done) => done())
    // 只在讀取期間真的有同步被跳過時補做：讀取失敗不會因此立刻重試
    if (resyncThreads.delete(id) && running && openId === id) syncThread(id)
  }
  const whenIdle = (id: string) =>
    new Promise<void>((done) => {
      if (!busyThreads.has(id)) return done()
      idleWaiters.set(id, [...(idleWaiters.get(id) ?? []), done])
    })
  const pinnedLoading = new Set<string>()
  /**
   * 視窗關閉時會清掉提示。因為寫入失敗而重新讀取清單時，權限或聊天室可能已經不同，
   * 開著的視窗會在清單更新的那一次畫面更新裡被關閉；那一次的清除要略過，提示才會留在頁面上方。
   * 只在這次重新讀取期間有效，之後使用者自己開啟或取消視窗時照常清除
   */
  let keepError = false
  async function refreshKeepingError(keep: boolean) {
    keepError = keep
    await refresh()
    // 視窗的關閉發生在清單更新後的那一次畫面更新，排在它之後才取消
    window.setTimeout(() => {
      keepError = false
    })
  }
  /** 每個聊天室目前使用的頭貼網址，以及開始使用的時間 */
  const avatars = new Map<string, { url: string; since: number }>()

  let controller = new AbortController()
  /** start() 之後、停止之前才排定下一次重新讀取 */
  let running = false
  let timer: number | undefined
  let requestCount = 0
  let appliedRequest = 0
  /** 這個序號（含）之前送出的清單讀取，是在某次寫入成功之前送出的：回來時不採用 */
  let staleRequest = 0
  /** 聊天室清單每更新一次就加一（重新讀取、寫入成功）：比這更早送出的單一聊天室查詢回來時已經過期，不採用 */
  let roomsVersion = 0
  /** 每個聊天室最後一次單一聊天室查詢的序號 */
  const roomRequests = new Map<string, number>()
  let watchers = 0
  /** 即時通知目前是否連線中；停止函式有值表示正在連線或等待重連 */
  let live = false
  let stopRealtime: (() => void) | undefined
  /** 進行中的清單讀取數，以及讀取期間是否又收到通知（結束後要再讀一次） */
  let refreshing = 0
  let refreshAgain = false
  let openId: string | undefined
  let directoryLoaded = false
  let directoryLoading = false

  function mergedRooms(): Room[] {
    const rooms = summaries.map((room): Room => {
      const thread = threads[room.id]
      const read = readUpTo.get(room.id)
      const last = room.lastMessage?.id
      const pending = pendingQueue.visiblePending(outbox[room.id] ?? [], thread?.messages ?? [], userId)
      // 還在傳送的最後一則當作列表預覽；失敗與結果不明的不算
      const outgoing = pending.findLast((item) => item.state === 'queued' || item.state === 'sending')
      return {
        ...room,
        messages: thread?.messages ?? [],
        hasEarlier: thread?.hasEarlier ?? false,
        messagesState: thread?.state ?? 'loading',
        earlierError: thread?.earlierError,
        pinnedMessages: thread?.pinned,
        unread: read && (!last || !newer(last, read)) ? 0 : room.unread,
        pending: pending.length ? pending : undefined,
        lastMessage: outgoing ? { text: outgoing.text || outgoing.attachment?.name || '', sentAt: outgoing.createdAt } : room.lastMessage,
      }
    })
    // 有訊息正在傳送的聊天室排到最上面（最後送出的在前），其餘照後端的順序
    const sendingAt = (room: Room) => room.pending?.findLast((item) => item.state === 'queued' || item.state === 'sending')?.createdAt
    const outgoing = rooms.filter(sendingAt).sort((a, b) => Date.parse(sendingAt(b)!) - Date.parse(sendingAt(a)!))
    return outgoing.length ? [...outgoing, ...rooms.filter((room) => !sendingAt(room))] : rooms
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
    const delay = live ? LIVE_REFRESH_MS : watchers > 0 ? FAST_REFRESH_MS : SLOW_REFRESH_MS
    timer = window.setTimeout(() => void refresh(), delay)
  }

  /**
   * 連上即時通知。連線期間清單只在收到通知時讀取（另有較久一次的保險讀取）；
   * 沒連上或斷線時照原本的間隔定時讀取。分頁在背景時不連線；清單還沒讀到過也不連線。
   */
  function startRealtime() {
    if (stopRealtime || !running || !hasSummaries || document.visibilityState !== 'visible') return
    // 這條連線關閉之後才到的通知一律不處理（例如登入者已經換人）
    let closed = false
    const stop = connectRealtime({
      // 後端不會補送斷線期間的通知：每次連上都讀一次
      onOpen() {
        if (closed) return
        live = true
        void refresh()
      },
      // 通知只說有變動：重新讀取清單，之後的補抓和定時讀取相同。讀取進行中就等它結束後再讀一次
      onChange() {
        if (closed) return
        if (refreshing > 0) refreshAgain = true
        else void refresh()
      },
      onDown() {
        if (closed || !live) return
        live = false
        schedule()
      },
    })
    stopRealtime = () => {
      closed = true
      stop()
    }
  }

  function endRealtime() {
    stopRealtime?.()
    stopRealtime = undefined
    live = false
    refreshAgain = false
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
    refreshing += 1
    try {
      const rooms = await fetchRooms(userId, signal)
      if (signal.aborted || request < appliedRequest || request <= staleRequest) return
      appliedRequest = request
      summaries = rooms.map(keepAvatar)
      roomsVersion++
      hasSummaries = true
      avatars.forEach((_, id) => {
        if (!rooms.some((room) => room.id === id)) avatars.delete(id)
      })
      const ids = new Set(rooms.map(({ id }) => id))
      threads = Object.fromEntries(Object.entries(threads).filter(([id]) => ids.has(id)))
      // 上一次沒存成功的已讀：下一次捲到底時可以再送
      failedReads.forEach((id) => reportedReads.delete(id))
      failedReads.clear()
      // 已經不在清單裡的聊天室：它還沒送出的訊息一併清掉，不搬到別的聊天室
      for (const id of Object.keys(outbox)) {
        if (!ids.has(id)) outbox = pendingQueue.clearRoom(outbox, id)
      }
      emit({ loadState: 'ready', loadError: '', syncFailed: false })
      if (openId) syncThread(openId)
      resendUnknown()
      // 清單讀得到（登入有效、後端連得上）才連即時通知；已經連著或正在重連時不重複
      startRealtime()
    } catch (error) {
      if (signal.aborted || request < appliedRequest || request <= staleRequest) return
      if (hasSummaries) emit({ syncFailed: true })
      else emit({ loadState: 'failed', loadError: loadFailureReason(error) })
    } finally {
      refreshing -= 1
      if (refreshAgain && refreshing === 0 && !signal.aborted) {
        refreshAgain = false
        void refresh()
      } else if (request === requestCount) schedule()
    }
  }

  /** 開著的聊天室：還沒讀過就讀最新一頁；清單上的最後一則比已讀取的新才補抓 */
  function syncThread(id: string) {
    const room = summaries.find((entry) => entry.id === id)
    if (!room) return
    const thread = threads[id]
    // 還沒讀過，或上一次的讀取被取消而停在載入中：讀最新一頁
    if (!thread || (thread.state === 'loading' && !busyThreads.has(id))) return void loadLatest(id)
    void syncPinned(id)
    // 這個聊天室正在讀取訊息（初次載入、補抓、往前翻頁）：記下來，讀取結束後再比對一次
    if (busyThreads.has(id)) return void resyncThreads.add(id)
    if (thread.state !== 'ready') return
    const last = room.lastMessage?.id
    if (!last) return
    if (!thread.synced) return void loadLatest(id)
    if (newer(last, thread.synced)) void catchUp(id)
  }

  /** 清單上這個聊天室目前的釘選名單（新釘的在前）；聊天室不在清單裡時沒有 */
  function pinnedKeyOf(id: string): string | undefined {
    const room = summaries.find((entry) => entry.id === id)
    return room && (room.pinnedIds ?? []).join(',')
  }

  /** 釘選名單和已讀取的不一樣時，讀取釘選訊息的內容（被釘選的可能是還沒讀進畫面的舊訊息） */
  async function syncPinned(id: string) {
    const key = pinnedKeyOf(id)
    const thread = threads[id]
    if (key === undefined || !thread) return
    if (thread.pinnedKey === key || pinnedLoading.has(id)) return
    if (!key) {
      setThread(id, { ...thread, pinned: [], pinnedKey: key })
      return emit()
    }
    pinnedLoading.add(id)
    const { signal } = controller
    try {
      const pinned = await fetchPinned(id, signal)
      const current = threads[id]
      // 等待期間釘選名單又變了：這份內容是舊名單的，不採用（下面會照新的名單再讀一次）
      if (signal.aborted || !current || pinnedKeyOf(id) !== key) return
      setThread(id, { ...current, pinned, pinnedKey: key })
      emit()
    } catch {
      // 下一次重新讀取清單時再試；讀不到時釘選區先用已讀取的訊息顯示
    } finally {
      pinnedLoading.delete(id)
      // 讀取期間名單變了的那幾次同步都被跳過：照最新的名單補讀一次（全部取消釘選時直接清空）。
      // 用「名單和這次請求的不同」判斷，不看有沒有讀成功：名單沒變而讀取失敗時不會連續重試
      const latest = pinnedKeyOf(id)
      if (!signal.aborted && running && openId === id && latest !== undefined && latest !== key) void syncPinned(id)
    }
  }

  /** 讀最新一頁；回傳 true 表示這次有讀到 */
  async function loadLatest(id: string): Promise<boolean | undefined> {
    if (busyThreads.has(id)) return
    busyThreads.add(id)
    const { signal } = controller
    const before = threads[id]
    // 已經有訊息在畫面上時在背景重讀，不切回「載入中」
    if (before?.state !== 'ready') {
      setThread(id, { ...before, messages: before?.messages ?? [], hasEarlier: before?.hasEarlier ?? false, state: 'loading' })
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
        pinned: current.pinned,
        pinnedKey: current.pinnedKey,
      })
      emit()
      void syncPinned(id)
      return true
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
      release(id)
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
      release(id)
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
      release(id)
    }
  }

  /** 往前讀到指定的訊息出現為止（搜尋結果、釘選訊息可能比已讀取的還早） */
  async function revealMessage(id: string, messageId: string): Promise<RevealResult> {
    const loaded = () => threads[id]?.messages.some((entry) => entry.id === messageId) ?? false
    if (loaded()) return 'found'
    const { signal } = controller
    // 這個聊天室正在讀取訊息（例如背景補抓新訊息）：等它結束再往前讀，不當成失敗
    while (busyThreads.has(id)) {
      await whenIdle(id)
      if (signal.aborted) return 'failed'
    }
    if (loaded()) return 'found'
    if (threads[id]?.state !== 'ready') return 'failed'
    // 聊天室是空的、也沒有讀到哪裡的紀錄（剛建立，對方傳了第一則）：沒有東西可以比新舊，先讀最新一頁
    if (!threads[id]?.synced && !threads[id]?.messages.length) {
      const read = await loadLatest(id)
      if (signal.aborted || !threads[id] || !read) return 'failed'
      if (loaded()) return 'found'
    }
    // 要找的訊息比已讀取的還新（搜尋找到別人剛傳、這裡還沒補抓到的訊息）：往後補抓，不往前讀
    const newest = threads[id]?.synced ?? threads[id]?.messages.at(-1)?.id
    if (newest && newer(messageId, newest)) {
      await catchUp(id)
      return !signal.aborted && loaded() ? 'found' : 'failed'
    }
    busyThreads.add(id)
    try {
      for (let round = 0; round < REVEAL_MAX_ROUNDS; round++) {
        const before = threads[id]
        const oldest = before?.messages[0]?.id
        // 已經沒有更早的訊息：這則訊息讀不到
        if (!before || !oldest || !before.hasEarlier) return 'tooEarly'
        const page = await fetchMessages(id, { before: oldest, limit: REVEAL_PAGE_SIZE }, signal)
        const thread = threads[id]
        if (signal.aborted || !thread) return 'failed'
        setThread(id, {
          ...thread,
          messages: mergeMessages(thread.messages, page.messages),
          hasEarlier: page.hasMore,
          earlierError: undefined,
        })
        emit()
        if (loaded()) return 'found'
      }
      return 'tooEarly'
    } catch {
      return 'failed'
    } finally {
      release(id)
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

  /** 排進待送清單後立刻回傳：訊息先顯示在畫面上，再依序送給後端 */
  async function sendMessage(id: string, text: string, attachment?: File) {
    const content = text.trim()
    if (!content && !attachment) return false
    localCount += 1
    outbox = pendingQueue.enqueue(outbox, id, {
      localId: `local-${localCount}`,
      key: crypto.randomUUID(),
      text: content,
      attachment,
      createdAt: new Date().toISOString(),
    })
    emit()
    void pump(id)
    return true
  }

  /** 這個聊天室目前已知的最新訊息 id */
  function latestKnownId(id: string): string | undefined {
    const loaded = threads[id]?.messages.at(-1)?.id
    const listed = summaries.find((entry) => entry.id === id)?.lastMessage?.id
    if (!loaded || !listed) return loaded ?? listed
    return newer(listed, loaded) ? listed : loaded
  }

  const pendingItem = (roomId: string, localId: string) => outbox[roomId]?.find((entry) => entry.localId === localId)

  /** 等一段時間；停止（登入者換人、登出）時不再繼續 */
  const pause = (ms: number, signal: AbortSignal) =>
    new Promise<void>((done) => {
      const finish = () => {
        window.clearTimeout(wait)
        signal.removeEventListener('abort', finish)
        done()
      }
      const wait = window.setTimeout(finish, ms)
      signal.addEventListener('abort', finish, { once: true })
    })

  /**
   * 送出這個聊天室排在最前面的那一則；同一個聊天室一次只送一則，有結果後接著送下一則。
   * 連不上或逾時時用同一個識別碼自動重送（後端不會重複建立），期間維持「傳送中」，後面的訊息排隊等待；
   * 重送幾次仍然沒有結果才標示無法確認。
   */
  async function pump(id: string) {
    const item = pendingQueue.nextToSend(outbox, id)
    if (!item) return
    const { signal } = controller
    const { localId } = item
    // 等回應的期間清單可能已經更新、這個聊天室已不在裡面，所以名稱要在送出前先記下來
    const sentRoomTitle = summaries.find((entry) => entry.id === id)?.title
    let result: Awaited<ReturnType<typeof postMessage>>
    for (;;) {
      outbox = pendingQueue.markSending(outbox, id, localId, Date.now(), latestKnownId(id))
      emit()
      result = await postMessage(id, item.text, item.attachment, item.key)
      if (signal.aborted) return
      if (result.ok || !result.unknown) break
      const delay = AUTO_RESEND_DELAYS_MS[(pendingItem(id, localId)?.attempts ?? Infinity) - 1]
      if (delay === undefined) break
      await pause(delay, signal)
      // 等待期間聊天室從清單消失（待送訊息已清除）就不用再送
      if (signal.aborted || !pendingItem(id, localId)) return
    }
    if (!result.ok) {
      if (result.roomGone) {
        // 聊天室會從清單消失、畫面回到列表：還沒送出的訊息一併清除，原因顯示在頁面上方並標出是哪個聊天室
        outbox = pendingQueue.clearRoom(outbox, id)
        emit({ writeError: sentRoomTitle ? `聊天室「${sentRoomTitle}」已不存在，或你已不是成員。` : result.error })
        void refresh()
        return
      }
      outbox = result.unknown ? pendingQueue.markUnknown(outbox, id, localId) : pendingQueue.markFailed(outbox, id, localId, result.error)
      emit()
      return void pump(id)
    }
    const { message } = result
    outbox = pendingQueue.remove(outbox, id, localId)
    const thread = threads[id]
    // 重送時後端回的是第一次建立的那一則，可能已經因為重新讀取而在畫面上：依 id 合併，不會出現兩次
    if (thread) setThread(id, { ...thread, messages: mergeMessages(thread.messages, [message]) })
    // 後端在傳訊息時會把傳送者的已讀位置往前推。
    // 等回應的期間可能已經讀到並回報了更新的訊息：已讀位置和列表預覽都只往前推，不退回這一則
    const reported = reportedReads.get(id)
    if (!reported || newer(message.id, reported)) reportedReads.set(id, message.id)
    const read = readUpTo.get(id)
    if (!read || newer(message.id, read)) readUpTo.set(id, message.id)
    const room = summaries.find((entry) => entry.id === id)
    if (room && (!room.lastMessage?.id || newer(message.id, room.lastMessage.id))) {
      const lastMessage = { id: message.id, text: message.text || message.file?.name || '', sentAt: message.sentAt }
      summaries = [{ ...room, lastMessage }, ...summaries.filter((entry) => entry !== room)]
      roomsVersion++
    }
    emit()
    refreshAfterWrite()
    // 訊息還沒讀到（例如開啟時讀取失敗）就先傳了一則：把歷史訊息補回來，不要停在只有這一則
    if (thread && thread.state !== 'ready') void loadLatest(id)
    void pump(id)
  }

  /**
   * 清單讀取成功代表連線恢復：無法確認的訊息距離上一次送出夠久了就再送一次（同一個識別碼，不會重複）。
   * 每個聊天室一次只送一則：從已經等夠久的裡面挑上一次送出最早的，其中一則一直沒有結果時其他的仍然輪得到；
   * 已有訊息在傳送中的聊天室先不動。
   */
  function resendUnknown() {
    const now = Date.now()
    for (const [id, items] of Object.entries(outbox)) {
      if (!items || items.some((item) => item.state === 'sending' || item.state === 'queued')) continue
      const item = items
        .filter((entry) => entry.state === 'unknown' && now - (entry.lastSentAt ?? 0) > UNKNOWN_RESEND_AFTER_MS)
        .reduce<PendingMessage | undefined>(
          (earliest, entry) => (!earliest || (entry.lastSentAt ?? 0) < (earliest.lastSentAt ?? 0) ? entry : earliest),
          undefined,
        )
      if (!item) continue
      outbox = pendingQueue.requeueInPlace(outbox, id, item.localId)
      void pump(id)
    }
  }

  /** 未送出或無法確認的訊息重新排隊（識別碼不變） */
  function retrySend(roomId: string, localId: string) {
    outbox = pendingQueue.requeue(outbox, roomId, localId)
    emit()
    void pump(roomId)
  }

  function discardPending(roomId: string, localId: string) {
    const item = outbox[roomId]?.find((entry) => entry.localId === localId)
    // 傳送中的不能刪：請求已經送出
    if (!item || item.state === 'sending') return
    outbox = pendingQueue.remove(outbox, roomId, localId)
    emit()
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
    roomsVersion++
    emit({ saving: false })
    refreshAfterWrite()
    return true
  }

  /** 群組、釘選這類寫入共用：一次只做一件，失敗時顯示提示，需要時重新讀取 */
  async function write<T>(action: () => Promise<WriteResult<T>>, onSaved: (value: T) => void = () => {}): Promise<boolean> {
    if (snapshot.saving) return false
    const { signal } = controller
    keepError = false
    emit({ saving: true, writeError: '' })
    const result = await action()
    if (signal.aborted) return false
    if (!result.ok) {
      emit({ saving: false, writeError: result.error })
      if (result.refresh) void refreshKeepingError(!!result.error)
      if (result.refreshDirectory) void loadDirectory()
      return false
    }
    onSaved(result.value)
    roomsVersion++
    emit({ saving: false })
    refreshAfterWrite()
    return true
  }

  function patchRoom(id: string, change: (room: Room) => Room) {
    summaries = summaries.map((room) => (room.id === id ? change(room) : room))
    roomsVersion++
  }

  /**
   * 後端每次回應都替頭貼重新簽一個網址；每次都換的話，瀏覽器每 5 秒就重新下載一次圖片。
   * 指向同一個檔案、而且目前的網址採用還不到 4 分鐘（網址 5 分鐘失效）時，沿用目前的網址
   */
  function keepAvatar(room: Room): Room {
    const next = room.avatarUrl
    if (!next) {
      avatars.delete(room.id)
      return room
    }
    const current = avatars.get(room.id)
    if (current && withoutQuery(current.url) === withoutQuery(next) && Date.now() - current.since < AVATAR_KEEP_MS) {
      return { ...room, avatarUrl: current.url }
    }
    avatars.set(room.id, { url: next, since: Date.now() })
    return room
  }

  /** 採用後端剛回傳的聊天室：已在清單裡就更新它（位置不變），否則放到最上方 */
  function applyRoom(fresh: Room) {
    const room = keepAvatar(fresh)
    summaries = summaries.some(({ id }) => id === room.id)
      ? summaries.map((entry) => (entry.id === room.id ? room : entry))
      : [room, ...summaries]
  }

  async function createGroup(name: string, memberIds: number[], avatar?: File) {
    if (snapshot.saving) return null
    const { signal } = controller
    emit({ saving: true, writeError: '' })
    const created = await postGroup(userId, name, memberIds)
    if (signal.aborted) return null
    if (!created.ok) {
      emit({ saving: false, writeError: created.error })
      if (created.refresh) void refresh()
      if (created.refreshDirectory) void loadDirectory()
      return null
    }
    applyRoom(created.value)
    roomsVersion++
    let writeError = ''
    if (avatar) {
      // 頭貼是第二個請求：沒存成功時群組仍然保留
      const saved = await putAvatar(userId, created.value.id, avatar)
      if (signal.aborted) return null
      if (saved.ok) {
        applyRoom(saved.value)
        roomsVersion++
      } else writeError = AVATAR_NOT_SAVED
    }
    emit({ saving: false, writeError })
    refreshAfterWrite()
    return created.value.id
  }

  const inviteMembers = (id: string, memberIds: number[]) => write(() => postMembers(userId, id, memberIds), applyRoom)
  const transferManager = (id: string, memberId: number) => write(() => putManager(userId, id, memberId), applyRoom)
  const setGroupAvatar = (id: string, file: File) => write(() => putAvatar(userId, id, file), applyRoom)

  function removeMember(id: string, memberId: number) {
    return write(
      () => deleteMember(id, memberId),
      () =>
        patchRoom(id, (room) => ({
          ...room,
          memberIds: room.memberIds.filter((entry) => entry !== memberId),
          members: room.members?.filter((entry) => entry.id !== memberId),
        })),
    )
  }

  function leaveGroup(id: string) {
    return write(
      () => postLeave(id),
      () => {
        summaries = summaries.filter((room) => room.id !== id)
        roomsVersion++
      },
    )
  }

  /** 開啟成員相關的視窗時重新讀取這一個聊天室，不必等下一次定時讀取 */
  async function refreshRoom(id: string) {
    const { signal } = controller
    const title = summaries.find((room) => room.id === id)?.title
    const version = roomsVersion
    const request = (roomRequests.get(id) ?? 0) + 1
    roomRequests.set(id, request)
    // 只採用這個聊天室最後發出的那一次查詢（連續開啟兩個視窗會各查一次，先回來的不一定比較新）；
    // 等待期間清單被重新讀取或寫入更新過（例如剛移除成員）的話，這個回應比較舊，也不採用
    const outdated = () => signal.aborted || request !== roomRequests.get(id) || version !== roomsVersion
    try {
      const room = await fetchRoom(userId, id, signal)
      if (outdated() || !summaries.some((entry) => entry.id === id)) return
      applyRoom(room)
      emit()
    } catch (error) {
      if (outdated() || !(error instanceof ApiError) || error.status !== 404) return
      // 聊天室已不存在或已不是成員：重新讀取清單讓它消失（開著的視窗跟著關閉），並在頁面上方提示
      emit({ writeError: roomGoneMessage(title) })
      staleRequest = requestCount
      void refreshKeepingError(true)
    }
  }

  function setPinned(id: string, messageId: string, pinned: boolean) {
    return write(
      () => putPin(id, messageId, pinned),
      () =>
        patchRoom(id, (room) => {
          const pins = (room.pinnedIds ?? []).filter((pin) => pin !== messageId)
          return { ...room, pinnedIds: pinned ? [messageId, ...pins] : pins }
        }),
    )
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
    if (document.visibilityState === 'visible') {
      void refresh()
      startRealtime()
    } else {
      // 背景分頁不讀取，也不占後端一條連線
      window.clearTimeout(timer)
      endRealtime()
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    getSnapshot: () => snapshot,
    /** 開始讀取並連上即時通知；回傳停止的函式（取消進行中的請求與連線） */
    start() {
      running = true
      document.addEventListener('visibilitychange', onVisibilityChange)
      void refresh()
      startRealtime()
      return () => {
        running = false
        endRealtime()
        // 取消進行中的請求（它們的結果不再採用）。換一個新的 controller：
        // 開發模式的 StrictMode 會先停止再重新開始，頁面的 watch() 可能在重新開始之前就先發出請求
        controller.abort()
        controller = new AbortController()
        // 被取消的請求不會再回來更新狀態，把「進行中」的記號清掉，重新開始後才能再讀
        busyThreads.clear()
        resyncThreads.clear()
        idleWaiters.forEach((waiters) => waiters.forEach((done) => done()))
        idleWaiters.clear()
        pinnedLoading.clear()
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
      if (keepError) {
        keepError = false
        return
      }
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
    retrySend,
    discardPending,
    addFriend,
    setRoomSettings,
    setPinned,
    revealMessage,
    createGroup,
    inviteMembers,
    removeMember,
    transferManager,
    setGroupAvatar,
    leaveGroup,
    refreshRoom,
    markRead,
  }
}
