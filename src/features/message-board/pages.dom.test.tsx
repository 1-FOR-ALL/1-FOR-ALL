// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  ADMIN,
  WANG,
  buttonNamed,
  click,
  field,
  hasButton,
  mountMessageBoard,
  pageText,
  submitFormOf,
  totalCount,
  typeInto,
  unmountMessageBoard,
} from './test/mountMessageBoard'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})
afterEach(() => unmountMessageBoard())

/*
 * 示範模式的基準：種子資料在各列表的「共 N 則留言」。
 * 資料層介面調整前（dev f9d097c）量到的數字：公司留言板 4、業務部 3、所有部門 7、管理頁一般 11、封存 2、已刪除 2。
 * 之後的修改不能改變它們。
 */
describe('示範模式的基準筆數', () => {
  it.each([
    ['王小明的公司留言板', WANG, '/message-board', 4],
    ['王小明的業務部', WANG, '/message-board/dept', 3],
    ['管理員的所有部門', ADMIN, '/message-board/dept', 7],
    ['管理頁「一般」', ADMIN, '/message-board/manage', 11],
    ['管理頁「封存」', ADMIN, '/message-board/manage/archived', 2],
    ['管理頁「已刪除」', ADMIN, '/message-board/manage/deleted', 2],
  ] as const)('%s', async (_name, user, path, expected) => {
    await mountMessageBoard(user, path)
    expect(totalCount()).toBe(expected)
  })
})

describe('字數上限（兩種模式都檢查）', () => {
  // spectra-scenario: message-board / 超過上限時不送出 / 字數邊界
  it('一般詳情的回覆超過 2000 個字時不新增，輸入的文字還在', async () => {
    await mountMessageBoard(WANG, '/message-board/seed-company-seating')
    const before = /回覆（(\d+)）/.exec(pageText())?.[1]
    const long = '字'.repeat(2001)
    await typeInto(field('回覆內容'), long)
    await submitFormOf(field('回覆內容'))
    expect(pageText()).toContain('回覆最多 2000 個字')
    expect(field('回覆內容').value).toBe(long)
    expect(/回覆（(\d+)）/.exec(pageText())?.[1]).toBe(before)
  })

  // spectra-scenario: message-board / 超過上限時不送出 / 字數邊界
  it('管理詳情的回覆超過 2000 個字時不新增', async () => {
    await mountMessageBoard(ADMIN, '/message-board/manage/seed-company-seating')
    await typeInto(field('回覆內容'), '字'.repeat(2001))
    await submitFormOf(field('回覆內容'))
    expect(pageText()).toContain('回覆最多 2000 個字')
  })

  // spectra-scenario: message-board / 超過上限時不送出 / 字數邊界
  it('標題超過 100 個字時不建立留言', async () => {
    const mounted = await mountMessageBoard(WANG, '/message-board/new')
    await typeInto(field('標題'), '字'.repeat(101))
    await typeInto(field('內文'), '內文')
    await click(buttonNamed('發布'))
    expect(pageText()).toContain('標題最多 100 個字')
    expect(mounted.path()).toBe('/message-board/new')
  })
})

describe('置頂只限一般留言', () => {
  // spectra-scenario: message-board-management / 封存留言的詳情按鈕
  it('封存留言的管理詳情沒有置頂按鈕', async () => {
    await mountMessageBoard(ADMIN, '/message-board/manage/seed-sales-q3-review')
    expect(pageText()).toContain('Q3 業績檢討會議紀錄')
    expect(hasButton('取消封存')).toBe(true)
    expect(hasButton('刪除留言')).toBe(true)
    expect(hasButton('置頂')).toBe(false)
    expect(hasButton('取消置頂')).toBe(false)
  })

  // spectra-scenario: message-board-management / 封存的留言不能改置頂
  it('置頂的留言封存後沒有置頂按鈕，取消封存後仍是置頂', async () => {
    await mountMessageBoard(ADMIN, '/message-board/manage/seed-company-year-end-party')
    expect(hasButton('取消置頂')).toBe(true)
    await click(buttonNamed('封存'))
    expect(hasButton('取消置頂')).toBe(false)
    expect(hasButton('置頂')).toBe(false)
    await click(buttonNamed('取消封存'))
    expect(hasButton('取消置頂')).toBe(true)
  })
})
