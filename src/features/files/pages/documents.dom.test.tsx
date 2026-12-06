// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { byLabel, byText, click, dialog, mountFiles, pageText, type, type Mounted } from '../test/mountApp'

let app: Mounted
afterEach(() => {
  vi.restoreAllMocks()
  app?.unmount()
})

const titleInput = () => document.querySelector<HTMLInputElement>('input:not([type="date"]):not([type="file"])')!
const bodyInput = () => document.querySelector<HTMLTextAreaElement>('textarea')!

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
    const failing = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    await click(byText('儲存'))
    expect(dialog()?.getAttribute('aria-label')).toBe('儲存失敗')
    failing.mockRestore()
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
