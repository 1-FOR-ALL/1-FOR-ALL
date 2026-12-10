import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { BroadcastsContext, type BroadcastsContextValue } from './broadcastsContext'
import { createSeedBroadcasts } from './seed'
import { readStorage, writeStorage } from './safeStorage'
import { recordExpired } from './status'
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

/** 廣播 mock 資料層：全站共用（廣播列與管理頁讀同一份），資料存在 localStorage；封鎖儲存時只存在記憶體 */
export function BroadcastsProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const [now, setNow] = useState(() => new Date())
  const [initial] = useState(() => {
    const raw = readStorage('localStorage', STORAGE_KEY)
    return { raw, list: loadBroadcasts(raw, new Date()) }
  })
  const [broadcasts, setBroadcasts] = useState(initial.list)
  /** 記憶體中的最新清單：封鎖儲存或寫入失敗時，存檔不是最新的，改用這份 */
  const latest = useRef(initial.list)
  /** latest 所根據的存檔內容；存檔和它不同，代表其他分頁改過 */
  const synced = useRef(initial.raw)

  /**
   * 套用一次變更並立即保存。存檔被其他分頁改過時，先讀出最新資料再套用，
   * 只把這一次的變更寫回，避免用本分頁的舊清單整份蓋掉其他分頁的修改。
   * 存檔沒被改過時沿用記憶體的清單，上一次寫入失敗（例如容量已滿）的變更才不會被舊存檔蓋回。
   */
  const apply = useCallback((change: (list: Broadcast[]) => Broadcast[]) => {
    const raw = readStorage('localStorage', STORAGE_KEY)
    const base = raw !== synced.current ? (parseBroadcasts(raw) ?? latest.current) : latest.current
    const next = change(base)
    latest.current = next
    setBroadcasts(next)
    const serialized = JSON.stringify(next)
    if (serialized === raw) {
      synced.current = raw
      return
    }
    // 寫入失敗時維持原本的對照，下次操作仍會沿用記憶體的清單
    synced.current = writeStorage('localStorage', STORAGE_KEY, serialized) ? serialized : raw
  }, [])

  // 第一次載入時保存範例資料，或補記已到期的廣播
  useEffect(() => {
    apply((list) => recordExpired(list, new Date()))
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
      const next = new Date()
      setNow(next)
      apply((list) => recordExpired(list, next))
    }, TICK_MS)
    return () => clearInterval(timer)
  }, [apply])

  const value = useMemo<BroadcastsContextValue>(() => {
    return {
      now,
      activeBroadcasts: store.selectActive(broadcasts, now),
      liveBroadcasts: store.selectLive(broadcasts, now),
      historyBroadcasts: store.selectHistory(broadcasts, now),
      getBroadcast: (id) => broadcasts.find((item) => item.id === id),
      publishBroadcast: (values, replaceId) => {
        // 上限與取代對象在 apply 回呼內判斷：用回呼收到的最新清單（含其他分頁的修改）與同一個 now
        const at = new Date()
        let result: store.PublishResult = { ok: false, reason: 'limit_reached' }
        apply((list) => {
          result = store.publishBroadcast(list, values, { now: at, userId: currentUser.id }, replaceId)
          return result.ok ? result.list : list
        })
        setNow(at)
        return result
      },
      updateBroadcast: (id, values, base) => {
        // 是否仍可編輯、實際存入的開始時間與欄位規則，都在 apply 回呼內用最新清單與同一個 now 判斷
        const at = new Date()
        let result: store.UpdateResult = { ok: false, reason: 'not_editable' }
        apply((list) => {
          result = store.updateBroadcast(list, id, values, at, base)
          return result.ok ? result.list : list
        })
        setNow(at)
        return result
      },
      endBroadcast: (id) => {
        // 是否仍有效在 apply 回呼內用最新清單判斷，已下線時保留原下線紀錄
        const at = new Date()
        let result: store.EndResult = { ok: false, reason: 'already_ended' }
        apply((list) => {
          result = store.endBroadcast(list, id, at)
          return result.ok ? result.list : list
        })
        setNow(at)
        return result
      },
    }
  }, [broadcasts, now, currentUser.id, apply])

  return <BroadcastsContext.Provider value={value}>{children}</BroadcastsContext.Provider>
}
