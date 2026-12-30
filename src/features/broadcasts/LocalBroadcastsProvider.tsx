import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import {
  BroadcastsContext,
  type BroadcastsContextValue,
  type EndOutcome,
  type PublishOutcome,
  type UpdateOutcome,
} from './broadcastsContext'
import { filterHistory, scopeHistory } from './history'
import { createSeedBroadcasts } from './seed'
import { readStorage, writeStorage } from './safeStorage'
import { recordExpired } from './status'
import { withStorageLock } from './storageLock'
import * as store from './store'
import type { Broadcast } from './types'

const STORAGE_KEY = 'eip.broadcasts'
/** 到期檢查間隔 */
const TICK_MS = 30_000

function isBroadcastArray(value: unknown): value is Broadcast[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.message === 'string' &&
        typeof item.start_at === 'string' &&
        typeof item.end_at === 'string',
    )
  )
}

/** 解析存檔；沒有存檔或內容無法解析時回傳 null */
function parseBroadcasts(raw: string | null): Broadcast[] | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return isBroadcastArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** 讀取存檔；沒有存檔、無法解析或封鎖儲存時，改用以現在時間產生的範例資料 */
function loadBroadcasts(raw: string | null, now: Date): Broadcast[] {
  const saved = parseBroadcasts(raw)
  return saved ? recordExpired(saved, now) : createSeedBroadcasts(now)
}

/** 三份清單都在記憶體裡，沒有讀取中或讀取失敗 */
const READY = { live: 'ready', manage: 'ready', history: 'ready' } as const
const noWatch = () => () => {}
const noReload = () => {}

/** 示範模式的廣播資料層（沒有設定後端網址時）：資料存在 localStorage；封鎖儲存時只存在記憶體 */
/** 示範模式的寫入立即完成，沒有「結果還沒回來」的廣播 */
const NOT_ENDING: ReadonlySet<string> = new Set()

export function LocalBroadcastsProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const [now, setNow] = useState(() => new Date())
  const [initial] = useState(() => {
    const raw = readStorage('localStorage', STORAGE_KEY)
    return { raw, list: loadBroadcasts(raw, new Date()) }
  })
  const [broadcasts, setBroadcasts] = useState(initial.list)
  const [historyQuery, setHistoryQuery] = useState('')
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
  const apply = useCallback(<T,>(change: (list: Broadcast[], at: Date) => { list: Broadcast[]; result: T }): Promise<T> => {
    return withStorageLock(STORAGE_KEY, () => {
      const raw = readStorage('localStorage', STORAGE_KEY)
      const base = raw !== synced.current ? (parseBroadcasts(raw) ?? latest.current) : latest.current
      // 拿到鎖之後才取現在時間：判斷與寫入用同一個 now
      const at = new Date()
      const { list: next, result } = change(base, at)
      latest.current = next
      setBroadcasts(next)
      setNow(at)
      const serialized = JSON.stringify(next)
      if (serialized === raw) synced.current = raw
      // 寫入失敗時維持原本的對照，下次操作仍會沿用記憶體的清單
      else synced.current = writeStorage('localStorage', STORAGE_KEY, serialized) ? serialized : raw
      return result
    })
  }, [])

  // 第一次載入時保存範例資料，或補記已到期的廣播
  useEffect(() => {
    void apply((list, at) => ({ list: recordExpired(list, at), result: null }))
  }, [apply])

  // 其他分頁修改廣播時，同步成最新資料
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return
      const saved = parseBroadcasts(event.newValue)
      if (!saved) return
      const at = new Date()
      const next = recordExpired(saved, at)
      synced.current = event.newValue
      latest.current = next
      setBroadcasts(next)
      // 一併更新現在時間，剛結束或上線的廣播才會立即反映
      setNow(at)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    const timer = setInterval(() => {
      void apply((list, at) => ({ list: recordExpired(list, at), result: null }))
    }, TICK_MS)
    return () => clearInterval(timer)
  }, [apply])

  const value = useMemo<BroadcastsContextValue>(() => {
    // 歷史廣播可見範圍：管理員看全部，主管只看自己建立的
    const history = scopeHistory(store.selectHistory(broadcasts, now), currentUser)
    return {
      now,
      trustLocalClock: true,
      endingIds: NOT_ENDING,
      activeBroadcasts: store.selectActive(broadcasts, now),
      liveBroadcasts: store.selectLive(broadcasts, now),
      historyBroadcasts: filterHistory(history, historyQuery),
      hasHistory: history.length > 0,
      historyQuery,
      setHistoryQuery,
      historySearch: 'ready',
      getBroadcast: (id) => broadcasts.find((item) => item.id === id),
      loadState: READY,
      watch: noWatch,
      reload: noReload,
      // 以下三個操作的判斷都在 apply 回呼內做：用回呼收到的最新清單（含其他分頁的修改）與同一個 now
      // signal 已 abort（使用者在排隊期間離開表單）時不寫入
      publishBroadcast: (values, { mode, replaceId, signal }) =>
        apply<PublishOutcome>((list, at) => {
          if (signal?.aborted) return { list, result: store.CANCELLED }
          const result = store.publishBroadcast(list, values, { now: at, userId: currentUser.id }, replaceId, mode)
          return result.ok ? { list: result.list, result: { ok: true, created: result.created } } : { list, result }
        }),
      updateBroadcast: (id, values, base, signal) =>
        apply<UpdateOutcome>((list, at) => {
          if (signal?.aborted) return { list, result: store.CANCELLED }
          const result = store.updateBroadcast(list, id, values, at, base)
          if (result.ok) return { list: result.list, result: { ok: true } }
          return { list, result: result.reason === 'invalid' ? { ok: false, reason: 'invalid', errors: result.errors } : result }
        }),
      endBroadcast: (id) =>
        apply<EndOutcome>((list, at) => {
          const result = store.endBroadcast(list, id, at)
          return result.ok ? { list: result.list, result: { ok: true } } : { list, result }
        }),
    }
  }, [broadcasts, now, currentUser, historyQuery, apply])

  return <BroadcastsContext.Provider value={value}>{children}</BroadcastsContext.Provider>
}
