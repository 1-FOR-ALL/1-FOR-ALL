import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { FeatureNotification } from '../../app/featureModules'
import { useCurrentUser } from '../../auth/currentUserContext'
import * as api from './api'
import { mentionsName } from './mentions'
import {
  MessageBoardContext,
  type ListState,
  type MessageBoardContextValue,
  type PostState,
  type UnreadSummary,
  type WriteResult,
} from './messageBoardContext'
import { visibleScopes } from './selectors'
import type { BoardScope, Member, PostStatus, PostSummary, ScopeFilter } from './types'
import { isPageAttended, onPageAttentionChange } from './usePageAttended'

/** 重新讀取的間隔 */
export const TICK_MS = 30_000

const LOADING_LIST: ListState = { status: 'loading', posts: [] }
const LOADING_POST: PostState = { status: 'loading' }
const MISSING_POST: PostState = { status: 'missing' }
const MEMBERS_FAILED = '同事名單載入失敗，請稍後再試'

/** 單則留言的快取鍵：一般詳情（不含已刪除的回覆）與管理詳情（包含）分開存 */
type PostKey = `visible:${string}` | `all:${string}`
const postKey = (postId: string, includeDeleted: boolean): PostKey => `${includeDeleted ? 'all' : 'visible'}:${postId}`
const idOfKey = (key: string) => key.slice(key.indexOf(':') + 1)

/**
 * 列表的快取鍵：每個留言板（管理列表是狀態加範圍）、每個搜尋字各存一份，各自向後端讀取。
 * 後端一次最多回 LIST_LIMIT 則，範圍與搜尋字交給後端篩選，才找得到被其他留言板或較新的留言擠掉的留言。
 */
const boardKey = (scope: BoardScope, query: string) => `board:${scope}:${query}`
const manageKey = (status: PostStatus, scope: ScopeFilter, query: string) => `manage:${status}:${scope}:${query}`
const isListKey = (key: string) => key.startsWith('board:') || key.startsWith('manage:')
/** 列表鍵拆回查詢條件；搜尋字本身可以有冒號，所以只切前面幾段 */
function listQueryOf(key: string) {
  const parts = key.split(':')
  const fixed = parts[0] === 'board' ? 2 : 3
  return { kind: parts[0], parts, query: parts.slice(fixed).join(':') }
}
/** 沒有搜尋字的列表讀到後一直留著（回到列表時先顯示）；帶搜尋字的只留使用中與最後用過的那個搜尋字 */
const isSearchKey = (key: string) => listQueryOf(key).query !== ''
/** 讀取這個列表鍵的請求 */
function fetchList(key: string): Promise<PostSummary[]> {
  const { kind, parts, query } = listQueryOf(key)
  return kind === 'board'
    ? api.fetchPosts(parts[1] as BoardScope, query)
    : api.fetchManagedPosts(parts[1] as PostStatus, parts[2] as ScopeFilter, query)
}

/** 幾份列表合成一份：有一份從未讀到而失敗就算失敗，有一份還在讀就算讀取中；同一則留言只留一份 */
function mergeLists(lists: (ListState | undefined)[]): ListState {
  if (lists.length === 1) return lists[0] ?? LOADING_LIST
  if (lists.some((list) => list?.status === 'error')) return { status: 'error', posts: [] }
  if (lists.some((list) => !list || list.status === 'loading')) return LOADING_LIST
  return {
    status: 'ready',
    posts: [...new Map(lists.flatMap((list) => list?.posts ?? []).map((post) => [post.id, post])).values()],
    truncated: lists.some((list) => list?.truncated),
  }
}

/** 目前登入者從後端讀到的留言板資料；登入者換人時整份換成 EMPTY */
interface Data {
  /** 列表：鍵見 boardKey、manageKey */
  lists: ReadonlyMap<string, ListState>
  posts: ReadonlyMap<string, PostState>
  /** 這次有頁面使用之後才讀到的單則留言；沒有頁面使用時移除，留下的內容只當作舊資料顯示 */
  fresh: ReadonlySet<string>
  /** 各留言板的未讀數；還沒讀到時為 null */
  counts: api.UnreadCounts | null
  notifications: readonly FeatureNotification[]
}

const EMPTY: Data = {
  lists: new Map(),
  posts: new Map(),
  fresh: new Set(),
  counts: null,
  notifications: [],
}

/** 讀取失敗：先前讀到過就保留畫面上的資料，從未讀到才顯示讀取失敗 */
const failedList = (prev: ListState): ListState => (prev.status === 'ready' ? prev : { status: 'error', posts: [] })

/** 把某則留言在所有快取（列表、管理列表、單則）裡的資料一起改掉 */
function patchPost(data: Data, postId: string, change: (post: PostSummary) => Partial<PostSummary>): Data {
  const inList = (list: ListState): ListState =>
    list.posts.some((post) => post.id === postId)
      ? { ...list, posts: list.posts.map((post) => (post.id === postId ? { ...post, ...change(post) } : post)) }
      : list
  const posts = new Map(data.posts)
  for (const [key, state] of data.posts) {
    if (idOfKey(key) === postId && state.status === 'ready')
      posts.set(key, { status: 'ready', post: { ...state.post, ...change(state.post) } })
  }
  const lists = new Map([...data.lists].map(([key, list]) => [key, inList(list)]))
  return { ...data, lists, posts }
}

/**
 * 某則留言目前已知的內容：單則讀到的優先（確定不存在時為 null），其次是列表裡的摘要；都沒有時為 undefined（還沒讀到）。
 * 一般詳情與管理詳情各存一份，離開頁面的那份不再重讀，所以：
 * - 有指定 includeDeleted（版面問「現在打開的這一頁讀到了什麼」）時，只看那種詳情在這次打開之後讀到的結果；
 *   還沒讀到就是 undefined，不拿列表上的摘要或先前留下的內容來判斷（留言可能已被刪除，也可能已被還原）。
 * - 沒有指定時以最後讀到的為準（loadPost 把剛讀到的排到 Map 的最後），其次是列表裡的摘要。
 */
function peek(data: Data, postId: string, includeDeleted?: boolean): PostSummary | null | undefined {
  if (includeDeleted !== undefined) {
    const key = postKey(postId, includeDeleted)
    const state = data.fresh.has(key) ? data.posts.get(key) : undefined
    return state?.status === 'ready' ? state.post : state?.status === 'missing' ? null : undefined
  }
  let latest: PostState | undefined
  for (const [key, state] of data.posts) {
    if (idOfKey(key) === postId && (state.status === 'ready' || state.status === 'missing')) latest = state
  }
  if (latest) return latest.status === 'ready' ? latest.post : null
  for (const list of data.lists.values()) {
    const found = list.posts.find((post) => post.id === postId)
    if (found) return found
  }
  return undefined
}

function unreadOf(data: Data): UnreadSummary {
  const counts = data.counts ?? {}
  const company = counts.company ?? 0
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
  return {
    total,
    // 「被提及留言」只能從列表算（後端沒有另外提供）：看得到的每個留言板沒有搜尋字的那份，各最多 LIST_LIMIT 則
    mentioned: [...data.lists].reduce(
      (sum, [key, list]) =>
        key.startsWith('board:') && !isSearchKey(key) ? sum + list.posts.filter((post) => post.has_new_mention).length : sum,
      0,
    ),
    company: company > 0,
    dept: total - company > 0,
  }
}

/**
 * 留言板的後端資料層（設定了 VITE_API_BASE_URL 時使用）：資料全部來自 /api/message-board 與 /api/notifications，不讀寫 localStorage。
 * - 未讀數與鈴鐺通知：登入後讀取，每 30 秒重讀。
 * - 列表、管理列表、單則留言：只在有頁面使用（watch）時讀取並每 30 秒重讀；列表依留言板（管理列表依狀態與範圍）和搜尋字分開讀。
 * - 瀏覽器分頁不可見時不讀取，變回可見時立即補讀一次。
 * - 重讀失敗時保留已讀到的資料；較早送出的請求比較晚回來、或登入者已經換人時，結果丟棄。
 * - 寫入完成（不論成功、被拒絕或無法確認）後重讀未讀數與使用中的列表、單則。
 */
export function ApiMessageBoardProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const userId = currentUser.id
  const { role, department } = currentUser
  /** 目前登入者看得到的留言板 */
  const visible = useMemo(() => visibleScopes({ role, department }), [role, department])

  const [data, setData] = useState<Data>(EMPTY)
  // 登入者換人：清掉前一位的資料。依 React 建議在渲染期間比對上一次的值來重設 state。
  const [owner, setOwner] = useState(userId)
  if (owner !== userId) {
    setOwner(userId)
    setData(EMPTY)
  }
  /** 最近一次畫面用的資料，給事件與 effect 裡的函式讀（標已讀要看 is_unread、編輯要比對原本的內容） */
  const dataRef = useRef(data)
  useLayoutEffect(() => {
    dataRef.current = data
  }, [data])

  /** 登入者換人時加 1：之前送出的請求回來時發現不同就丟棄 */
  const epoch = useRef(0)
  /** 每個資源最近一次請求的編號：較早送出的請求比較晚回來時丟棄 */
  const tickets = useRef(new Map<string, number>())
  /** 使用中的資源（有頁面掛著）→ 使用的元件數 */
  const watching = useRef(new Map<string, number>())
  /** 新開了頁籤、還沒送出 /view 的留言；正在送 /view、/read 的留言 */
  const pendingViews = useRef(new Set<string>())
  const viewing = useRef(new Set<string>())
  const reading = useRef(new Set<string>())
  /** /read 失敗、等下次再送的留言 */
  const unreadRetries = useRef(new Set<string>())
  /** 這個資料層是不是已經開始讀取過（用來分辨第一次掛載與登入者換人） */
  const started = useRef(false)

  /**
   * 讀取一個資源並把結果寫進 state。apply 收到讀到的值（失敗時是 FAILED）。
   * 登入者換了、或同一個資源之後又送了新的請求，這次的結果就丟棄。讀取不會丟出例外。
   */
  const load = useCallback(async <T,>(key: string, fetcher: () => Promise<T>, apply: (data: Data, value: T | typeof FAILED) => Data) => {
    const from = epoch.current
    const ticket = (tickets.current.get(key) ?? 0) + 1
    tickets.current.set(key, ticket)
    let value: T | typeof FAILED
    try {
      value = await fetcher()
    } catch {
      value = FAILED
    }
    if (from !== epoch.current || tickets.current.get(key) !== ticket) return
    setData((prev) => apply(prev, value))
  }, [])

  const loadCounts = useCallback(
    () => load('counts', api.fetchUnreadCounts, (prev, value) => (value === FAILED ? prev : { ...prev, counts: value })),
    [load],
  )
  const loadNotifications = useCallback(
    // 讀取失敗時保留原本的通知；從未讀到時維持空的清單
    () =>
      load('notifications', api.fetchMentionNotifications, (prev, value) => (value === FAILED ? prev : { ...prev, notifications: value })),
    [load],
  )
  const loadList = useCallback(
    (key: string) =>
      load(
        key,
        () => fetchList(key),
        (prev, value) => {
          // 帶搜尋字的結果回來時已經沒有頁面在用（使用者換了搜尋字或離開了）：不留
          if (isSearchKey(key) && !watching.current.has(key)) return prev
          const next: ListState =
            value === FAILED
              ? failedList(prev.lists.get(key) ?? LOADING_LIST)
              : { status: 'ready', posts: value, truncated: value.length >= api.LIST_LIMIT }
          return { ...prev, lists: new Map(prev.lists).set(key, next) }
        },
      ),
    [load],
  )
  const loadPost = useCallback(
    (key: PostKey) =>
      load(
        key,
        () => api.fetchPost(idOfKey(key), key.startsWith('all:')),
        (prev, value) => {
          const before = prev.posts.get(key)
          let next: PostState
          if (value === FAILED) {
            // 重讀失敗：讀到過（包含確定不存在）就保留
            if (before?.status === 'ready' || before?.status === 'missing') return prev
            next = { status: 'error' }
          } else next = value ? { status: 'ready', post: value } : MISSING_POST
          // 先刪再放：剛讀到的排到最後，peek 才會採用它，而不是另一種詳情留下的舊資料
          const posts = new Map(prev.posts)
          posts.delete(key)
          // 結果回來時已經沒有頁面在用（使用者離開了）：內容只當舊資料留著，不算「這次打開後讀到的」；
          // 「找不到」和讀取失敗不留，下次打開重新讀
          if (!watching.current.has(key)) return { ...prev, posts: next.status === 'ready' ? posts.set(key, next) : posts }
          return { ...prev, posts: posts.set(key, next), fresh: value === FAILED ? prev.fresh : new Set(prev.fresh).add(key) }
        },
      ),
    [load],
  )

  /** 依資源的鍵重讀 */
  const loadByKey = useCallback((key: string) => (isListKey(key) ? loadList(key) : loadPost(key as PostKey)), [loadList, loadPost])

  /** 重讀未讀數與所有使用中的列表、單則；withNotifications 為真時連鈴鐺通知一起（定時重讀） */
  const refresh = useCallback(
    (withNotifications = false) =>
      Promise.all([loadCounts(), ...(withNotifications ? [loadNotifications()] : []), ...[...watching.current.keys()].map(loadByKey)]),
    [loadCounts, loadNotifications, loadByKey],
  )

  /** 一般或管理詳情還有頁面在用這則留言（使用者還停在它的詳情） */
  const inDetail = useCallback(
    (postId: string) => watching.current.has(postKey(postId, false)) || watching.current.has(postKey(postId, true)),
    [],
  )

  /** 登記有頁面在用這個資源：立即讀一次，之後跟著定時重讀；回傳取消登記的函式 */
  const watch = useCallback(
    (key: string) => {
      watching.current.set(key, (watching.current.get(key) ?? 0) + 1)
      // 分頁在背景時不讀取，變回可見時會補讀
      if (document.visibilityState !== 'hidden') void loadByKey(key)
      return () => {
        const count = (watching.current.get(key) ?? 1) - 1
        if (count > 0) return void watching.current.set(key, count)
        watching.current.delete(key)
        if (isListKey(key)) {
          // 帶搜尋字的列表只留最後用過的那個搜尋字（從詳情回到列表時先顯示）；更早的搜尋結果丟掉，才不會越積越多
          if (!isSearchKey(key)) return
          const kept = listQueryOf(key)
          setData((prev) => {
            const stale = [...prev.lists.keys()].filter((other) => {
              if (!isSearchKey(other) || watching.current.has(other)) return false
              const query = listQueryOf(other)
              return query.kind !== kept.kind || query.query !== kept.query
            })
            if (stale.length === 0) return prev
            const lists = new Map(prev.lists)
            stale.forEach((other) => lists.delete(other))
            return { ...prev, lists }
          })
          return
        }
        // 一般與管理詳情都離開了：還沒送的 /view 不送（使用者已經沒在看，之後才取得焦點也不算打開過）
        if (!inDetail(idOfKey(key))) pendingViews.current.delete(idOfKey(key))
        // 沒有頁面在用這則留言了：留下的內容之後只當舊資料顯示；「找不到」和讀取失敗不留，下次打開重新讀
        setData((prev) => {
          const state = prev.posts.get(key)
          const drop = state?.status === 'missing' || state?.status === 'error'
          if (!prev.fresh.has(key) && !drop) return prev
          const fresh = new Set(prev.fresh)
          fresh.delete(key)
          const posts = new Map(prev.posts)
          if (drop) posts.delete(key)
          return { ...prev, posts, fresh }
        })
      }
    },
    [loadByKey, inDetail],
  )
  /** 一次登記幾個資源；回傳全部取消登記的函式 */
  const watchAll = useCallback(
    (keys: string[]) => {
      const stops = [...new Set(keys)].map(watch)
      return () => stops.forEach((stop) => stop())
    },
    [watch],
  )
  /**
   * 列表頁使用中：讀目前頁籤的留言板（帶搜尋字），另外讀看得到的每個留言板沒有搜尋字的那份，
   * 「被提及留言」才不會隨頁籤或搜尋改變，切換頁籤時也不用再等
   */
  const watchBoard = useCallback(
    (scopes: readonly BoardScope[], query: string) =>
      watchAll([...scopes.map((scope) => boardKey(scope, query)), ...visible.map((scope) => boardKey(scope, ''))]),
    [watchAll, visible],
  )
  const watchManage = useCallback(
    (status: PostStatus, scope: ScopeFilter, query: string) => watch(manageKey(status, scope, query)),
    [watch],
  )
  const watchPost = useCallback((postId: string, includeDeleted = false) => watch(postKey(postId, includeDeleted)), [watch])

  /** 把這則留言當成已讀（/view 或 /read 成功後），並重讀未讀數 */
  const markedRead = useCallback(
    (postId: string, viewCount?: number) => {
      setData((prev) =>
        patchPost(prev, postId, () => ({
          is_unread: false,
          has_new_mention: false,
          ...(viewCount !== undefined && { view_count: viewCount }),
        })),
      )
      void loadCounts()
    },
    [loadCounts],
  )

  /**
   * 使用者正在看這則留言而且它是未讀：送 /read。
   * 這次顯示已經有 /view 要送或正在送時不送（/view 會一併標已讀）；失敗時不顯示錯誤，下一次符合條件再送。
   */
  const markRead = useCallback(
    (postId: string) => {
      if (!isPageAttended() || reading.current.has(postId) || pendingViews.current.has(postId) || viewing.current.has(postId)) return
      if (!peek(dataRef.current, postId)?.is_unread) return
      const from = epoch.current
      reading.current.add(postId)
      api.markPostRead(postId).then(
        () => {
          reading.current.delete(postId)
          if (from === epoch.current) markedRead(postId)
        },
        () => {
          reading.current.delete(postId)
          // 這次沒標到：記下來，下次重讀或使用者回到視窗時再送
          if (from === epoch.current) unreadRetries.current.add(postId)
        },
      )
    },
    [markedRead],
  )
  /**
   * 重送先前失敗的 /read（還是未讀、而且使用者正在看這個分頁時才會真的送出）。
   * 使用者已經離開這則留言的詳情時放棄補送：之後才出現的回覆或提及他並沒有看過，留言維持未讀
   */
  const retryReads = useCallback(() => {
    for (const postId of [...unreadRetries.current]) {
      unreadRetries.current.delete(postId)
      if (inDetail(postId)) markRead(postId)
    }
  }, [markRead, inDetail])

  /**
   * 送出還沒送的 /view：只在分頁可見而且視窗有焦點時送，否則等到符合時再送。
   * 使用者已經離開這則留言的詳情時不送，/view 失敗後也不改送 /read：離開之後才出現的提及他並沒有看過
   */
  const flushViews = useCallback(() => {
    if (!isPageAttended()) return
    for (const postId of [...pendingViews.current]) {
      const from = epoch.current
      pendingViews.current.delete(postId)
      if (!inDetail(postId)) continue
      viewing.current.add(postId)
      api.viewPost(postId).then(
        (viewCount) => {
          viewing.current.delete(postId)
          if (from === epoch.current) markedRead(postId, viewCount)
        },
        () => {
          viewing.current.delete(postId)
          // 點擊數這次沒有計到，不重送（避免重複計算）；未讀的話改用 /read 標已讀
          if (from === epoch.current && inDetail(postId)) markRead(postId)
        },
      )
    }
  }, [markedRead, markRead, inDetail])

  const openPost = useCallback(
    (postId: string) => {
      pendingViews.current.add(postId)
      flushViews()
    },
    [flushViews],
  )

  // 登入後讀取未讀數與通知，每 30 秒重讀；分頁不可見時暫停，變回可見時立即補讀。登入者換人時重新開始。
  useEffect(() => {
    // 第一次掛載時頁面自己登記的資源已經在讀了，只補未讀數與通知；換人之後才連使用中的資源一起重讀
    // 分頁在背景時不讀取（變回可見時會補讀）
    if (document.visibilityState !== 'hidden') {
      if (started.current) void refresh(true)
      else void Promise.all([loadCounts(), loadNotifications()])
    }
    started.current = true
    const reload = () => {
      if (document.visibilityState === 'hidden') return
      void refresh(true).then(retryReads)
    }
    const timer = setInterval(reload, TICK_MS)
    document.addEventListener('visibilitychange', reload)
    const onAttention = () => {
      flushViews()
      retryReads()
    }
    const stopAttention = onPageAttentionChange(onAttention)
    const pending = pendingViews.current
    const requestTickets = tickets.current
    const retries = unreadRetries.current
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', reload)
      stopAttention()
      // 之後回來的回應都屬於前一位登入者（或已卸載），一律丟棄
      epoch.current += 1
      requestTickets.clear()
      pending.clear()
      retries.clear()
    }
  }, [userId, refresh, loadCounts, loadNotifications, flushViews, retryReads])

  /** 寫入：結果回來後（不論成功、被拒絕或無法確認）重讀未讀數與使用中的資料，讀完才回報結果，畫面才不會先顯示舊資料 */
  const write = useCallback(
    async <T,>(run: () => Promise<WriteResult<T>>, onDone?: (value: T) => void): Promise<WriteResult<T>> => {
      const from = epoch.current
      const result = await run()
      if (from !== epoch.current) return result
      if (result.ok) onDone?.(result.value)
      await refresh()
      return result
    },
    [refresh],
  )

  /** 從未讀到的列表先換回讀取中再重讀；讀到過的直接重讀 */
  const reloadLists = useCallback(
    (keys: string[]) => {
      setData((prev) => {
        const failed = keys.filter((key) => prev.lists.get(key)?.status === 'error')
        if (failed.length === 0) return prev
        const lists = new Map(prev.lists)
        failed.forEach((key) => lists.set(key, LOADING_LIST))
        return { ...prev, lists }
      })
      keys.forEach((key) => void loadList(key))
    },
    [loadList],
  )
  const reloadBoard = useCallback(
    (scopes: readonly BoardScope[], query: string) => reloadLists(scopes.map((scope) => boardKey(scope, query))),
    [reloadLists],
  )
  const reloadManage = useCallback(
    (status: PostStatus, scope: ScopeFilter, query: string) => reloadLists([manageKey(status, scope, query)]),
    [reloadLists],
  )
  const reloadPost = useCallback(
    (postId: string) => {
      const keys = [postKey(postId, false), postKey(postId, true)].filter((key) => watching.current.has(key))
      setData((prev) => {
        const failed = keys.filter((key) => prev.posts.get(key)?.status === 'error')
        if (failed.length === 0) return prev
        const posts = new Map(prev.posts)
        failed.forEach((key) => posts.set(key, LOADING_POST))
        return { ...prev, posts }
      })
      keys.forEach((key) => void loadPost(key))
    },
    [loadPost],
  )

  const createPost = useCallback<MessageBoardContextValue['createPost']>(
    async (values, scope) => {
      const from = epoch.current
      const result = await api.createPost(values, scope)
      if (from !== epoch.current) return result
      if (result.ok) {
        // 新留言還沒有回覆：先放進快取，頁面前往詳情時不必再等一次讀取
        const ready: PostState = { status: 'ready', post: { ...result.value, replies: [] } }
        const id = result.value.id
        setData((prev) => ({ ...prev, posts: new Map(prev.posts).set(postKey(id, false), ready).set(postKey(id, true), ready) }))
      }
      void refresh()
      return result
    },
    [refresh],
  )
  const updatePost = useCallback<MessageBoardContextValue['updatePost']>(
    (postId, values, original) => {
      // 沒有傳入打開表單時的內容，就用目前讀到的
      const known = dataRef.current.posts.get(postKey(postId, false))
      return write(() => api.updatePost(postId, values, original ?? (known?.status === 'ready' ? known.post : undefined)))
    },
    [write],
  )
  /** 封存、取消封存或刪除成功後在本機先改掉狀態：頁面離開後不再重讀它，頁籤才不會留著已刪除或封存的留言 */
  const setStatus = useCallback<MessageBoardContextValue['setStatus']>(
    (postId, status) => {
      const run = status === 'archived' ? api.archivePost : status === 'normal' ? api.unarchivePost : api.deletePost
      return write(
        () => run(postId),
        () => setData((prev) => patchPost(prev, postId, () => ({ status }))),
      )
    },
    [write],
  )

  /** 不隨資料改變的部分：登記使用、重讀與寫入 */
  const actions = useMemo<Actions>(
    () => ({
      watchBoard,
      reloadBoard,
      watchManage,
      reloadManage,
      watchPost,
      reloadPost,
      createPost,
      updatePost,
      deletePost: (postId: string) => setStatus(postId, 'deleted'),
      addReply: (postId: string, body: string) => write(() => api.addReply(postId, body)),
      updateReply: (postId: string, replyId: string, body: string) => write(() => api.updateReply(postId, replyId, body)),
      deleteReply: (postId: string, replyId: string) => write(() => api.deleteReply(postId, replyId)),
      setPinned: (postId: string, pinned: boolean) => write(() => api.setPinned(postId, pinned)),
      setStatus,
      // 還原成功後在本機先改掉狀態：再打開這則留言時，重讀回來之前不會顯示成「在已刪除區」
      restorePost: (postId: string) =>
        write(
          () => api.restorePost(postId),
          (status) => setData((prev) => patchPost(prev, postId, () => ({ status }))),
        ),
      setReplyDeleted: (postId: string, replyId: string, deleted: boolean) =>
        write(() => (deleted ? api.deleteReply(postId, replyId) : api.restoreReply(postId, replyId))),
      openPost,
      markRead,
      searchMembers: api.fetchMembers,
      findUnreachable,
    }),
    [
      watchBoard,
      watchManage,
      watchPost,
      reloadBoard,
      reloadManage,
      reloadPost,
      createPost,
      updatePost,
      setStatus,
      write,
      openPost,
      markRead,
    ],
  )

  return (
    <BoardValue data={data} identity={`api:${userId}`} actions={actions}>
      {children}
    </BoardValue>
  )
}

type Actions = Omit<
  MessageBoardContextValue,
  'identity' | 'boardList' | 'manageList' | 'postState' | 'peekPost' | 'unread' | 'notifications'
>

/** 把讀到的資料與動作組成頁面使用的 context 值；資料或登入者沒變時沿用同一個物件 */
function BoardValue({ data, identity, actions, children }: { data: Data; identity: string; actions: Actions; children: ReactNode }) {
  const value = useMemo<MessageBoardContextValue>(
    () => ({
      ...actions,
      identity,
      boardList: (scopes, query) => mergeLists(scopes.map((scope) => data.lists.get(boardKey(scope, query)))),
      manageList: (status, scope, query) => data.lists.get(manageKey(status, scope, query)) ?? LOADING_LIST,
      postState: (postId, includeDeleted = false) => data.posts.get(postKey(postId, includeDeleted)) ?? LOADING_POST,
      peekPost: (postId, includeDeleted) => peek(data, postId, includeDeleted),
      unread: unreadOf(data),
      notifications: data.notifications,
    }),
    [actions, identity, data],
  )
  return <MessageBoardContext.Provider value={value}>{children}</MessageBoardContext.Provider>
}

/** 發布到 scope 前，逐一向後端確認經由選單插入、而且文字裡還在的人看得到這個留言板；帶回看不到的人的姓名 */
async function findUnreachable(scope: BoardScope, body: string, picked: Member[]): Promise<WriteResult<string[]>> {
  // 和畫面上的醒目標示用同一種判斷：「@王小明華」不算提及「王小明」
  const names = picked.map((member) => member.name)
  const mentioned = picked.filter((member) => mentionsName(body, member.name, names))
  try {
    const found = await Promise.all(mentioned.map((member) => api.fetchMembers(scope, member.name)))
    const missing = mentioned.filter((member, index) => !found[index].some((item) => item.id === member.id))
    return { ok: true, value: missing.map((member) => member.name) }
  } catch {
    return { ok: false, uncertain: false, message: MEMBERS_FAILED }
  }
}

/** 讀取失敗的記號 */
const FAILED = Symbol('failed')
