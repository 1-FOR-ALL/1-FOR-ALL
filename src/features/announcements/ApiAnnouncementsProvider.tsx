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
 *
 * 回應的先後（清單、單則讀取、寫入共用同一套規則）：
 * - 每個請求在發出時從同一個計數器取號。單則公告的快取記住每一則最後採用的號碼，號碼比它小的內容不寫入：
 *   清單和單則讀取誰先回來都一樣，較早發出的不會蓋掉較晚發出的；查無這一則、寫入成功、刪除也記號碼。
 * - 登入者換人後，前一位發出的讀取與寫入回來時一律丟棄：不更新快取、不重讀，寫入回傳 cancelled（不顯示結果）。
 * - 定時重讀遇到同一份清單同一組條件、或同一則公告的讀取還沒回來時跳過這一次，不讓還沒回來的那一次失效
 *   （後端回應超過 30 秒時，否則每一次都被下一次取代，畫面永遠停在載入中）；換條件、重試、寫入後的重讀照常立即發出。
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
  /** 所有請求共用的遞增序號：發出時取號，不會因為關掉頁面再開而重複 */
  const sequence = useRef(0)
  /** 各清單最新一次讀取的序號：回應回來時序號不是最新的就丟棄 */
  const tickets = useRef({ board: 0, manage: 0, history: 0 })
  /** 各清單還沒回來的讀取（序號與查詢條件）；定時重讀遇到同一組條件還在讀就跳過 */
  const inFlight = useRef<Record<ListScope, { ticket: number; key: string } | null>>({ board: null, manage: null, history: null })
  /** 需要的單則公告：有幾處在用、其中幾處要定時重讀 */
  const wanted = useRef(new Map<string, { count: number; poll: number }>())
  /** 各則公告還沒回來的讀取（序號） */
  const itemInFlight = useRef(new Map<string, number>())
  /** 各則公告的快取最後採用的序號：序號比它小的內容（較早發出的清單或單則讀取）不寫入 */
  const itemTickets = useRef(new Map<string, number>())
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

  /** 這個序號的內容可不可以寫進某一則公告的快取；可以的話記下序號 */
  const claim = useCallback((id: string, ticket: number) => {
    if (ticket < (itemTickets.current.get(id) ?? 0)) return false
    itemTickets.current.set(id, ticket)
    return true
  }, [])

  /**
   * 清單或寫入讀回來的公告順便更新單則紀錄：從列表點進詳情時不必等另一次讀取。
   * ticket 是這份內容的序號；某一則已經採用了更晚發出的內容時，那一則不更新。
   */
  const remember = useCallback(
    (list: Announcement[], ticket: number) => {
      const fresh = list.filter((record) => claim(record.id, ticket))
      if (fresh.length === 0) return
      putItems((current) => {
        const next = { ...current }
        for (const record of fresh) next[record.id] = { state: 'ready', record }
        return next
      })
    },
    [putItems, claim],
  )

  const loadBoard = useCallback(
    async (poll = false) => {
      // 定時重讀：上一次還沒回來就不再發，否則回應慢於 30 秒時每一次都被下一次取代
      if (poll && inFlight.current.board) return
      const ticket = ++sequence.current
      tickets.current.board = ticket
      inFlight.current.board = { ticket, key: '' }
      const from = epoch.current
      const stale = () => ticket !== tickets.current.board || from !== epoch.current
      try {
        const list = await api.fetchBoard()
        if (stale()) return
        setBoard({ state: 'ready', items: list })
        remember(list, ticket)
      } catch {
        if (stale()) return
        // 讀到過之後的重讀失敗：保留畫面上的資料
        setBoard((current) => (current.state === 'ready' ? current : { state: 'error', items: [] }))
      } finally {
        // 只清自己的標記：之後發出的讀取還在進行
        if (inFlight.current.board?.ticket === ticket) inFlight.current.board = null
      }
    },
    [remember],
  )

  const loadPage = useCallback(
    async (scope: PagedScope, poll = false) => {
      if (watchers.current[scope] === 0) return
      let query: Query = queries.current[scope]
      let key = keyOf(query)
      // 定時重讀：同一組條件的讀取還沒回來就不再發
      if (poll && inFlight.current[scope]?.key === key) return
      const ticket = ++sequence.current
      tickets.current[scope] = ticket
      inFlight.current[scope] = { ticket, key }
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
          inFlight.current[scope] = { ticket, key }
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
        remember(result.rows, ticket)
      } catch {
        if (stale()) return
        // 同一組條件讀到過之後的重讀失敗：保留畫面上的資料
        setPages((current) => {
          const shown = current[scope]
          return shown && shown.key === key && !shown.failed ? current : { ...current, [scope]: { key, failed: true } }
        })
      } finally {
        if (inFlight.current[scope]?.ticket === ticket) inFlight.current[scope] = null
      }
    },
    [remember],
  )

  const loadItem = useCallback(
    async (id: string, poll = false) => {
      if (!wanted.current.has(id)) return
      // 定時重讀：這一則的讀取還沒回來就不再發
      if (poll && itemInFlight.current.has(id)) return
      const ticket = ++sequence.current
      itemInFlight.current.set(id, ticket)
      const from = epoch.current
      // 登入者換人、已經沒有頁面需要這一則、或這一則已經採用了更晚發出的內容（清單、單則讀取或寫入）：丟棄
      const stale = () => from !== epoch.current || !wanted.current.has(id) || ticket < (itemTickets.current.get(id) ?? 0)
      try {
        const record = await api.fetchAnnouncement(id)
        if (stale()) return
        // 查無這一則也是後端的答覆，一樣記下序號：更早發出的清單晚到時不會讓它重新出現
        claim(id, ticket)
        putItems((current) => ({
          ...current,
          [id]: record ? { state: 'ready', record } : { state: 'missing', record: current[id]?.record },
        }))
      } catch {
        if (stale()) return
        // 讀到過、或已經確認不存在之後的重讀失敗：保留原本的內容與狀態（連不上不代表公告又出現了）
        putItems((current) =>
          current[id]?.state === 'ready' || current[id]?.state === 'missing'
            ? current
            : { ...current, [id]: { state: 'error', record: current[id]?.record } },
        )
      } finally {
        if (itemInFlight.current.get(id) === ticket) itemInFlight.current.delete(id)
      }
    },
    [putItems, claim],
  )

  /**
   * 重新讀取目前畫面用到的資料。
   * all：連不需要定時重讀的單則公告也讀（寫入之後、登入者換人）。
   * poll：定時重讀——同樣的讀取還沒回來時跳過。
   */
  const refresh = useCallback(
    ({ all = false, poll = false }: { all?: boolean; poll?: boolean } = {}) => {
      void loadBoard(poll)
      void loadPage('manage', poll)
      void loadPage('history', poll)
      for (const [id, entry] of wanted.current) if (all || entry.poll > 0) void loadItem(id, poll)
    },
    [loadBoard, loadPage, loadItem],
  )

  // 登入後讀取公告區的清單；登入者換人時清掉前一位的清單、單則公告、查詢條件與部門對照，重新讀取
  const loadedFor = useRef<number | null>(null)
  useEffect(() => {
    if (loadedFor.current !== null && loadedFor.current !== userId) {
      epoch.current += 1
      // 前一位還沒回來的讀取不算進行中（回來時會被丟棄），這一位的讀取要立即發出；快取的序號跟著快取一起清掉
      inFlight.current = { board: null, manage: null, history: null }
      itemInFlight.current.clear()
      itemTickets.current.clear()
      lookup.current = api.createDepartmentLookup()
      queries.current = { manage: DEFAULT_MANAGE_QUERY, history: DEFAULT_HISTORY_QUERY }
      setManageQueryState(DEFAULT_MANAGE_QUERY)
      setHistoryQueryState(DEFAULT_HISTORY_QUERY)
      setBoard({ state: 'loading', items: [] })
      setPages({ manage: null, history: null })
      putItems(() => ({}))
      loadedFor.current = userId
      refresh({ all: true })
      return
    }
    loadedFor.current = userId
    void loadBoard()
  }, [userId, loadBoard, refresh, putItems])

  // 每 30 秒更新現在時間並重新讀取；分頁在背景時不讀，回到前景立即補讀
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date())
      if (document.visibilityState !== 'hidden') refresh({ poll: true })
    }, TICK_MS)
    const onVisible = () => {
      if (document.visibilityState === 'hidden') return
      setNow(new Date())
      refresh({ poll: true })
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
        tickets.current[scope] = ++sequence.current
        inFlight.current[scope] = null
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
      const entry = wanted.current.get(id) ?? { count: 0, poll: 0 }
      entry.count += 1
      entry.poll += poll
      wanted.current.set(id, entry)
      // 目前所在的詳情一律讀最新的；只需要標題的頁籤，已經有內容就不另外讀
      if (poll || !itemsRef.current[id]) void loadItem(id)
      return () => {
        entry.count -= 1
        entry.poll -= poll
        // 同一個 id 之後可能已經換成新的紀錄（關掉再開）：只刪自己這一份
        if (entry.count <= 0 && wanted.current.get(id) === entry) wanted.current.delete(id)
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
    /** 寫入之後：丟棄寫入前發出的讀取，全部重新讀取 */
    const afterWrite = () => {
      setNow(new Date())
      refresh({ all: true })
    }
    /** 寫入的結果回來了：這一則在這之前發出的讀取都是寫入前的內容，之後回來也不採用。回傳這次結果的序號 */
    const written = (id: string) => {
      const ticket = ++sequence.current
      itemTickets.current.set(id, ticket)
      return ticket
    }
    const CANCELLED = { ok: false, reason: 'cancelled' } as const
    return {
      now,
      trustLocalClock: false,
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
      // 公告是否已下架以後端為準（管理清單本來就只有未下架的），不用這台電腦的時間再篩一次
      manage: viewOf(pages.manage, manageQuery),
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
        if (!wanted.current.has(id)) wanted.current.set(id, { count: 0, poll: 0 })
        void loadItem(id)
      },
      createAnnouncement: async (values, mode, options) => {
        if (options?.signal?.aborted) return { ok: false, reason: 'cancelled' }
        // 送出前先做前端的欄位檢查，沒通過不發請求；通過後以後端的結果為準。
        // now 給 null：不拿這台電腦的時間判斷是否早於現在（電腦時間不準時會擋下合法的時間），由後端在寫入當下判斷
        const errors = validateAnnouncementForm(values, { now: null, mode, allowedDepartments: departmentOptions(user.current) })
        if (hasErrors(errors)) return { ok: false, reason: 'invalid', errors }
        const from = epoch.current
        const result = await api.createAnnouncement(values, { lookup: lookup.current, signal: options?.signal })
        // 結果回來時登入者已經換人：不寫進這一位的快取、不重讀、不顯示結果
        if (from !== epoch.current) return CANCELLED
        if (result.ok) remember([result.created], written(result.created.id))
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
          now: null,
          mode: 'edit',
          original: item,
          originalIsPublished: published,
          allowedDepartments: published ? undefined : departmentOptions(user.current),
        })
        if (hasErrors(errors)) return { ok: false, reason: 'invalid', errors }
        const from = epoch.current
        const result = await api.updateAnnouncement(id, api.changedFields(values, item, published), {
          lookup: lookup.current,
          signal: options?.signal,
        })
        if (from !== epoch.current) return CANCELLED
        if (result.ok) {
          const ticket = written(id)
          if (result.updated) remember([result.updated], ticket)
          afterWrite()
          return { ok: true }
        }
        // 後端說已下架、已不存在或無法確認：重讀讓畫面跟上實際的狀態
        if (result.reason === 'expired' || result.reason === 'unavailable' || (result.reason === 'failed' && result.uncertain)) afterWrite()
        return result
      },
      unpublishAnnouncement: async (id) => {
        const from = epoch.current
        const result = await api.endAnnouncement(id)
        if (from !== epoch.current) return CANCELLED
        if (result.ok) written(id)
        if (result.ok || result.reason !== 'failed' || result.uncertain) afterWrite()
        return result
      },
      deleteAnnouncement: async (id) => {
        const from = epoch.current
        const result = await api.deleteAnnouncement(id)
        if (from !== epoch.current) return CANCELLED
        if (result.ok) written(id)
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
