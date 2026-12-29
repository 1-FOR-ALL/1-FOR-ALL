// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ADMIN, WANG, mountMessageBoard, totalCount, unmountMessageBoard } from './test/mountMessageBoard'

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
