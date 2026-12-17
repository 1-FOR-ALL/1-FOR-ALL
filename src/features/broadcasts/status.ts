import type { Broadcast, BroadcastStatus } from './types'

/**
 * 依目前時間計算廣播狀態：
 * 有 ended_at → ended；現在 ≥ end_at → ended；現在 < start_at → scheduled；其他 → live。
 */
export function getBroadcastStatus(broadcast: Broadcast, now: Date): BroadcastStatus {
  if (broadcast.ended_at) return 'ended'
  const time = now.getTime()
  if (time >= Date.parse(broadcast.end_at)) return 'ended'
  if (time < Date.parse(broadcast.start_at)) return 'scheduled'
  return 'live'
}

/**
 * 到期補記：已過 end_at 但還沒有 ended_at 的廣播，補上 ended_at = end_at、end_reason = expired。
 * 沒有任何變動時回傳原陣列（呼叫端可用 === 判斷是否需要存檔）。
 */
export function recordExpired(broadcasts: Broadcast[], now: Date): Broadcast[] {
  let changed = false
  const next = broadcasts.map((broadcast) => {
    if (broadcast.ended_at || now.getTime() < Date.parse(broadcast.end_at)) return broadcast
    changed = true
    return {
      ...broadcast,
      status: 'ended' as const,
      ended_at: broadcast.end_at,
      end_reason: 'expired' as const,
      updated_at: broadcast.end_at,
    }
  })
  return changed ? next : broadcasts
}
