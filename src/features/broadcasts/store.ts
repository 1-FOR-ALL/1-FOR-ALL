import { getBroadcastStatus } from './status'
import type { Broadcast } from './types'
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
export function endBroadcast(
  list: Broadcast[],
  id: string,
  reason: 'ended_early' | 'replaced',
  now: Date,
): Broadcast[] {
  const at = now.toISOString()
  return list.map((item) =>
    item.id === id ? { ...item, status: 'ended', ended_at: at, end_reason: reason, updated_at: at } : item,
  )
}

/** 已滿 3 則時：先以「被取代」結束選定的那則，再建立新廣播 */
export function replaceAndCreate(
  list: Broadcast[],
  replaceId: string,
  values: BroadcastFormValues,
  context: { now: Date; userId: number },
): { list: Broadcast[]; created: Broadcast } {
  return createBroadcast(endBroadcast(list, replaceId, 'replaced', context.now), values, context)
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
