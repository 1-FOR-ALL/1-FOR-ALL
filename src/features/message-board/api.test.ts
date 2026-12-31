import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authorizedRequest } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'
import * as api from './api'
import { fetchManagedPosts, fetchMembers, fetchMentionNotifications, fetchPost, fetchPosts, fetchUnreadCounts } from './api'
import type { WriteResult } from './messageBoardContext'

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
    const [post] = await fetchPosts('sales')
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
    expect(lastCall()[0]).toBe('/api/message-board/posts?scope=sales')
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
    await expect(fetchPosts('company')).rejects.toMatchObject({ status: 0, message: '伺服器回應的格式不正確' })
  })

  // spectra-scenario: message-board-api / 作者姓名來自後端
  it('作者姓名來自後端，不查示範人員名單', async () => {
    request.mockResolvedValue([raw({ author_id: '99', author_name: '王小明' })])
    expect((await fetchPosts('sales'))[0]).toMatchObject({ author_id: 99, author_name: '王小明' })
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

  // spectra-scenario: message-board-api / 範圍與搜尋交給後端
  it.each([
    ['只有範圍', () => fetchPosts('company'), '/api/message-board/posts?scope=company'],
    [
      '範圍與搜尋字',
      () => fetchPosts('sales', '尾牙 A&B'),
      `/api/message-board/posts?scope=sales&q=${encodeURIComponent('尾牙').replace(/%20/g, '+')}+A%26B`,
    ],
    ['管理列表全部範圍', () => fetchManagedPosts('deleted', 'all'), '/api/message-board/manage?status=deleted'],
    ['管理列表限定範圍', () => fetchManagedPosts('deleted', 'hr'), '/api/message-board/manage?status=deleted&scope=hr'],
    [
      '管理列表搜尋',
      () => fetchManagedPosts('normal', 'all', '陳志豪'),
      `/api/message-board/manage?status=normal&q=${encodeURIComponent('陳志豪')}`,
    ],
  ])('列表的範圍與搜尋字放進查詢參數：%s', async (_name, read, path) => {
    request.mockResolvedValue([])
    await read()
    expect(lastCall()[0]).toBe(path)
  })

  // spectra-scenario: message-board-api / 搜尋字超過上限
  it('搜尋字超過 100 個字元（後端的上限）時只送前 100 個字元', async () => {
    request.mockResolvedValue([])
    await fetchPosts('company', 'a'.repeat(101))
    expect(lastCall()[0]).toBe(`/api/message-board/posts?scope=company&q=${'a'.repeat(100)}`)
    await fetchManagedPosts('deleted', 'all', ` ${'b'.repeat(150)} `)
    expect(lastCall()[0]).toBe(`/api/message-board/manage?status=deleted&q=${'b'.repeat(100)}`)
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

  // spectra-scenario: message-board-api / 回覆提及時鈴鐺出現通知
  // spectra-scenario: message-board-api / 其他類型的通知不顯示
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

const UNCERTAIN = '，無法確認是否已經完成，請先查看目前的留言，再決定要不要重試'
/** 最後一次請求：[路徑, 方法, 內容] */
const sent = () => {
  const [path, options] = lastCall()
  return [path, options?.method, options?.body]
}
const messageOf = (result: WriteResult<unknown>) => (result.ok ? '（成功）' : result.message)

describe('留言與回覆寫入後端', () => {
  // spectra-scenario: message-board-api / 各操作送出的請求 / 操作與請求
  it.each([
    [
      '發布到公司留言板',
      () => api.createPost({ title: ' 標題 ', body: ' 內文 ' }, 'company'),
      '/api/message-board/posts',
      'POST',
      { scope: 'company', title: '標題', body: '內文' },
    ],
    [
      '發布到業務部',
      () => api.createPost({ title: '標題', body: '內文' }, 'sales'),
      '/api/message-board/posts',
      'POST',
      { scope: 'sales', title: '標題', body: '內文' },
    ],
    [
      '編輯留言（只改標題）',
      () => api.updatePost('42', { title: '新標題', body: '內文' }, { title: '標題', body: '內文' }),
      '/api/message-board/posts/42',
      'PATCH',
      { title: '新標題' },
    ],
    [
      '編輯留言（只改內文）',
      () => api.updatePost('42', { title: '標題', body: '新內文' }, { title: '標題', body: '內文' }),
      '/api/message-board/posts/42',
      'PATCH',
      { body: '新內文' },
    ],
    ['作者刪除留言', () => api.deletePost('42'), '/api/message-board/posts/42', 'DELETE', undefined],
    ['主管封存部門留言', () => api.archivePost('42'), '/api/message-board/posts/42/archive', 'PUT', undefined],
    ['送出回覆', () => api.addReply('42', ' 我也想報名 '), '/api/message-board/posts/42/replies', 'POST', { body: '我也想報名' }],
    ['編輯自己的回覆', () => api.updateReply('42', '7', '改過'), '/api/message-board/posts/42/replies/7', 'PATCH', { body: '改過' }],
    ['刪除自己的回覆', () => api.deleteReply('42', '7'), '/api/message-board/posts/42/replies/7', 'DELETE', undefined],
  ] as const)('%s', async (_name, run, path, method, body) => {
    request.mockResolvedValue(raw())
    const result = await run()
    expect(result.ok).toBe(true)
    expect(sent()).toEqual([path, method, body])
  })

  it('發布成功時帶回後端建立的留言', async () => {
    request.mockResolvedValue(raw({ id: '88' }))
    expect(await api.createPost({ title: '標題', body: '內文' }, 'company')).toMatchObject({
      ok: true,
      value: { id: '88', author_name: '陳志豪' },
    })
  })

  // spectra-scenario: message-board-api / 沒有改任何欄位
  it('沒有改任何欄位時不發出請求，視為成功', async () => {
    expect(await api.updatePost('42', { title: '標題 ', body: '內文' }, { title: '標題', body: '內文' })).toEqual({
      ok: true,
      value: undefined,
    })
    expect(request).not.toHaveBeenCalled()
  })
})

describe('管理操作寫入後端', () => {
  // spectra-scenario: message-board-api / 各管理操作送出的請求 / 管理操作與請求
  it.each([
    ['置頂', () => api.setPinned('42', true), '/api/message-board/posts/42/pin', 'PUT', { is_pinned: true }],
    ['取消置頂', () => api.setPinned('42', false), '/api/message-board/posts/42/pin', 'PUT', { is_pinned: false }],
    ['封存', () => api.archivePost('42'), '/api/message-board/posts/42/archive', 'PUT', undefined],
    ['取消封存', () => api.unarchivePost('42'), '/api/message-board/posts/42/unarchive', 'PUT', undefined],
    ['刪除留言', () => api.deletePost('42'), '/api/message-board/posts/42', 'DELETE', undefined],
    ['還原留言', () => api.restorePost('42'), '/api/message-board/posts/42/restore', 'PUT', undefined],
    ['在管理詳情回覆', () => api.addReply('42', '回覆'), '/api/message-board/posts/42/replies', 'POST', { body: '回覆' }],
    ['刪除回覆', () => api.deleteReply('42', '7'), '/api/message-board/posts/42/replies/7', 'DELETE', undefined],
    ['還原回覆', () => api.restoreReply('42', '7'), '/api/message-board/posts/42/replies/7/restore', 'PUT', undefined],
  ] as const)('%s', async (_name, run, path, method, body) => {
    request.mockResolvedValue(raw())
    const result = await run()
    expect(result.ok).toBe(true)
    expect(sent()).toEqual([path, method, body])
  })

  it('還原留言帶回後端還原後的狀態', async () => {
    request.mockResolvedValue(raw({ status: 'archived' }))
    expect(await api.restorePost('42')).toEqual({ ok: true, value: 'archived' })
    request.mockResolvedValue(raw({ status: 'normal' }))
    expect(await api.restorePost('42')).toEqual({ ok: true, value: 'normal' })
  })

  it('計點擊回傳新的點擊數；標已讀送 /read', async () => {
    request.mockResolvedValue({ id: '42', view_count: 8 })
    expect(await api.viewPost('42')).toBe(8)
    expect(sent()).toEqual(['/api/message-board/posts/42/view', 'PUT', undefined])
    request.mockResolvedValue(undefined)
    await api.markPostRead('42')
    expect(sent()).toEqual(['/api/message-board/posts/42/read', 'PUT', undefined])
  })
})

describe('後端拒絕寫入時顯示對應的提示', () => {
  const post = { title: '標題', body: '內文' }
  const rejected = (status: number, code?: string, fields: string[] = []) =>
    new ApiError(
      status,
      'English message',
      code,
      fields.map((field) => ({ field, message: 'invalid' })),
    )

  // spectra-scenario: message-board-api / 依錯誤代碼顯示提示 / 錯誤代碼與提示
  it.each([
    ['發布：標題不符', () => api.createPost(post, 'company'), rejected(400, undefined, ['title']), '標題不符規定', 'title'],
    [
      '編輯留言：內文不符',
      () => api.updatePost('42', { title: '新', body: '新' }, post),
      rejected(400, undefined, ['body']),
      '內文不符規定',
      'body',
    ],
    ['回覆：400', () => api.addReply('42', '回覆'), rejected(400, undefined, ['body']), '回覆內容不符規定', undefined],
    ['編輯回覆：400', () => api.updateReply('42', '7', '回覆'), rejected(400), '回覆內容不符規定', undefined],
    [
      '發布：不能在這個留言板發文',
      () => api.createPost(post, 'hr'),
      rejected(403, 'BOARD_NOT_ACCESSIBLE'),
      '你不能在這個留言板發文，這則留言沒有發布',
      undefined,
    ],
    [
      '編輯留言：不是作者',
      () => api.updatePost('42', { title: '新', body: '內文' }, post),
      rejected(403, 'NOT_AUTHOR'),
      '沒有權限，這次的修改沒有儲存',
      undefined,
    ],
    [
      '編輯回覆：不是作者',
      () => api.updateReply('42', '7', '回覆'),
      rejected(403, 'NOT_AUTHOR'),
      '沒有權限，這次的修改沒有儲存',
      undefined,
    ],
    ['刪除留言：不是作者', () => api.deletePost('42'), rejected(403, 'NOT_AUTHOR'), '沒有權限，這次的修改沒有儲存', undefined],
    ['刪除留言：主管請改用封存', () => api.deletePost('42'), rejected(403, 'ARCHIVE_INSTEAD'), '主管在自己部門的留言請改用封存', undefined],
    ['其他 403', () => api.setPinned('42', true), rejected(403), '沒有權限執行這個操作', undefined],
    ['404', () => api.addReply('42', '回覆'), rejected(404), '這則留言或回覆已不存在，或你已經看不到', undefined],
    [
      '回覆：留言不是一般狀態',
      () => api.addReply('42', '回覆'),
      rejected(409, 'POST_NOT_NORMAL'),
      '這則留言已被封存或刪除，無法完成這個操作',
      undefined,
    ],
    [
      '置頂：留言不是一般狀態',
      () => api.setPinned('42', true),
      rejected(409, 'POST_NOT_NORMAL'),
      '這則留言已被封存或刪除，無法完成這個操作',
      undefined,
    ],
    [
      '封存：留言不是一般狀態',
      () => api.archivePost('42'),
      rejected(409, 'POST_NOT_NORMAL'),
      '這則留言已被封存或刪除，無法完成這個操作',
      undefined,
    ],
    [
      '取消封存：沒有封存',
      () => api.unarchivePost('42'),
      rejected(409, 'NOT_ARCHIVED'),
      '這則留言或回覆的狀態已經改變，請查看更新後的內容',
      undefined,
    ],
    [
      '刪除留言：已經刪除',
      () => api.deletePost('42'),
      rejected(409, 'ALREADY_DELETED'),
      '這則留言或回覆的狀態已經改變，請查看更新後的內容',
      undefined,
    ],
    [
      '還原留言：沒有刪除',
      () => api.restorePost('42'),
      rejected(409, 'NOT_DELETED'),
      '這則留言或回覆的狀態已經改變，請查看更新後的內容',
      undefined,
    ],
    [
      '還原回覆：沒有刪除',
      () => api.restoreReply('42', '7'),
      rejected(409, 'NOT_DELETED'),
      '這則留言或回覆的狀態已經改變，請查看更新後的內容',
      undefined,
    ],
    ['401', () => api.addReply('42', '回覆'), rejected(401), '登入已失效，請重新登入', undefined],
    ['500', () => api.deletePost('42'), rejected(500), '伺服器發生錯誤，請稍後再試', undefined],
  ] as const)('%s', async (_name, run, error, message, field) => {
    request.mockRejectedValue(error)
    const result = await run()
    expect(result).toEqual({ ok: false, uncertain: false, message, ...(field && { field }) })
  })
})

describe('無法確認寫入是否完成時不說沒有變動', () => {
  // spectra-scenario: message-board-api / 發布時連線中斷
  it('發布時連線中斷', async () => {
    request.mockRejectedValue(new ApiError(0, '無法連線到伺服器'))
    expect(await api.createPost({ title: '標題', body: '內文' }, 'company')).toEqual({
      ok: false,
      uncertain: true,
      message: `無法連線到伺服器${UNCERTAIN}`,
    })
  })

  // spectra-scenario: message-board-api / 回覆時後端沒有回應
  it('回覆時後端沒有回應', async () => {
    request.mockRejectedValue(new ApiError(0, '伺服器沒有回應'))
    expect(await api.addReply('42', '回覆')).toEqual({ ok: false, uncertain: true, message: `伺服器沒有回應${UNCERTAIN}` })
  })

  it('回應格式不正確也無法確認', async () => {
    request.mockRejectedValue(new ApiError(0, '伺服器回應的格式不正確'))
    expect(messageOf(await api.setPinned('42', true))).toBe(`伺服器回應的格式不正確${UNCERTAIN}`)
    // 後端回覆成功但內容看不懂
    request.mockResolvedValue({ unexpected: true })
    expect(await api.createPost({ title: '標題', body: '內文' }, 'company')).toMatchObject({ ok: false, uncertain: true })
    expect(await api.restorePost('42')).toMatchObject({ ok: false, uncertain: true })
  })

  // spectra-scenario: message-board-api / 請求沒有送出
  it('請求沒有送出', async () => {
    request.mockRejectedValue(new ApiError(0, '暫時讀不到登入憑證，請稍後再試'))
    expect(await api.createPost({ title: '標題', body: '內文' }, 'company')).toEqual({
      ok: false,
      uncertain: false,
      message: '暫時讀不到登入憑證，請稍後再試',
    })
  })
})
