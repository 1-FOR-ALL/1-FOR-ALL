// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { byLabel, byText, click, dialog, mountFiles, pageText, press, type, type Mounted } from '../test/mountApp'

let app: Mounted
afterEach(() => app?.unmount())

const openMenu = async (fileName: string) => click(byLabel(`${fileName} 的操作`))

describe('Row action menu', () => {
  it('Menu is not clipped by the table', async () => {
    app = await mountFiles('/files', 9)
    await openMenu('Q4_行銷企劃_v2.pptx')
    const menu = document.querySelector('[role="menu"]')!
    expect(menu.parentElement).toBe(document.body)
    expect(menu.closest('[role="cell"]')).toBeNull()
    expect(menu.querySelectorAll('[role="menuitem"]')).toHaveLength(6)
  })

  it('opens, closes with Escape and moves with arrow keys', async () => {
    app = await mountFiles('/files', 9)
    await openMenu('Q4_行銷企劃_v2.pptx')
    const menu = document.querySelector('[role="menu"]')!
    expect([...menu.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent)).toEqual([
      '預覽',
      '下載',
      '重新命名',
      '複製',
      '列印',
      '刪除檔案',
    ])
    expect(document.activeElement?.textContent).toBe('預覽')
    // 示範資料的「下載」停用，方向鍵跳過停用項目
    await press(document.activeElement!, 'ArrowDown')
    expect(document.activeElement?.textContent).toBe('重新命名')
    await press(document.activeElement!, 'Escape')
    expect(document.querySelector('[role="menu"]')).toBeNull()
  })

  it('closes on an outside click', async () => {
    app = await mountFiles('/files', 9)
    await openMenu('Q4_行銷企劃_v2.pptx')
    await act(async () => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(document.querySelector('[role="menu"]')).toBeNull()
  })

  it('王小明 sees rename and delete disabled on 林冠宇 department file', async () => {
    app = await mountFiles('/files?area=department', 9)
    const file = app.store
      .getSnapshot()
      .find((item) => item.area.type === 'department' && item.area.department === 'sales' && item.uploaderId === 10)!
    await openMenu(`${file.name}${file.ext}`)
    expect((byText('重新命名') as HTMLButtonElement).disabled).toBe(true)
    expect((byText('刪除檔案') as HTMLButtonElement).disabled).toBe(true)
    expect((byText('複製') as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('Rename', () => {
  it('rejects a duplicate name and keeps the item', async () => {
    app = await mountFiles('/files', 9)
    await openMenu('11/18 產品週會會議記錄.docx')
    await click(byText('重新命名'))
    expect(pageText()).toContain('原檔名：11/18 產品週會會議記錄.docx')
    expect(pageText()).toContain('副檔名不可修改')
    await type(dialog()!.querySelector('input')!, '年度企劃書_草稿')
    await click(byText('確定'))
    expect(pageText()).toContain('檔名已存在，請改用其他名稱')
    expect(app.store.getSnapshot().some((item) => item.name === '11/18 產品週會會議記錄')).toBe(true)
  })

  it('renames and shows the notice', async () => {
    app = await mountFiles('/files', 9)
    await openMenu('11/18 產品週會會議記錄.docx')
    await click(byText('重新命名'))
    await type(dialog()!.querySelector('input')!, '產品週會紀錄')
    await click(byText('確定'))
    expect(dialog()).toBeNull()
    expect(pageText()).toContain('已將檔名改為「產品週會紀錄.docx」。')
  })
})

describe('Copy', () => {
  it('creates a copy, shows the notice and the count grows by one', async () => {
    app = await mountFiles('/files', 9)
    expect(pageText()).toContain('共 15 筆')
    await openMenu('Q4_行銷企劃_v2.pptx')
    await click(byText('複製'))
    expect(pageText()).toContain('已建立副本「Q4_行銷企劃_v2 (副本).pptx」。')
    expect(pageText()).toContain('共 16 筆')
  })
})

describe('Delete', () => {
  it('asks for confirmation and removes the file', async () => {
    app = await mountFiles('/files', 9)
    await openMenu('Q4_行銷企劃_v2.pptx')
    await click(byText('刪除檔案'))
    expect(pageText()).toContain('確定要刪除「Q4_行銷企劃_v2.pptx」嗎？刪除後將無法復原。')
    await click(byText('刪除'))
    expect(pageText()).toContain('已刪除「Q4_行銷企劃_v2.pptx」。')
    expect(pageText()).toContain('共 14 筆')
  })

  it('a folder states how many items go with it', async () => {
    app = await mountFiles('/files', 9)
    await openMenu('會議資料')
    await click(byText('刪除資料夾'))
    expect(pageText()).toContain('資料夾內的 2 個項目也會一併刪除。')
  })
})

describe('Permission rules: opening', () => {
  it('A confidential file without permission', async () => {
    app = await mountFiles('/files?area=department', 9)
    await click(byLabel('2027_人事預算.xlsx 的操作'))
    for (const label of ['預覽', '下載', '列印']) {
      const entry = byText(label) as HTMLButtonElement
      expect(entry.disabled).toBe(true)
      expect(entry.title).toBe('部門機密檔案僅限上傳者與部門主管開啟')
    }
  })

  it('File names are not clickable', async () => {
    app = await mountFiles('/files', 9)
    expect(() => byText('11/18 產品週會會議記錄.docx')).toThrow()
    expect(pageText()).toContain('11/18 產品週會會議記錄.docx')
    await click(byText('會議資料'))
    expect(new URLSearchParams(app.router.state.location.search).get('folder')).not.toBeNull()
  })
})
