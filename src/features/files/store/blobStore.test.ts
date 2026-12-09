import { afterEach, describe, expect, it } from 'vitest'
import type { FileItem } from '../domain/types'
import { createIndexedDbBackend, createMemoryBackend, loadBlob, releaseBlob, saveBlob, setBlobBackend } from './blobStore'

afterEach(() => setBlobBackend(null))

const withKey = (blobKey: string) => ({ blobKey }) as FileItem

describe('blob store', () => {
  it('saves and loads content', async () => {
    setBlobBackend(createMemoryBackend())
    expect(await saveBlob('a', new Blob(['hello']))).toEqual({ ok: true, value: undefined })
    const loaded = await loadBlob('a')
    expect(loaded.ok && (await loaded.value.text())).toBe('hello')
  })

  it('reports a failed write instead of throwing', async () => {
    setBlobBackend(createMemoryBackend(new Set(['bad'])))
    expect(await saveBlob('bad', new Blob(['x']))).toEqual({ ok: false, error: '儲存空間不足' })
  })

  it('reports missing content', async () => {
    setBlobBackend(createMemoryBackend())
    expect(await loadBlob('none')).toEqual({ ok: false, error: '找不到檔案內容' })
  })

  it('keeps content that is still referenced and deletes it once unused', async () => {
    const backend = createMemoryBackend()
    setBlobBackend(backend)
    await saveBlob('shared', new Blob(['x']))
    await releaseBlob('shared', [withKey('shared')])
    expect(backend.data.has('shared')).toBe(true)
    await releaseBlob('shared', [])
    expect(backend.data.has('shared')).toBe(false)
  })

  it('without IndexedDB every write fails gracefully', async () => {
    setBlobBackend(null)
    const result = await saveBlob('k', new Blob(['x']))
    expect(result.ok).toBe(false)
  })
})

/**
 * 最小的假 IndexedDB：每個請求先觸發 onsuccess，之後交易依 outcome 完成或中止。
 * 模擬空間不足時「請求成功、交易才中止」的情況。
 */
function fakeIndexedDb(outcome: 'complete' | 'abort'): IDBFactory {
  interface FakeRequest {
    result: unknown
    onsuccess?: () => void
  }
  interface FakeTransaction {
    error: DOMException | null
    oncomplete?: () => void
    onabort?: () => void
    objectStore(): Record<'put' | 'get' | 'delete', () => FakeRequest>
  }

  function transaction(): FakeTransaction {
    const tx: FakeTransaction = { error: null, objectStore: () => ({ put: settle, get: settle, delete: settle }) }
    function settle(): FakeRequest {
      const req: FakeRequest = { result: undefined }
      setTimeout(() => {
        req.onsuccess?.()
        if (outcome === 'complete') return tx.oncomplete?.()
        tx.error = new DOMException('儲存空間不足', 'QuotaExceededError')
        tx.onabort?.()
      })
      return req
    }
    return tx
  }

  return {
    open() {
      const req: FakeRequest = { result: { transaction } }
      setTimeout(() => req.onsuccess?.())
      return req
    },
  } as unknown as IDBFactory
}

describe('IndexedDB writes', () => {
  it('reports success only after the transaction completes', async () => {
    setBlobBackend(createIndexedDbBackend(fakeIndexedDb('complete')))
    expect(await saveBlob('k', new Blob(['x']))).toEqual({ ok: true, value: undefined })
  })

  it('reports a failure when the transaction aborts after the request succeeded (storage full)', async () => {
    setBlobBackend(createIndexedDbBackend(fakeIndexedDb('abort')))
    expect(await saveBlob('k', new Blob(['x']))).toEqual({ ok: false, error: '儲存空間不足' })
  })
})
