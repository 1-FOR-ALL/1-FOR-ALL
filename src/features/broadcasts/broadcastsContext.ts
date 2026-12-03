import { createContext, useContext } from 'react'
import type { Broadcast } from './types'
import type { BroadcastFormValues } from './validation'

export interface BroadcastsContextValue {
  /** 目前時間，每 30 秒更新一次；畫面判斷狀態都用這個值 */
  now: Date
  /** 播放中＋排程中，依開始時間排序 */
  activeBroadcasts: Broadcast[]
  /** 播放中，依開始時間排序（廣播列用） */
  liveBroadcasts: Broadcast[]
  /** 已下線，依下線時間由新到舊 */
  historyBroadcasts: Broadcast[]
  getBroadcast: (id: string) => Broadcast | undefined
  createBroadcast: (values: BroadcastFormValues) => Broadcast
  replaceAndCreate: (replaceId: string, values: BroadcastFormValues) => Broadcast
  updateBroadcast: (id: string, values: BroadcastFormValues) => void
  endBroadcast: (id: string) => void
}

export const BroadcastsContext = createContext<BroadcastsContextValue | null>(null)

export function useBroadcasts(): BroadcastsContextValue {
  const value = useContext(BroadcastsContext)
  if (!value) throw new Error('useBroadcasts 必須在 <BroadcastsProvider> 裡使用')
  return value
}
