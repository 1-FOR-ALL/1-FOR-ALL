import { mockUsers } from '../../../mocks/users'
import { beforeEach, describe, expect, it } from 'vitest'
import type { FileArea, FileItem } from '../domain/types'
import {
  DOC_CONFLICT,
  MISSING_FOLDER,
  MISSING_SOURCE,
  addItems,
  copyItem,
  createDocument,
  createFolder,
  deleteItem,
  dispatchFiles,
  keepExisting,
  renameItem,
  saveDocumentEdit,
} from './actions'
import { createMemoryBackend, loadBlob, saveBlob, setBlobBackend } from './blobStore'
import { createFileStore, createMemoryItemsBackend, getFileStore, setFileStore, type FileStore } from './fileStore'
import { dispatchNotifications } from './notifications'

const area: FileArea = { type: 'personal', ownerId: 9 }
const user = (id: number) => mockUsers.find((candidate) => candidate.id === id)!
const owner = user(9)
let store: FileStore
let blobs: ReturnType<typeof createMemoryBackend>
let memory: Map<string, string>

let backend: ReturnType<typeof createMemoryItemsBackend>

/** 同一份 localStorage 與 IndexedDB 的另一個分頁（storage 事件不會自動送到） */
const otherTab = () =>
  createFileStore({ getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => void memory.set(key, value) }, backend)

beforeEach(() => {
  memory = new Map<string, string>()
  backend = createMemoryItemsBackend()
  store = otherTab()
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
    await addItems([file({ id: 'orig', name: '報告', blobKey: 'blob-1' })])
    const copy = await copyItem('orig', 9)
    if (!copy.ok) throw new Error(copy.error)
    expect(copy.value.name).toBe('報告 (副本)')
    expect(copy.value.blobKey).toBe('blob-1')

    expect((await deleteItem('orig', owner)).ok).toBe(true)
    await flush()
    const loaded = await loadBlob('blob-1')
    expect(loaded.ok && (await loaded.value.text())).toBe('hello')

    expect((await deleteItem(copy.value.id, owner)).ok).toBe(true)
    await flush()
    expect(blobs.data.has('blob-1')).toBe(false)
  })

  it('deleting a folder removes everything inside', async () => {
    const parent = await createFolder(area, null, '外層', 9)
    if (!parent.ok) throw new Error(parent.error)
    const child = await createFolder(area, parent.value.id, '內層', 9)
    if (!child.ok) throw new Error(child.error)
    await addItems([file({ id: 'inner-file', name: 'x', parentId: child.value.id })])

    const result = await deleteItem(parent.value.id, owner)
    expect(result).toEqual({ ok: true, value: 3 })
    const ids = store.getSnapshot().map((item) => item.id)
    expect(ids).not.toContain(child.value.id)
    expect(ids).not.toContain('inner-file')
  })
})

describe('Dispatch files to colleagues', () => {
  it('copies files into the recipient personal root with the sender as uploader', async () => {
    const sources = ['demo-u9-1', 'demo-u9-2']
    const result = await dispatchFiles(sources, [10], 9)
    if (!result.ok) throw new Error(result.error)
    const received = store.getSnapshot().filter((item) => result.value.some((created) => created.id === item.id))
    expect(received).toHaveLength(2)
    for (const item of received) {
      expect(item.area).toEqual({ type: 'personal', ownerId: 10 })
      expect(item.parentId).toBeNull()
      expect(item.uploaderId).toBe(9)
    }
  })

  it('a name clash in the recipient area uses the copy rule', async () => {
    const source = store.getSnapshot().find((item) => item.id === 'demo-u9-1')!
    await addItems([{ ...source, id: 'clash', area: { type: 'personal', ownerId: 10 }, parentId: null }])
    const result = await dispatchFiles(['demo-u9-1'], [10], 9)
    if (!result.ok) throw new Error(result.error)
    expect(result.value[0].name).toBe(`${source.name} (副本)`)
  })
})

describe('Folders', () => {
  it('Duplicate folder name', async () => {
    expect((await createFolder(area, null, '季報', 9)).ok).toBe(true)
    const count = store.getSnapshot().length
    expect(await createFolder(area, null, ' 季報 ', 9)).toEqual({ ok: false, error: '此位置已有同名資料夾，請改用其他名稱' })
    expect(store.getSnapshot()).toHaveLength(count)
  })
})

describe('Review fixes', () => {
  // 官網改版：王小明（9）、林冠宇（10）都是成員
  const project: FileArea = { type: 'project', projectId: 'website-refresh' }
  const input = { template: 'blank' as const, title: '週會紀錄', date: '2026-12-01', body: '內文' }

  it("deleting a folder is refused when it holds someone else's file", async () => {
    const folder = await createFolder(project, null, 'A 的資料夾', 9)
    if (!folder.ok) throw new Error(folder.error)
    await addItems([file({ id: 'b-file', name: 'B 的檔案', area: project, parentId: folder.value.id, uploaderId: 10 })])
    const result = await deleteItem(folder.value.id, owner)
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error).toContain('B 的檔案')
    expect(store.getSnapshot().some((item) => item.id === 'b-file')).toBe(true)
    // 上傳者本人可以連資料夾一起刪
    expect((await deleteItem(folder.value.id, user(10))).ok).toBe(false)
    expect((await deleteItem('b-file', user(10))).ok).toBe(true)
    expect((await deleteItem(folder.value.id, owner)).ok).toBe(true)
  })

  it('renaming a document keeps its title in step, so editing does not undo the rename', async () => {
    const created = await createDocument(area, null, input, 9)
    if (!created.ok) throw new Error(created.error)
    const renamed = await renameItem(created.value.id, '1206 週會', 9)
    expect(renamed.ok && renamed.value.doc?.title).toBe('1206 週會')
    const doc = store.getSnapshot().find((item) => item.id === created.value.id)!.doc!
    const saved = await saveDocumentEdit(created.value.id, { ...doc, body: '改內文' }, created.value.version, 9)
    expect(saved.ok && saved.value.name).toBe('1206 週會')
  })

  it('copies and dispatched documents take their new name as title', async () => {
    const created = await createDocument(area, null, input, 9)
    if (!created.ok) throw new Error(created.error)
    const copy = await copyItem(created.value.id, 9)
    expect(copy.ok && copy.value.doc?.title).toBe('週會紀錄 (副本)')
    if (!copy.ok) return
    const edited = await saveDocumentEdit(copy.value.id, { ...copy.value.doc!, body: '只改內文' }, copy.value.version, 9)
    expect(edited.ok).toBe(true)
    const sent = await dispatchFiles([created.value.id], [9], 9)
    expect(sent.ok && sent.value[0].doc?.title).toBe(sent.ok ? sent.value[0].name : '')
  })

  it('saving into a deleted folder is refused', async () => {
    expect(await createDocument(area, 'gone-folder', input, 9)).toEqual({ ok: false, error: MISSING_FOLDER })
    expect(await addItems([file({ id: 'orphan', name: '孤兒', parentId: 'gone-folder' })])).toEqual({ ok: false, error: MISSING_FOLDER })
  })
})

describe('Writes from several browser tabs', () => {
  // 兩個分頁都在對方寫入前載入資料，且都還沒收到 storage 事件
  it('a second tab does not overwrite a file the first tab just saved', async () => {
    const tabA = store
    const tabB = otherTab()
    setFileStore(tabA)
    expect((await addItems([file({ id: 'from-a', name: 'A 分頁的文件' })])).ok).toBe(true)
    setFileStore(tabB)
    expect((await addItems([file({ id: 'from-b', name: 'B 分頁的文件' })])).ok).toBe(true)

    const saved = otherTab()
      .getSnapshot()
      .map((item) => item.id)
    expect(saved).toContain('from-a')
    expect(saved).toContain('from-b')
    expect(tabB.getSnapshot().map((item) => item.id)).toContain('from-a')
  })

  it('the name check sees a file another tab just saved', async () => {
    const tabB = otherTab()
    expect((await addItems([file({ id: 'from-a', name: '同名' })])).ok).toBe(true)
    setFileStore(tabB)
    const result = await addItems([file({ id: 'from-b', name: '同名' })])
    expect(result.ok && result.value.conflicts.map((item) => item.id)).toEqual(['from-b'])
  })

  it('a rename in one tab is kept when another tab deletes a different file', async () => {
    await addItems([file({ id: 'keep', name: '保留' }), file({ id: 'drop', name: '刪除' })])
    const tabB = otherTab()
    expect((await renameItem('keep', '改名後', 9)).ok).toBe(true)
    setFileStore(tabB)
    expect((await deleteItem('drop', owner)).ok).toBe(true)
    const saved = otherTab().getSnapshot()
    expect(saved.find((item) => item.id === 'keep')?.name).toBe('改名後')
    expect(saved.some((item) => item.id === 'drop')).toBe(false)
  })
})

describe('Folder links from another file area', () => {
  it("creating a folder under another user's personal folder is refused", async () => {
    const otherArea: FileArea = { type: 'personal', ownerId: 8 }
    const theirs = await createFolder(otherArea, null, '前一個帳號的資料夾', 8)
    if (!theirs.ok) throw new Error(theirs.error)
    expect(await createFolder(area, theirs.value.id, '新資料夾', 9)).toEqual({ ok: false, error: MISSING_FOLDER })
  })
})

describe('Dispatch notifications', () => {
  it('a dispatch with notify gives each recipient one notification for the batch', async () => {
    const now = new Date('2026-12-09T10:00:00+08:00')
    const result = await dispatchFiles(['demo-u9-1', 'demo-u9-2'], [10, 8], 9, { notify: true, now })
    if (!result.ok) throw new Error(result.error)
    const items = getFileStore().getSnapshot()
    const toLin = dispatchNotifications(items, 10)
    expect(toLin).toHaveLength(1)
    expect(toLin[0]).toMatchObject({ title: '王小明 派發了 2 個檔案給你', time: now.toISOString() })
    expect(dispatchNotifications(items, 8)).toHaveLength(1)
    expect(dispatchNotifications(items, 8)[0].id).not.toBe(toLin[0].id)
    expect(dispatchNotifications(items, 9)).toEqual([])
  })

  it('without notify there is no notification, and copies of a dispatched file do not repeat it', async () => {
    const quiet = await dispatchFiles(['demo-u9-1'], [10], 9)
    if (!quiet.ok) throw new Error(quiet.error)
    expect(dispatchNotifications(getFileStore().getSnapshot(), 10)).toEqual([])

    const sent = await dispatchFiles(['demo-u9-2'], [10], 9, { notify: true })
    if (!sent.ok) throw new Error(sent.error)
    expect((await copyItem(sent.value[0].id, 10)).ok).toBe(true)
    expect(dispatchNotifications(getFileStore().getSnapshot(), 10)[0].title).toBe('王小明 派發了 1 個檔案給你')
  })

  it('the notification goes away when the recipient deletes the files', async () => {
    const sent = await dispatchFiles(['demo-u9-1'], [10], 9, { notify: true })
    if (!sent.ok) throw new Error(sent.error)
    expect((await deleteItem(sent.value[0].id, user(10))).ok).toBe(true)
    expect(dispatchNotifications(getFileStore().getSnapshot(), 10)).toEqual([])
  })
})

describe('Dispatch after a source was deleted', () => {
  it('refuses the whole dispatch and creates no copies', async () => {
    expect((await deleteItem('demo-u9-2', owner)).ok).toBe(true)
    const before = getFileStore().getSnapshot().length
    expect(await dispatchFiles(['demo-u9-1', 'demo-u9-2'], [10], 9)).toEqual({ ok: false, error: MISSING_SOURCE })
    expect(getFileStore().getSnapshot()).toHaveLength(before)
  })

  it('keeps only the selected files that still exist', async () => {
    expect((await deleteItem('demo-u9-2', owner)).ok).toBe(true)
    expect(keepExisting(['demo-u9-1', 'demo-u9-2', 'missing'])).toEqual(['demo-u9-1'])
  })
})

describe('Editing a document that another tab already saved', () => {
  const input = { template: 'blank' as const, title: '週會紀錄', date: '2026-12-01', body: '內文' }

  it('refuses to save over the newer version and keeps it', async () => {
    const created = await createDocument(area, null, input, 9)
    if (!created.ok) throw new Error(created.error)
    const opened = created.value.version
    // 分頁 A 先改內文並儲存
    const fromA = await saveDocumentEdit(created.value.id, { ...input, body: 'A 的新內文' }, opened, 9)
    expect(fromA.ok && fromA.value.version).toBe('v1.1')
    // 分頁 B 用開啟時的舊表單只改標題
    const fromB = await saveDocumentEdit(created.value.id, { ...input, title: 'B 改的標題' }, opened, 9)
    expect(fromB).toEqual({ ok: false, error: DOC_CONFLICT })
    expect(store.getSnapshot().find((item) => item.id === created.value.id)?.doc?.body).toBe('A 的新內文')
  })

  it('a rename elsewhere is not a conflict', async () => {
    const created = await createDocument(area, null, input, 9)
    if (!created.ok) throw new Error(created.error)
    expect((await renameItem(created.value.id, '改名後', 9)).ok).toBe(true)
    const saved = await saveDocumentEdit(created.value.id, { ...input, title: '改名後', body: '改內文' }, created.value.version, 9)
    expect(saved.ok).toBe(true)
  })
})
