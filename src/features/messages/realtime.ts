import { authorizedEventStream } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'

/** 後端的即時通知（Server-Sent Events）：只說「哪個聊天室有變動」，內容要另外讀取 */
const EVENTS_PATH = '/api/conversations/events'
/** 後端每 25 秒送一次 ping；這麼久沒有任何資料（漏掉兩次）就視為斷線 */
const IDLE_TIMEOUT_MS = 60_000
/** 連續失敗時，重新連線前各等多久；用完之後維持最後一個 */
const RETRY_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000]
/** 連線維持這麼久才算穩定，等待時間從頭計算；連上沒多久就斷的不算 */
const STABLE_AFTER_MS = 30_000
/** 代表聊天室資料有變動的事件；其他種類不處理 */
const CHANGE_EVENTS = new Set(['message_created', 'conversation_updated'])

export interface RealtimeHandlers {
  /** 連線成功（包含重連成功） */
  onOpen: () => void
  /** 收到 message_created 或 conversation_updated */
  onChange: () => void
  /** 連線中斷或連線失敗 */
  onDown: () => void
}

/**
 * 連上即時通知並保持連線：中斷後自動重連，等待時間逐次拉長，連線維持 30 秒以上才重新計算。
 * 後端或代理伺服器接受連線後馬上結束時（重啟、連線數已滿），等待時間照樣拉長，不會每秒重連、每秒觸發一次重新讀取。
 * 後端不會補送斷線期間的事件，所以每次 onOpen 呼叫端都要自己重新讀取一次。
 * 後端回 401（登入憑證失效）時不再重連，登出由登入模組處理。
 * 回傳停止函式：呼叫後取消連線與等待中的重連，之後不再呼叫任何 handler。
 */
export function connectRealtime(handlers: RealtimeHandlers): () => void {
  let stopped = false
  let failures = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let controller: AbortController | undefined

  async function connect() {
    controller = new AbortController()
    const { signal } = controller
    let rejected = false
    let openedAt: number | undefined
    try {
      await authorizedEventStream(EVENTS_PATH, {
        signal,
        idleTimeoutMs: IDLE_TIMEOUT_MS,
        onOpen: () => {
          if (stopped) return
          openedAt = Date.now()
          handlers.onOpen()
        },
        // 通知的用途只是觸發重新讀取，內容（哪個聊天室、哪則訊息）不使用
        onEvent: ({ type }) => {
          if (!stopped && CHANGE_EVENTS.has(type)) handlers.onChange()
        },
      })
    } catch (error) {
      rejected = error instanceof ApiError && error.status === 401
    }
    if (stopped) return
    if (openedAt !== undefined && Date.now() - openedAt >= STABLE_AFTER_MS) failures = 0
    handlers.onDown()
    if (rejected) return
    const delay = RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length - 1)]
    failures += 1
    timer = setTimeout(() => void connect(), delay)
  }

  void connect()
  return () => {
    stopped = true
    clearTimeout(timer)
    controller?.abort()
  }
}
