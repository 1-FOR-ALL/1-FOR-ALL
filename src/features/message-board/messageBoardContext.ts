import { createContext, useContext } from 'react'
import type { BoardScope, Post, PostFormValues, ReadMarks } from './types'

export interface MessageBoardContextValue {
  posts: Post[]
  readMarks: ReadMarks
  /** 以目前使用者發布留言，回傳新留言 */
  createPost: (values: PostFormValues, scope: BoardScope) => Post
  updatePost: (postId: string, values: PostFormValues) => void
  deletePost: (postId: string) => void
  addReply: (postId: string, body: string) => void
  updateReply: (postId: string, replyId: string, body: string) => void
  deleteReply: (postId: string, replyId: string) => void
  /** 標為目前使用者已讀（重複呼叫沒有副作用） */
  markRead: (postId: string) => void
  /** 點擊數 +1（新開留言頁籤時呼叫） */
  incrementView: (postId: string) => void
}

export const MessageBoardContext = createContext<MessageBoardContextValue | null>(null)

export function useMessageBoard(): MessageBoardContextValue {
  const value = useContext(MessageBoardContext)
  if (!value) {
    throw new Error('useMessageBoard 必須在 <MessageBoardProvider> 裡使用')
  }
  return value
}
