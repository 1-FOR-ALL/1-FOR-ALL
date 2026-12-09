import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { MessageBoardContext, type MessageBoardContextValue } from './messageBoardContext'
import { readStorage, writeStorage } from './safeStorage'
import { createSeed } from './seed'
import * as store from './store'
import { parseReadMarks } from './selectors'
import type { Post, ReadMarks } from './types'

const POSTS_KEY = 'eip.messageBoard'
const READ_KEY = 'eip.messageBoard.read'

/** 解析存檔的留言；沒有資料或無法解析時回傳 null */
function parsePosts(raw: string | null): Post[] | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    // 舊版存檔補上 status 等欄位的預設值
    return Array.isArray(parsed) ? store.normalizePosts(parsed as Post[]) : null
  } catch {
    return null
  }
}

/** 解析存檔的已讀紀錄；沒有資料或無法解析時回傳 null */
function parseStoredReadMarks(raw: string | null): ReadMarks | null {
  if (!raw) return null
  try {
    return parseReadMarks(JSON.parse(raw), new Date())
  } catch {
    return null
  }
}

/** 讀取 localStorage 的留言；沒有資料、無法解析或封鎖儲存時改用種子資料。raw 是讀到的存檔原文 */
function loadPosts() {
  const raw = readStorage('localStorage', POSTS_KEY)
  return { raw, value: parsePosts(raw) ?? createSeed(new Date()) }
}

/** 讀取已讀紀錄；沒有資料、無法解析或封鎖儲存時視為空。raw 是讀到的存檔原文 */
function loadReadMarks() {
  const raw = readStorage('localStorage', READ_KEY)
  return { raw, value: parseStoredReadMarks(raw) ?? {} }
}

/**
 * 決定這次變更要套用在哪一份資料上：
 * 存檔和上次同步時不同（其他分頁改過）就採用存檔；沒變、讀不到或無法解析時沿用記憶體的資料，
 * 上一次寫入失敗（例如容量已滿）的變更才不會被舊存檔蓋回。
 */
function pickBase<T>(raw: string | null, synced: string | null, memory: T, parse: (raw: string | null) => T | null): T {
  return raw !== synced ? (parse(raw) ?? memory) : memory
}

/**
 * 留言板 mock 資料層：留言與各使用者的已讀紀錄存在 localStorage，之後串 API 時改這裡。
 * 同一瀏覽器可能開多個分頁：每次修改都先讀出 localStorage 的最新資料、只套用這一筆變更再寫回，
 * 不會把本分頁的舊清單整份蓋掉其他分頁的修改；並監聽 storage 事件，其他分頁改了資料時同步畫面。
 * 封鎖儲存或寫入失敗（例如容量已滿）時，改用本分頁記憶體中的資料，不會被舊存檔蓋回。
 */
export function MessageBoardProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const [initialPosts] = useState(loadPosts)
  const [initialReadMarks] = useState(loadReadMarks)
  const [posts, setPosts] = useState(initialPosts.value)
  const [readMarks, setReadMarks] = useState(initialReadMarks.value)
  const postsRef = useRef(posts)
  const readMarksRef = useRef(readMarks)
  /** 記憶體資料所根據的存檔原文；存檔和它不同，代表其他分頁改過 */
  const postsSynced = useRef(initialPosts.raw)
  const readMarksSynced = useRef(initialReadMarks.raw)

  /** 以最新資料套用一筆變更、寫回並更新畫面；寫入失敗時維持原本的對照，下次仍沿用記憶體的資料 */
  const updatePosts = useCallback((change: (list: Post[]) => Post[]) => {
    const raw = readStorage('localStorage', POSTS_KEY)
    const next = change(pickBase(raw, postsSynced.current, postsRef.current, parsePosts))
    postsRef.current = next
    const serialized = JSON.stringify(next)
    postsSynced.current = writeStorage('localStorage', POSTS_KEY, serialized) ? serialized : raw
    setPosts(next)
  }, [])

  const updateReadMarks = useCallback((change: (marks: ReadMarks) => ReadMarks) => {
    const raw = readStorage('localStorage', READ_KEY)
    const next = change(pickBase(raw, readMarksSynced.current, readMarksRef.current, parseStoredReadMarks))
    readMarksRef.current = next
    const serialized = JSON.stringify(next)
    readMarksSynced.current = writeStorage('localStorage', READ_KEY, serialized) ? serialized : raw
    setReadMarks(next)
  }, [])

  // 儲存裡還沒有留言（第一次開啟或資料損毀）時，先存一份目前的種子資料；已有資料就不覆蓋
  useEffect(() => {
    if (parsePosts(readStorage('localStorage', POSTS_KEY))) return
    const serialized = JSON.stringify(postsRef.current)
    if (writeStorage('localStorage', POSTS_KEY, serialized)) postsSynced.current = serialized
  }, [])

  // 其他分頁寫入時同步（storage 事件只會在「其他」分頁觸發）
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === POSTS_KEY) {
        const next = parsePosts(event.newValue)
        if (next) {
          postsSynced.current = event.newValue
          postsRef.current = next
          setPosts(next)
        }
      } else if (event.key === READ_KEY) {
        const next = parseStoredReadMarks(event.newValue)
        if (next) {
          readMarksSynced.current = event.newValue
          readMarksRef.current = next
          setReadMarks(next)
        }
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const userId = currentUser.id
  const isAdmin = currentUser.role === 'admin'

  const createPost = useCallback<MessageBoardContextValue['createPost']>(
    (values, scope) => {
      let created: Post | undefined
      updatePosts((list) => {
        const result = store.createPost(list, values, { scope, authorId: userId, now: new Date() })
        created = result.created
        return result.posts
      })
      return created!
    },
    [updatePosts, userId],
  )

  const incrementView = useCallback((postId: string) => updatePosts((list) => store.incrementView(list, postId)), [updatePosts])

  const markRead = useCallback(
    (postId: string) => {
      // 每次打開都更新已讀時間，之後的新提及才會再算成未讀
      updateReadMarks((marks) => ({ ...marks, [userId]: { ...marks[userId], [postId]: new Date().toISOString() } }))
    },
    [updateReadMarks, userId],
  )

  const value = useMemo<MessageBoardContextValue>(
    () => ({
      posts,
      readMarks,
      createPost,
      updatePost: (postId, values) => updatePosts((list) => store.updatePost(list, postId, values, new Date())),
      deletePost: (postId) => updatePosts((list) => store.setStatus(list, postId, 'deleted')),
      addReply: (postId, body) => updatePosts((list) => store.addReply(list, postId, body, { authorId: userId, now: new Date() })),
      updateReply: (postId, replyId, body) => updatePosts((list) => store.updateReply(list, postId, replyId, body)),
      deleteReply: (postId, replyId) => updatePosts((list) => store.setReplyDeleted(list, postId, replyId, true, 'author')),
      markRead,
      incrementView,
      setPinned: (postId, pinned) => updatePosts((list) => store.setPinned(list, postId, pinned)),
      setStatus: (postId, status) => updatePosts((list) => store.setStatus(list, postId, status)),
      restorePost: (postId) => updatePosts((list) => store.restorePost(list, postId)),
      setReplyDeleted: (postId, replyId, deleted) =>
        updatePosts((list) => store.setReplyDeleted(list, postId, replyId, deleted, isAdmin ? 'admin' : 'author')),
    }),
    [posts, readMarks, createPost, markRead, incrementView, updatePosts, userId, isAdmin],
  )

  return <MessageBoardContext.Provider value={value}>{children}</MessageBoardContext.Provider>
}
