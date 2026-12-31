import { createContext, useContext } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { unreadCount, type DirectoryContact, type Message, type MessagesLoadState, type Room, type RoomSettings } from './messagesData'

export interface MessageDraft {
  text: string
  attachment?: File
}

export type RevealResult = 'found' | 'tooEarly' | 'failed'

/** 一頁搜尋結果 */
export interface SearchPage {
  messages: Message[]
  hasMore: boolean
}

export interface MessagesContextValue {
  rooms: Room[]
  loadState: MessagesLoadState
  loadError: string
  syncFailed: boolean
  reload: () => void
  saving: boolean
  writeError: string
  clearWriteError: () => void
  drafts: Partial<Record<string, MessageDraft>>
  updateDraft: (id: string, update: (draft: MessageDraft) => MessageDraft) => void
  /** 通訊錄（含自己）；後端模式來自 GET /api/directory，不含停用的帳號 */
  directory: DirectoryContact[]
  directoryState: MessagesLoadState
  /** 重新讀取通訊錄（示範模式不做事） */
  refreshDirectory: () => void
  /** 登入者換人時要導向的聊天室；後端模式在讀到清單前不知道，為 undefined */
  homeRoomId: string | undefined
  /** 頁面掛載期間呼叫，表示使用者停在通訊管理（後端模式改為較短的重新讀取間隔）；回傳取消的函式 */
  watch: () => () => void
  /** 告訴資料層目前開著哪個聊天室（後端模式據此讀取訊息並定時補抓） */
  openRoom: (id: string | undefined) => void
  /** 往前讀更早的訊息（後端模式） */
  loadEarlier: (id: string) => Promise<void>
  /** 訊息讀取失敗後重試（後端模式） */
  reloadMessages: (id: string) => void
  /**
   * 傳訊息；text 由資料層去掉頭尾空白。
   * 示範模式：存好才回傳，失敗時回傳 false 並設定 writeError。
   * 後端模式：排進待送清單後立刻回傳 true，結果顯示在 Room.pending；內容空白時回傳 false。
   */
  sendMessage: (id: string, text: string, attachment?: File) => Promise<boolean>
  /** 未送出或無法確認的訊息重新傳送（後端模式；示範模式不做事） */
  retrySend: (roomId: string, localId: string) => void
  /** 刪除一則還沒送出的訊息（後端模式；示範模式不做事） */
  discardPending: (roomId: string, localId: string) => void
  /** 取得後端附件的短效網址（後端模式）；失敗時回傳 null。示範模式的附件是瀏覽器裡的 File，一律回傳 null */
  openAttachment: (roomId: string, messageId: string, inline: boolean) => Promise<{ url: string; inline: boolean } | null>
  /** 加入好友；成功時回傳聊天室 id（已經是好友時回傳原本的） */
  addFriend: (contactId: number) => Promise<string | null>
  /**
   * 向後端搜尋整個聊天室（後端模式）；失敗時回傳 null。
   * 示範模式為 null：訊息都在瀏覽器裡，搜尋視窗直接在已有的訊息裡比對。
   */
  searchMessages: ((id: string, query: string, before?: string) => Promise<SearchPage | null>) | null
  /**
   * 讓一則訊息出現在畫面上（搜尋結果、釘選訊息可能比已讀取的還早）：
   * found 已在畫面上；tooEarly 往前讀到上限仍沒讀到；failed 讀取失敗。示範模式一律 found
   */
  revealMessage: (roomId: string, messageId: string) => Promise<RevealResult>
  /** 釘選或取消釘選一則訊息，對聊天室所有人生效 */
  setPinned: (id: string, messageId: string, pinned: boolean) => Promise<boolean>
  /** 建立群組（自己是管理者）；成功時回傳聊天室 id。有頭貼而頭貼沒存成功時群組仍然建立，writeError 會說明 */
  createGroup: (name: string, memberIds: number[], avatar?: File) => Promise<string | null>
  /** 邀請成員（管理者） */
  inviteMembers: (id: string, memberIds: number[]) => Promise<boolean>
  /** 移除成員（管理者） */
  removeMember: (id: string, memberId: number) => Promise<boolean>
  /** 把管理權限交接給另一位成員 */
  transferManager: (id: string, memberId: number) => Promise<boolean>
  /** 更換群組頭貼（管理者） */
  setGroupAvatar: (id: string, file: File) => Promise<boolean>
  /** 重新讀取單一聊天室的成員、管理者與頭貼（後端模式；開啟成員相關的視窗時用），不必等下一次定時讀取 */
  refreshRoom: (id: string) => void
  leaveGroup: (id: string) => Promise<boolean>
  setRoomSettings: (id: string, settings: RoomSettings) => Promise<boolean>
  /** 已讀到這個聊天室目前最新的一則 */
  markRead: (id: string) => void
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
