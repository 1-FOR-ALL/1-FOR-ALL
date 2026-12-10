// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_MEETING_DOC } from '../domain/demoData'
import { PRINT_ROOT_ID } from '../store/print'
import { byLabel, byText, click, dialog, mountFiles, pageText, settle, visible, type Mounted } from '../test/mountApp'

let app: Mounted
let savedNames: string[]
let savedBlobs: Blob[]

beforeEach(() => {
  savedNames = []
  savedBlobs = []
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    savedBlobs.push(blob as Blob)
    return 'blob:test'
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    savedNames.push(this.download)
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  app?.unmount()
})

const menuOf = (fileName: string) => click(byLabel(`${fileName} 的操作`))
const menuItem = (label: string) => byText(label) as HTMLButtonElement

describe('Preview dialog', () => {
  it('a DOCS item pages through 20 lines at a time', async () => {
    app = await mountFiles('/files', 9)
    await menuOf('11/18 產品週會會議記錄.docx')
    await click(menuItem('預覽'))
    expect(dialog()?.getAttribute('aria-label')).toBe('11/18 產品週會會議記錄.docx')
    expect(pageText()).toContain('第 1 / 3 頁')
    expect(pageText()).toContain('上傳者王小明')
    await click(dialog()!.querySelector('[aria-label="下一頁"]')!)
    expect(pageText()).toContain('第 2 / 3 頁')
  })

  it('a demo file shows the placeholder and disables download', async () => {
    app = await mountFiles('/files', 9)
    await menuOf('Q4_行銷企劃_v2.pptx')
    await click(menuItem('預覽'))
    const download = [...dialog()!.querySelectorAll('button')].find((button) => button.textContent === '下載')!
    expect(download.disabled).toBe(true)
    expect(download.parentElement?.getAttribute('title')).toBe('示範資料，無實際檔案')
  })
})

describe('Download', () => {
  it('the demo file menu has 下載 disabled', async () => {
    app = await mountFiles('/files', 9)
    await menuOf('Q4_行銷企劃_v2.pptx')
    expect(menuItem('下載').disabled).toBe(true)
    expect(menuItem('下載').title).toBe('示範資料，無實際檔案')
  })

  it('a DOCS item downloads as Word and shows the done dialog', async () => {
    app = await mountFiles('/files', 9)
    await menuOf('11/18 產品週會會議記錄.docx')
    await click(menuItem('下載'))
    await click(menuItem('Word (.docx)'))
    await settle()
    expect(savedNames).toEqual(['11/18 產品週會會議記錄.docx'])
    expect(dialog()?.getAttribute('aria-label')).toBe('下載完成')
    expect(pageText()).toMatch(/已將「11\/18 產品週會會議記錄\.docx」（\d+ KB）儲存至「下載」資料夾。/)
  })

  it('an uploaded file downloads its content; a read failure offers retry', async () => {
    app = await mountFiles('/files', 9)
    const base = app.store.getSnapshot().find((item) => item.id === 'demo-u9-1')!
    await act(async () => {
      app.store.commit([...app.store.getSnapshot(), { ...base, id: 'up-1', name: '上傳的表', ext: '.xlsx', blobKey: 'missing' }])
    })
    await menuOf('上傳的表.xlsx')
    await click(menuItem('下載'))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('下載失敗')

    await app.blobs.put('missing', new Blob(['abc']))
    await click(byText('重新下載'))
    await settle()
    expect(savedNames).toEqual(['上傳的表.xlsx'])
    expect(dialog()?.getAttribute('aria-label')).toBe('下載完成')
  })
})

describe('Upload result', () => {
  it('Downloaded content equals the original', async () => {
    const original = new Uint8Array([0, 1, 2, 250, 251, 252, ...new TextEncoder().encode('內容 hello')])
    app = await mountFiles('/files/upload', 9)
    const input = byLabel<HTMLInputElement>('選擇檔案')
    Object.defineProperty(input, 'files', { value: [new File([original], '原檔.bin')], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await click(byText('下一步'))
    await click(byText('請選擇'))
    await click(visible('[role="option"]').find((option) => option.textContent?.trim() === '報告')!)
    await click(byText('上傳'))
    await settle()
    await click(byText('返回檔案列表'))

    await menuOf('原檔.bin')
    await click(menuItem('下載'))
    await settle()
    expect(savedNames).toEqual(['原檔.bin'])
    expect(new Uint8Array(await savedBlobs.at(-1)!.arrayBuffer())).toEqual(original)
  })
})

describe('Browser print', () => {
  it('prints the whole document through window.print without a module dialog', async () => {
    app = await mountFiles('/files', 9)
    let printed = ''
    const print = vi.fn(() => {
      printed = document.getElementById(PRINT_ROOT_ID)?.textContent ?? ''
    })
    window.print = print
    await menuOf('11/18 產品週會會議記錄.docx')
    await click(menuItem('列印'))
    await settle()
    expect(print).toHaveBeenCalledTimes(1)
    expect(printed).toContain('11/18 產品週會會議記錄')
    expect(printed).toContain(DEMO_MEETING_DOC.body)
    expect(dialog()).toBeNull()

    await act(async () => {
      window.dispatchEvent(new Event('afterprint'))
    })
    expect(document.getElementById(PRINT_ROOT_ID)).toBeNull()
  })

  it('the DOCS PDF download uses the same print', async () => {
    app = await mountFiles('/files', 9)
    const print = vi.fn()
    window.print = print
    await menuOf('11/18 產品週會會議記錄.docx')
    await click(menuItem('下載'))
    await click(menuItem('PDF'))
    await settle()
    expect(print).toHaveBeenCalledTimes(1)
    expect(dialog()).toBeNull()
  })

  it('an uploaded xlsx cannot be printed', async () => {
    app = await mountFiles('/files', 9)
    const base = app.store.getSnapshot().find((item) => item.id === 'demo-u9-1')!
    await act(async () => {
      app.store.commit([...app.store.getSnapshot(), { ...base, id: 'up-2', name: '試算', ext: '.xlsx', blobKey: 'k' }])
    })
    await menuOf('試算.xlsx')
    expect(menuItem('列印').disabled).toBe(true)
    expect(menuItem('列印').title).toBe('此格式無法列印，請下載後列印')
  })
})
