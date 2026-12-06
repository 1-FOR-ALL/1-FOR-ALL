import { mockUsers } from '../../../mocks/users'
import { beforeEach, describe, expect, it } from 'vitest'
import type { FileArea, FileItem } from '../domain/types'
import {
  MISSING_FOLDER,
  addItems,
  copyItem,
  createDocument,
  createFolder,
  deleteItem,
  dispatchFiles,
  renameItem,
  saveDocumentEdit,
} from './actions'
import { createMemoryBackend, loadBlob, saveBlob, setBlobBackend } from './blobStore'
import { createFileStore, setFileStore, type FileStore } from './fileStore'

const area: FileArea = { type: 'personal', ownerId: 9 }
const user = (id: number) => mockUsers.find((candidate) => candidate.id === id)!
const owner = user(9)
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

    expect(deleteItem('orig', owner).ok).toBe(true)
    await flush()
    const loaded = await loadBlob('blob-1')
    expect(loaded.ok && (await loaded.value.text())).toBe('hello')

    expect(deleteItem(copy.value.id, owner).ok).toBe(true)
    await flush()
    expect(blobs.data.has('blob-1')).toBe(false)
  })

  it('deleting a folder removes everything inside', () => {
    const parent = createFolder(area, null, '外層', 9)
    if (!parent.ok) throw new Error(parent.error)
    const child = createFolder(area, parent.value.id, '內層', 9)
    if (!child.ok) throw new Error(child.error)
    addItems([file({ id: 'inner-file', name: 'x', parentId: child.value.id })])

    const result = deleteItem(parent.value.id, owner)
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

describe('Review fixes', () => {
  const project: FileArea = { type: 'project', projectId: 'q4-campaign' }
  const input = { template: 'blank' as const, title: '週會紀錄', date: '2026-12-01', body: '內文' }

  it("deleting a folder is refused when it holds someone else's file", () => {
    const folder = createFolder(project, null, 'A 的資料夾', 9)
    if (!folder.ok) throw new Error(folder.error)
    addItems([file({ id: 'b-file', name: 'B 的檔案', area: project, parentId: folder.value.id, uploaderId: 10 })])
    const result = deleteItem(folder.value.id, owner)
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error).toContain('B 的檔案')
    expect(store.getSnapshot().some((item) => item.id === 'b-file')).toBe(true)
    // 上傳者本人可以連資料夾一起刪
    expect(deleteItem(folder.value.id, user(10)).ok).toBe(false)
    expect(deleteItem('b-file', user(10)).ok).toBe(true)
    expect(deleteItem(folder.value.id, owner).ok).toBe(true)
  })

  it('renaming a document keeps its title in step, so editing does not undo the rename', () => {
    const created = createDocument(area, null, input, 9)
    if (!created.ok) throw new Error(created.error)
    const renamed = renameItem(created.value.id, '1206 週會')
    expect(renamed.ok && renamed.value.doc?.title).toBe('1206 週會')
    const doc = store.getSnapshot().find((item) => item.id === created.value.id)!.doc!
    const saved = saveDocumentEdit(created.value.id, { ...doc, body: '改內文' })
    expect(saved.ok && saved.value.name).toBe('1206 週會')
  })

  it('copies and dispatched documents take their new name as title', () => {
    const created = createDocument(area, null, input, 9)
    if (!created.ok) throw new Error(created.error)
    const copy = copyItem(created.value.id, 9)
    expect(copy.ok && copy.value.doc?.title).toBe('週會紀錄 (副本)')
    if (!copy.ok) return
    const edited = saveDocumentEdit(copy.value.id, { ...copy.value.doc!, body: '只改內文' })
    expect(edited.ok).toBe(true)
    const sent = dispatchFiles([created.value.id], [9], 9)
    expect(sent.ok && sent.value[0].doc?.title).toBe(sent.ok ? sent.value[0].name : '')
  })

  it('saving into a deleted folder is refused', () => {
    expect(createDocument(area, 'gone-folder', input, 9)).toEqual({ ok: false, error: MISSING_FOLDER })
    expect(addItems([file({ id: 'orphan', name: '孤兒', parentId: 'gone-folder' })])).toEqual({ ok: false, error: MISSING_FOLDER })
  })
})
