// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { byText, click, dialog, mountFiles, pageText, type, visible, type Mounted } from '../test/mountApp'

let app: Mounted
afterEach(() => app?.unmount())

const nameInput = () => {
  const label = visible<HTMLLabelElement>('label').find((element) => element.textContent === '資料夾名稱 *')!
  return document.getElementById(label.htmlFor) as HTMLInputElement
}

describe('Folders', () => {
  it('Nested folder', async () => {
    app = await mountFiles('/files', 9)
    await click(byText('會議資料'))
    const parent = app.store
      .getSnapshot()
      .find((item) => item.kind === 'folder' && item.name === '會議資料' && item.uploaderId === 9 && item.area.type === 'personal')!
    expect(new URLSearchParams(app.router.state.location.search).get('folder')).toBe(parent.id)

    await click(byText('新增資料夾'))
    expect(pageText()).toContain('建立在：個人檔案區 / 會議資料')
    await type(nameInput(), 'Q1')
    await click(byText('建立', dialog()!))

    expect(dialog()).toBeNull()
    expect(pageText()).toContain('已建立資料夾「Q1」。')
    expect(byText('Q1')).toBeTruthy()
    const nav = visible('nav[aria-label="目前位置"]')[0].textContent ?? ''
    expect(nav).toContain('個人檔案區')
    expect(nav).toContain('會議資料')
    const created = app.store.getSnapshot().find((item) => item.name === 'Q1')!
    expect(created).toMatchObject({ kind: 'folder', parentId: parent.id })
  })

  it('a duplicate name shows the error under the field and keeps the dialog', async () => {
    app = await mountFiles('/files', 9)
    await click(byText('新增資料夾'))
    await type(nameInput(), '會議資料')
    await click(byText('建立', dialog()!))
    expect(dialog()?.getAttribute('aria-label')).toBe('新增資料夾')
    expect(pageText()).toContain('此位置已有同名資料夾，請改用其他名稱')
  })
})
