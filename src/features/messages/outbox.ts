import type { Message } from './messagesData'

/**
 * 待送清單：後端模式下，按下傳送後還沒由後端確認的訊息。
 * 這裡只有不依賴 React 的純函式；呼叫 API 與通知畫面由資料層（ApiMessagesProvider）負責。
 *
 * - queued：排隊中，等同一個聊天室的前一則有結果
 * - sending：已送給後端，等回應
 * - failed：後端明確拒絕或回應錯誤，可以重新傳送或刪除
 * - unknown：連不上或逾時，自動重送幾次後仍然不知道有沒有送出；可以重新傳送或刪除
 *
 * 每一則有自己的識別碼（key）：不論送幾次都帶同一個，後端只會建立一則。
 */
export type PendingState = 'queued' | 'sending' | 'failed' | 'unknown'

export interface PendingMessage {
  /** 只在這個頁面有效的識別碼（後端的訊息 id 要等回應才有） */
  localId: string
  /** 已去掉頭尾空白 */
  text: string
  attachment?: File
  createdAt: string
  state: PendingState
  /** 沒有送出的原因（failed 才有；空字串表示不顯示原因） */
  error?: string
  /** 防止重複的識別碼（UUID）：這則訊息的每一次送出都放在 Idempotency-Key */
  key: string
  /** 這一輪已經送出幾次（重新傳送時歸零） */
  attempts: number
  /** 上一次送出的時間（毫秒） */
  lastSentAt?: number
  /** 第一次送出時這個聊天室已知的最新訊息 id：只用來決定傳送中的這一則要不要暫時不顯示（見 visiblePending） */
  sentAfter?: string
}

/** 依聊天室 id 分開，各自照送出的順序排列 */
export type Outbox = Partial<Record<string, PendingMessage[]>>

function update(outbox: Outbox, roomId: string, change: (items: PendingMessage[]) => PendingMessage[]): Outbox {
  const next = change(outbox[roomId] ?? [])
  if (next.length) return { ...outbox, [roomId]: next }
  const rest = { ...outbox }
  delete rest[roomId]
  return rest
}

const patch = (outbox: Outbox, roomId: string, localId: string, change: (item: PendingMessage) => PendingMessage) =>
  update(outbox, roomId, (items) => items.map((item) => (item.localId === localId ? change(item) : item)))

/** 排到這個聊天室的最後 */
export function enqueue(
  outbox: Outbox,
  roomId: string,
  item: Pick<PendingMessage, 'localId' | 'text' | 'attachment' | 'createdAt' | 'key'>,
): Outbox {
  return update(outbox, roomId, (items) => [...items, { ...item, state: 'queued', attempts: 0 }])
}

/** 這個聊天室接下來要送的那一則；已經有一則在傳送中時沒有（一次只送一則） */
export function nextToSend(outbox: Outbox, roomId: string): PendingMessage | undefined {
  const items = outbox[roomId] ?? []
  if (items.some((item) => item.state === 'sending')) return undefined
  return items.find((item) => item.state === 'queued')
}

/** 開始送出（含自動重送）：記下次數與時間；latestKnownId 只在第一次送出時記下 */
export function markSending(outbox: Outbox, roomId: string, localId: string, now: number, latestKnownId?: string): Outbox {
  return patch(outbox, roomId, localId, (item) => ({
    ...item,
    state: 'sending',
    error: undefined,
    attempts: item.attempts + 1,
    lastSentAt: now,
    sentAfter: item.lastSentAt === undefined ? latestKnownId : item.sentAfter,
  }))
}

export function markFailed(outbox: Outbox, roomId: string, localId: string, error: string): Outbox {
  return patch(outbox, roomId, localId, (item) => ({ ...item, state: 'failed', error }))
}

export function markUnknown(outbox: Outbox, roomId: string, localId: string): Outbox {
  return patch(outbox, roomId, localId, (item) => ({ ...item, state: 'unknown', error: undefined }))
}

/** 後端確認已送出，或使用者刪除 */
export function remove(outbox: Outbox, roomId: string, localId: string): Outbox {
  return update(outbox, roomId, (items) => items.filter((item) => item.localId !== localId))
}

/** 重新傳送：未送出或無法確認的那一則移到最後重新排隊，識別碼不變；其他狀態不動 */
export function requeue(outbox: Outbox, roomId: string, localId: string): Outbox {
  return update(outbox, roomId, (items) => {
    const item = items.find((entry) => entry.localId === localId)
    if (!item || (item.state !== 'failed' && item.state !== 'unknown')) return items
    return [...items.filter((entry) => entry !== item), { ...item, state: 'queued', error: undefined, attempts: 0 }]
  })
}

/**
 * 連線恢復後再送一次：無法確認的那一則留在原位重新排隊，次數不歸零（這次沒有結果就直接回到無法確認）。
 */
export function requeueInPlace(outbox: Outbox, roomId: string, localId: string): Outbox {
  return patch(outbox, roomId, localId, (item) => (item.state === 'unknown' ? { ...item, state: 'queued' } : item))
}

/** 聊天室已不存在：它還沒送出的訊息全部清除 */
export function clearRoom(outbox: Outbox, roomId: string): Outbox {
  return update(outbox, roomId, () => [])
}

/** 後端只保留檔名的前 255 個字元 */
const FILE_NAME_LIMIT = 255

/**
 * 畫面上要顯示的待送訊息（只影響顯示，不改待送清單）。
 * 後端讀回的訊息不帶識別碼，重新讀取比傳送的回應早回來時，同一則會同時以已送出和「傳送中」出現兩次；
 * 所以傳送中的訊息在已讀取的訊息裡找得到「自己在它第一次送出之後傳的、文字與附件檔名相同」的一則時，先不顯示。
 * 一則後端訊息只用來隱藏一則待送訊息。比對錯了也不會弄丟訊息：被隱藏的那一則仍在清單裡繼續送，
 * 有結果後由後端回傳的訊息取代，或在未送出、無法確認時重新顯示。
 */
export function visiblePending(items: PendingMessage[], messages: Message[], userId: number): PendingMessage[] {
  if (!items.some((item) => item.state === 'sending')) return items
  const used = new Set<string>()
  return items.filter((item) => {
    if (item.state !== 'sending') return true
    const match = messages.find(
      (message) =>
        !used.has(message.id) &&
        message.authorId === userId &&
        !message.automated &&
        message.text === item.text &&
        (message.file?.name ?? '') === (item.attachment?.name.slice(0, FILE_NAME_LIMIT) ?? '') &&
        (!item.sentAfter || Number(message.id) > Number(item.sentAfter)),
    )
    if (!match) return true
    used.add(match.id)
    return false
  })
}
