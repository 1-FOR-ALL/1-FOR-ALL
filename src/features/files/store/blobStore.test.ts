import { afterEach, describe, expect, it } from 'vitest'
import type { FileItem } from '../domain/types'
import { createMemoryBackend, loadBlob, releaseBlob, saveBlob, setBlobBackend } from './blobStore'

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
