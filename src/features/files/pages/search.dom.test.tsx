// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { byLabel, byText, click, mountFiles, pageText, type, visible, type Mounted } from '../test/mountApp'

let app: Mounted
afterEach(() => app?.unmount())

const rowNames = () => visible('[role="row"] [role="cell"]:first-child').map((cell) => cell.textContent)

describe('Keyword search and category filter', () => {
  it('Category applies on selection', async () => {
    app = await mountFiles('/files', 9)
    await click(byLabel('分類'))
    await click(byText('報表'))
    const reports = app.store
      .getSnapshot()
      .filter((item) => item.area.type === 'personal' && item.area.ownerId === 9 && item.kind !== 'folder' && item.category === '報表')
    expect(pageText()).toContain(`找到 ${reports.length} 筆符合「報表」的檔案（個人檔案區）`)
    expect(rowNames()).toHaveLength(reports.length)
    expect(app.router.state.location.search).toContain('category=')

    await click(byLabel('分類'))
    await click(byText('全部分類'))
    expect(pageText()).not.toContain('筆符合')
    expect(app.router.state.location.search).toBe('')
  })

  it('the category keeps an applied keyword but not unapplied typing', async () => {
    app = await mountFiles('/files?q=企劃', 9)
    await click(byLabel('分類'))
    await click(byText('企劃'))
    expect(pageText()).toContain('筆符合「企劃」的檔案')
    expect(new URLSearchParams(app.router.state.location.search).get('q')).toBe('企劃')
  })

  it('Clear search', async () => {
    app = await mountFiles('/files?folder=&q=企劃&category=企劃', 9)
    expect(pageText()).toContain('筆符合「企劃」的檔案')
    await click(byText('清除搜尋'))
    expect(app.router.state.location.search).toBe('')
    expect(pageText()).not.toContain('筆符合')
    expect(byLabel<HTMLInputElement>('搜尋檔名或關鍵字').value).toBe('')
    expect(byLabel('分類').textContent).toContain('全部分類')
    expect(rowNames()).toContain('會議資料')
  })

  it('Enter applies the keyword', async () => {
    app = await mountFiles('/files', 9)
    await type(byLabel<HTMLInputElement>('搜尋檔名或關鍵字'), '企劃')
    const form = byLabel('搜尋檔名或關鍵字').closest('form')!
    await act(async () => {
      form.requestSubmit()
    })
    expect(new URLSearchParams(app.router.state.location.search).get('q')).toBe('企劃')
    expect(pageText()).toContain('筆符合「企劃」的檔案（個人檔案區）')
  })
})
