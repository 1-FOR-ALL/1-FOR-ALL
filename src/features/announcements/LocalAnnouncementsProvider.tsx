import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { withStorageLock } from '../broadcasts/storageLock'
import {
  AnnouncementsContext,
  DEFAULT_HISTORY_QUERY,
  DEFAULT_MANAGE_QUERY,
  type AnnouncementsContextValue,
  type CreateResult,
  type HistoryQuery,
  type ManageQuery,
  type ManageResult,
  type PageView,
  type UpdateResult,
} from './announcementsContext'
import {
  canManage,
  canSee,
  canSeeHistory,
  departmentOptions,
  filterHistory,
  filterManageList,
  getAnnouncementStatus,
  paginate,
} from './logic'
import { readStorage, writeStorage } from './safeStorage'
import { createSeedAnnouncements } from './seed'
import * as store from './store'
import { PAGE_SIZE, type Announcement } from './types'
import { announcementToForm, rebaseFormValues } from './useAnnouncementForm'
import { validateAnnouncementForm, type AnnouncementFormErrors, type AnnouncementFormValues } from './validation'

const hasErrors = (errors: AnnouncementFormErrors) => Object.keys(errors).length > 0

/** 已發布後鎖定的表單欄位改回最新公告的值：只儲存內文與下架時間時，草稿裡這些欄位的修改（含清空）都不採用 */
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

const STORAGE_KEY = 'eip.announcements'
/** 到期檢查間隔 */
const TICK_MS = 30_000

function isAnnouncementArray(value: unknown): value is Announcement[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.content === 'string' &&
        typeof item.publish_at === 'string' &&
        typeof item.expire_at === 'string',
    )
  )
}

/** 解析存檔；沒有存檔或內容無法解析時回傳 null */
function parseAnnouncements(raw: string | null): Announcement[] | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return isAnnouncementArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** 讀取存檔；沒有存檔、無法解析或封鎖儲存時，改用以現在時間產生的範例資料 */
function loadAnnouncements(raw: string | null, now: Date): Announcement[] {
  return parseAnnouncements(raw) ?? createSeedAnnouncements(now)
}

/** 篩選後的清單切成目前這一頁 */
function pageOf(filtered: Announcement[], page: number, hasAny: boolean): PageView {
  const paged = paginate(filtered, page, PAGE_SIZE)
  return { state: 'ready', rows: paged.rows, total: filtered.length, page: paged.page, pageCount: paged.pageCount, hasAny }
}

/** 改查詢條件：改了頁碼以外的條件而沒有指定頁碼時回到第 1 頁 */
function patchQuery<Q extends { page: number }>(query: Q, patch: Partial<Q>): Q {
  const next = { ...query, ...patch }
  const filterChanged = (Object.keys(patch) as (keyof Q)[]).some((key) => key !== 'page' && patch[key] !== query[key])
  if (filterChanged && patch.page === undefined) next.page = 1
  return next
}

/** 示範模式的公告資料層：公告管理與公告區讀同一份，資料存在 localStorage；封鎖儲存時只存在記憶體 */
export function LocalAnnouncementsProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  /** 目前使用者：寫入在排隊期間切換身分時，拿到鎖之後要用當下的使用者檢查權限，不能沿用按下按鈕時的 */
  const user = useRef(currentUser)
  useLayoutEffect(() => {
    user.current = currentUser
  }, [currentUser])
  const [now, setNow] = useState(() => new Date())
  const [initial] = useState(() => {
    const raw = readStorage('localStorage', STORAGE_KEY)
    return { raw, list: loadAnnouncements(raw, new Date()) }
  })
  const [announcements, setAnnouncements] = useState(initial.list)
  /** 記憶體中的最新清單：封鎖儲存或寫入失敗時，存檔不是最新的，改用這份 */
  const latest = useRef(initial.list)
  /** latest 所根據的存檔內容；存檔和它不同，代表其他分頁改過 */
  const synced = useRef(initial.raw)

  /**
   * 套用一次變更並立即保存，回傳變更的結果。存檔被其他分頁改過時，先讀出最新資料再套用，
   * 只把這一次的變更寫回，避免用本分頁的舊清單整份蓋掉其他分頁的修改。
   * 存檔沒被改過時沿用記憶體的清單，上一次寫入失敗（例如容量已滿）的變更才不會被舊存檔蓋回。
   * 整段「讀取 → 套用 → 寫回」在跨分頁的鎖內執行：兩個分頁同時儲存時依序完成，兩邊的變更都會保留。
   */
  const apply = useCallback(<T,>(change: (list: Announcement[], at: Date) => { list: Announcement[]; result: T }): Promise<T> => {
    return withStorageLock(STORAGE_KEY, () => {
      const raw = readStorage('localStorage', STORAGE_KEY)
      const base = raw !== synced.current ? (parseAnnouncements(raw) ?? latest.current) : latest.current
      // 拿到鎖之後才取現在時間：判斷與寫入用同一個 now
      const at = new Date()
      const { list: next, result } = change(base, at)
      latest.current = next
      setAnnouncements(next)
      setNow(at)
      const serialized = JSON.stringify(next)
      if (serialized === raw) synced.current = raw
      // 寫入失敗時維持原本的對照，下次操作仍會沿用記憶體的清單
      else synced.current = writeStorage('localStorage', STORAGE_KEY, serialized) ? serialized : raw
      return result
    })
  }, [])

  // 第一次載入時保存範例資料
  useEffect(() => {
    void apply((list) => ({ list, result: null }))
  }, [apply])

  // 其他分頁修改公告時，同步成最新資料
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return
      const saved = parseAnnouncements(event.newValue)
      if (!saved) return
      synced.current = event.newValue
      latest.current = saved
      setAnnouncements(saved)
      // 一併更新現在時間，剛被下架或發布的公告才會立即反映
      setNow(new Date())
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK_MS)
    return () => clearInterval(timer)
  }, [])

  const [manageQuery, setManageQuery] = useState<ManageQuery>(DEFAULT_MANAGE_QUERY)
  const [historyQuery, setHistoryQuery] = useState<HistoryQuery>(DEFAULT_HISTORY_QUERY)
  /** 各清單有幾個頁面在用；沒有頁面使用時把查詢條件還原成預設值 */
  const watchers = useRef({ board: 0, manage: 0, history: 0 })

  // watch 的身分要固定：頁面用它當 effect 的相依，每次重繪都換新的話會一直取消再宣告，把查詢條件還原掉
  const watch = useCallback<AnnouncementsContextValue['watch']>((scope) => {
    watchers.current[scope] += 1
    return () => {
      watchers.current[scope] -= 1
      if (watchers.current[scope] > 0) return
      if (scope === 'manage') setManageQuery(DEFAULT_MANAGE_QUERY)
      if (scope === 'history') setHistoryQuery(DEFAULT_HISTORY_QUERY)
    }
  }, [])
  const watchAnnouncement = useCallback<AnnouncementsContextValue['watchAnnouncement']>(() => () => {}, [])

  const value = useMemo<AnnouncementsContextValue>(() => {
    /** 提前下架、刪除寫入前的檢查：用最新公告（含其他分頁的修改）與拿到鎖當下的使用者重查管理權限，已下架的不再變動 */
    const checkManage = (list: Announcement[], id: string, at: Date): ManageResult => {
      const item = list.find((announcement) => announcement.id === id)
      if (!item || !canManage(user.current, item)) return { ok: false, reason: 'unavailable' }
      if (getAnnouncementStatus(item, at) === 'expired') return { ok: false, reason: 'expired' }
      return { ok: true }
    }
    const find = (id: string) => announcements.find((item) => item.id === id)
    return {
      now,
      trustLocalClock: true,
      watch,
      // 資料在瀏覽器裡，不會載入失敗；重新載入就是重讀存檔
      reload: () => {
        void apply(() => ({ list: loadAnnouncements(readStorage('localStorage', STORAGE_KEY), new Date()), result: null }))
      },
      // 公告區的內容頁籤、已發布與否由頁面篩選
      board: { state: 'ready', items: announcements },
      announcements,
      loadFailed: false,
      manageQuery,
      manage: pageOf(
        filterManageList(announcements, currentUser, now, manageQuery),
        manageQuery.page,
        announcements.some((item) => canSee(currentUser, item, now)),
      ),
      setManageQuery: (patch) => setManageQuery((query) => patchQuery(query, patch)),
      historyQuery,
      history: pageOf(
        filterHistory(announcements, currentUser, now, historyQuery),
        historyQuery.page,
        announcements.some((item) => canSeeHistory(currentUser, item, now)),
      ),
      setHistoryQuery: (patch) => setHistoryQuery((query) => patchQuery(query, patch)),
      // 整份公告都在記憶體裡，不需要另外讀取
      watchAnnouncement,
      getAnnouncement: find,
      announcementState: (id) => {
        const item = find(id)
        return item && canSee(currentUser, item, now) ? 'ready' : 'missing'
      },
      reloadAnnouncement: () => {},
      // 以下操作的檢查都在 apply 回呼內做：用回呼收到的最新清單（含其他分頁的修改）、同一個 now，以及拿到鎖當下的使用者（user.current）
      // signal 已 abort（使用者在排隊期間離開表單）時不寫入
      createAnnouncement: (values, mode, options) =>
        apply<CreateResult>((list, at) => {
          if (options?.signal?.aborted) return { list, result: { ok: false, reason: 'cancelled' } }
          // 重新發布：來源的歷史公告要仍存在，且目前使用者仍看得到
          if (options?.sourceId !== undefined) {
            const source = list.find((announcement) => announcement.id === options.sourceId)
            if (!source || !canSeeHistory(user.current, source, at)) return { list, result: { ok: false, reason: 'unavailable' } }
          }
          // 寫入前用目前使用者的權限再檢查（部門需在 departmentOptions 內）
          const errors = validateAnnouncementForm(values, { now: at, mode, allowedDepartments: departmentOptions(user.current) })
          if (hasErrors(errors)) return { list, result: { ok: false, reason: 'invalid', errors } }
          const written = store.createAnnouncement(list, values, { now: at, userId: user.current.id })
          return { list: written.list, result: { ok: true, created: written.created } }
        }),
      updateAnnouncement: (id, form, options) =>
        apply<UpdateResult>((list, at) => {
          const fail = (result: UpdateResult) => ({ list, result })
          if (options?.signal?.aborted) return fail({ ok: false, reason: 'cancelled' })
          const item = list.find((announcement) => announcement.id === id)
          if (!item || !canManage(user.current, item)) return fail({ ok: false, reason: 'unavailable' })
          const status = getAnnouncementStatus(item, at)
          // 已下架的公告不能再修改，舊草稿（例如改選立即發布）不能讓它重新上線
          if (status === 'expired') return fail({ ok: false, reason: 'expired' })
          const published = status === 'published'
          // 只套用表單實際改過的欄位（和 base 不同的），其餘沿用最新公告
          const merged = options?.base ? rebaseFormValues(form, options.base, announcementToForm(item)) : form
          if (published && !options?.onlyUnlocked && store.lockedFieldsChanged(item, merged)) {
            return fail({ ok: false, reason: 'locked_fields_changed' })
          }
          // 已發布時只會寫入內文與下架時間：鎖定欄位先換回最新公告的值，檢查的才是實際會寫入的內容
          const values = published ? keepLockedFields(merged, item) : merged
          const errors = validateAnnouncementForm(values, {
            now: at,
            mode: 'edit',
            original: item,
            originalIsPublished: published,
            // 已發布時範圍鎖定，依原公告的管理權限判斷；排程中可改範圍，部門需在允許清單內
            allowedDepartments: published ? undefined : departmentOptions(user.current),
          })
          if (hasErrors(errors)) return fail({ ok: false, reason: 'invalid', errors })
          return { list: store.updateAnnouncement(list, id, values, at), result: { ok: true } }
        }),
      unpublishAnnouncement: (id) =>
        apply<ManageResult>((list, at) => {
          const result = checkManage(list, id, at)
          return { list: result.ok ? store.unpublishAnnouncement(list, id, at) : list, result }
        }),
      deleteAnnouncement: (id) =>
        apply<ManageResult>((list, at) => {
          const result = checkManage(list, id, at)
          return { list: result.ok ? store.deleteAnnouncement(list, id) : list, result }
        }),
    }
  }, [announcements, now, apply, currentUser, manageQuery, historyQuery, watch, watchAnnouncement])

  return <AnnouncementsContext.Provider value={value}>{children}</AnnouncementsContext.Provider>
}
