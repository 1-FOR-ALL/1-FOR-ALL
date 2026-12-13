// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { renameItem } from '../store/actions'
import { byLabel, byText, click, mountFiles, pageText, settle, type, visible, type Mounted } from '../test/mountApp'

let app: Mounted
afterEach(() => app?.unmount())

/** 頁面上的「上傳檔案」按鈕（不是頂部列的同名頁籤） */
const uploadButton = () =>
  visible<HTMLButtonElement>('button').find((button) => button.textContent === '上傳檔案' && !button.closest('[role="tablist"]'))!
const titleInput = () => visible<HTMLInputElement>('input:not([type="date"]):not([type="file"])')[0]
const bodyInput = () => visible<HTMLTextAreaElement>('textarea')[0]

describe('Edit a document in a kept-open tab', () => {
  it('a rename made elsewhere is kept when the title was not touched', async () => {
    app = await mountFiles('/files/documents/demo-u9-2/edit', 9)
    await act(async () => {
      renameItem('demo-u9-2', '週會-final', 9)
    })
    expect(titleInput().value).toBe('週會-final')
    await type(bodyInput(), '改了內文')
    await click(byText('儲存'))
    expect(app.store.getSnapshot().find((item) => item.id === 'demo-u9-2')).toMatchObject({
      name: '週會-final',
      doc: { title: '週會-final' },
    })
  })

  it('a title the user typed wins over a rename made elsewhere', async () => {
    app = await mountFiles('/files/documents/demo-u9-2/edit', 9)
    await type(titleInput(), '我自己取的名')
    await act(async () => {
      renameItem('demo-u9-2', '別處改的名', 9)
    })
    expect(titleInput().value).toBe('我自己取的名')
    await click(byText('儲存'))
    expect(app.store.getSnapshot().find((item) => item.id === 'demo-u9-2')?.name).toBe('我自己取的名')
  })
})

describe('Reusing an open upload tab', () => {
  it('keeps the folder a card already chose', async () => {
    app = await mountFiles('/files', 9)
    const folder = app.store
      .getSnapshot()
      .find((item) => item.name === '會議資料' && item.area.type === 'personal' && item.uploaderId === 9)!
    await click(byText('會議資料'))
    await click(uploadButton())
    const input = byLabel<HTMLInputElement>('選擇檔案')
    Object.defineProperty(input, 'files', { value: [new File(['x'], '放資料夾.pdf')], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await click(byText('下一步'))
    expect(pageText()).toContain('個人檔案區 / 會議資料')

    // 回首頁根目錄再按「上傳檔案」：沿用同一個頁籤，網址換成根目錄
    await act(async () => {
      await app.router.navigate('/files')
    })
    await click(uploadButton())
    expect(app.router.state.location.search).toBe('')
    expect(pageText()).toContain('個人檔案區 / 會議資料')

    await click(byText('請選擇'))
    await click(visible('[role="option"]').find((option) => option.textContent?.trim() === '報告')!)
    await click(byText('上傳'))
    await settle()
    expect(pageText()).not.toContain('請選擇存放位置')
    expect(app.store.getSnapshot().find((item) => item.name === '放資料夾')).toMatchObject({ parentId: folder.id })
  })
})
