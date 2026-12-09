import { getBroadcastStatus } from './status'
import { MAX_ACTIVE_BROADCASTS, type Broadcast } from './types'
import { parseLocalDateTime, type BroadcastFormValues } from './validation'

/**
 * 廣播資料的純函式操作：輸入目前清單，回傳新的清單，不直接讀寫 storage。
 * BroadcastsProvider 負責保存；之後串 API 時這些操作改成呼叫後端。
 */

function cleanOptional(value: string): string | null {
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `b-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/** 依表單值決定開始時間：立即上線為 now，排程為欄位值 */
function resolveStart(values: BroadcastFormValues, now: Date): string {
  if (values.start_mode === 'now') return now.toISOString()
  return parseLocalDateTime(values.start_at)!.toISOString()
}

/** 新增一則廣播（呼叫前需已通過 validateBroadcastForm） */
export function createBroadcast(
  list: Broadcast[],
  values: BroadcastFormValues,
  { now, userId }: { now: Date; userId: number },
): { list: Broadcast[]; created: Broadcast } {
  const start_at = resolveStart(values, now)
  const draft: Broadcast = {
    id: newId(),
    message: values.message.trim(),
    button_text: cleanOptional(values.button_text),
    link_url: cleanOptional(values.link_url),
    start_at,
    end_at: parseLocalDateTime(values.end_at)!.toISOString(),
    status: 'live',
    ended_at: null,
    end_reason: null,
    created_by: userId,
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
  }
  const created = { ...draft, status: getBroadcastStatus(draft, now) }
  return { list: [...list, created], created }
}

/** 修改一則廣播；播放中的廣播保留原開始時間 */
export function updateBroadcast(list: Broadcast[], id: string, values: BroadcastFormValues, now: Date): Broadcast[] {
  return list.map((item) => {
    if (item.id !== id) return item
    const isLive = getBroadcastStatus(item, now) === 'live'
    const next: Broadcast = {
      ...item,
      message: values.message.trim(),
      button_text: cleanOptional(values.button_text),
      link_url: cleanOptional(values.link_url),
      start_at: isLive ? item.start_at : resolveStart(values, now),
      end_at: parseLocalDateTime(values.end_at)!.toISOString(),
      updated_at: now.toISOString(),
    }
    return { ...next, status: getBroadcastStatus(next, now) }
  })
}

/** 結束一則廣播（提前結束或被取代） */
export function endBroadcast(list: Broadcast[], id: string, reason: 'ended_early' | 'replaced', now: Date): Broadcast[] {
  const at = now.toISOString()
  return list.map((item) => (item.id === id ? { ...item, status: 'ended', ended_at: at, end_reason: reason, updated_at: at } : item))
}

/** 發布（建立或重新發布）的結果；失敗時清單不變 */
export type PublishResult =
  | { ok: true; list: Broadcast[]; created: Broadcast }
  /** 已有 3 則有效廣播，需選一則取代 */
  | { ok: false; reason: 'limit_reached' }
  /**
   * 選中的取代對象已下線或被其他分頁取代。
   * slotAvailable 為 true 時已有空位，不必取代，回表單直接發布；否則請重新選擇。
   */
  | { ok: false; reason: 'replacement_unavailable'; slotAvailable: boolean }

/**
 * 發布一則廣播（呼叫前需已通過 validateBroadcastForm），用同一份最新清單與同一個 now 判斷 3 則上限：
 * - 沒有指定取代對象：未滿 3 則直接建立，已滿回傳 limit_reached。
 * - 指定取代對象：仍滿 3 則且對象仍有效，才在同一次更新中以「被取代」結束它並建立新廣播；
 *   對象已下線或被取代、或已經有空位時，回傳 replacement_unavailable，不動任何資料。
 */
export function publishBroadcast(
  list: Broadcast[],
  values: BroadcastFormValues,
  context: { now: Date; userId: number },
  replaceId?: string,
): PublishResult {
  const active = selectActive(list, context.now)
  const full = active.length >= MAX_ACTIVE_BROADCASTS
  if (replaceId === undefined) {
    if (full) return { ok: false, reason: 'limit_reached' }
    return { ok: true, ...createBroadcast(list, values, context) }
  }
  if (!full || !active.some((item) => item.id === replaceId)) {
    return { ok: false, reason: 'replacement_unavailable', slotAvailable: !full }
  }
  return { ok: true, ...createBroadcast(endBroadcast(list, replaceId, 'replaced', context.now), values, context) }
}

const byStart = (a: Broadcast, b: Broadcast) => Date.parse(a.start_at) - Date.parse(b.start_at)

/** 進行中（播放中＋排程中），依開始時間由早到晚 */
export function selectActive(list: Broadcast[], now: Date): Broadcast[] {
  return list.filter((item) => getBroadcastStatus(item, now) !== 'ended').sort(byStart)
}

/** 播放中，依開始時間由早到晚 */
export function selectLive(list: Broadcast[], now: Date): Broadcast[] {
  return list.filter((item) => getBroadcastStatus(item, now) === 'live').sort(byStart)
}

/** 已下線，依下線時間由新到舊（尚未補記的到期廣播以 end_at 當下線時間） */
export function selectHistory(list: Broadcast[], now: Date): Broadcast[] {
  const endedAt = (item: Broadcast) => Date.parse(item.ended_at ?? item.end_at)
  return list.filter((item) => getBroadcastStatus(item, now) === 'ended').sort((a, b) => endedAt(b) - endedAt(a))
}
