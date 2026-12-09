// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { byLabel, byText, click, dialog, mountFiles, pageText, type, visible, type Mounted } from '../test/mountApp'

let app: Mounted
afterEach(() => app?.unmount())

const topBar = () => document.querySelector('[role="tablist"]')!
const tabLabels = () => [...topBar().querySelectorAll('[role="tab"]')].map((tab) => tab.textContent?.trim())
const selectTab = (label: string) => click([...topBar().querySelectorAll('button')].find((button) => button.textContent?.trim() === label)!)
const go = async (path: string) => {
  await app.router.navigate(path)
  await click(document.body)
}
const titleInput = () => visible<HTMLInputElement>('input:not([type="date"]):not([type="file"])')[0]

describe('Module registration and top-bar tabs', () => {
  it('Unsaved input survives switching tabs', async () => {
    app = await mountFiles('/files/new-document', 9)
    await click(byText('會議記錄時間、出席、討論、決議'))
    await click(byText('下一步'))
    await type(titleInput(), '季度報告')

    await selectTab('檔案管理')
    expect(app.router.state.location.pathname).toBe('/files')
    expect(pageText()).toContain('個人檔案區')
    expect(pageText()).not.toContain('季度報告')

    await selectTab('新增文件')
    expect(titleInput().value).toBe('季度報告')
  })

  it('the home tab keeps its search while a sub-page is open', async () => {
    app = await mountFiles('/files', 9)
    await type(byLabel<HTMLInputElement>('搜尋檔名或關鍵字'), '企劃')
    await click(byText('上傳檔案'))
    expect(tabLabels()).toEqual(['檔案管理', '上傳檔案'])
    await selectTab('檔案管理')
    expect(byLabel<HTMLInputElement>('搜尋檔名或關鍵字').value).toBe('企劃')
  })

  it('Closing the selected tab', async () => {
    app = await mountFiles('/files/upload', 9)
    await go('/files/dispatch')
    expect(tabLabels()).toEqual(['檔案管理', '上傳檔案', '派發檔案'])
    await click(byLabel('關閉「派發檔案」'))
    expect(app.router.state.location.pathname).toBe('/files/upload')
    expect(tabLabels()).toEqual(['檔案管理', '上傳檔案'])
    expect(document.querySelector('[data-tab="/files/dispatch"]')).toBeNull()
  })

  it('several edit tabs stay open side by side', async () => {
    app = await mountFiles('/files/documents/demo-u9-2/edit', 9)
    const original = app.store.getSnapshot().find((item) => item.id === 'demo-u9-2')!
    await click(document.body)
    app.store.commit([...app.store.getSnapshot(), { ...original, id: 'doc-copy', name: '副本' }])
    await go('/files/documents/doc-copy/edit')
    expect(tabLabels()).toEqual(['檔案管理', '編輯文件', '編輯文件'])
  })

  it('a background tab does not show its dialog', async () => {
    app = await mountFiles('/files', 8)
    await click(byText('新增資料夾'))
    expect(dialog()).not.toBeNull()
    await go('/files/upload')
    expect(dialog()).toBeNull()
    await go('/files')
    expect(dialog()?.getAttribute('aria-label')).toBe('新增資料夾')
  })

  it('finishing a flow closes its tab', async () => {
    app = await mountFiles('/files/new-document', 9)
    expect(tabLabels()).toEqual(['檔案管理', '新增文件'])
    await click(byText('取消'))
    expect(app.router.state.location.pathname).toBe('/files')
    expect(tabLabels()).toEqual(['檔案管理'])
  })
})

describe('Unknown addresses under /files', () => {
  it('goes back to the home page without opening a blank tab', async () => {
    app = await mountFiles('/files', 9)
    await go('/files/foo')
    expect(app.router.state.location.pathname).toBe('/files')
    expect(tabLabels()).toEqual(['檔案管理'])
    expect(pageText()).toContain('個人檔案區')
  })
})
