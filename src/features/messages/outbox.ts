import type { Message } from './messagesData'

/**
 * 待送清單：後端模式下，按下傳送後還沒由後端確認的訊息。
 * 這裡只有不依賴 React 的純函式；呼叫 API 與通知畫面由資料層（ApiMessagesProvider）負責。
 *
 * - queued：排隊中，等同一個聊天室的前一則有結果
 * - sending：已送給後端，等回應
 * - failed：後端明確拒絕或回應錯誤，可以重新傳送或刪除
 * - unknown：連不上或逾時，不知道有沒有送出；不自動重送，讀進新訊息時對照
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
  /** 開始傳送時這個聊天室已知的最新訊息 id：只有比它新的後端訊息才拿來對照 */
  sentAfter?: string
  /**
   * 傳送中就先在後端讀回的訊息裡對到的那一則：畫面改顯示後端的訊息，這一則先不顯示，
   * 等回應回來才確定對得對不對。
   */
  matchedId?: string
}

/** 依聊天室 id 分開，各自照送出的順序排列 */
export type Outbox = Partial<Record<string, PendingMessage[]>>

/** 後端只保留檔名的前 255 個字元 */
const FILE_NAME_LIMIT = 255

const newer = (a: string, b: string) => Number(a) > Number(b)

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
  item: Pick<PendingMessage, 'localId' | 'text' | 'attachment' | 'createdAt'>,
): Outbox {
  return update(outbox, roomId, (items) => [...items, { ...item, state: 'queued' }])
}

/** 這個聊天室接下來要送的那一則；已經有一則在傳送中時沒有（一次只送一則） */
export function nextToSend(outbox: Outbox, roomId: string): PendingMessage | undefined {
  const items = outbox[roomId] ?? []
  if (items.some((item) => item.state === 'sending')) return undefined
  return items.find((item) => item.state === 'queued')
}

export function markSending(outbox: Outbox, roomId: string, localId: string, sentAfter: string | undefined): Outbox {
  return patch(outbox, roomId, localId, (item) => ({ ...item, state: 'sending', sentAfter, error: undefined, matchedId: undefined }))
}

export function markFailed(outbox: Outbox, roomId: string, localId: string, error: string): Outbox {
  return patch(outbox, roomId, localId, (item) => ({ ...item, state: 'failed', error, matchedId: undefined }))
}

export function markUnknown(outbox: Outbox, roomId: string, localId: string): Outbox {
  return patch(outbox, roomId, localId, (item) => ({ ...item, state: 'unknown', error: undefined, matchedId: undefined }))
}

/** 後端確認已送出，或使用者刪除 */
export function remove(outbox: Outbox, roomId: string, localId: string): Outbox {
  return update(outbox, roomId, (items) => items.filter((item) => item.localId !== localId))
}

/** 重新傳送：未送出或無法確認的那一則移到最後重新排隊；其他狀態不動 */
export function requeue(outbox: Outbox, roomId: string, localId: string): Outbox {
  return update(outbox, roomId, (items) => {
    const item = items.find((entry) => entry.localId === localId)
    if (!item || (item.state !== 'failed' && item.state !== 'unknown')) return items
    const { localId: id, text, attachment, createdAt } = item
    return [...items.filter((entry) => entry !== item), { localId: id, text, attachment, createdAt, state: 'queued' }]
  })
}

/** 聊天室已不存在：它還沒送出的訊息全部清除 */
export function clearRoom(outbox: Outbox, roomId: string): Outbox {
  return update(outbox, roomId, () => [])
}

/** 畫面上要顯示的待送訊息：傳送中就已經對到後端訊息的那幾則不顯示 */
export function visiblePending(outbox: Outbox, roomId: string): PendingMessage[] {
  return (outbox[roomId] ?? []).filter((item) => !item.matchedId)
}

function sameMessage(item: PendingMessage, message: Message, userId: number): boolean {
  return (
    message.authorId === userId &&
    !message.automated &&
    message.text === item.text &&
    (message.file?.name ?? '') === (item.attachment?.name.slice(0, FILE_NAME_LIMIT) ?? '') &&
    (!item.sentAfter || newer(message.id, item.sentAfter))
  )
}

/**
 * 依後端讀回的訊息對照一個聊天室的待送訊息。
 * 只對照傳送中與無法確認的訊息；已認領的後端訊息（某次傳送的回應回傳的，或已經被別則對到的）不拿來對照。
 * - 無法確認的訊息對到：視為已送出，從待送清單移除
 * - 傳送中的訊息對到：先記下 matchedId（畫面不再顯示這一則），等回應回來再確定
 * 傳送中的先對照：定時重新讀取比回應早讀到訊息時，那則訊息最可能是正在傳送的這一則。
 * 回傳新的待送訊息，以及這次新認領的後端訊息 id。
 */
export function reconcile(
  items: PendingMessage[],
  messages: Message[],
  userId: number,
  claimed: ReadonlySet<string>,
): { items: PendingMessage[]; claimed: string[] } {
  const taken = new Set(claimed)
  const newlyClaimed: string[] = []
  const matches = new Map<string, string>()
  const candidates = [
    ...items.filter((item) => item.state === 'sending' && !item.matchedId),
    ...items.filter((item) => item.state === 'unknown'),
  ]
  for (const item of candidates) {
    const match = messages.find((message) => !taken.has(message.id) && sameMessage(item, message, userId))
    if (!match) continue
    taken.add(match.id)
    newlyClaimed.push(match.id)
    matches.set(item.localId, match.id)
  }
  if (!matches.size) return { items, claimed: [] }
  return {
    items: items.flatMap((item) => {
      const matchedId = matches.get(item.localId)
      if (!matchedId) return [item]
      return item.state === 'unknown' ? [] : [{ ...item, matchedId }]
    }),
    claimed: newlyClaimed,
  }
}
