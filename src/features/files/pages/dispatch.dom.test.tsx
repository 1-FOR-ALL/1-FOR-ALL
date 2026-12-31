// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { byLabel, byText, click, dialog, mountFiles, pageText, settle, type, visible, type Mounted } from '../test/mountApp'

let app: Mounted
afterEach(() => app?.unmount())

/** 打開側欄的通知鈴鐺，回傳通知清單的文字 */
async function openBell(): Promise<string> {
  await click(document.querySelector<HTMLElement>('button[aria-label^="通知"]')!)
  return document.querySelector('[aria-label="通知清單"]')?.textContent ?? ''
}

const dispatchButton = () => visible<HTMLButtonElement>('button').find((button) => button.textContent === '派發') as HTMLButtonElement

/**
 * 按「派發」並等對話框出現：負載高（大量平行執行）時，勾選後的畫面或人員清單可能還沒更新完。
 * 先確認按鈕可按，失敗時訊息會指出是勾選沒生效，而不是只看到對話框是 null
 */
async function openDispatch() {
  expect(dispatchButton().disabled).toBe(false)
  await click(dispatchButton())
  for (let index = 0; index < 20 && (!dialog() || dialog()!.textContent!.includes('載入中…')); index++) await settle(1)
  expect(dialog()).not.toBeNull()
}

describe('Dispatch files to colleagues: list', () => {
  it('starts with nothing selected; folders have no checkbox; select all picks the page', async () => {
    app = await mountFiles('/files/dispatch', 9)
    expect(pageText()).toContain('已選取 0 個檔案')
    expect(dispatchButton().disabled).toBe(true)
    expect(document.querySelector('[aria-label="選取 會議資料"]')).toBeNull()
    await click(byLabel('全選'))
    expect(pageText()).toContain('已選取 9 個檔案')
    await click(byLabel('全選'))
    expect(pageText()).toContain('已選取 0 個檔案')
  })

  it('王小明 cannot dispatch the confidential file', async () => {
    app = await mountFiles('/files/dispatch?area=department', 9)
    await click(byLabel('選取 2027_人事預算.xlsx'))
    expect(pageText()).toContain('已選取 1 個檔案')
    await openDispatch()
    expect(dialog()?.getAttribute('aria-label')).toBe('權限不足')
    expect(pageText()).toContain('您沒有派發「2027_人事預算.xlsx」的權限。')
    expect(pageText()).toContain('部門機密檔案僅限部門主管派發。')
  })
})

describe('Dispatch files to colleagues: people and result', () => {
  it('王小明 dispatches 2 files to 林冠宇, who sees them in the personal area', async () => {
    app = await mountFiles('/files/dispatch', 9)
    await click(byLabel('選取 Q4_行銷企劃_v2.pptx'))
    await click(byLabel('選取 客戶拜訪報告_A公司.pdf'))
    await openDispatch()
    expect(dialog()?.getAttribute('aria-label')).toBe('選取派發人員')
    expect(pageText()).toContain('派發檔案：Q4_行銷企劃_v2.pptx、客戶拜訪報告_A公司.pdf')

    const people = visible('[aria-label="人員"]')[0].textContent ?? ''
    expect(people).toContain('陳志豪')
    expect(people).toContain('林冠宇')
    expect(people).not.toContain('王小明')

    const confirm = () => byText('確認派發') as HTMLButtonElement
    expect(confirm().disabled).toBe(true)
    await type(dialog()!.querySelector<HTMLInputElement>('input[placeholder="搜尋姓名"]')!, '林')
    await click(dialog()!.querySelector('[aria-label="人員"] input[type="checkbox"]')!)
    expect(pageText()).toContain('已選人員（1）')
    expect(pageText()).toContain('林冠宇（業務部）')
    const notify = [...dialog()!.querySelectorAll('label')]
      .find((label) => label.textContent?.includes('同時發送通知給派發對象'))!
      .querySelector('input')!
    expect(notify.checked).toBe(true)
    await click(notify)
    await click(confirm())

    expect(dialog()?.getAttribute('aria-label')).toBe('派發成功')
    expect(pageText()).toContain('已將 2 個檔案派發給林冠宇（業務部）。')
    expect(pageText()).toContain('檔案會出現在對方的個人檔案區。')
    expect(pageText()).not.toContain('對方會收到通知')

    await click(byText('確定'))
    await app.setUser(10)
    await act(async () => {
      await app.router.navigate('/files?q=(副本)')
    })
    // 林冠宇原本就有同名的示範檔，派發來的檔案套用副本命名
    expect(pageText()).toContain('Q4_行銷企劃_v2 (副本).pptx')
    expect(pageText()).toContain('客戶拜訪報告_A公司 (副本).pdf')
    // 取消勾選「同時發送通知」：對方的鈴鐺沒有派發通知
    expect(await openBell()).not.toContain('派發了')
  })

  it('keeping 同時發送通知 checked says the recipient is notified', async () => {
    app = await mountFiles('/files/dispatch', 9)
    await click(byLabel('選取 Q4_行銷企劃_v2.pptx'))
    await openDispatch()
    await type(dialog()!.querySelector<HTMLInputElement>('input[placeholder="搜尋姓名"]')!, '林')
    await click(dialog()!.querySelector('[aria-label="人員"] input[type="checkbox"]')!)
    await click(byText('確認派發'))
    expect(dialog()?.getAttribute('aria-label')).toBe('派發成功')
    expect(pageText()).toContain('已將 1 個檔案派發給林冠宇（業務部）。')
    expect(pageText()).toContain('對方會收到通知，檔案會出現在對方的個人檔案區。')

    await click(byText('確定'))
    await app.setUser(10)
    const bell = await openBell()
    expect(bell).toContain('王小明 派發了 1 個檔案給你')
    expect(bell).toContain('Q4_行銷企劃_v2 (副本).pptx')
  })
})

describe('Dispatch after a source was deleted', () => {
  it('says the file is gone, drops it from the selection and creates nothing', async () => {
    app = await mountFiles('/files/dispatch', 9)
    await click(byLabel('選取 Q4_行銷企劃_v2.pptx'))
    await openDispatch()
    await type(dialog()!.querySelector<HTMLInputElement>('input[placeholder="搜尋姓名"]')!, '林')
    await click(dialog()!.querySelector('[aria-label="人員"] input[type="checkbox"]')!)

    // 確認前，另一個分頁刪掉了來源
    const source = app.store
      .getSnapshot()
      .find((item) => item.name === 'Q4_行銷企劃_v2' && item.area.type === 'personal' && item.area.ownerId === 9)!
    await act(async () => {
      await app.store.commit(app.store.getSnapshot().filter((item) => item.id !== source.id))
    })
    const before = app.store.getSnapshot().length
    await click(byText('確認派發'))
    await settle()

    expect(dialog()?.getAttribute('aria-label')).toBe('無法派發')
    expect(pageText()).toContain('部分檔案已不存在，請重新選取要派發的檔案')
    expect(app.store.getSnapshot()).toHaveLength(before)
    await click(byText('確定'))
    expect(pageText()).toContain('已選取 0 個檔案')
  })
})
