import { afterEach, describe, expect, it, vi } from 'vitest'
import { messageStorage } from './messageStorage'
import { initialRooms, type Room } from './messagesData'

function stubTransaction(snapshot?: Room[]) {
  const read: { result?: Room[]; onsuccess?: () => void } = { result: snapshot }
  const put = vi.fn()
  const close = vi.fn()
  const transaction: {
    objectStore: () => { get: () => typeof read; put: typeof put }
    oncomplete?: () => void
    onabort?: () => void
    error?: DOMException
  } = {
    objectStore: () => ({ get: () => read, put }),
  }
  const open: { result: unknown; onsuccess?: () => void } = { result: { transaction: () => transaction, close } }
  vi.stubGlobal('indexedDB', { open: () => open })

  return {
    put,
    close,
    transaction,
    async finishRead() {
      open.onsuccess?.()
      await Promise.resolve()
      read.onsuccess?.()
    },
  }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('通訊 IndexedDB 儲存', () => {
  it('開啟被阻擋立即失敗，逾時也可結束等待，遲到的連線會關閉', async () => {
    vi.useFakeTimers()
    const close = vi.fn()
    const transaction = vi.fn()
    const blocked: { result: unknown; onblocked?: () => void; onsuccess?: () => void } = { result: { close, transaction } }
    const stalled = { ...blocked }
    const open = vi.fn().mockReturnValueOnce(blocked).mockReturnValueOnce(stalled)
    vi.stubGlobal('indexedDB', { open })

    const blockedResult = expect(messageStorage.read()).rejects.toThrow('被其他分頁占用')
    blocked.onblocked?.()
    await blockedResult

    const timedOutResult = expect(messageStorage.read()).rejects.toThrow('開啟通訊資料庫逾時')
    await vi.advanceTimersByTimeAsync(15_000)
    await timedOutResult

    blocked.onsuccess?.()
    stalled.onsuccess?.()
    expect(close).toHaveBeenCalledTimes(2)
    expect(transaction).not.toHaveBeenCalled()

    const retry = stubTransaction([])
    const result = messageStorage.read()
    await retry.finishRead()
    retry.transaction.oncomplete?.()
    await expect(result).resolves.toEqual([])
  })

  it('首次讀取提供示範聊天室，已存的空清單不重新加入示範資料', async () => {
    const fresh = stubTransaction()
    const firstLoad = messageStorage.read()
    await fresh.finishRead()
    fresh.transaction.oncomplete?.()
    expect(await firstLoad).toEqual(initialRooms())

    const existing = stubTransaction([])
    const nextLoad = messageStorage.read()
    await existing.finishRead()
    existing.transaction.oncomplete?.()
    expect(await nextLoad).toEqual([])
    expect(existing.put).not.toHaveBeenCalled()
  })

  it('採用交易讀到的最新內容，交易完成後才回報已儲存', async () => {
    const snapshot = initialRooms()
    const db = stubTransaction(snapshot)
    const onSaved = vi.fn()
    const update = messageStorage.update((rooms) => {
      expect(rooms).toBe(snapshot)
      return rooms.slice(1)
    })
    void update.then(onSaved)
    await db.finishRead()
    expect(db.put).toHaveBeenCalledWith(snapshot.slice(1), 'snapshot')
    expect(onSaved).not.toHaveBeenCalled()
    db.transaction.oncomplete?.()
    await expect(update).resolves.toEqual({ rooms: snapshot.slice(1), applied: true, changed: true })
    expect(onSaved).toHaveBeenCalledOnce()
    expect(db.close).toHaveBeenCalledOnce()
  })

  it('寫入已送交 IndexedDB 後，交易中止仍回報失敗', async () => {
    const db = stubTransaction(initialRooms())
    const update = messageStorage.update(() => [])
    const error = new DOMException('儲存空間不足', 'QuotaExceededError')
    const rejection = expect(update).rejects.toBe(error)
    await db.finishRead()
    expect(db.put).toHaveBeenCalledOnce()
    db.transaction.error = error
    db.transaction.onabort?.()
    await rejection
    expect(db.close).toHaveBeenCalledOnce()
  })
})
