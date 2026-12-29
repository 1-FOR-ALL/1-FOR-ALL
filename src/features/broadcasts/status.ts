import type { Broadcast, BroadcastStatus } from './types'

/**
 * 廣播目前的狀態。
 *
 * 後端模式（status_from_server）：直接採用後端回報的狀態，不看這台電腦的時間。
 * 狀態每 30 秒隨清單重新讀取而更新，所以開始與到期最多晚 30 秒反映。
 *
 * 示範模式依目前時間計算：
 * 有 ended_at → ended；現在 ≥ end_at → ended；現在 < start_at → scheduled；其他 → live。
 * 例外：記錄的 status 已經是 live（寫入當下已開始）就視為已開始，不因為時間往回調又退回排程中。
 */
export function getBroadcastStatus(broadcast: Broadcast, now: Date): BroadcastStatus {
  if (broadcast.ended_at) return 'ended'
  if (broadcast.status_from_server) return broadcast.status
  const time = now.getTime()
  if (time >= Date.parse(broadcast.end_at)) return 'ended'
  if (time < Date.parse(broadcast.start_at) && broadcast.status !== 'live') return 'scheduled'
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
