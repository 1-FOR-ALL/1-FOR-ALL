import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import * as api from './api'
import {
  AnnouncementsContext,
  DEFAULT_HISTORY_QUERY,
  DEFAULT_MANAGE_QUERY,
  type AnnouncementsContextValue,
  type HistoryQuery,
  type ItemState,
  type ListScope,
  type LoadState,
  type ManageQuery,
  type PageView,
  type UpdateResult,
} from './announcementsContext'
import { departmentOptions, getAnnouncementStatus } from './logic'
import { lockedFieldsChanged } from './store'
import type { Announcement } from './types'
import { announcementToForm, rebaseFormValues } from './useAnnouncementForm'
import { validateAnnouncementForm, type AnnouncementFormValues } from './validation'

/** 重新讀取與更新現在時間的間隔 */
export const TICK_MS = 30_000

type PagedScope = 'manage' | 'history'
type Query = ManageQuery | HistoryQuery

/** 某一組查詢條件讀到的結果；key 記下是哪一組條件，條件換了之後這份結果就不再顯示 */
type PageData =
  | { key: string; failed: false; rows: Announcement[]; total: number; page: number; pageCount: number; hasAny: boolean }
  | { key: string; failed: true }

interface Item {
  state: ItemState
  /** 最後讀到的內容；確定已不存在（missing）之後仍保留，編輯中的表單才不會消失 */
  record?: Announcement
}

const keyOf = (query: Query) => JSON.stringify(query)
const isFiltered = (query: Query) => query.region !== 'all' || query.search !== '' || ('status' in query && query.status !== 'all')
const hasErrors = (errors: object) => Object.keys(errors).length > 0

/** 改查詢條件：改了頁碼以外的條件而沒有指定頁碼時回到第 1 頁 */
function patchQuery<Q extends Query>(query: Q, patch: Partial<Q>): Q {
  const next = { ...query, ...patch }
  const filterChanged = (Object.keys(patch) as (keyof Q)[]).some((key) => key !== 'page' && patch[key] !== query[key])
  if (filterChanged && patch.page === undefined) next.page = 1
  return next
}

/** 已發布後鎖定的表單欄位改回最新公告的值：只儲存內文與下架時間時，草稿裡這些欄位的修改都不採用 */
function keepLockedFields(values: AnnouncementFormValues, item: Announcement): AnnouncementFormValues {
  const current = announcementToForm(item)
  return {
    ...values,
    title: current.title,
    scope: current.scope,
    department_id: current.department_id,
    publish_mode: current.publish_mode,
    publish_at: current.publish_at,
    is_pinned: current.is_pinned,
  }
}

/**
 * 後端模式的公告資料層：資料來自 /api/announcements。
 * - 公告區的清單登入後就讀（首頁的公告輪播也用它）；公告管理與歷史公告只在頁面開著時讀目前條件的那一頁。
 * - 每 30 秒重新讀取，分頁在背景時暫停、回到前景立即補讀；自己寫入後立即重讀。
 * - 條件換了、登入者換了、或之後又發出新的讀取時，較早的回應一律丟棄。
 */
export function ApiAnnouncementsProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const userId = currentUser.id
  const user = useRef(currentUser)
  useEffect(() => {
    user.current = currentUser
  }, [currentUser])

  const [now, setNow] = useState(() => new Date())
  const [board, setBoard] = useState<{ state: LoadState; items: Announcement[] }>({ state: 'loading', items: [] })
  const [manageQuery, setManageQueryState] = useState<ManageQuery>(DEFAULT_MANAGE_QUERY)
  const [historyQuery, setHistoryQueryState] = useState<HistoryQuery>(DEFAULT_HISTORY_QUERY)
  const [pages, setPages] = useState<{ manage: PageData | null; history: PageData | null }>({ manage: null, history: null })
  const [items, setItems] = useState<Record<string, Item>>({})

  /** 目前的查詢條件（讀取用最新的，不等畫面重繪） */
  const queries = useRef<{ manage: ManageQuery; history: HistoryQuery }>({ manage: DEFAULT_MANAGE_QUERY, history: DEFAULT_HISTORY_QUERY })
  /** 各清單有幾個頁面在用 */
  const watchers = useRef({ board: 0, manage: 0, history: 0 })
  /** 各清單最新一次讀取的序號：回應回來時序號不是最新的就丟棄 */
  const tickets = useRef({ board: 0, manage: 0, history: 0 })
  /** 需要的單則公告：有幾處在用、其中幾處要定時重讀、最新一次讀取的序號 */
  const wanted = useRef(new Map<string, { count: number; poll: number; ticket: number }>())
  /** 最新的單則紀錄（寫入時要用當下的內容，不等畫面重繪） */
  const itemsRef = useRef<Record<string, Item>>({})
  /** 登入者的世代：換人之後，前一位發出的讀取全部丟棄 */
  const epoch = useRef(0)
  // 部門對照表：同一位登入者一份，用到才讀
  const [firstLookup] = useState(api.createDepartmentLookup)
  const lookup = useRef<api.DepartmentLookup>(firstLookup)

  const putItems = useCallback((change: (current: Record<string, Item>) => Record<string, Item>) => {
    itemsRef.current = change(itemsRef.current)
    setItems(itemsRef.current)
  }, [])

  /** 清單讀回來的公告順便更新單則紀錄：從列表點進詳情時不必等另一次讀取 */
  const remember = useCallback(
    (list: Announcement[]) => {
      if (list.length === 0) return
      putItems((current) => {
        const next = { ...current }
        for (const record of list) next[record.id] = { state: 'ready', record }
        return next
      })
    },
    [putItems],
  )

  const loadBoard = useCallback(async () => {
    const ticket = ++tickets.current.board
    const from = epoch.current
    const stale = () => ticket !== tickets.current.board || from !== epoch.current
    try {
      const list = await api.fetchBoard()
      if (stale()) return
      setBoard({ state: 'ready', items: list })
      remember(list)
    } catch {
      if (stale()) return
      // 讀到過之後的重讀失敗：保留畫面上的資料
      setBoard((current) => (current.state === 'ready' ? current : { state: 'error', items: [] }))
    }
  }, [remember])

  const loadPage = useCallback(
    async (scope: PagedScope) => {
      if (watchers.current[scope] === 0) return
      let query: Query = queries.current[scope]
      let key = keyOf(query)
      const ticket = ++tickets.current[scope]
      const from = epoch.current
      const stale = () => ticket !== tickets.current[scope] || from !== epoch.current
      const fetchPage = (target: Query) =>
        scope === 'manage'
          ? api.fetchManagePage(target as ManageQuery, lookup.current)
          : api.fetchHistoryPage(target as HistoryQuery, lookup.current)
      try {
        let result = await fetchPage(query)
        if (stale()) return
        // 這一頁已經沒有資料（例如最後一頁的公告被刪掉）：改讀最後一頁
        if (result.rows.length === 0 && result.total > 0 && query.page > result.pageCount) {
          query = { ...query, page: result.pageCount }
          key = keyOf(query)
          queries.current = { ...queries.current, [scope]: query }
          if (scope === 'manage') setManageQueryState(query as ManageQuery)
          else setHistoryQueryState(query as HistoryQuery)
          result = await fetchPage(query)
          if (stale()) return
        }
        // 篩選後沒有結果時，另外確認「不看篩選」有沒有公告，才能分辨「目前沒有公告」與「查無符合的公告」
        let hasAny = result.total > 0
        if (!hasAny && isFiltered(query)) {
          const defaults = scope === 'manage' ? DEFAULT_MANAGE_QUERY : DEFAULT_HISTORY_QUERY
          hasAny = (await fetchPage(defaults)).total > 0
          if (stale()) return
        }
        setPages((current) => ({ ...current, [scope]: { key, failed: false, ...result, hasAny } }))
        remember(result.rows)
      } catch {
        if (stale()) return
        // 同一組條件讀到過之後的重讀失敗：保留畫面上的資料
        setPages((current) => {
          const shown = current[scope]
          return shown && shown.key === key && !shown.failed ? current : { ...current, [scope]: { key, failed: true } }
        })
      }
    },
    [remember],
  )

  const loadItem = useCallback(
    async (id: string) => {
      const entry = wanted.current.get(id)
      if (!entry) return
      const ticket = ++entry.ticket
      const from = epoch.current
      const stale = () => wanted.current.get(id)?.ticket !== ticket || from !== epoch.current
      try {
        const record = await api.fetchAnnouncement(id)
        if (stale()) return
        putItems((current) => ({
          ...current,
          [id]: record ? { state: 'ready', record } : { state: 'missing', record: current[id]?.record },
        }))
      } catch {
        if (stale()) return
        // 讀到過之後的重讀失敗：保留原本的內容與狀態
        putItems((current) =>
          current[id]?.state === 'ready' ? current : { ...current, [id]: { state: 'error', record: current[id]?.record } },
        )
      }
    },
    [putItems],
  )

  /** 重新讀取目前畫面用到的資料；all 為真時連不需要定時重讀的單則公告也讀（寫入之後） */
  const refresh = useCallback(
    (all = false) => {
      void loadBoard()
      void loadPage('manage')
      void loadPage('history')
      for (const [id, entry] of wanted.current) if (all || entry.poll > 0) void loadItem(id)
    },
    [loadBoard, loadPage, loadItem],
  )

  // 登入後讀取公告區的清單；登入者換人時清掉前一位的清單、單則公告、查詢條件與部門對照，重新讀取
  const loadedFor = useRef<number | null>(null)
  useEffect(() => {
    if (loadedFor.current !== null && loadedFor.current !== userId) {
      epoch.current += 1
      lookup.current = api.createDepartmentLookup()
      queries.current = { manage: DEFAULT_MANAGE_QUERY, history: DEFAULT_HISTORY_QUERY }
      setManageQueryState(DEFAULT_MANAGE_QUERY)
      setHistoryQueryState(DEFAULT_HISTORY_QUERY)
      setBoard({ state: 'loading', items: [] })
      setPages({ manage: null, history: null })
      putItems(() => ({}))
      loadedFor.current = userId
      refresh(true)
      return
    }
    loadedFor.current = userId
    void loadBoard()
  }, [userId, loadBoard, refresh, putItems])

  // 每 30 秒更新現在時間並重新讀取；分頁在背景時不讀，回到前景立即補讀
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date())
      if (document.visibilityState !== 'hidden') refresh()
    }, TICK_MS)
    const onVisible = () => {
      if (document.visibilityState === 'hidden') return
      setNow(new Date())
      refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  const setQuery = useCallback(
    <S extends PagedScope>(scope: S, patch: Partial<(typeof queries.current)[S]>) => {
      const current = queries.current[scope]
      const next = patchQuery(current as Query, patch as Partial<Query>)
      if (keyOf(next) === keyOf(current)) return
      queries.current = { ...queries.current, [scope]: next }
      if (scope === 'manage') setManageQueryState(next as ManageQuery)
      else setHistoryQueryState(next as HistoryQuery)
      void loadPage(scope)
    },
    [loadPage],
  )

  const watch = useCallback(
    (scope: ListScope) => {
      watchers.current[scope] += 1
      // 公告區的清單登入後就在讀，進頁面時不必另外讀；管理與歷史在第一個頁面開始使用時讀取
      if (scope !== 'board' && watchers.current[scope] === 1) void loadPage(scope)
      return () => {
        watchers.current[scope] -= 1
        if (scope === 'board' || watchers.current[scope] > 0) return
        // 沒有頁面使用：丟棄還沒回來的回應、清掉資料、條件還原，下次進來從「載入中…」開始
        tickets.current[scope] += 1
        const defaults = scope === 'manage' ? DEFAULT_MANAGE_QUERY : DEFAULT_HISTORY_QUERY
        queries.current = { ...queries.current, [scope]: defaults }
        if (scope === 'manage') setManageQueryState(DEFAULT_MANAGE_QUERY)
        else setHistoryQueryState(DEFAULT_HISTORY_QUERY)
        setPages((current) => ({ ...current, [scope]: null }))
      }
    },
    [loadPage],
  )

  const watchAnnouncement = useCallback(
    (id: string, options?: { poll?: boolean }) => {
      const poll = options?.poll ? 1 : 0
      const entry = wanted.current.get(id) ?? { count: 0, poll: 0, ticket: 0 }
      entry.count += 1
      entry.poll += poll
      wanted.current.set(id, entry)
      // 目前所在的詳情一律讀最新的；只需要標題的頁籤，已經有內容就不另外讀
      if (poll || !itemsRef.current[id]) void loadItem(id)
      return () => {
        entry.count -= 1
        entry.poll -= poll
        if (entry.count <= 0) wanted.current.delete(id)
      }
    },
    [loadItem],
  )

  const value = useMemo<AnnouncementsContextValue>(() => {
    /** 目前條件的一頁：條件換了之後還沒讀到新的結果時是 loading，不顯示上一組條件的資料 */
    const viewOf = (data: PageData | null, query: Query): PageView => {
      const empty = { rows: [], total: 0, page: query.page, pageCount: 1, hasAny: false }
      if (!data || data.key !== keyOf(query)) return { state: 'loading', ...empty }
      if (data.failed) return { state: 'error', ...empty }
      return { state: 'ready', rows: data.rows, total: data.total, page: data.page, pageCount: data.pageCount, hasAny: data.hasAny }
    }
    /** 兩次讀取之間用這台電腦的時間收掉到期的公告：管理列表只留未下架的 */
    const withoutExpired = (view: PageView): PageView => {
      const rows = view.rows.filter((item) => getAnnouncementStatus(item, now) !== 'expired')
      const removed = view.rows.length - rows.length
      return removed === 0 ? view : { ...view, rows, total: Math.max(0, view.total - removed) }
    }
    /** 寫入之後：丟棄寫入前發出的讀取，全部重新讀取 */
    const afterWrite = () => {
      setNow(new Date())
      refresh(true)
    }
    return {
      now,
      watch,
      reload: (scope) => {
        if (scope === 'board') {
          setBoard((current) => (current.state === 'error' ? { state: 'loading', items: [] } : current))
          void loadBoard()
          return
        }
        setPages((current) => (current[scope]?.failed ? { ...current, [scope]: null } : current))
        void loadPage(scope)
      },
      board,
      announcements: board.items,
      loadFailed: board.state === 'error',
      manageQuery,
      manage: withoutExpired(viewOf(pages.manage, manageQuery)),
      setManageQuery: (patch) => setQuery('manage', patch),
      historyQuery,
      history: viewOf(pages.history, historyQuery),
      setHistoryQuery: (patch) => setQuery('history', patch),
      watchAnnouncement,
      getAnnouncement: (id) => items[id]?.record,
      announcementState: (id) => items[id]?.state ?? 'loading',
      reloadAnnouncement: (id) => {
        putItems((current) =>
          current[id]?.state === 'error' ? { ...current, [id]: { state: 'loading', record: current[id]?.record } } : current,
        )
        // 沒有頁面在用這一則時（理論上不會發生）仍然讀一次
        if (!wanted.current.has(id)) wanted.current.set(id, { count: 0, poll: 0, ticket: 0 })
        void loadItem(id)
      },
      createAnnouncement: async (values, mode, options) => {
        if (options?.signal?.aborted) return { ok: false, reason: 'cancelled' }
        // 送出前先做前端的欄位檢查，沒通過不發請求；通過後以後端的結果為準
        const errors = validateAnnouncementForm(values, { now: new Date(), mode, allowedDepartments: departmentOptions(user.current) })
        if (hasErrors(errors)) return { ok: false, reason: 'invalid', errors }
        const result = await api.createAnnouncement(values, { lookup: lookup.current, signal: options?.signal })
        if (result.ok) remember([result.created])
        // 無法確認有沒有完成時也重讀：讓使用者看到實際的結果
        if (result.ok || (result.reason === 'failed' && result.uncertain)) afterWrite()
        return result
      },
      updateAnnouncement: async (id, form, options): Promise<UpdateResult> => {
        if (options?.signal?.aborted) return { ok: false, reason: 'cancelled' }
        const item = itemsRef.current[id]?.record
        if (!item) return { ok: false, reason: 'unavailable' }
        const at = new Date()
        const status = getAnnouncementStatus(item, at)
        if (status === 'expired') return { ok: false, reason: 'expired' }
        const published = status === 'published'
        // 只套用表單實際改過的欄位（和 base 不同的），其餘沿用最新讀到的公告
        const merged = options?.base ? rebaseFormValues(form, options.base, announcementToForm(item)) : form
        if (published && !options?.onlyUnlocked && lockedFieldsChanged(item, merged)) return { ok: false, reason: 'locked_fields_changed' }
        const values = published ? keepLockedFields(merged, item) : merged
        const errors = validateAnnouncementForm(values, {
          now: at,
          mode: 'edit',
          original: item,
          originalIsPublished: published,
          allowedDepartments: published ? undefined : departmentOptions(user.current),
        })
        if (hasErrors(errors)) return { ok: false, reason: 'invalid', errors }
        const result = await api.updateAnnouncement(id, api.changedFields(values, item, published), {
          lookup: lookup.current,
          signal: options?.signal,
        })
        if (result.ok) {
          if (result.updated) remember([result.updated])
          afterWrite()
          return { ok: true }
        }
        // 後端說已下架、已不存在或無法確認：重讀讓畫面跟上實際的狀態
        if (result.reason === 'expired' || result.reason === 'unavailable' || (result.reason === 'failed' && result.uncertain)) afterWrite()
        return result
      },
      unpublishAnnouncement: async (id) => {
        const result = await api.endAnnouncement(id)
        if (result.ok || result.reason !== 'failed' || result.uncertain) afterWrite()
        return result
      },
      deleteAnnouncement: async (id) => {
        const result = await api.deleteAnnouncement(id)
        if (result.ok) putItems((current) => ({ ...current, [id]: { state: 'missing', record: current[id]?.record } }))
        if (result.ok || result.reason !== 'failed' || result.uncertain) afterWrite()
        return result
      },
    }
  }, [
    now,
    board,
    manageQuery,
    historyQuery,
    pages,
    items,
    watch,
    watchAnnouncement,
    setQuery,
    loadBoard,
    loadPage,
    loadItem,
    refresh,
    remember,
    putItems,
  ])

  return <AnnouncementsContext.Provider value={value}>{children}</AnnouncementsContext.Provider>
}
