import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { ApiError } from '../../lib/api/client'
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
import { canManageAnnouncement, departmentOptions, getAnnouncementStatus, matchesSearch } from './logic'
import { lockedFieldsChanged } from './store'
import type { Announcement, RegionFilter } from './types'
import { announcementToForm, rebaseFormValues } from './useAnnouncementForm'
import { validateAnnouncementForm, type AnnouncementFormValues } from './validation'

/** 重新讀取與更新現在時間的間隔 */
export const TICK_MS = 30_000

type PagedScope = 'manage' | 'history'
type Query = ManageQuery | HistoryQuery

/** 公告區的清單；ticket 是讀到這份清單的那個請求的序號，denied 是後端明確拒絕（清單已清掉） */
interface BoardData {
  state: LoadState
  items: Announcement[]
  ticket: number
  denied?: boolean
}

/** 某一組查詢條件讀到的結果；key 記下是哪一組條件，條件換了之後這份結果就不再顯示 */
type PageData =
  | {
      key: string
      failed: false
      rows: Announcement[]
      total: number
      page: number
      pageCount: number
      hasAny: boolean
      ticket: number
      /** 讀到這份結果之後，同一組條件的重讀失敗過（還沒有再讀成功）：這份結果可能已經過時 */
      refreshFailed?: boolean
    }
  | { key: string; failed: true; denied?: boolean }

interface Item {
  state: ItemState
  /** 最後讀到的內容；確定已不存在或看不到（missing）之後不留，畫面不能繼續顯示已經失去權限的內容 */
  record?: Announcement
  /** 這份內容（或「不存在」這個答覆）的請求序號；還沒有任何答覆時為 0 */
  ticket: number
}

const EMPTY_BOARD: BoardData = { state: 'loading', items: [], ticket: 0 }
const UNAVAILABLE = { ok: false, reason: 'unavailable' } as const

/** 後端明確拒絕（登入失效或沒有權限）：和連不上不同，原本讀到的資料不能再留在畫面上 */
const isDenied = (error: unknown) => error instanceof ApiError && (error.status === 401 || error.status === 403)
const sameRecord = (a: Announcement, b: Announcement) => JSON.stringify(a) === JSON.stringify(b)
const inRegion = (record: Announcement, region: RegionFilter) =>
  region === 'all' || (region === 'company' ? record.scope === 'company' : record.scope === 'department' && record.department_id === region)

/** 單則快取裡有沒有比這份清單晚發出、而且和清單不同的答覆（內容不同，或已經不存在） */
function newerInCache(row: Announcement, listTicket: number, items: Record<string, Item>): Item | null {
  const item = items[row.id]
  if (!item || item.ticket <= listTicket) return null
  if (item.state === 'missing') return item
  return item.record && !sameRecord(row, item.record) ? item : null
}

/**
 * 畫面用的清單：排序、分頁和有哪幾則照清單的回應，每一則的內容套用單則快取裡比清單晚發出的那一份。
 * 較晚的答覆是「已不存在」、或內容已經不符合這份清單的條件（fits）時，這一則從清單移除。
 * 清單比較新、或兩邊一樣時照清單顯示：有哪幾則一律以後端最新的清單為準。
 */
function overlay(
  rows: Announcement[],
  listTicket: number,
  items: Record<string, Item>,
  fits: (record: Announcement) => boolean,
): Announcement[] {
  if (!rows.some((row) => newerInCache(row, listTicket, items))) return rows
  const shown: Announcement[] = []
  for (const row of rows) {
    const newer = newerInCache(row, listTicket, items)
    if (!newer) shown.push(row)
    else if (newer.record && fits(newer.record)) shown.push(newer.record)
  }
  return shown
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
 * 後端明確拒絕（401／403）與單則公告已不存在或看不到（404／403）：
 * - 清單被拒絕時清掉那份清單（畫面顯示沒有權限）；一般的連線失敗仍保留上次讀到的資料。
 * - 單則公告已不存在或看不到時變成 missing，不留最後讀到的內容與管理權限，各清單裡的這一則也不再顯示。
 * - 後端拒絕管理操作時當下就更新快取，不等重讀（重讀可能失敗）：寫入回 404 時這一則變成 missing；
 *   回 NOT_AUTHOR 時內容留著、管理權限收回（revoke）；公告管理的清單被拒絕時，已經讀到的每一則都收回管理權限。
 *   收回之後要等後端較晚的成功回應說可以管理才恢復，連不上不會恢復。
 * - 每一次拒絕都記下當時的序號（公告管理的清單一個、各則公告各一個），和快取裡當時有沒有那一則、權限是不是已經收回無關。
 *   在這之前發出的請求（清單、單則讀取、寫入）晚到時，內容照常採用，但管理權限一律當成沒有（見 guard）：
 *   拒絕當下還沒讀到的公告、已經收回過的公告，都不會被較早發出的回應放回管理權限。
 *
 * 清單和單則公告用同一份最新的內容：清單顯示時套用單則快取裡較晚發出的答覆（見 overlay），
 * 發現清單因此少了一則或內容不同時，再讀一次那份清單，讓後端校正筆數、排序與分頁。
 * 套用時用清單的全部條件（狀態、區域、搜尋字）判斷那一則還符不符合；移除的那幾則先從筆數扣掉，
 * 重讀失敗時告訴頁面這份清單可能不是最新的（見 viewOf）。
 *
 * 回應的先後（清單、單則讀取、寫入共用同一套規則）：
 * - 每個請求在發出時從同一個計數器取號。單則公告的快取記住每一則最後採用的號碼，號碼比它小的內容不寫入：
 *   清單和單則讀取誰先回來都一樣，較早發出的不會蓋掉較晚發出的；查無這一則、寫入成功、刪除也記號碼。
 * - 登入者換人後，前一位發出的讀取與寫入回來時一律丟棄：不更新快取、不重讀，寫入回傳 cancelled（不顯示結果）。
 * - 同一則公告有兩筆寫入還沒回來時，較早送出的那一筆比較晚回來，它帶回的內容不寫進快取（不讓回應抵達的順序決定新舊）；
 *   每一筆寫入回來後都重新讀取，最後以後端的內容為準。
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
  const [board, setBoard] = useState<BoardData>(EMPTY_BOARD)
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
  /** 需要的單則公告：有幾處在用、其中幾處是目前所在的詳情（宣告期間都跟著定時重讀） */
  const wanted = useRef(new Map<string, { count: number; poll: number }>())
  /** 各則公告還沒回來的讀取（序號） */
  const itemInFlight = useRef(new Map<string, number>())
  /** 各則公告的快取最後採用的序號：序號比它小的內容（較早發出的清單或單則讀取）不寫入 */
  const itemTickets = useRef(new Map<string, number>())
  /** 最新的單則紀錄（寫入時要用當下的內容，不等畫面重繪） */
  const itemsRef = useRef<Record<string, Item>>({})
  /** 最新的清單（單則公告有了新答覆時，用來判斷哪幾份清單要重讀，不等畫面重繪） */
  const boardRef = useRef<BoardData>(EMPTY_BOARD)
  const pagesRef = useRef<{ manage: PageData | null; history: PageData | null }>({ manage: null, history: null })
  /** 各則公告的寫入：sent 是送出過幾筆，applied 是已經回來的寫入裡最晚送出的那一筆 */
  const writes = useRef(new Map<string, { sent: number; applied: number }>())
  /** 登入者的世代：換人之後，前一位發出的讀取全部丟棄 */
  const epoch = useRef(0)
  /** 公告管理的清單最近一次被拒絕（401／403）時的序號；沒被拒絕過是 0。登入者換人時歸零 */
  const manageDeniedAt = useRef(0)
  /** 各則公告最近一次被後端拒絕管理（NOT_AUTHOR）時的序號。登入者換人時清掉 */
  const itemDeniedAt = useRef(new Map<string, number>())
  // 部門對照表：同一位登入者一份，用到才讀
  const [firstLookup] = useState(api.createDepartmentLookup)
  const lookup = useRef<api.DepartmentLookup>(firstLookup)

  const putItems = useCallback((change: (current: Record<string, Item>) => Record<string, Item>) => {
    itemsRef.current = change(itemsRef.current)
    setItems(itemsRef.current)
  }, [])
  const putBoard = useCallback((change: (current: BoardData) => BoardData) => {
    boardRef.current = change(boardRef.current)
    setBoard(boardRef.current)
  }, [])
  const putPages = useCallback((change: (current: typeof pagesRef.current) => typeof pagesRef.current) => {
    pagesRef.current = change(pagesRef.current)
    setPages(pagesRef.current)
  }, [])

  /** 這個序號的內容可不可以寫進某一則公告的快取；可以的話記下序號 */
  const claim = useCallback((id: string, ticket: number) => {
    if (ticket < (itemTickets.current.get(id) ?? 0)) return false
    itemTickets.current.set(id, ticket)
    return true
  }, [])

  /**
   * 後端回來的公告能不能照它說的管理權限採用：issued 是那個請求發出時的序號（寫入是送出當下已經發到第幾號）。
   * 請求比最近一次拒絕早發出時，它說的「可以管理」是拒絕之前的答案：內容照用，管理權限當成沒有。
   * 要等拒絕之後才發出的請求成功回來、而且說可以管理，才恢復。
   */
  const guard = useCallback((record: Announcement, issued: number): Announcement => {
    const deniedAt = Math.max(manageDeniedAt.current, itemDeniedAt.current.get(record.id) ?? 0)
    return issued < deniedAt && record.can_manage !== false ? { ...record, can_manage: false } : record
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
        for (const record of fresh) next[record.id] = { state: 'ready', record, ticket }
        return next
      })
    },
    [putItems, claim],
  )

  /**
   * 收回管理權限：內容還看得到，但後端已經說不能管理。直接改快取裡的 can_manage，
   * 編輯、提前下架、刪除的入口與寫入前的檢查都看它；之後要等較晚發出的成功回應才會恢復，重讀失敗時維持收回。
   * ticket 是收到這個答覆時取的序號。快取裡沒有的、已經收回過的不必改，但較早發出的回應晚到時一樣不能放回管理權限（見 guard）。
   */
  const strip = useCallback(
    (ids: string[], ticket: number) => {
      const targets = ids.filter((id) => {
        const item = itemsRef.current[id]
        return item?.state === 'ready' && item.record && item.record.can_manage !== false && claim(id, ticket)
      })
      if (targets.length === 0) return
      putItems((current) => {
        const next = { ...current }
        for (const id of targets) {
          const item = current[id]
          if (item?.record) next[id] = { state: 'ready', record: { ...item.record, can_manage: false }, ticket }
        }
        return next
      })
    },
    [claim, putItems],
  )
  /** 後端拒絕管理某一則公告 */
  const revoke = useCallback(
    (id: string, ticket: number) => {
      itemDeniedAt.current.set(id, ticket)
      strip([id], ticket)
    },
    [strip],
  )
  /** 公告管理的清單被拒絕：目前的身分不能管理公告，已經讀到的每一則都收回 */
  const revokeAll = useCallback(
    (ticket: number) => {
      manageDeniedAt.current = ticket
      strip(Object.keys(itemsRef.current), ticket)
    },
    [strip],
  )

  /** 剛讀到的清單裡，有沒有哪一則在單則快取已經有更晚發出、而且不同的答覆：有的話這份清單要再讀一次 */
  const outdated = useCallback(
    (rows: Announcement[], ticket: number) => rows.some((row) => newerInCache(row, ticket, itemsRef.current)),
    [],
  )

  /** 讀一次公告區的清單；回傳 true 表示讀到的清單比單則快取舊，要再讀一次 */
  const readBoard = useCallback(async (): Promise<boolean> => {
    const ticket = ++sequence.current
    tickets.current.board = ticket
    inFlight.current.board = { ticket, key: '' }
    const from = epoch.current
    const stale = () => ticket !== tickets.current.board || from !== epoch.current
    try {
      const fetched = await api.fetchBoard()
      if (stale()) return false
      const list = fetched.map((record) => guard(record, ticket))
      putBoard(() => ({ state: 'ready', items: list, ticket }))
      remember(list, ticket)
      return outdated(list, ticket)
    } catch (error) {
      if (stale()) return false
      // 後端明確拒絕：清掉清單。其他失敗（連不上）在讀到過之後保留畫面上的資料
      if (isDenied(error)) putBoard(() => ({ state: 'error', items: [], ticket, denied: true }))
      else putBoard((current) => (current.state === 'ready' ? current : { state: 'error', items: [], ticket: 0 }))
      return false
    } finally {
      // 只清自己的標記：之後發出的讀取還在進行
      if (inFlight.current.board?.ticket === ticket) inFlight.current.board = null
    }
  }, [remember, putBoard, outdated, guard])

  const loadBoard = useCallback(
    async (poll = false) => {
      // 定時重讀：上一次還沒回來就不再發，否則回應慢於 30 秒時每一次都被下一次取代
      if (poll && inFlight.current.board) return
      // 晚到的清單比單則快取舊：再讀一次（這一次比快取晚發出，不會再重複）
      if (await readBoard()) await readBoard()
    },
    [readBoard],
  )

  /** 讀一次公告管理或歷史公告目前條件的那一頁；回傳 true 表示讀到的清單比單則快取舊，要再讀一次 */
  const readPage = useCallback(
    async (scope: PagedScope): Promise<boolean> => {
      let query: Query = queries.current[scope]
      let key = keyOf(query)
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
        if (stale()) return false
        // 這一頁已經沒有資料（例如最後一頁的公告被刪掉）：改讀最後一頁
        if (result.rows.length === 0 && result.total > 0 && query.page > result.pageCount) {
          query = { ...query, page: result.pageCount }
          key = keyOf(query)
          inFlight.current[scope] = { ticket, key }
          queries.current = { ...queries.current, [scope]: query }
          if (scope === 'manage') setManageQueryState(query as ManageQuery)
          else setHistoryQueryState(query as HistoryQuery)
          result = await fetchPage(query)
          if (stale()) return false
        }
        // 篩選後沒有結果時，另外確認「不看篩選」有沒有公告，才能分辨「目前沒有公告」與「查無符合的公告」
        let hasAny = result.total > 0
        if (!hasAny && isFiltered(query)) {
          const defaults = scope === 'manage' ? DEFAULT_MANAGE_QUERY : DEFAULT_HISTORY_QUERY
          hasAny = (await fetchPage(defaults)).total > 0
          if (stale()) return false
        }
        const rows = result.rows.map((record) => guard(record, ticket))
        putPages((current) => ({ ...current, [scope]: { key, failed: false, ...result, rows, hasAny, ticket } }))
        remember(rows, ticket)
        return outdated(rows, ticket)
      } catch (error) {
        if (stale()) return false
        putPages((current) => {
          // 後端明確拒絕：清掉這份清單
          if (isDenied(error)) return { ...current, [scope]: { key, failed: true, denied: true } }
          // 同一組條件讀到過之後的重讀失敗（連不上）：保留畫面上的資料，記下這份結果可能已經過時
          const shown = current[scope]
          return shown && shown.key === key && !shown.failed
            ? { ...current, [scope]: { ...shown, refreshFailed: true } }
            : { ...current, [scope]: { key, failed: true } }
        })
        // 公告管理被拒絕：目前的身分已經不能管理公告，先前讀到的管理權限都不能再用。
        // 序號在收到拒絕時取：這之前發出的請求（包含比這次清單晚發出的）回來時都不能放回管理權限
        if (scope === 'manage' && isDenied(error)) revokeAll(++sequence.current)
        return false
      } finally {
        if (inFlight.current[scope]?.ticket === ticket) inFlight.current[scope] = null
      }
    },
    [remember, putPages, outdated, revokeAll, guard],
  )

  const loadPage = useCallback(
    async (scope: PagedScope, poll = false) => {
      if (watchers.current[scope] === 0) return
      // 定時重讀：同一組條件的讀取還沒回來就不再發
      if (poll && inFlight.current[scope]?.key === keyOf(queries.current[scope])) return
      if ((await readPage(scope)) && watchers.current[scope] > 0) await readPage(scope)
    },
    [readPage],
  )

  /**
   * 採用後端對某一則公告的答覆（record 為 null 是已不存在或看不到）：寫進單則快取，
   * 畫面上的清單如果還列著這一則的舊內容，重讀那份清單（清單顯示時已經先套用這份答覆，重讀是讓後端校正筆數、排序與分頁）。
   */
  const adopt = useCallback(
    (id: string, record: Announcement | null, ticket: number) => {
      claim(id, ticket)
      putItems((current) => ({ ...current, [id]: record ? { state: 'ready', record, ticket } : { state: 'missing', ticket } }))
      const behind = (rows: Announcement[], listTicket: number) =>
        listTicket < ticket && rows.some((row) => row.id === id && (!record || !sameRecord(row, record)))
      const shown = boardRef.current
      if (shown.state === 'ready' && behind(shown.items, shown.ticket)) void loadBoard()
      for (const scope of ['manage', 'history'] as const) {
        const page = pagesRef.current[scope]
        if (page && !page.failed && behind(page.rows, page.ticket)) void loadPage(scope)
      }
    },
    [claim, putItems, loadBoard, loadPage],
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
        adopt(id, record && guard(record, ticket), ticket)
      } catch {
        if (stale()) return
        // 讀到過、或已經確認不存在之後的重讀失敗：保留原本的內容與狀態（連不上不代表公告又出現了）
        putItems((current) =>
          current[id]?.state === 'ready' || current[id]?.state === 'missing'
            ? current
            : { ...current, [id]: { state: 'error', record: current[id]?.record, ticket: current[id]?.ticket ?? 0 } },
        )
      } finally {
        if (itemInFlight.current.get(id) === ticket) itemInFlight.current.delete(id)
      }
    },
    [putItems, adopt, guard],
  )

  /**
   * 重新讀取目前畫面用到的資料：三份清單與所有宣告需要的單則公告
   * （沒有選取的詳情頁籤也讀，公告到期、被下架或看不到之後頁籤才會跟著消失）。
   * poll：定時重讀——同樣的讀取還沒回來時跳過。
   */
  const refresh = useCallback(
    ({ poll = false }: { poll?: boolean } = {}) => {
      void loadBoard(poll)
      void loadPage('manage', poll)
      void loadPage('history', poll)
      for (const id of [...wanted.current.keys()]) void loadItem(id, poll)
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
      // 拒絕紀錄是前一位的：不影響這一位
      manageDeniedAt.current = 0
      itemDeniedAt.current.clear()
      lookup.current = api.createDepartmentLookup()
      queries.current = { manage: DEFAULT_MANAGE_QUERY, history: DEFAULT_HISTORY_QUERY }
      setManageQueryState(DEFAULT_MANAGE_QUERY)
      setHistoryQueryState(DEFAULT_HISTORY_QUERY)
      writes.current = new Map()
      putBoard(() => EMPTY_BOARD)
      putPages(() => ({ manage: null, history: null }))
      putItems(() => ({}))
      loadedFor.current = userId
      refresh()
      return
    }
    loadedFor.current = userId
    void loadBoard()
  }, [userId, loadBoard, refresh, putItems, putBoard, putPages])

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

  // 畫面上的清單比單則快取舊（別份清單或寫入帶回了較新的內容）：再讀一次，讓後端校正有哪幾則、筆數與分頁。
  // 已經在讀就不重複發；重讀失敗過就不再自己重試（等定時重讀或使用者按重新載入），頁面會提示清單可能不是最新的
  useEffect(() => {
    for (const scope of ['manage', 'history'] as const) {
      const data = pages[scope]
      if (!data || data.failed || data.refreshFailed || inFlight.current[scope]) continue
      if (data.rows.some((row) => newerInCache(row, data.ticket, items))) void loadPage(scope)
    }
  }, [pages, items, loadPage])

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
        putPages((current) => ({ ...current, [scope]: null }))
      }
    },
    [loadPage, putPages],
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

  const { role, department } = currentUser
  const value = useMemo<AnnouncementsContextValue>(() => {
    const statusOf = (record: Announcement) => getAnnouncementStatus(record, now)
    /** 目前條件的一頁：條件換了之後還沒讀到新的結果時是 loading，不顯示上一組條件的資料 */
    const viewOf = (data: PageData | null, query: Query, fits: (record: Announcement) => boolean): PageView => {
      const empty = { rows: [], total: 0, page: query.page, pageCount: 1, hasAny: false }
      if (!data || data.key !== keyOf(query)) return { state: 'loading', ...empty }
      if (data.failed) return { state: 'error', ...empty, denied: data.denied }
      const rows = overlay(data.rows, data.ticket, items, fits)
      const removed = data.rows.length - rows.length
      if (removed === 0) return { state: 'ready', rows, total: data.total, page: data.page, pageCount: data.pageCount, hasAny: data.hasAny }
      // 有公告因為較新的單則內容而移除：後端的筆數還算著它們，先扣掉（每次都從清單原本的筆數算，不會重複扣）。
      // 重讀清單成功後由後端校正；重讀失敗時告訴頁面這份清單可能不是最新的
      const total = Math.max(rows.length, data.total - removed)
      // 這一頁空了、其他頁還有：要顯示的是別頁的公告，這裡沒有。重讀回來之前是載入中，重讀失敗時請使用者重新載入
      if (rows.length === 0 && total > 0) return { state: data.refreshFailed ? 'error' : 'loading', ...empty }
      return {
        state: 'ready',
        rows,
        total,
        page: data.page,
        pageCount: total === 0 ? 1 : data.pageCount,
        // 筆數是推算的，後端還沒確認剩幾頁：頁碼先不給按（原本的最後一頁可能已經不存在）
        pagingPending: true,
        // 沒有篩選時，清單空了就是沒有任何公告；有篩選時沿用後端先前的答覆
        hasAny: total > 0 || (isFiltered(query) && data.hasAny),
        outdated: data.refreshFailed === true,
      }
    }
    // 公告區：已發布，而且發給自己（全公司、自己的部門；管理員看得到所有部門）——和後端的條件相同
    const boardItems = overlay(
      board.items,
      board.ticket,
      items,
      (record) =>
        statusOf(record) === 'published' && (role === 'admin' || record.scope === 'company' || record.department_id === department),
    )
    /** 寫入之後：丟棄寫入前發出的讀取，全部重新讀取 */
    const afterWrite = () => {
      setNow(new Date())
      refresh()
    }
    /** 寫入的結果回來了：這一則在這之前發出的讀取都是寫入前的內容，之後回來也不採用。回傳這次結果的序號 */
    const written = (id: string) => {
      const ticket = ++sequence.current
      itemTickets.current.set(id, ticket)
      return ticket
    }
    /** 送出一筆寫入：回傳它是這一則的第幾筆 */
    const beginWrite = (id: string) => {
      const entry = writes.current.get(id) ?? { sent: 0, applied: 0 }
      writes.current.set(id, entry)
      entry.sent += 1
      return entry.sent
    }
    /** 寫入成功回來：同一則比它晚送出的寫入已經回來時回傳 false，它帶回的內容是較舊的，不寫進快取 */
    const isLatestWrite = (id: string, order: number) => {
      const entry = writes.current.get(id)
      if (!entry || order < entry.applied) return false
      entry.applied = order
      return true
    }
    const CANCELLED = { ok: false, reason: 'cancelled' } as const
    /**
     * 後端拒絕了管理操作：當下就更新快取，不等接著的重讀（重讀失敗時畫面不能繼續沿用舊的內容與管理權限）。
     * 已不存在或看不到：這一則變成 missing，各清單裡也不再顯示；還看得到但不能管理：收回管理權限。
     */
    const rejected = (id: string, cause: 'missing' | 'forbidden' | undefined) => {
      if (!cause) return
      const ticket = ++sequence.current
      if (cause === 'missing') adopt(id, null, ticket)
      else revoke(id, ticket)
    }
    /** 已經知道這一則不存在、看不到或不能管理：提前下架與刪除不發請求（還沒讀到的照常交給後端判斷） */
    const notManageable = (id: string) => {
      const entry = itemsRef.current[id]
      return entry?.state === 'missing' || (entry?.record !== undefined && !canManageAnnouncement(user.current, entry.record))
    }
    return {
      now,
      trustLocalClock: false,
      watch,
      reload: (scope) => {
        if (scope === 'board') {
          putBoard((current) => (current.state === 'error' ? EMPTY_BOARD : current))
          void loadBoard()
          return
        }
        // 讀取失敗、或保留著的結果可能已經過時：回到載入中，讀到新的才顯示
        putPages((current) => {
          const shown = current[scope]
          return shown && (shown.failed || shown.refreshFailed) ? { ...current, [scope]: null } : current
        })
        void loadPage(scope)
      },
      board: { state: board.state, items: boardItems, denied: board.denied },
      announcements: boardItems,
      loadFailed: board.state === 'error',
      manageQuery,
      // 公告是否已下架以後端為準（管理清單本來就只有未下架的），不用這台電腦的時間再篩一次
      manage: viewOf(
        pages.manage,
        manageQuery,
        (record) =>
          statusOf(record) !== 'expired' &&
          (manageQuery.status === 'all' || statusOf(record) === manageQuery.status) &&
          inRegion(record, manageQuery.region) &&
          matchesSearch(record, manageQuery.search),
      ),
      setManageQuery: (patch) => setQuery('manage', patch),
      historyQuery,
      history: viewOf(
        pages.history,
        historyQuery,
        (record) => statusOf(record) === 'expired' && inRegion(record, historyQuery.region) && matchesSearch(record, historyQuery.search),
      ),
      setHistoryQuery: (patch) => setQuery('history', patch),
      watchAnnouncement,
      getAnnouncement: (id) => (items[id]?.state === 'missing' ? undefined : items[id]?.record),
      announcementState: (id) => items[id]?.state ?? 'loading',
      reloadAnnouncement: (id) => {
        putItems((current) => (current[id]?.state === 'error' ? { ...current, [id]: { ...current[id], state: 'loading' } } : current))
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
        const sentAt = sequence.current
        const result = await api.createAnnouncement(values, { lookup: lookup.current, signal: options?.signal })
        // 結果回來時登入者已經換人：不寫進這一位的快取、不重讀、不顯示結果
        if (from !== epoch.current) return CANCELLED
        // 序號在結果回來時才取（written），管理權限則看送出的時間：送出之後才被拒絕的話，這個結果不能當成可以管理
        if (result.ok) remember([guard(result.created, sentAt)], written(result.created.id))
        // 無法確認有沒有完成、或送出之後才取消（後端可能已經建立）時也重讀：讓使用者看到實際的結果
        if (result.ok || (result.reason === 'failed' && result.uncertain) || (result.reason === 'cancelled' && result.sent)) afterWrite()
        return result
      },
      updateAnnouncement: async (id, form, options): Promise<UpdateResult> => {
        if (options?.signal?.aborted) return { ok: false, reason: 'cancelled' }
        const entry = itemsRef.current[id]
        const item = entry?.record
        // 還沒讀到、已不存在或看不到、後端說不能管理：不計算要送出的欄位，也不發請求
        if (!item || entry.state !== 'ready' || !canManageAnnouncement(user.current, item)) return UNAVAILABLE
        const status = getAnnouncementStatus(item, new Date())
        if (status === 'expired') return { ok: false, reason: 'expired' }
        const published = status === 'published'
        // 只套用表單實際改過的欄位（和 base 不同的），其餘沿用最新讀到的公告
        const merged = options?.base ? rebaseFormValues(form, options.base, announcementToForm(item)) : form
        if (published && !options?.onlyUnlocked && lockedFieldsChanged(item, merged)) return { ok: false, reason: 'locked_fields_changed' }
        // 只儲存內文與下架時間：公告已發布，或使用者已經確認只儲存這兩欄（後端說已發布、這邊還沒重讀到時也一樣）。
        // 鎖定欄位還原、欄位檢查、要送出的欄位都用同一個判斷，其他欄位一律不送
        const onlyUnlocked = published || options?.onlyUnlocked === true
        const values = onlyUnlocked ? keepLockedFields(merged, item) : merged
        const errors = validateAnnouncementForm(values, {
          now: null,
          mode: 'edit',
          original: item,
          originalIsPublished: onlyUnlocked,
          allowedDepartments: onlyUnlocked ? undefined : departmentOptions(user.current),
        })
        if (hasErrors(errors)) return { ok: false, reason: 'invalid', errors }
        const from = epoch.current
        const patch = api.changedFields(values, item, onlyUnlocked)
        if (Object.keys(patch).length === 0) {
          // 沒有改動：不發 PATCH。畫面上的內容可能已經過時，先向後端確認這一則還在、還能管理，才回報完成
          const ticket = ++sequence.current
          let latest: Announcement | null
          try {
            const fetched = await api.fetchAnnouncement(id)
            latest = fetched && guard(fetched, ticket)
          } catch {
            if (from !== epoch.current) return CANCELLED
            return { ok: false, reason: 'failed', message: '無法確認這則公告目前的狀態，沒有送出任何變更，請稍後再試' }
          }
          if (from !== epoch.current) return CANCELLED
          if (ticket >= (itemTickets.current.get(id) ?? 0)) adopt(id, latest, ticket)
          if (options?.signal?.aborted) return CANCELLED
          if (!latest || !canManageAnnouncement(user.current, latest)) return UNAVAILABLE
          if (getAnnouncementStatus(latest, new Date()) === 'expired') return { ok: false, reason: 'expired' }
          return { ok: true }
        }
        const order = beginWrite(id)
        const sentAt = sequence.current
        const result = await api.updateAnnouncement(id, patch, { lookup: lookup.current, signal: options?.signal })
        if (from !== epoch.current) return CANCELLED
        if (result.ok) {
          const ticket = written(id)
          // 同一則較晚送出的寫入已經回來：這一筆帶回的是較舊的內容，不寫進快取；接著的重讀會拿到後端最後的內容。
          // 送出之後才被拒絕管理的話，內容照用、管理權限不放回（見 guard）
          if (isLatestWrite(id, order) && result.updated) remember([guard(result.updated, sentAt)], ticket)
          afterWrite()
          return { ok: true }
        }
        // 後端說鎖定欄位被改（公告在送出前已經發布）：立即重讀這一則，不等下一次定時重讀
        if (result.reason === 'locked_fields_changed') void loadItem(id)
        if (result.reason === 'unavailable') rejected(id, result.cause)
        // 後端說已下架、已不存在、無法確認，或送出之後才取消（後端可能已經寫入）：重讀讓畫面跟上實際的狀態
        if (
          result.reason === 'expired' ||
          result.reason === 'unavailable' ||
          (result.reason === 'failed' && result.uncertain) ||
          (result.reason === 'cancelled' && result.sent)
        )
          afterWrite()
        return result
      },
      unpublishAnnouncement: async (id) => {
        if (notManageable(id)) return UNAVAILABLE
        const from = epoch.current
        const order = beginWrite(id)
        const result = await api.endAnnouncement(id)
        if (from !== epoch.current) return CANCELLED
        if (result.ok) {
          written(id)
          isLatestWrite(id, order)
        } else if (result.reason === 'unavailable') rejected(id, result.cause)
        if (result.ok || result.reason !== 'failed' || result.uncertain) afterWrite()
        return result
      },
      deleteAnnouncement: async (id) => {
        if (notManageable(id)) return UNAVAILABLE
        const from = epoch.current
        const order = beginWrite(id)
        const result = await api.deleteAnnouncement(id)
        if (from !== epoch.current) return CANCELLED
        if (result.ok) {
          const ticket = written(id)
          isLatestWrite(id, order)
          putItems((current) => ({ ...current, [id]: { state: 'missing', ticket } }))
        } else if (result.reason === 'unavailable') rejected(id, result.cause)
        if (result.ok || result.reason !== 'failed' || result.uncertain) afterWrite()
        return result
      },
    }
  }, [
    now,
    role,
    department,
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
    adopt,
    revoke,
    guard,
    putItems,
    putBoard,
    putPages,
  ])

  return <AnnouncementsContext.Provider value={value}>{children}</AnnouncementsContext.Provider>
}
