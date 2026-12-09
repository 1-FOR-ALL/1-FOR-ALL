// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FileItem } from '../domain/types'
import { setBlobBackend } from '../store/blobStore'
import { STORAGE_KEY, createFileStore, createMemoryItemsBackend, syncAcrossTabs } from '../store/fileStore'
import { byLabel, byText, click, dialog, mountFiles, pageText, press, settle, visible, type Mounted } from '../test/mountApp'

let app: Mounted
afterEach(() => app?.unmount())

function fakeFile(name: string, content = 'x'): File {
  return new File([content], name)
}

async function choose(files: File[]) {
  const input = byLabel<HTMLInputElement>('選擇檔案')
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

async function pickCategories(count: number) {
  for (let index = 0; index < count; index++) {
    await click(byText('請選擇'))
    await click(visible('[role="option"]').find((option) => option.textContent?.trim() === '報告')!)
  }
}

const commit = (next: FileItem[]) =>
  act(async () => {
    app.store.commit(next)
  })

describe('Review fixes', () => {
  it('a folder holding someone else’s file cannot be deleted from the menu', async () => {
    // 林冠宇（10）是「Q4 行銷活動」的成員；專案檔案區只對看得到專案的人開放
    app = await mountFiles('/files?area=project&project=q4-campaign', 10)
    const base = app.store.getSnapshot().find((item) => item.area.type === 'project' && item.kind !== 'folder')!
    const folder: FileItem = {
      ...base,
      id: 'mine',
      kind: 'folder',
      name: '我的資料夾',
      ext: '',
      parentId: null,
      uploaderId: 10,
      blobKey: undefined,
    }
    const inner: FileItem = { ...base, id: 'theirs', name: '別人的檔案', parentId: 'mine', uploaderId: 9 }
    await commit([...app.store.getSnapshot(), folder, inner])
    await click(byLabel('我的資料夾 的操作'))
    const entry = byText('刪除資料夾') as HTMLButtonElement
    expect(entry.disabled).toBe(true)
    expect(entry.title).toContain('別人的檔案')
  })

  it('the preview shows 「—」 for a file without a version', async () => {
    app = await mountFiles('/files', 9)
    const base = app.store.getSnapshot().find((item) => item.id === 'demo-u9-1')!
    await commit([...app.store.getSnapshot(), { ...base, id: 'no-version', name: '無版本', version: '' }])
    await click(byLabel(`無版本${base.ext} 的操作`))
    await click(byText('預覽'))
    expect(dialog()!.textContent).toContain('版本—')
  })

  it('browser Back after choosing a category resets the dropdown', async () => {
    app = await mountFiles('/files', 9)
    await click(byLabel('分類'))
    await click(visible('[role="option"]').find((option) => option.textContent?.trim() === '報表')!)
    expect(byLabel('分類').textContent).toContain('報表')
    await act(async () => {
      await app.router.navigate(-1)
    })
    expect(app.router.state.location.search).toBe('')
    expect(byLabel('分類').textContent).toContain('全部分類')
    expect(pageText()).not.toContain('筆符合')
  })

  it('closing the partial-failure dialog with Esc keeps only the failed file', async () => {
    app = await mountFiles('/files/upload', 9)
    let failing = true
    setBlobBackend({
      ...app.blobs,
      put: (key, blob) =>
        failing && blob instanceof File && blob.name === '壞.pdf' ? Promise.reject(new Error('滿了')) : app.blobs.put(key, blob),
    })
    await choose([fakeFile('好.pdf'), fakeFile('壞.pdf')])
    await click(byText('下一步'))
    await pickCategories(2)
    await click(byText('上傳'))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('上傳失敗')

    await press(dialog()!, 'Escape')
    expect(dialog()).toBeNull()
    failing = false
    await click(byText('上傳'))
    await settle()
    expect(pageText()).not.toContain('檔名已存在')
    expect(dialog()?.getAttribute('aria-label')).toBe('上傳完成')
    expect(app.store.getSnapshot().filter((item) => item.name === '好')).toHaveLength(1)
    expect(app.store.getSnapshot().filter((item) => item.name === '壞')).toHaveLength(1)
  })

  it('an open upload tab follows a user switch', async () => {
    app = await mountFiles('/files/upload', 9)
    await app.setUser(10)
    await choose([fakeFile('換人.pdf')])
    await click(byText('下一步'))
    await pickCategories(1)
    await click(byText('上傳'))
    await settle()
    const saved = app.store.getSnapshot().find((item) => item.name === '換人')!
    expect(saved).toMatchObject({ area: { type: 'personal', ownerId: 10 }, uploaderId: 10 })
  })

  it('an open upload tab does not offer a folder deleted meanwhile', async () => {
    app = await mountFiles('/files', 9)
    const folder = app.store
      .getSnapshot()
      .find((item) => item.name === '會議資料' && item.area.type === 'personal' && item.uploaderId === 9)!
    await act(async () => {
      await app.router.navigate(`/files/upload?folder=${folder.id}`)
    })
    await commit(app.store.getSnapshot().filter((item) => item.id !== folder.id && item.parentId !== folder.id))
    await choose([fakeFile('孤兒.pdf')])
    await click(byText('下一步'))
    expect(pageText()).not.toContain('個人檔案區 / 會議資料')
    await pickCategories(1)
    await click(byText('上傳'))
    await settle()
    expect(app.store.getSnapshot().find((item) => item.name === '孤兒')).toMatchObject({ parentId: null })
  })
})

describe('Data persistence in the browser', () => {
  it('another browser tab’s save is picked up instead of being overwritten', async () => {
    localStorage.clear()
    // 兩個分頁共用同一份 localStorage 與 IndexedDB（這裡以同一個記憶體持久層代表）
    const shared = createMemoryItemsBackend()
    const store = createFileStore(localStorage, shared)
    const stop = syncAcrossTabs(store, window)
    const other = createFileStore(localStorage, shared)
    await Promise.all([store.ready, other.ready])
    const added: FileItem = { ...other.getSnapshot()[0], id: 'from-other-tab', name: '另一個分頁上傳的' }
    await other.commit([...other.getSnapshot(), added])
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }))
    await vi.waitFor(() => expect(store.getSnapshot().some((item) => item.id === 'from-other-tab')).toBe(true))

    // 之後這個分頁再存檔也不會蓋掉另一個分頁的資料
    await store.commit(store.getSnapshot().filter((item) => item.id !== store.getSnapshot()[0].id))
    const reopened = createFileStore(localStorage, shared)
    await reopened.ready
    expect(reopened.getSnapshot().some((item) => item.id === 'from-other-tab')).toBe(true)
    stop()
  })
})
