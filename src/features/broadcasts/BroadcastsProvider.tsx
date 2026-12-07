import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { BroadcastsContext, type BroadcastsContextValue } from './broadcastsContext'
import { createSeedBroadcasts } from './seed'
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

/** 讀取存檔；沒有存檔或內容無法解析時，改用以現在時間產生的範例資料 */
function loadBroadcasts(now: Date): Broadcast[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (isBroadcastArray(parsed)) return recordExpired(parsed, now)
    }
  } catch {
    // 存檔壞掉時忽略，改用範例資料
  }
  return createSeedBroadcasts(now)
}

/** 廣播 mock 資料層：全站共用（廣播列與管理頁讀同一份），資料存在 localStorage */
export function BroadcastsProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const [now, setNow] = useState(() => new Date())
  const [broadcasts, setBroadcasts] = useState(() => loadBroadcasts(new Date()))

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(broadcasts))
  }, [broadcasts])

  useEffect(() => {
    const timer = setInterval(() => {
      const next = new Date()
      setNow(next)
      setBroadcasts((list) => recordExpired(list, next))
    }, TICK_MS)
    return () => clearInterval(timer)
  }, [])

  const value = useMemo<BroadcastsContextValue>(() => {
    // 每次操作都用當下時間，避免與 30 秒更新一次的 now 相差太多
    const context = () => ({ now: new Date(), userId: currentUser.id })
    return {
      now,
      activeBroadcasts: store.selectActive(broadcasts, now),
      liveBroadcasts: store.selectLive(broadcasts, now),
      historyBroadcasts: store.selectHistory(broadcasts, now),
      getBroadcast: (id) => broadcasts.find((item) => item.id === id),
      createBroadcast: (values) => {
        const result = store.createBroadcast(broadcasts, values, context())
        setBroadcasts(result.list)
        setNow(new Date())
        return result.created
      },
      replaceAndCreate: (replaceId, values) => {
        const result = store.replaceAndCreate(broadcasts, replaceId, values, context())
        setBroadcasts(result.list)
        setNow(new Date())
        return result.created
      },
      updateBroadcast: (id, values) => {
        setBroadcasts(store.updateBroadcast(broadcasts, id, values, new Date()))
        setNow(new Date())
      },
      endBroadcast: (id) => {
        setBroadcasts(store.endBroadcast(broadcasts, id, 'ended_early', new Date()))
        setNow(new Date())
      },
    }
  }, [broadcasts, now, currentUser.id])

  return <BroadcastsContext.Provider value={value}>{children}</BroadcastsContext.Provider>
}
