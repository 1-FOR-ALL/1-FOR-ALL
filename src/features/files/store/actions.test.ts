import { beforeEach, describe, expect, it } from 'vitest'
import type { FileArea, FileItem } from '../domain/types'
import { addItems, copyItem, createFolder, deleteItem, dispatchFiles } from './actions'
import { createMemoryBackend, loadBlob, saveBlob, setBlobBackend } from './blobStore'
import { createFileStore, setFileStore, type FileStore } from './fileStore'

const area: FileArea = { type: 'personal', ownerId: 9 }
let store: FileStore
let blobs: ReturnType<typeof createMemoryBackend>

beforeEach(() => {
  const memory = new Map<string, string>()
  store = createFileStore({ getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => void memory.set(key, value) })
  setFileStore(store)
  blobs = createMemoryBackend()
  setBlobBackend(blobs)
})

function file(partial: Partial<FileItem> & Pick<FileItem, 'id' | 'name'>): FileItem {
  return {
    kind: 'file',
    area,
    parentId: null,
    ext: '.txt',
    category: '文件',
    version: 'v1.0',
    date: '2026-12-01',
    size: 5,
    uploaderId: 9,
    confidential: false,
    ...partial,
  }
}

/** 等 releaseBlob 這類不等待的非同步工作結束 */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('Delete', () => {
  it('a copy keeps its content after the original is deleted', async () => {
    await saveBlob('blob-1', new Blob(['hello']))
    addItems([file({ id: 'orig', name: '報告', blobKey: 'blob-1' })])
    const copy = copyItem('orig', 9)
    if (!copy.ok) throw new Error(copy.error)
    expect(copy.value.name).toBe('報告 (副本)')
    expect(copy.value.blobKey).toBe('blob-1')

    expect(deleteItem('orig').ok).toBe(true)
    await flush()
    const loaded = await loadBlob('blob-1')
    expect(loaded.ok && (await loaded.value.text())).toBe('hello')

    expect(deleteItem(copy.value.id).ok).toBe(true)
    await flush()
    expect(blobs.data.has('blob-1')).toBe(false)
  })

  it('deleting a folder removes everything inside', () => {
    const parent = createFolder(area, null, '外層', 9)
    if (!parent.ok) throw new Error(parent.error)
    const child = createFolder(area, parent.value.id, '內層', 9)
    if (!child.ok) throw new Error(child.error)
    addItems([file({ id: 'inner-file', name: 'x', parentId: child.value.id })])

    const result = deleteItem(parent.value.id)
    expect(result).toEqual({ ok: true, value: 3 })
    const ids = store.getSnapshot().map((item) => item.id)
    expect(ids).not.toContain(child.value.id)
    expect(ids).not.toContain('inner-file')
  })
})

describe('Dispatch files to colleagues', () => {
  it('copies files into the recipient personal root with the sender as uploader', () => {
    const sources = ['demo-u9-1', 'demo-u9-2']
    const result = dispatchFiles(sources, [10], 9)
    if (!result.ok) throw new Error(result.error)
    const received = store.getSnapshot().filter((item) => result.value.some((created) => created.id === item.id))
    expect(received).toHaveLength(2)
    for (const item of received) {
      expect(item.area).toEqual({ type: 'personal', ownerId: 10 })
      expect(item.parentId).toBeNull()
      expect(item.uploaderId).toBe(9)
    }
  })

  it('a name clash in the recipient area uses the copy rule', () => {
    const source = store.getSnapshot().find((item) => item.id === 'demo-u9-1')!
    addItems([{ ...source, id: 'clash', area: { type: 'personal', ownerId: 10 }, parentId: null }])
    const result = dispatchFiles(['demo-u9-1'], [10], 9)
    if (!result.ok) throw new Error(result.error)
    expect(result.value[0].name).toBe(`${source.name} (副本)`)
  })
})

describe('Folders', () => {
  it('Duplicate folder name', () => {
    expect(createFolder(area, null, '季報', 9).ok).toBe(true)
    const count = store.getSnapshot().length
    expect(createFolder(area, null, ' 季報 ', 9)).toEqual({ ok: false, error: '此位置已有同名資料夾，請改用其他名稱' })
    expect(store.getSnapshot()).toHaveLength(count)
  })
})
