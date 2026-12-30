import { createContext, useContext } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import {
  unreadCount,
  type DirectoryContact,
  type MessagesFeatures,
  type MessagesLoadState,
  type Room,
  type RoomSettings,
} from './messagesData'

export interface MessageDraft {
  text: string
  attachment?: File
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
  /** 哪些功能有入口：後端模式還沒串接的先關閉 */
  features: MessagesFeatures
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
  /** 傳訊息；text 由資料層去掉頭尾空白。失敗時回傳 false 並設定 writeError */
  sendMessage: (id: string, text: string, attachment?: File) => Promise<boolean>
  /** 加入好友；成功時回傳聊天室 id（已經是好友時回傳原本的） */
  addFriend: (contactId: number) => Promise<string | null>
  /** 建立群組專用，後端模式不支援（回傳 false）；串接群組功能時改成專用的函式 */
  addRoom: (room: Room) => Promise<boolean>
  /** 釘選與群組管理專用，後端模式不支援（回傳 false）；串接這些功能時改成專用的函式 */
  updateRoom: (id: string, update: (room: Room) => Room | null) => Promise<boolean>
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
