import { createContext, useContext } from 'react'
import type { BoardScope, Post, PostFormValues, PostStatus, ReadMarks } from './types'

export interface MessageBoardContextValue {
  posts: Post[]
  readMarks: ReadMarks
  /** 以目前使用者發布留言，回傳新留言 */
  createPost: (values: PostFormValues, scope: BoardScope) => Post
  updatePost: (postId: string, values: PostFormValues) => void
  /** 作者刪除自己的留言：移到已刪除區（管理員可還原） */
  deletePost: (postId: string) => void
  addReply: (postId: string, body: string) => void
  updateReply: (postId: string, replyId: string, body: string) => void
  /** 作者刪除自己的回覆：標記為作者刪除（管理員可還原） */
  deleteReply: (postId: string, replyId: string) => void
  /** 標為目前使用者已讀（重複呼叫沒有副作用） */
  markRead: (postId: string) => void
  /** 點擊數 +1（新開留言頁籤時呼叫） */
  incrementView: (postId: string) => void
  /** 管理員：置頂或取消置頂 */
  setPinned: (postId: string, pinned: boolean) => void
  /** 封存、取消封存、刪除（不允許的轉換不變更） */
  setStatus: (postId: string, status: PostStatus) => void
  /** 管理員：還原已刪除的留言，回到刪除前的狀態 */
  restorePost: (postId: string) => void
  /** 刪除或還原回覆；刪除者依目前使用者：管理員記為 admin，其他人記為 author */
  setReplyDeleted: (postId: string, replyId: string, deleted: boolean) => void
}

export const MessageBoardContext = createContext<MessageBoardContextValue | null>(null)

export function useMessageBoard(): MessageBoardContextValue {
  const value = useContext(MessageBoardContext)
  if (!value) {
    throw new Error('useMessageBoard 必須在 <MessageBoardProvider> 裡使用')
  }
  return value
}
