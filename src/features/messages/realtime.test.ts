import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authorizedEventStream } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'
import { connectRealtime } from './realtime'

vi.mock('../../auth/authApi', () => ({ authorizedEventStream: vi.fn() }))

const stream = vi.mocked(authorizedEventStream)
type Options = Parameters<typeof authorizedEventStream>[1]

/** 每一次連線：測試可以讓它連上、送事件、結束或失敗 */
interface Attempt {
  options: Options
  end: () => void
  fail: (error: unknown) => void
}
let attempts: Attempt[] = []
const handlers = { onOpen: vi.fn(), onChange: vi.fn(), onDown: vi.fn() }
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => {
  vi.useFakeTimers()
  attempts = []
  stream.mockImplementation(
    (_path, options) =>
      new Promise<void>((resolve, reject) => {
        attempts.push({ options, end: resolve, fail: reject })
        options.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      }),
  )
})

afterEach(() => {
  vi.useRealTimers()
  stream.mockReset()
  Object.values(handlers).forEach((handler) => handler.mockReset())
})

describe('即時通知連線', () => {
  it('連上後端的事件串流，60 秒沒有資料視為斷線', async () => {
    const stop = connectRealtime(handlers)
    expect(stream).toHaveBeenCalledTimes(1)
    expect(stream.mock.calls[0][0]).toBe('/api/conversations/events')
    // spectra-scenario: messages-api / 沒有資料時視為斷線
    expect(attempts[0].options.idleTimeoutMs).toBe(60_000)
    attempts[0].options.onOpen?.()
    expect(handlers.onOpen).toHaveBeenCalledTimes(1)
    stop()
  })

  // spectra-scenario: messages-api / 不認得的事件不觸發讀取
  it('只有 message_created 與 conversation_updated 會通知有變動，內容不是 JSON 也一樣', async () => {
    const stop = connectRealtime(handlers)
    const { onEvent } = attempts[0].options
    onEvent({ type: 'message_created', data: '{"conversation_id":"1","message_id":"11"}' })
    onEvent({ type: 'conversation_updated', data: '不是 JSON' })
    expect(handlers.onChange).toHaveBeenCalledTimes(2)
    onEvent({ type: 'something_else', data: '{}' })
    onEvent({ type: 'message', data: 'x' })
    expect(handlers.onChange).toHaveBeenCalledTimes(2)
    stop()
  })

  // spectra-scenario: messages-api / 後端結束連線後重連
  it('後端結束連線：通知中斷，1 秒後重連', async () => {
    const stop = connectRealtime(handlers)
    attempts[0].options.onOpen?.()
    attempts[0].end()
    await tick()
    expect(handlers.onDown).toHaveBeenCalledTimes(1)
    await tick(999)
    expect(stream).toHaveBeenCalledTimes(1)
    await tick(1)
    expect(stream).toHaveBeenCalledTimes(2)
    stop()
  })

  // spectra-scenario: messages-api / 沒有資料時視為斷線
  it('串流回報沒有回應（狀態 0）：通知中斷並重連', async () => {
    const stop = connectRealtime(handlers)
    attempts[0].options.onOpen?.()
    attempts[0].fail(new ApiError(0, '即時連線沒有回應'))
    await tick()
    expect(handlers.onDown).toHaveBeenCalledTimes(1)
    await tick(1_000)
    expect(stream).toHaveBeenCalledTimes(2)
    stop()
  })

  // spectra-scenario: messages-api / 後端結束連線後重連 / 連續失敗時的等待時間
  it('連續失敗時等待時間依序是 1、2、5、10、30、30 秒；連線維持 30 秒後重新從 1 秒計算', async () => {
    const stop = connectRealtime(handlers)
    for (const [index, delay] of [1_000, 2_000, 5_000, 10_000, 30_000, 30_000].entries()) {
      attempts[index].fail(new ApiError(0, '無法連線到伺服器'))
      await tick(delay - 1)
      expect(stream).toHaveBeenCalledTimes(index + 1)
      await tick(1)
      expect(stream).toHaveBeenCalledTimes(index + 2)
    }
    expect(handlers.onDown).toHaveBeenCalledTimes(6)
    expect(handlers.onOpen).not.toHaveBeenCalled()

    attempts[6].options.onOpen?.()
    await tick(30_000)
    attempts[6].fail(new ApiError(503, 'Service unavailable'))
    await tick(1_000)
    expect(stream).toHaveBeenCalledTimes(8)
    stop()
  })

  // spectra-scenario: messages-api / 連上後馬上被結束
  it('連上後馬上被結束：等待時間照樣依序拉長，不會每秒重連一次', async () => {
    const stop = connectRealtime(handlers)
    for (const [index, delay] of [1_000, 2_000, 5_000, 10_000, 30_000, 30_000].entries()) {
      attempts[index].options.onOpen?.()
      attempts[index].end()
      await tick(delay - 1)
      expect(stream).toHaveBeenCalledTimes(index + 1)
      await tick(1)
      expect(stream).toHaveBeenCalledTimes(index + 2)
    }
    expect(handlers.onOpen).toHaveBeenCalledTimes(6)

    // 連線維持不到 30 秒就斷：仍然不算穩定
    attempts[6].options.onOpen?.()
    await tick(29_999)
    attempts[6].end()
    await tick(29_999)
    expect(stream).toHaveBeenCalledTimes(7)
    await tick(1)
    expect(stream).toHaveBeenCalledTimes(8)
    stop()
  })

  // spectra-scenario: messages-api / 憑證失效時不重連
  it('後端回 401：通知中斷，不再重連', async () => {
    connectRealtime(handlers)
    attempts[0].fail(new ApiError(401, 'Invalid or expired access token'))
    await tick(120_000)
    expect(handlers.onDown).toHaveBeenCalledTimes(1)
    expect(stream).toHaveBeenCalledTimes(1)
  })

  it('停止：取消進行中的連線，之後不再呼叫任何 handler，也不重連', async () => {
    const stop = connectRealtime(handlers)
    const { options } = attempts[0]
    stop()
    expect(options.signal?.aborted).toBe(true)
    options.onOpen?.()
    options.onEvent({ type: 'message_created', data: '{}' })
    await tick(120_000)
    expect(handlers.onOpen).not.toHaveBeenCalled()
    expect(handlers.onChange).not.toHaveBeenCalled()
    expect(handlers.onDown).not.toHaveBeenCalled()
    expect(stream).toHaveBeenCalledTimes(1)
  })

  it('等待重連時停止：不再連線', async () => {
    const stop = connectRealtime(handlers)
    attempts[0].fail(new ApiError(0, '無法連線到伺服器'))
    await tick()
    stop()
    await tick(120_000)
    expect(stream).toHaveBeenCalledTimes(1)
  })
})
