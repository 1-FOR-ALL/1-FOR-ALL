import { rebaseFormValues, toFormValues } from './formValues'
import { getBroadcastStatus } from './status'
import { MAX_ACTIVE_BROADCASTS, type Broadcast } from './types'
import { parseLocalDateTime, validateBroadcastForm, type BroadcastFormErrors, type BroadcastFormValues } from './validation'

/**
 * 廣播資料的純函式操作：輸入目前清單，回傳新的清單，不直接讀寫 storage。
 * 示範模式（LocalBroadcastsProvider）用它們計算寫入的結果並負責保存；後端模式的寫入在 api.ts，
 * 兩種模式都用下面的 select 函式依目前時間篩選清單。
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

/** 修改的結果；失敗時清單不變 */
export type UpdateResult =
  | { ok: true; list: Broadcast[] }
  /** 廣播已下線（到期、提前結束、被取代）或不存在，不能再修改 */
  | { ok: false; reason: 'not_editable' }
  /** 以寫入當下的狀態檢查後，欄位不符規則；isLive 為寫入當下是否已開始播放（開始時間鎖定） */
  | { ok: false; reason: 'invalid'; errors: BroadcastFormErrors; isLive: boolean }
  | Cancelled

/**
 * 修改一則廣播，用同一份最新清單與同一個 now 判斷：
 * - 廣播已下線或不存在時回傳 not_editable，舊表單不能讓已下線的廣播重新上線。
 * - 以寫入當下是否已開始播放決定實際存入的開始時間（播放中保留原開始時間），
 *   再用這個開始時間檢查欄位（含 30 天上限）；不符規則時回傳 invalid，不動任何資料。
 * - base 是表單根據的原始值：只套用表單實際改過的欄位（和 base 不同的），其餘沿用最新資料，
 *   其他分頁已經存過的欄位才不會被舊表單蓋回。
 */
export function updateBroadcast(
  list: Broadcast[],
  id: string,
  form: BroadcastFormValues,
  now: Date,
  base?: BroadcastFormValues,
): UpdateResult {
  const item = list.find((entry) => entry.id === id)
  const status = item ? getBroadcastStatus(item, now) : 'ended'
  if (!item || status === 'ended') return { ok: false, reason: 'not_editable' }
  const isLive = status === 'live'
  const values = base ? rebaseFormValues(form, base, toFormValues(item)) : form
  const errors = validateBroadcastForm(values, { now, mode: 'edit', original: item, originalIsLive: isLive })
  if (Object.keys(errors).length > 0) return { ok: false, reason: 'invalid', errors, isLive }
  const next: Broadcast = {
    ...item,
    message: values.message.trim(),
    button_text: cleanOptional(values.button_text),
    link_url: cleanOptional(values.link_url),
    start_at: isLive ? item.start_at : resolveStart(values, now),
    end_at: parseLocalDateTime(values.end_at)!.toISOString(),
    updated_at: now.toISOString(),
  }
  const updated = { ...next, status: getBroadcastStatus(next, now) }
  return { ok: true, list: list.map((entry) => (entry.id === id ? updated : entry)) }
}

/** 把一則廣播標為已下線（呼叫前需確認它仍有效） */
function markEnded(list: Broadcast[], id: string, reason: 'ended_early' | 'replaced', now: Date): Broadcast[] {
  const at = now.toISOString()
  return list.map((item) => (item.id === id ? { ...item, status: 'ended', ended_at: at, end_reason: reason, updated_at: at } : item))
}

/** 提前結束的結果；失敗時清單不變 */
export type EndResult =
  | { ok: true; list: Broadcast[] }
  /** 廣播已下線（到期、已被其他分頁結束或取代）或不存在；保留原本的下線時間與原因 */
  | { ok: false; reason: 'already_ended' }

/** 提前結束一則廣播；用最新清單確認它仍有效，已下線時不覆蓋原下線紀錄 */
export function endBroadcast(list: Broadcast[], id: string, now: Date): EndResult {
  const item = list.find((entry) => entry.id === id)
  if (!item || getBroadcastStatus(item, now) === 'ended') return { ok: false, reason: 'already_ended' }
  return { ok: true, list: markEnded(list, id, 'ended_early', now) }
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
  /** 以實際寫入的時間檢查後，欄位不符規則（例如等待寫入期間結束時間已過） */
  | { ok: false; reason: 'invalid'; errors: BroadcastFormErrors }
  | Cancelled

/** 寫入還在排隊時使用者已離開表單（放棄變更、關閉頁籤），這次寫入取消，資料不變 */
export type Cancelled = { ok: false; reason: 'cancelled' }
export const CANCELLED: Cancelled = { ok: false, reason: 'cancelled' }

/**
 * 發布一則廣播，用同一份最新清單與同一個 now（實際寫入的時間）判斷：
 * - 先用 now 重新檢查欄位：等待寫入期間時間已過（例如結束時間早於現在）時回傳 invalid，不動任何資料。
 * - 沒有指定取代對象：未滿 3 則直接建立，已滿回傳 limit_reached。
 * - 指定取代對象：仍滿 3 則且對象仍有效，才在同一次更新中以「被取代」結束它並建立新廣播；
 *   對象已下線或被取代、或已經有空位時，回傳 replacement_unavailable，不動任何資料。
 */
export function publishBroadcast(
  list: Broadcast[],
  values: BroadcastFormValues,
  context: { now: Date; userId: number },
  replaceId?: string,
  mode: 'create' | 'republish' = 'create',
): PublishResult {
  const errors = validateBroadcastForm(values, { now: context.now, mode })
  if (Object.keys(errors).length > 0) return { ok: false, reason: 'invalid', errors }
  const active = selectActive(list, context.now)
  const full = active.length >= MAX_ACTIVE_BROADCASTS
  if (replaceId === undefined) {
    if (full) return { ok: false, reason: 'limit_reached' }
    return { ok: true, ...createBroadcast(list, values, context) }
  }
  if (!full || !active.some((item) => item.id === replaceId)) {
    return { ok: false, reason: 'replacement_unavailable', slotAvailable: !full }
  }
  return { ok: true, ...createBroadcast(markEnded(list, replaceId, 'replaced', context.now), values, context) }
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
