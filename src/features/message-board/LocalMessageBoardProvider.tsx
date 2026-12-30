import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { FeatureNotification } from '../../app/featureModules'
import { useCurrentUser } from '../../auth/currentUserContext'
import { mockUsers } from '../../mocks/users'
import { departmentLabels, type User } from '../../types'
import { NOT_SAVED, scopeLabel, userName } from './format'
import { filterCandidates, mentionCandidates, unreachableMentions } from './mentions'
import { MessageBoardContext, type ListState, type MessageBoardContextValue, type PostState, type WriteResult } from './messageBoardContext'
import { readStorage, writeStorage } from './safeStorage'
import { createSeed } from './seed'
import * as store from './store'
import {
  canArchiveAsManager,
  canDeleteOwn,
  canEdit,
  canSeePost,
  mentionEvents,
  parseReadMarks,
  toDetail,
  toSummary,
  unreadByScope,
  unreadStats,
  visibleScopes,
} from './selectors'
import type { BoardScope, Post, PostFormValues, PostStatus, ReadMarks } from './types'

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

/** 通知內文預覽最多幾個字 */
const PREVIEW_LENGTH = 60

function preview(text: string): string {
  const chars = [...text.replace(/\s+/g, ' ').trim()]
  return chars.length > PREVIEW_LENGTH ? `${chars.slice(0, PREVIEW_LENGTH).join('')}…` : chars.join('')
}

/** 示範模式的寫入立即完成：沒有變更（寫入前重查權限沒通過、留言不存在或狀態不允許）時回報沒有儲存 */
const DENIED: WriteResult<never> = { ok: false, uncertain: false, message: NOT_SAVED }
const done = (changed: boolean): Promise<WriteResult> => Promise.resolve(changed ? { ok: true, value: undefined } : DENIED)

/** 示範模式不需要登記使用中的頁面，資料一直都在 */
const noWatch = () => () => {}
const noReload = () => {}
const MISSING: PostState = { status: 'missing' }

/**
 * 示範資料層內部的同步寫入：寫入前用目前使用者與最新資料重查權限，true 表示真的變更了。
 * 對外的介面（MessageBoardContextValue）把它們包成立即完成的 Promise。
 */
interface LocalActions {
  createPost: (values: PostFormValues, scope: BoardScope) => Post | null
  updatePost: (postId: string, values: PostFormValues) => boolean
  deletePost: (postId: string) => boolean
  addReply: (postId: string, body: string) => boolean
  updateReply: (postId: string, replyId: string, body: string) => boolean
  deleteReply: (postId: string, replyId: string) => boolean
  setPinned: (postId: string, pinned: boolean) => boolean
  setStatus: (postId: string, status: PostStatus) => boolean
  restorePost: (postId: string) => boolean
  setReplyDeleted: (postId: string, replyId: string, deleted: boolean) => boolean
}

/**
 * 由整份留言算出資料層介面要的資料：列表摘要、管理列表、單則留言、未讀統計與鈴鐺通知。
 * 鈴鐺通知：別人在使用者看得到的留言內文或回覆中「@姓名」提及他時，各一則；
 * id＝留言 id＋回覆 id（內文用 body），同一次提及的 id 固定，刪掉留言、回覆或提及文字後通知跟著消失。
 */
function deriveBoardData(posts: Post[], user: User, readMarks: ReadMarks) {
  const summaries = posts.map((post) => toSummary(post, user, readMarks))
  const ofStatus = (status: PostStatus): ListState => ({ status: 'ready', posts: summaries.filter((post) => post.status === status) })
  const details = (includeDeleted: boolean) =>
    new Map<string, PostState>(posts.map((post) => [post.id, { status: 'ready', post: toDetail(post, user, readMarks, includeDeleted) }]))
  const visibleDetails = details(false)
  const allDetails = details(true)
  const stats = unreadStats(posts, user, readMarks)
  const list: ListState = { status: 'ready', posts: summaries.filter((post) => canSeePost(user, post)) }
  const notifications: FeatureNotification[] = posts
    .filter((post) => canSeePost(user, post))
    .flatMap((post) =>
      mentionEvents(post, user).map((event) => {
        const reply = event.replyId ? post.replies.find((item) => item.id === event.replyId) : undefined
        return {
          id: `${post.id}:${event.replyId ?? 'body'}`,
          title: `${userName(event.by)} 在${reply ? '回覆' : '留言'}中提及了你`,
          detail: `${scopeLabel(post.scope)}｜${post.title}`,
          message: preview(reply ? reply.body : post.body),
          time: event.at,
        }
      }),
    )
  return {
    list,
    manageLists: { normal: ofStatus('normal'), archived: ofStatus('archived'), deleted: ofStatus('deleted') },
    postStates: (postId: string, includeDeleted = false): PostState =>
      (includeDeleted ? allDetails : visibleDetails).get(postId) ?? MISSING,
    summaryById: new Map(summaries.map((post) => [post.id, post])),
    unread: { total: stats.unread, mentioned: stats.mentioned, ...unreadByScope(posts, user, readMarks) },
    notifications,
  }
}

/**
 * 留言板的示範資料層：留言與各使用者的已讀紀錄存在 localStorage（沒有設定後端網址時使用）。
 * 同一瀏覽器可能開多個分頁：每次修改都先讀出 localStorage 的最新資料、只套用這一筆變更再寫回，
 * 不會把本分頁的舊清單整份蓋掉其他分頁的修改；並監聽 storage 事件，其他分頁改了資料時同步畫面。
 * 封鎖儲存或寫入失敗（例如容量已滿）時，改用本分頁記憶體中的資料，不會被舊存檔蓋回。
 */
export function LocalMessageBoardProvider({ children }: { children: ReactNode }) {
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

  /**
   * 需要權限的寫入：用最新資料（含其他分頁的修改）裡的這則留言與目前使用者重查 allowed，通過才套用。
   * 畫面只是把按鈕藏起來，切換身分前開著的確認視窗或編輯框仍會呼叫到這裡，所以權限要在寫入前再查一次。
   * 回傳有沒有真的變更；沒有權限、留言不存在或狀態不允許時資料不變，回傳 false。
   */
  const guardedUpdate = useCallback(
    (postId: string, allowed: (post: Post) => boolean, change: (list: Post[]) => Post[]): boolean => {
      let changed = false
      updatePosts((list) => {
        const post = list.find((item) => item.id === postId)
        if (!post || !allowed(post)) return list
        const next = change(list)
        changed = next !== list
        return next
      })
      return changed
    },
    [updatePosts],
  )

  const createPost = useCallback(
    (values: PostFormValues, scope: BoardScope): Post | null => {
      // 只能發到自己看得到的留言板：表單開著時切換了身分，原本選的部門可能已經不在範圍內
      if (!visibleScopes(currentUser).includes(scope)) return null
      let created: Post | null = null
      updatePosts((list) => {
        const result = store.createPost(list, values, { scope, authorId: userId, now: new Date() })
        created = result.created
        return result.posts
      })
      return created
    },
    [updatePosts, currentUser, userId],
  )

  const incrementView = useCallback((postId: string) => updatePosts((list) => store.incrementView(list, postId)), [updatePosts])

  const markRead = useCallback(
    (postId: string) => {
      // 每次打開都更新已讀時間，之後的新提及才會再算成未讀
      updateReadMarks((marks) => ({ ...marks, [userId]: { ...marks[userId], [postId]: new Date().toISOString() } }))
    },
    [updateReadMarks, userId],
  )

  const actions = useMemo<LocalActions>(() => {
    /** 這則回覆是目前使用者寫的，而且還沒被刪除 */
    const ownsReply = (post: Post, replyId: string) =>
      post.replies.some((reply) => reply.id === replyId && !reply.deleted && canEdit(currentUser, reply))
    return {
      createPost,
      // 作者才能編輯、刪除自己的留言與回覆，而且留言要還在自己看得到的一般留言板
      updatePost: (postId, values) =>
        guardedUpdate(
          postId,
          (post) => canSeePost(currentUser, post) && canEdit(currentUser, post),
          (list) => store.updatePost(list, postId, values, new Date()),
        ),
      deletePost: (postId) =>
        guardedUpdate(
          postId,
          (post) => canSeePost(currentUser, post) && canDeleteOwn(currentUser, post),
          (list) => store.setStatus(list, postId, 'deleted'),
        ),
      addReply: (postId, body) =>
        guardedUpdate(
          postId,
          (post) => canSeePost(currentUser, post),
          (list) => store.addReply(list, postId, body, { authorId: userId, now: new Date() }),
        ),
      updateReply: (postId, replyId, body) =>
        guardedUpdate(
          postId,
          (post) => canSeePost(currentUser, post) && ownsReply(post, replyId),
          (list) => store.updateReply(list, postId, replyId, body),
        ),
      deleteReply: (postId, replyId) =>
        guardedUpdate(
          postId,
          (post) => canSeePost(currentUser, post) && ownsReply(post, replyId),
          (list) => store.setReplyDeleted(list, postId, replyId, true, 'author'),
        ),
      // 置頂、還原、刪除或還原別人的回覆只有管理員能做
      setPinned: (postId, pinned) =>
        guardedUpdate(
          postId,
          () => isAdmin,
          (list) => store.setPinned(list, postId, pinned),
        ),
      // 管理員可以做所有允許的狀態轉換；主管只能把自己部門、一般狀態的留言封存
      setStatus: (postId, status) =>
        guardedUpdate(
          postId,
          (post) => isAdmin || (status === 'archived' && post.status === 'normal' && canArchiveAsManager(currentUser, post)),
          (list) => store.setStatus(list, postId, status),
        ),
      restorePost: (postId) =>
        guardedUpdate(
          postId,
          () => isAdmin,
          (list) => store.restorePost(list, postId),
        ),
      setReplyDeleted: (postId, replyId, deleted) =>
        guardedUpdate(
          postId,
          () => isAdmin,
          (list) => store.setReplyDeleted(list, postId, replyId, deleted, 'admin'),
        ),
    }
  }, [createPost, guardedUpdate, currentUser, userId, isAdmin])

  // ---- 對外的資料層介面：由整份留言算出列表摘要、單則留言與未讀統計；寫入立即完成 ----

  /** 由整份留言算出新介面要的資料；留言、已讀紀錄或使用者沒變時沿用同一份，頁面的 effect 才不會每次渲染都重跑 */
  const derived = useMemo(() => deriveBoardData(posts, currentUser, readMarks), [posts, currentUser, readMarks])
  const { list, manageLists, postStates, summaryById, unread, notifications } = derived

  const value = useMemo<MessageBoardContextValue>(
    () => ({
      identity: 'local',
      // 示範模式的資料都在本機：列表只依留言板分，搜尋字由頁面篩選
      boardList: (scopes) => ({ status: 'ready', posts: list.posts.filter((post) => scopes.includes(post.scope)) }),
      watchBoard: noWatch,
      reloadBoard: noReload,
      manageList: (status) => manageLists[status],
      watchManage: noWatch,
      reloadManage: noReload,
      postState: postStates,
      watchPost: noWatch,
      reloadPost: noReload,
      peekPost: (postId) => summaryById.get(postId) ?? null,
      unread,
      notifications,
      createPost: (values, scope) => {
        const created = actions.createPost(values, scope)
        if (!created) return Promise.resolve(DENIED)
        return Promise.resolve({ ok: true, value: toSummary(created, currentUser, readMarksRef.current) })
      },
      updatePost: (postId, values) => done(actions.updatePost(postId, values)),
      deletePost: (postId) => done(actions.deletePost(postId)),
      addReply: (postId, body) => done(actions.addReply(postId, body)),
      updateReply: (postId, replyId, body) => done(actions.updateReply(postId, replyId, body)),
      deleteReply: (postId, replyId) => done(actions.deleteReply(postId, replyId)),
      setPinned: (postId, pinned) => done(actions.setPinned(postId, pinned)),
      setStatus: (postId, status) => done(actions.setStatus(postId, status)),
      restorePost: (postId) => {
        if (!actions.restorePost(postId)) return Promise.resolve(DENIED)
        const restored = postsRef.current.find((post) => post.id === postId)
        return Promise.resolve({ ok: true, value: restored?.status === 'archived' ? 'archived' : 'normal' })
      },
      setReplyDeleted: (postId, replyId, deleted) => done(actions.setReplyDeleted(postId, replyId, deleted)),
      openPost: incrementView,
      markRead,
      searchMembers: (scope, query) =>
        Promise.resolve(
          filterCandidates(mentionCandidates(scope, currentUser, mockUsers), query).map((user) => ({
            id: user.id,
            name: user.name,
            detail: user.department ? departmentLabels[user.department] : '管理員',
          })),
        ),
      findUnreachable: (scope, body) =>
        Promise.resolve({ ok: true, value: unreachableMentions(body, scope, mockUsers).map((user) => user.name) }),
    }),
    [list, manageLists, postStates, summaryById, unread, notifications, actions, currentUser, incrementView, markRead],
  )

  return <MessageBoardContext.Provider value={value}>{children}</MessageBoardContext.Provider>
}
