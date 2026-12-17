// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { saveDocumentEdit } from '../store/actions'
import { byLabel, byText, click, dialog, mountFiles, pageText, settle, type, visible, type Mounted } from '../test/mountApp'

let app: Mounted
afterEach(() => {
  vi.restoreAllMocks()
  app?.unmount()
})

const titleInput = () => visible<HTMLInputElement>('input:not([type="date"]):not([type="file"])')[0]
const bodyInput = () => visible<HTMLTextAreaElement>('textarea')[0]

describe('Create a document from a template', () => {
  it('meeting template fills the outline and saving adds the document', async () => {
    app = await mountFiles('/files/new-document', 9)
    expect(pageText()).toContain('步驟 1／2')
    await click(byText('會議記錄時間、出席、討論、決議'))
    await click(byText('下一步'))
    expect(pageText()).toContain('填寫文件｜會議記錄')
    expect(bodyInput().value.startsWith('會議時間：')).toBe(true)
    expect(pageText()).toContain('存放位置：個人檔案區')

    await type(titleInput(), '11/25 產品週會會議記錄')
    await click(byText('儲存'))
    expect(dialog()?.getAttribute('aria-label')).toBe('文件已儲存')
    expect(pageText()).toContain('「11/25 產品週會會議記錄」已存至個人檔案區。')

    await click(byText('返回檔案管理頁'))
    expect(pageText()).toContain('11/25 產品週會會議記錄.docx')
    const saved = app.store.getSnapshot().find((item) => item.name === '11/25 產品週會會議記錄')!
    expect(saved).toMatchObject({ kind: 'doc', ext: '.docx', category: '會議記錄', version: 'v1.0' })
  })

  it('title is required', async () => {
    app = await mountFiles('/files/new-document', 9)
    await click(byText('下一步'))
    await click(byText('儲存'))
    expect(pageText()).toContain('請輸入主題名稱')
  })

  it('a save failure keeps every field', async () => {
    app = await mountFiles('/files/new-document', 9)
    await click(byText('下一步'))
    await type(titleInput(), '保留我')
    await type(bodyInput(), '內文保留')
    app.items.failWrites = true
    await click(byText('儲存'))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('儲存失敗')
    app.items.failWrites = false
    await click(byText('重回填寫文件'))
    expect(titleInput().value).toBe('保留我')
    expect(bodyInput().value).toBe('內文保留')
  })
})

describe('Edit a document', () => {
  it('a non-document id shows 找不到此文件', async () => {
    app = await mountFiles('/files/documents/demo-u9-1/edit', 9)
    expect(pageText()).toContain('找不到此文件')
  })

  it('someone else cannot edit my document', async () => {
    app = await mountFiles('/files/documents/demo-u9-2/edit', 10)
    expect(pageText()).toContain('找不到此文件')
  })

  it('editing bumps the minor version and returns to the list', async () => {
    app = await mountFiles('/files', 9)
    await click(byLabel('11/18 產品週會會議記錄.docx 的操作'))
    await click(byText('編輯'))
    expect(app.router.state.location.pathname).toBe('/files/documents/demo-u9-2/edit')
    expect(titleInput().value).toBe('11/18 產品週會會議記錄')
    await type(bodyInput(), '改過的內文')
    await click(byText('儲存'))
    expect(pageText()).toContain('版本更新為 v1.1')
    const saved = app.store.getSnapshot().find((item) => item.id === 'demo-u9-2')!
    expect(saved.doc?.body).toBe('改過的內文')
  })
})

describe('Changes made in another tab while the form is open', () => {
  it('the chosen folder was deleted: nothing is saved elsewhere and the user picks a new place', async () => {
    app = await mountFiles('/files/new-document?folder=demo-u9-meetings', 9)
    await click(byText('下一步'))
    expect(pageText()).toContain('會議資料')
    await type(titleInput(), '資料夾被刪掉了')
    await type(bodyInput(), '保留的內文')

    // 另一個分頁刪除了這個資料夾
    await act(async () => {
      await app.store.commit(
        app.store.getSnapshot().filter((item) => item.id !== 'demo-u9-meetings' && item.parentId !== 'demo-u9-meetings'),
      )
    })
    await click(byText('儲存'))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('存放位置已不存在')
    expect(app.store.getSnapshot().some((item) => item.name === '資料夾被刪掉了')).toBe(false)

    await click(byText('重新選擇存放位置'))
    expect(pageText()).toContain('步驟 1／2')
    await click(byText('下一步'))
    expect(titleInput().value).toBe('資料夾被刪掉了')
    expect(bodyInput().value).toBe('保留的內文')
    await click(byText('儲存'))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('文件已儲存')
    expect(app.store.getSnapshot().find((item) => item.name === '資料夾被刪掉了')?.parentId).toBeNull()
  })

  it('the document was saved elsewhere: an old form does not overwrite the newer body', async () => {
    app = await mountFiles('/files/documents/demo-u9-2/edit', 9)
    const opened = app.store.getSnapshot().find((item) => item.id === 'demo-u9-2')!
    // 分頁 A 改了內文並儲存
    await act(async () => {
      const saved = await saveDocumentEdit('demo-u9-2', { ...opened.doc!, body: 'A 分頁的新內文' }, opened.version, 9)
      expect(saved.ok).toBe(true)
    })
    // 這個分頁（B）只改標題
    await type(titleInput(), 'B 改的標題')
    await click(byText('儲存'))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('文件已被更新')
    const current = app.store.getSnapshot().find((item) => item.id === 'demo-u9-2')!
    expect(current.doc?.body).toBe('A 分頁的新內文')
    expect(current.name).not.toBe('B 改的標題')

    await click(byText('繼續編輯'))
    expect(titleInput().value).toBe('B 改的標題')
    await click(byText('儲存'))
    await settle()
    await click(byText('重新載入'))
    expect(bodyInput().value).toBe('A 分頁的新內文')
    await type(titleInput(), 'B 改的標題')
    await click(byText('儲存'))
    await settle()
    expect(pageText()).toContain('版本更新為 v1.2')
    const saved = app.store.getSnapshot().find((item) => item.id === 'demo-u9-2')!
    expect(saved.doc).toMatchObject({ title: 'B 改的標題', body: 'A 分頁的新內文' })
  })
})
