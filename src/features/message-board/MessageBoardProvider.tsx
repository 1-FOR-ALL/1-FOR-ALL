import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { MessageBoardContext, type MessageBoardContextValue } from './messageBoardContext'
import { createSeed } from './seed'
import * as store from './store'
import type { Post, ReadMarks } from './types'

const POSTS_KEY = 'eip.messageBoard'
const READ_KEY = 'eip.messageBoard.read'

/** 讀取 localStorage 的留言；沒有資料或無法解析時改用種子資料 */
function loadPosts(): Post[] {
  try {
    const raw = localStorage.getItem(POSTS_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) return store.normalizePosts(parsed as Post[])
    }
  } catch {
    // 資料損壞：改用種子資料
  }
  return createSeed(new Date())
}

/** 讀取已讀紀錄；沒有資料或無法解析時視為空 */
function loadReadMarks(): ReadMarks {
  try {
    const raw = localStorage.getItem(READ_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as ReadMarks
    }
  } catch {
    // 資料損壞：視為沒有已讀紀錄
  }
  return {}
}

/** 留言板 mock 資料層：留言與各使用者的已讀紀錄存在 localStorage，之後串 API 時改這裡 */
export function MessageBoardProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const [posts, setPosts] = useState(loadPosts)
  const [readMarks, setReadMarks] = useState(loadReadMarks)

  useEffect(() => {
    localStorage.setItem(POSTS_KEY, JSON.stringify(posts))
  }, [posts])

  useEffect(() => {
    localStorage.setItem(READ_KEY, JSON.stringify(readMarks))
  }, [readMarks])

  const userId = currentUser.id
  const isAdmin = currentUser.role === 'admin'

  const createPost = useCallback<MessageBoardContextValue['createPost']>(
    (values, scope) => {
      const result = store.createPost(posts, values, { scope, authorId: userId, now: new Date() })
      setPosts(result.posts)
      return result.created
    },
    [posts, userId],
  )

  const incrementView = useCallback((postId: string) => setPosts((list) => store.incrementView(list, postId)), [])

  const markRead = useCallback(
    (postId: string) => {
      setReadMarks((marks) => {
        const read = marks[userId] ?? []
        return read.includes(postId) ? marks : { ...marks, [userId]: [...read, postId] }
      })
    },
    [userId],
  )

  const value = useMemo<MessageBoardContextValue>(
    () => ({
      posts,
      readMarks,
      createPost,
      updatePost: (postId, values) => setPosts((list) => store.updatePost(list, postId, values, new Date())),
      deletePost: (postId) => setPosts((list) => store.setStatus(list, postId, 'deleted')),
      addReply: (postId, body) => setPosts((list) => store.addReply(list, postId, body, { authorId: userId, now: new Date() })),
      updateReply: (postId, replyId, body) => setPosts((list) => store.updateReply(list, postId, replyId, body)),
      deleteReply: (postId, replyId) => setPosts((list) => store.setReplyDeleted(list, postId, replyId, true, 'author')),
      markRead,
      incrementView,
      setPinned: (postId, pinned) => setPosts((list) => store.setPinned(list, postId, pinned)),
      setStatus: (postId, status) => setPosts((list) => store.setStatus(list, postId, status)),
      restorePost: (postId) => setPosts((list) => store.restorePost(list, postId)),
      setReplyDeleted: (postId, replyId, deleted) =>
        setPosts((list) => store.setReplyDeleted(list, postId, replyId, deleted, isAdmin ? 'admin' : 'author')),
    }),
    [posts, readMarks, createPost, markRead, incrementView, userId, isAdmin],
  )

  return <MessageBoardContext.Provider value={value}>{children}</MessageBoardContext.Provider>
}
