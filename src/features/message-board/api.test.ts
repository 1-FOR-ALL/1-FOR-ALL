import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authorizedRequest } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'
import { fetchManagedPosts, fetchMembers, fetchMentionNotifications, fetchPost, fetchPosts, fetchUnreadCounts } from './api'

/*
 * 後端回應怎麼轉成前端的留言與寫入結果。後端由假的 authorizedRequest 扮演。
 */

vi.mock('../../auth/authApi', () => ({ authorizedRequest: vi.fn() }))
const request = vi.mocked(authorizedRequest)

/** 後端回傳的一則留言 */
const raw = (overrides: Record<string, unknown> = {}) => ({
  id: '42',
  scope: 'sales',
  title: '客戶拜訪排程協調',
  body: '請 @王小明 確認',
  author_id: '8',
  author_name: '陳志豪',
  created_at: '2026-12-20T02:00:00.000Z',
  updated_at: '2026-12-21T02:00:00.000Z',
  is_pinned: false,
  status: 'normal',
  status_before_delete: null,
  view_count: 7,
  reply_count: 2,
  replier_count: 1,
  latest_repliers: [{ id: '5', name: '林冠宇' }],
  mentions: [{ id: '9', name: '王小明' }],
  is_unread: true,
  has_new_mention: false,
  ...overrides,
})

const rawReply = (overrides: Record<string, unknown> = {}) => ({
  id: '7',
  post_id: '42',
  author_id: '5',
  author_name: '林冠宇',
  body: '收到 @陳志豪',
  created_at: '2026-12-21T03:00:00.000Z',
  updated_at: '2026-12-21T03:00:00.000Z',
  deleted: false,
  deleted_by: null,
  mentions: [{ id: '8', name: '陳志豪' }],
  ...overrides,
})

const lastCall = () => request.mock.calls.at(-1)!

beforeEach(() => {
  request.mockReset()
})

describe('後端回傳的留言轉成前端的格式', () => {
  // spectra-scenario: message-board-api / 轉換一則部門留言 / 欄位轉換
  it('轉換一則部門留言', async () => {
    request.mockResolvedValue([raw()])
    const [post] = await fetchPosts()
    expect(post).toMatchObject({
      id: '42',
      author_id: 8,
      scope: 'sales',
      author_name: '陳志豪',
      latest_repliers: [{ id: 5, name: '林冠宇' }],
      is_unread: true,
      has_new_mention: false,
      reply_count: 2,
      replier_count: 1,
      view_count: 7,
      mention_names: ['王小明'],
      status: 'normal',
      status_before_delete: undefined,
    })
    expect(lastCall()[0]).toBe('/api/message-board/posts')
  })

  // spectra-scenario: message-board-api / 回應格式不正確
  it.each([
    ['data 不是陣列', { posts: [] }],
    ['留言沒有 has_new_mention', [raw({ has_new_mention: undefined })]],
    ['scope 是 legal', [raw({ scope: 'legal' })]],
    ['status 不認得', [raw({ status: 'hidden' })]],
    ['缺 author_name', [raw({ author_name: undefined })]],
    ['latest_repliers 的格式不對', [raw({ latest_repliers: [{ name: '林冠宇' }] })]],
  ])('回應格式不正確：%s', async (_name, data) => {
    request.mockResolvedValue(data)
    await expect(fetchPosts()).rejects.toMatchObject({ status: 0, message: '伺服器回應的格式不正確' })
  })

  // spectra-scenario: message-board-api / 作者姓名來自後端
  it('作者姓名來自後端，不查示範人員名單', async () => {
    request.mockResolvedValue([raw({ author_id: '99', author_name: '王小明' })])
    expect((await fetchPosts())[0]).toMatchObject({ author_id: 99, author_name: '王小明' })
  })

  it('已刪除的留言保留刪除前的狀態；回覆者最多取三位', async () => {
    const people = ['甲', '乙', '丙', '丁'].map((name, index) => ({ id: String(index + 1), name }))
    request.mockResolvedValue([raw({ status: 'deleted', status_before_delete: 'archived', latest_repliers: people })])
    const [post] = await fetchManagedPosts('deleted')
    expect(post.status_before_delete).toBe('archived')
    expect(post.latest_repliers.map((person) => person.name)).toEqual(['甲', '乙', '丙'])
  })
})

describe('管理列表與單則留言', () => {
  // spectra-scenario: message-board-api / 狀態頁籤對應查詢參數
  it.each(['normal', 'archived', 'deleted'] as const)('狀態頁籤對應查詢參數：%s', async (status) => {
    request.mockResolvedValue([])
    await fetchManagedPosts(status)
    expect(lastCall()[0]).toBe(`/api/message-board/manage?status=${status}`)
  })

  it('單則留言連同回覆一起轉換', async () => {
    request.mockResolvedValue(raw({ replies: [rawReply(), rawReply({ id: '8', deleted: true, deleted_by: 'author' })] }))
    const post = await fetchPost('42')
    expect(lastCall()[0]).toBe('/api/message-board/posts/42')
    expect(post?.replies).toEqual([
      {
        id: '7',
        author_id: 5,
        author_name: '林冠宇',
        body: '收到 @陳志豪',
        created_at: '2026-12-21T03:00:00.000Z',
        deleted: false,
        deleted_by: undefined,
        mention_names: ['陳志豪'],
      },
      expect.objectContaining({ id: '8', deleted: true, deleted_by: 'author' }),
    ])
  })

  it('管理詳情帶 include_deleted=true', async () => {
    request.mockResolvedValue(raw({ replies: [] }))
    await fetchPost('42', true)
    expect(lastCall()[0]).toBe('/api/message-board/posts/42?include_deleted=true')
  })

  it('後端回 404 時回傳 null（找不到），連線失敗則丟出錯誤（讀取失敗）', async () => {
    request.mockRejectedValue(new ApiError(404, 'Not found'))
    expect(await fetchPost('42')).toBeNull()
    request.mockRejectedValue(new ApiError(0, '無法連線到伺服器'))
    await expect(fetchPost('42')).rejects.toMatchObject({ status: 0, message: '無法連線到伺服器' })
    request.mockRejectedValue(new ApiError(500, 'boom'))
    await expect(fetchPost('42')).rejects.toMatchObject({ status: 500 })
  })

  it('單則留言沒有 replies 或回覆缺欄位時視為格式不正確', async () => {
    request.mockResolvedValue(raw())
    await expect(fetchPost('42')).rejects.toMatchObject({ message: '伺服器回應的格式不正確' })
    request.mockResolvedValue(raw({ replies: [rawReply({ deleted: undefined })] }))
    await expect(fetchPost('42')).rejects.toMatchObject({ message: '伺服器回應的格式不正確' })
  })
})

describe('未讀數、同事名單與通知', () => {
  it('GET /boards 轉成各留言板的未讀數', async () => {
    request.mockResolvedValue([
      { scope: 'company', unread_count: 2 },
      { scope: 'sales', unread_count: 1 },
      { scope: 'legal', unread_count: 9 },
    ])
    expect(await fetchUnreadCounts()).toEqual({ company: 2, sales: 1 })
    expect(lastCall()[0]).toBe('/api/message-board/boards')
    request.mockResolvedValue([{ scope: 'company' }])
    await expect(fetchUnreadCounts()).rejects.toMatchObject({ message: '伺服器回應的格式不正確' })
  })

  it('同事名單：查詢文字放在 q，部門代碼轉成中文，沒有部門時不顯示', async () => {
    request.mockResolvedValue([
      { id: '10', employee_no: 'E010', name: '林冠宇', department: 'sales' },
      { id: '1', employee_no: 'E001', name: '張雅婷', department: null },
    ])
    expect(await fetchMembers('sales', '林 冠')).toEqual([
      { id: 10, name: '林冠宇', detail: '業務部' },
      { id: 1, name: '張雅婷', detail: '' },
    ])
    expect(lastCall()[0]).toBe('/api/message-board/boards/sales/members?q=%E6%9E%97%20%E5%86%A0')
  })

  it('通知只留 message_board_mentioned，依 data.reply_id 決定標題', async () => {
    const base = { type: 'message_board_mentioned', title: '2027 尾牙表演節目徵求', created_at: '2026-12-22T02:00:00.000Z', is_read: false }
    request.mockResolvedValue([
      { ...base, id: '15', data: { reply_id: '7' }, actor: { id: '15', name: '洪詩涵' } },
      { ...base, id: '16', data: { reply_id: null }, actor: { id: '8', name: '陳志豪' } },
      { ...base, id: '17', type: 'schedule_changed', data: {}, actor: { id: '8', name: '陳志豪' } },
    ])
    expect(await fetchMentionNotifications()).toEqual([
      { id: 'mention:15', title: '洪詩涵 在回覆中提及了你', detail: '2027 尾牙表演節目徵求', time: '2026-12-22T02:00:00.000Z' },
      { id: 'mention:16', title: '陳志豪 在留言中提及了你', detail: '2027 尾牙表演節目徵求', time: '2026-12-22T02:00:00.000Z' },
    ])
    expect(lastCall()[0]).toBe('/api/notifications?limit=100')
  })
})
