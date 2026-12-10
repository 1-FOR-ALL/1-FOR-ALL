import { createContext, useContext } from 'react'
import type { BoardScope, Post, PostFormValues, PostStatus, ReadMarks } from './types'

/**
 * 會回傳 boolean 的操作：寫入前用目前使用者與最新資料重查權限，true 表示真的變更了；
 * 沒有權限、留言不存在或狀態不允許時資料不變，回傳 false。
 */
export interface MessageBoardContextValue {
  posts: Post[]
  readMarks: ReadMarks
  /** 以目前使用者發布留言，回傳新留言；寫入前確認目前使用者看得到這個留言板，看不到時不建立、回傳 null */
  createPost: (values: PostFormValues, scope: BoardScope) => Post | null
  updatePost: (postId: string, values: PostFormValues) => boolean
  /** 作者刪除自己的留言：移到已刪除區（管理員可還原） */
  deletePost: (postId: string) => boolean
  addReply: (postId: string, body: string) => boolean
  updateReply: (postId: string, replyId: string, body: string) => boolean
  /** 作者刪除自己的回覆：標記為作者刪除（管理員可還原） */
  deleteReply: (postId: string, replyId: string) => boolean
  /** 標為目前使用者已讀（重複呼叫沒有副作用） */
  markRead: (postId: string) => void
  /** 點擊數 +1（新開留言頁籤時呼叫） */
  incrementView: (postId: string) => void
  /** 管理員：置頂或取消置頂 */
  setPinned: (postId: string, pinned: boolean) => boolean
  /** 封存、取消封存、刪除（不允許的轉換不變更）；管理員都能做，主管只能封存自己部門的一般留言 */
  setStatus: (postId: string, status: PostStatus) => boolean
  /** 管理員：還原已刪除的留言，回到刪除前的狀態 */
  restorePost: (postId: string) => boolean
  /** 管理員：刪除（記為管理員刪除）或還原回覆 */
  setReplyDeleted: (postId: string, replyId: string, deleted: boolean) => boolean
}

export const MessageBoardContext = createContext<MessageBoardContextValue | null>(null)

export function useMessageBoard(): MessageBoardContextValue {
  const value = useContext(MessageBoardContext)
  if (!value) {
    throw new Error('useMessageBoard 必須在 <MessageBoardProvider> 裡使用')
  }
  return value
}
