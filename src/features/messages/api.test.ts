import { afterEach, describe, expect, it, vi } from 'vitest'
import { authorizedRequest } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'
import {
  deleteMember,
  fetchRoom,
  postGroup,
  postLeave,
  postMembers,
  putAvatar,
  putManager,
  fetchAttachmentUrl,
  fetchDirectory,
  fetchMessages,
  fetchPinned,
  fetchRooms,
  loadFailureReason,
  postDirect,
  postMessage,
  putMute,
  putPin,
  putRead,
  searchRoomMessages,
} from './api'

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

/** GET /api/directory 回傳的一位員工 */
const employee = (overrides: Record<string, unknown> = {}) => ({
  id: '8',
  employee_no: 'E0008',
  name: '陳主管',
  email: 'chen@example.com',
  avatar_url: null,
  job_grade: 'manager',
  department_id: '5',
  department: 'it',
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
      members: [
        { id: 8, name: '陳主管', department: '資訊部', active: true },
        { id: 9, name: '林員工', department: '資訊部', active: true },
      ],
      avatarUrl: undefined,
      settings: { 9: { muted: true } },
      pinnedIds: [],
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
        file: undefined,
      },
      {
        id: '42',
        authorId: 8,
        authorName: '陳主管',
        text: '',
        sentAt: AT,
        automated: undefined,
        file: { name: '規格.pdf', mimeType: 'application/pdf', size: 10 },
      },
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
  // spectra-scenario: messages-api / 一般員工讀得到通訊錄
  it('讀取所有登入者都能讀的 /api/directory：部門代碼轉成中文，沒有部門與 Email 時給預設值', async () => {
    request.mockResolvedValue([
      employee(),
      employee({ id: '10', name: '王管理', department: null, email: null }),
      employee({ id: '11', name: '新人', department: 'lab' }),
    ])
    expect(await fetchDirectory()).toEqual([
      { id: 8, name: '陳主管', employeeNumber: 'E0008', department: '資訊部', email: 'chen@example.com' },
      { id: 10, name: '王管理', employeeNumber: 'E0008', department: '公司管理', email: '' },
      { id: 11, name: '新人', employeeNumber: 'E0008', department: 'lab', email: 'chen@example.com' },
    ])
    expect(request).toHaveBeenCalledWith('/api/directory', { signal: undefined })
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
  const KEY = '3f2b0c1e-5a44-4d1e-9a52-0b6c1f7e8d90'

  it('成功時回傳後端建立的訊息', async () => {
    request.mockResolvedValue(message({ id: '50', sender_id: '9', sender_name: '林員工', content: '午安' }))
    const result = await postMessage('12', '午安', undefined, KEY)
    expect(request).toHaveBeenCalledWith('/api/conversations/12/messages', {
      method: 'POST',
      body: { content: '午安' },
      headers: { 'Idempotency-Key': KEY },
    })
    expect(result).toMatchObject({ ok: true, message: { id: '50', authorId: 9, text: '午安' } })
  })

  // spectra-scenario: messages-api / 傳送失敗的訊息留在聊天室並可以重新傳送 / 後端回應與提示的對應
  // spectra-scenario: messages-api / 閘道錯誤視為結果不明
  // spectra-scenario: messages-api / 後端拒絕附件 / 附件的後端回應與提示
  it.each([
    [0, '無法確認訊息是否送出，請確認聊天室後再試。', true],
    [408, '無法確認訊息是否送出，請確認聊天室後再試。', true],
    [502, '無法確認訊息是否送出，請確認聊天室後再試。', true],
    [503, '無法確認訊息是否送出，請確認聊天室後再試。', true],
    [504, '無法確認訊息是否送出，請確認聊天室後再試。', true],
    [400, '訊息內容不符合規定，請修改後再試。', false],
    [404, '這個聊天室已不存在，或你已不是成員。', false],
    [401, '', false],
    [500, '無法傳送訊息，請稍後再試。', false],
    [413, '檔案超過大小上限（影片 20 MB、其他檔案 10 MB）。', false],
  ])('後端回應 %i 時的提示，以及是不是結果不明（可以用同一個識別碼再送）', async (status, error, unknown) => {
    request.mockRejectedValue(rejected(status))
    expect(await postMessage('12', '午安', undefined, KEY)).toEqual({ ok: false, error, unknown, roomGone: status === 404 })
  })

  it('影片太長（400 VIDEO_TOO_LONG）有自己的原因', async () => {
    request.mockRejectedValue(rejected(400, 'VIDEO_TOO_LONG'))
    expect(await postMessage('12', '', new File(['x'], 'a.mp4', { type: 'video/mp4' }), KEY)).toEqual({
      ok: false,
      error: '影片超過 1 分鐘。',
      unknown: false,
      roomGone: false,
    })
  })

  // spectra-scenario: messages-api / 附件訊息也帶識別碼
  it('有附件時以 multipart/form-data 送出 content 與 file，一樣帶識別碼', async () => {
    request.mockResolvedValue(
      message({ id: '51', content: '', attachment: { file_name: '合照.png', mime_type: 'image/png', file_size: 3 } }),
    )
    const file = new File(['abc'], '合照.png', { type: 'image/png' })
    const result = await postMessage('12', '看這張', file, KEY)
    const [path, options] = request.mock.calls[0]
    expect(path).toBe('/api/conversations/12/messages')
    expect(options?.method).toBe('POST')
    expect(options?.headers).toEqual({ 'Idempotency-Key': KEY })
    const body = options?.body as FormData
    expect(body).toBeInstanceOf(FormData)
    expect(body.get('content')).toBe('看這張')
    expect((body.get('file') as File).name).toBe('合照.png')
    expect(result).toMatchObject({ ok: true, message: { id: '51', file: { name: '合照.png', mimeType: 'image/png', size: 3 } } })
  })

  it('這裡不重送：一次呼叫只發一次請求，重送由資料層決定', async () => {
    request.mockRejectedValue(new ApiError(0, '伺服器沒有回應'))
    await postMessage('12', '午安', undefined, KEY)
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('成功但回應格式不符時當成結果不明', async () => {
    request.mockResolvedValue({ id: '50' })
    expect(await postMessage('12', '午安', undefined, KEY)).toEqual({
      ok: false,
      error: '無法確認訊息是否送出，請確認聊天室後再試。',
      unknown: true,
      roomGone: false,
    })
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

describe('附件的網址', () => {
  it('預覽與下載各自帶 inline 參數，回傳網址與後端是否允許預覽', async () => {
    request.mockResolvedValue({ url: 'https://files.example.com/a?sig=1', inline: true, expires_in: 300 })
    expect(await fetchAttachmentUrl('12', '43', true)).toEqual({ url: 'https://files.example.com/a?sig=1', inline: true })
    expect(request).toHaveBeenLastCalledWith('/api/conversations/12/messages/43/attachment?inline=true', { signal: undefined })

    request.mockResolvedValue({ url: 'https://files.example.com/a?sig=2', inline: false, expires_in: 300 })
    expect(await fetchAttachmentUrl('12', '43', false)).toEqual({ url: 'https://files.example.com/a?sig=2', inline: false })
    expect(request).toHaveBeenLastCalledWith('/api/conversations/12/messages/43/attachment?inline=false', { signal: undefined })
  })

  it.each([
    ['後端回應錯誤', () => request.mockRejectedValue(rejected(500))],
    ['回應沒有網址', () => request.mockResolvedValue({ inline: true })],
    ['網址不是 http 或 https', () => request.mockResolvedValue({ url: 'javascript:alert(1)', inline: true })],
  ])('%s時回傳 null', async (_name, arrange) => {
    arrange()
    expect(await fetchAttachmentUrl('12', '43', true)).toBeNull()
  })
})

describe('釘選', () => {
  it('聊天室的釘選名單照後端的順序（新釘的在前）', async () => {
    request.mockResolvedValue([room({ pinned_message_ids: ['43', '12'] }), room({ id: '13', pinned_message_ids: undefined })])
    const [first, second] = await fetchRooms(ME)
    expect(first.pinnedIds).toEqual(['43', '12'])
    expect(second.pinnedIds).toEqual([])
  })

  it('釘選用 PUT、取消用 DELETE', async () => {
    request.mockResolvedValue(undefined)
    expect(await putPin('12', '43', true)).toEqual({ ok: true, value: undefined })
    expect(request).toHaveBeenLastCalledWith('/api/conversations/12/messages/43/pin', { method: 'PUT' })
    await putPin('12', '43', false)
    expect(request).toHaveBeenLastCalledWith('/api/conversations/12/messages/43/pin', { method: 'DELETE' })
  })

  it('訊息已不存在（404）時回傳提示並請資料層重新讀取', async () => {
    request.mockRejectedValue(rejected(404))
    expect(await putPin('12', '43', true)).toEqual({
      ok: false,
      error: '聊天室、成員或訊息已不存在。',
      refresh: true,
      refreshDirectory: false,
    })
  })

  it('讀取釘選的訊息；格式不符時丟出錯誤', async () => {
    request.mockResolvedValue([message({ id: '43', is_pinned: true })])
    expect(await fetchPinned('12')).toMatchObject([{ id: '43', text: '明天開會' }])
    expect(request).toHaveBeenLastCalledWith('/api/conversations/12/messages/pinned', { signal: undefined })
    request.mockResolvedValue({})
    await expect(fetchPinned('12')).rejects.toMatchObject(badFormat)
  })
})

describe('搜尋訊息', () => {
  it('帶關鍵字與 before 向後端搜尋', async () => {
    request.mockResolvedValue({ messages: [message({ id: '7', content: '合約草稿' })], has_more: true })
    const page = await searchRoomMessages('12', '合約', '30')
    expect(request).toHaveBeenCalledWith('/api/conversations/12/messages?before=30&q=%E5%90%88%E7%B4%84&limit=50', { signal: undefined })
    expect(page).toMatchObject({ messages: [{ id: '7', text: '合約草稿' }], hasMore: true })
  })

  it('失敗時回傳 null', async () => {
    request.mockRejectedValue(rejected(500))
    expect(await searchRoomMessages('12', '合約')).toBeNull()
  })
})

describe('群組與成員', () => {
  it('聊天室帶出成員（含帳號已停用的人）與頭貼網址', async () => {
    request.mockResolvedValue([
      room({
        members: [
          { employee_id: '8', name: '陳主管', department: 'it', is_active: true },
          { employee_id: '7', name: '離職同事', department: null, is_active: false },
        ],
        avatar_url: 'https://files.example.com/avatars/12.png?sig=1',
      }),
    ])
    const [result] = await fetchRooms(ME)
    expect(result.memberIds).toEqual([8, 7])
    expect(result.members).toEqual([
      { id: 8, name: '陳主管', department: '資訊部', active: true },
      { id: 7, name: '離職同事', department: '', active: false },
    ])
    expect(result.avatarUrl).toBe('https://files.example.com/avatars/12.png?sig=1')
  })

  it('重新讀取單一聊天室；不存在時丟出 404', async () => {
    request.mockResolvedValue(room())
    expect(await fetchRoom(ME, '12')).toMatchObject({ id: '12', managerId: 8 })
    expect(request).toHaveBeenLastCalledWith('/api/conversations/12', { signal: undefined })
    request.mockRejectedValue(rejected(404))
    await expect(fetchRoom(ME, '12')).rejects.toMatchObject({ status: 404 })
  })

  it('各個操作的請求方法、網址與內容', async () => {
    request.mockResolvedValue(room())
    expect(await postGroup(ME, '專案群', [8, 11])).toMatchObject({ ok: true, value: { id: '12' } })
    expect(request).toHaveBeenLastCalledWith('/api/conversations', { method: 'POST', body: { name: '專案群', member_ids: [8, 11] } })

    await postMembers(ME, '12', [11])
    expect(request).toHaveBeenLastCalledWith('/api/conversations/12/members', { method: 'POST', body: { member_ids: [11] } })

    await putManager(ME, '12', 8)
    expect(request).toHaveBeenLastCalledWith('/api/conversations/12/manager', { method: 'PUT', body: { employee_id: 8 } })

    const file = new File(['abc'], 'avatar.png', { type: 'image/png' })
    expect(await putAvatar(ME, '12', file)).toMatchObject({ ok: true, value: { id: '12' } })
    const [path, options] = request.mock.calls.at(-1)!
    expect(path).toBe('/api/conversations/12/avatar')
    expect(options?.method).toBe('PUT')
    expect(((options?.body as FormData).get('file') as File).name).toBe('avatar.png')

    request.mockResolvedValue(undefined)
    expect(await deleteMember('12', 8)).toEqual({ ok: true, value: undefined })
    expect(request).toHaveBeenLastCalledWith('/api/conversations/12/members/8', { method: 'DELETE' })
    expect(await postLeave('12')).toEqual({ ok: true, value: undefined })
    expect(request).toHaveBeenLastCalledWith('/api/conversations/12/leave', { method: 'POST' })
  })

  // spectra-scenario: messages-api / 已經不是管理者 / 後端回應與提示的對應
  it.each([
    [400, 'INVALID_MEMBER', '選擇的成員中有人不存在或帳號已停用，請重新選擇。', true, true],
    [400, 'VALIDATION_ERROR', '輸入的內容不符合規定，請修改後再試。', false, false],
    [403, 'NOT_MANAGER', '只有群組管理者可以執行這個操作。', true, false],
    [409, 'MANAGER_MUST_TRANSFER', '請先把管理權限交接給其他成員，再離開群組。', true, false],
    [409, 'NOT_A_GROUP', '這個聊天室無法執行這個操作。', true, false],
    [413, 'FILE_TOO_LARGE', '圖片超過 10 MB。', false, false],
    [415, 'UNSUPPORTED_FILE_TYPE', '頭貼只接受 JPEG 或 PNG 圖片。', false, false],
    [404, 'NOT_FOUND', '聊天室、成員或訊息已不存在。', true, false],
    [0, undefined, '無法確認是否儲存成功，請確認後再試。', true, false],
    [401, undefined, '', false, false],
    [500, undefined, '無法儲存，請稍後再試。', false, false],
  ])('後端回應 %i %s 時的提示與重新讀取', async (status, code, error, refresh, refreshDirectory) => {
    request.mockRejectedValue(rejected(status, code))
    expect(await postMembers(ME, '12', [11])).toEqual({ ok: false, error, refresh, refreshDirectory })
    expect(await deleteMember('12', 11)).toEqual({ ok: false, error, refresh, refreshDirectory })
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('成功但回應格式不符時當成無法確認，請資料層重新讀取', async () => {
    request.mockResolvedValue({ id: '12' })
    expect(await postGroup(ME, '專案群', [8])).toEqual({
      ok: false,
      error: '無法確認是否儲存成功，請確認後再試。',
      refresh: true,
      refreshDirectory: false,
    })
  })
})
