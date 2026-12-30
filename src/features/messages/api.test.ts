import { afterEach, describe, expect, it, vi } from 'vitest'
import { authorizedRequest } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'
import { fetchDirectory, fetchMessages, fetchRooms, loadFailureReason, postDirect, postMessage, putMute, putRead } from './api'

vi.mock('../../auth/authApi', () => ({ authorizedRequest: vi.fn() }))
const request = vi.mocked(authorizedRequest)

const ME = 9
const AT = '2026-12-30T01:00:00.000Z'

/** 後端回傳的一個聊天室（bigint 欄位是字串） */
const room = (overrides: Record<string, unknown> = {}) => ({
  id: '12',
  type: 'group',
  name: '入口網站專案',
  department_id: null,
  manager_id: '8',
  members: [
    { employee_id: '8', name: '陳主管', department: 'it', is_active: true },
    { employee_id: '9', name: '林員工', department: 'it', is_active: true },
  ],
  pinned_message_ids: [],
  is_muted: false,
  last_read_message_id: '40',
  unread_count: 3,
  last_message: { id: '43', sender_id: '8', sender_name: '陳主管', content: '明天開會', file_name: null, created_at: AT },
  created_at: AT,
  avatar_url: null,
  ...overrides,
})

const message = (overrides: Record<string, unknown> = {}) => ({
  id: '43',
  sender_id: '8',
  sender_name: '陳主管',
  content: '明天開會',
  is_automated: false,
  is_pinned: false,
  created_at: AT,
  attachment: null,
  ...overrides,
})

const employee = (overrides: Record<string, unknown> = {}) => ({
  id: '8',
  employee_no: 'E0008',
  name: '陳主管',
  department: 'it',
  email: 'chen@example.com',
  account_status: 'active',
  ...overrides,
})

const rejected = (status: number, code?: string) => new ApiError(status, 'backend message in English', code)
const badFormat = { status: 0, message: '伺服器回應的格式不正確' }

afterEach(() => request.mockReset())

describe('讀取聊天室清單', () => {
  it('轉成畫面用的聊天室：id 轉字串、成員與管理者轉數字、未讀數與最後一則訊息採用後端的', async () => {
    request.mockResolvedValue([room({ is_muted: true })])
    const [result] = await fetchRooms(ME)
    expect(request).toHaveBeenCalledWith('/api/conversations', { signal: undefined })
    expect(result).toEqual({
      id: '12',
      title: '入口網站專案',
      kind: 'group',
      memberIds: [8, 9],
      managerId: 8,
      messages: [],
      settings: { 9: { muted: true } },
      unread: 3,
      lastMessage: { id: '43', text: '明天開會', sentAt: AT },
    })
  })

  // spectra-scenario: messages-api / 沒有設定後端網址時不發出請求 / 聊天室類型與名稱的對應
  it.each([
    ['self', null, 'notes', '我的記事'],
    ['department', 'hr', 'department', '人資部群組'],
    ['department', 'lab', 'department', 'lab'],
    ['direct', '王小明', 'direct', '王小明'],
    ['group', '入口網站專案', 'group', '入口網站專案'],
  ])('類型 %s、名稱 %s 對應成 %s「%s」', async (type, name, kind, title) => {
    request.mockResolvedValue([room({ type, name, manager_id: null })])
    const [result] = await fetchRooms(ME)
    expect(result.kind).toBe(kind)
    expect(result.title).toBe(title)
    expect(result.managerId).toBeUndefined()
  })

  // spectra-scenario: messages-api / 最後一則訊息只有附件
  it('最後一則訊息只有附件時預覽用檔名；沒有訊息時沒有預覽', async () => {
    request.mockResolvedValue([
      room({ last_message: { id: '44', sender_id: '8', sender_name: '陳主管', content: '', file_name: '報價單.pdf', created_at: AT } }),
      room({ id: '13', last_message: null, unread_count: 0 }),
    ])
    const [withFile, empty] = await fetchRooms(ME)
    expect(withFile.lastMessage?.text).toBe('報價單.pdf')
    expect(empty.lastMessage).toBeUndefined()
  })

  it.each([
    ['不是陣列', { rooms: [] }],
    ['不認得的類型', [room({ type: 'channel' })]],
    ['id 不是正整數', [room({ id: '0' })]],
    ['成員 id 不是正整數', [room({ members: [{ employee_id: 'abc' }] })]],
    ['沒有未讀數', [room({ unread_count: undefined })]],
    ['最後一則訊息的時間不是時間', [room({ last_message: { id: '1', content: 'x', created_at: 'soon' } })]],
  ])('回應格式不符（%s）時視為讀取失敗', async (_label, data) => {
    request.mockResolvedValue(data)
    await expect(fetchRooms(ME)).rejects.toMatchObject(badFormat)
  })
})

describe('讀取訊息', () => {
  it('轉成畫面用的訊息：發送者姓名、自動問候與附件檔名', async () => {
    request.mockResolvedValue({
      messages: [
        message({ id: '41', is_automated: true, content: '我們已經成為好友，開始聊天吧！' }),
        message({ id: '42', content: '', attachment: { file_name: '規格.pdf', mime_type: 'application/pdf', file_size: 10 } }),
      ],
      has_more: true,
    })
    const page = await fetchMessages('12')
    expect(page.hasMore).toBe(true)
    expect(page.messages).toEqual([
      {
        id: '41',
        authorId: 8,
        authorName: '陳主管',
        text: '我們已經成為好友，開始聊天吧！',
        sentAt: AT,
        automated: true,
        attachmentName: undefined,
      },
      { id: '42', authorId: 8, authorName: '陳主管', text: '', sentAt: AT, automated: undefined, attachmentName: '規格.pdf' },
    ])
  })

  it.each([
    [{}, '/api/conversations/12/messages?limit=50'],
    [{ before: '41' }, '/api/conversations/12/messages?before=41&limit=50'],
    [{ after: '43', limit: 100 }, '/api/conversations/12/messages?after=43&limit=100'],
  ])('查詢參數 %o', async (options, path) => {
    request.mockResolvedValue({ messages: [], has_more: false })
    await fetchMessages('12', options)
    expect(request).toHaveBeenCalledWith(path, { signal: undefined })
  })

  it.each([
    ['沒有 has_more', { messages: [] }],
    ['訊息 id 不是正整數', { messages: [message({ id: '-1' })], has_more: false }],
    ['發送者不是正整數', { messages: [message({ sender_id: null })], has_more: false }],
  ])('回應格式不符（%s）時視為讀取失敗', async (_label, data) => {
    request.mockResolvedValue(data)
    await expect(fetchMessages('12')).rejects.toMatchObject(badFormat)
  })
})

describe('讀取通訊錄', () => {
  // spectra-scenario: messages-api / 加入好友的名單不含停用帳號
  it('部門代碼轉成中文，停用或沒有帳號的員工標成 inactive，沒有部門與 Email 時給預設值', async () => {
    request.mockResolvedValue([
      employee(),
      employee({ id: '9', name: '林員工', account_status: 'disabled' }),
      employee({ id: '10', name: '王管理', department: null, email: null, account_status: 'locked' }),
      employee({ id: '11', name: '新人', department: 'lab', account_status: null }),
    ])
    expect(await fetchDirectory()).toEqual([
      { id: 8, name: '陳主管', employeeNumber: 'E0008', department: '資訊部', email: 'chen@example.com', inactive: undefined },
      { id: 9, name: '林員工', employeeNumber: 'E0008', department: '資訊部', email: 'chen@example.com', inactive: true },
      { id: 10, name: '王管理', employeeNumber: 'E0008', department: '公司管理', email: '', inactive: undefined },
      { id: 11, name: '新人', employeeNumber: 'E0008', department: 'lab', email: 'chen@example.com', inactive: true },
    ])
    expect(request).toHaveBeenCalledWith('/api/employees', { signal: undefined })
  })

  it('回應格式不符時視為讀取失敗', async () => {
    request.mockResolvedValue([employee({ id: 'x' })])
    await expect(fetchDirectory()).rejects.toMatchObject(badFormat)
  })
})

describe('第一次讀取失敗的原因', () => {
  it('連不上或逾時、其他失敗、格式不符各有說明，不顯示後端的英文訊息', () => {
    expect(loadFailureReason(new ApiError(0, '無法連線到伺服器'))).toBe('無法連線到伺服器，請稍後再試。')
    expect(loadFailureReason(rejected(500))).toBe('伺服器暫時無法提供聊天室資料，請稍後再試。')
    expect(loadFailureReason(new ApiError(0, '伺服器回應的格式不正確'))).toBe('伺服器暫時無法提供聊天室資料，請稍後再試。')
  })
})

describe('傳送文字訊息', () => {
  it('成功時回傳後端建立的訊息', async () => {
    request.mockResolvedValue(message({ id: '50', sender_id: '9', sender_name: '林員工', content: '午安' }))
    const result = await postMessage('12', '午安')
    expect(request).toHaveBeenCalledWith('/api/conversations/12/messages', { method: 'POST', body: { content: '午安' } })
    expect(result).toMatchObject({ ok: true, message: { id: '50', authorId: 9, text: '午安' } })
  })

  // spectra-scenario: messages-api / 傳送失敗時保留草稿 / 後端回應與提示的對應
  it.each([
    [0, '無法確認訊息是否送出，請確認聊天室後再試。', true],
    [400, '訊息內容不符合規定，請修改後再試。', false],
    [404, '這個聊天室已不存在，或你已不是成員。', true],
    [401, '', false],
    [500, '無法傳送訊息，請稍後再試。', false],
    [413, '無法傳送訊息，請稍後再試。', false],
  ])('後端回應 %i 時的提示與是否重新讀取', async (status, error, refresh) => {
    request.mockRejectedValue(rejected(status))
    expect(await postMessage('12', '午安')).toEqual({ ok: false, error, refresh })
  })

  it('無法確認是否送出時不重送', async () => {
    request.mockRejectedValue(new ApiError(0, '伺服器沒有回應'))
    await postMessage('12', '午安')
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('成功但回應格式不符時當成無法確認，請資料層重新讀取', async () => {
    request.mockResolvedValue({ id: '50' })
    expect(await postMessage('12', '午安')).toEqual({ ok: false, error: '無法確認訊息是否送出，請確認聊天室後再試。', refresh: true })
  })
})

describe('加入好友', () => {
  // spectra-scenario: messages-api / 對方已經先加我
  it('新建立（201）與已經存在（200）都回傳聊天室', async () => {
    request.mockResolvedValue(room({ id: '20', type: 'direct', name: '王小明', manager_id: null }))
    const result = await postDirect(ME, 11)
    expect(request).toHaveBeenCalledWith('/api/conversations/direct', { method: 'POST', body: { employee_id: 11 } })
    expect(result).toMatchObject({ ok: true, room: { id: '20', kind: 'direct', title: '王小明' } })
  })

  it.each([
    [rejected(400, 'INVALID_MEMBER'), '這位員工不存在或帳號已停用，無法加入好友。', true],
    [rejected(500), '無法加入好友，請稍後再試。', false],
    [new ApiError(0, '無法連線到伺服器'), '無法加入好友，請稍後再試。', false],
    [rejected(401), '', false],
  ])('失敗 %#：提示與是否重新讀取通訊錄', async (failure, error, refreshDirectory) => {
    request.mockRejectedValue(failure)
    expect(await postDirect(ME, 11)).toEqual({ ok: false, error, refreshDirectory })
  })
})

describe('已讀與靜音', () => {
  it('已讀：送出訊息 id，204 算成功，失敗回傳 false，401 不算失敗', async () => {
    request.mockResolvedValue(undefined)
    expect(await putRead('12', '43')).toBe(true)
    expect(request).toHaveBeenCalledWith('/api/conversations/12/read', { method: 'PUT', body: { message_id: 43 } })
    request.mockRejectedValue(rejected(500))
    expect(await putRead('12', '43')).toBe(false)
    request.mockRejectedValue(rejected(401))
    expect(await putRead('12', '43')).toBe(true)
  })

  it('靜音：204 算成功，失敗時給中文提示', async () => {
    request.mockResolvedValue(undefined)
    expect(await putMute('12', true)).toEqual({ ok: true })
    expect(request).toHaveBeenCalledWith('/api/conversations/12/mute', { method: 'PUT', body: { muted: true } })
    request.mockRejectedValue(rejected(409, 'NOTES_NOT_MUTABLE'))
    expect(await putMute('12', false)).toEqual({ ok: false, error: '無法儲存通知設定，請稍後再試。' })
    request.mockRejectedValue(rejected(401))
    expect(await putMute('12', false)).toEqual({ ok: false, error: '' })
  })
})
