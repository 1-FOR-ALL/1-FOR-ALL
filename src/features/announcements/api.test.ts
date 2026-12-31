import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authorizedEnvelope, authorizedRequest } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'
import {
  changedFields,
  createAnnouncement,
  createDepartmentLookup,
  deleteAnnouncement,
  endAnnouncement,
  fetchAnnouncement,
  fetchBoard,
  fetchHistoryPage,
  fetchManagePage,
  updateAnnouncement,
  type DepartmentLookup,
} from './api'
import { DEFAULT_HISTORY_QUERY, DEFAULT_MANAGE_QUERY } from './announcementsContext'
import { toLocalInputValue } from './format'
import type { Announcement } from './types'
import type { AnnouncementFormValues } from './validation'

/*
 * 後端回應怎麼轉成前端的公告與寫入結果。後端由假的 authorizedRequest／authorizedEnvelope 扮演。
 */

vi.mock('../../auth/authApi', () => ({ authorizedRequest: vi.fn(), authorizedEnvelope: vi.fn() }))
const request = vi.mocked(authorizedRequest)
const envelope = vi.mocked(authorizedEnvelope)

const NOW = new Date('2026-12-26T10:00:00+08:00')
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)
const local = (minutes: number) => toLocalInputValue(at(minutes))

/** 後端回傳的一筆公告 */
const raw = (overrides: Record<string, unknown> = {}) => ({
  id: '42',
  title: '業務部週會改期',
  content: '改到週四下午',
  scope: 'department',
  department_id: '3',
  department: 'sales',
  is_pinned: false,
  status: 'published',
  publish_at: at(-60).toISOString(),
  expire_at: at(600).toISOString(),
  created_by: '8',
  created_by_name: '陳志豪',
  created_at: at(-120).toISOString(),
  updated_at: at(-60).toISOString(),
  can_manage: true,
  ...overrides,
})

/** 部門對照表：sales 是後端的 3、finance 是 2 */
const lookup: DepartmentLookup = async () => ({ hr: 1, finance: 2, sales: 3, marketing: 4, it: 5 })
const brokenLookup: DepartmentLookup = async () => {
  throw new ApiError(0, '無法連線到伺服器')
}

const FORM: AnnouncementFormValues = {
  title: ' 年終聚餐 ',
  scope: 'company',
  department_id: '',
  publish_mode: 'now',
  publish_at: '',
  expire_at: local(600),
  is_pinned: false,
  content: ' 12/30 晚上 ',
}

const page = (data: unknown[], total = data.length, total_pages = Math.ceil(total / 15)) => ({
  message: 'ok',
  data,
  pagination: { page: 1, page_size: 15, total, total_pages },
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('後端回傳的公告轉成前端的格式', () => {
  // spectra-scenario: announcement-api / 轉換一則部門公告 / 欄位轉換
  it('id 為字串、created_by 轉數字、部門名稱轉成部門代碼，保留姓名與 can_manage', async () => {
    request.mockResolvedValue([raw()])
    const [item] = await fetchBoard()
    expect(item).toMatchObject({
      id: '42',
      created_by: 8,
      scope: 'department',
      department_id: 'sales',
      created_by_name: '陳志豪',
      can_manage: true,
      status: 'published',
    })
    expect(request).toHaveBeenCalledWith('/api/announcements')
  })

  it('全公司公告的 department_id 是 null；數字的 id 也轉成字串', async () => {
    request.mockResolvedValue([raw({ id: 7, scope: 'company', department_id: null, department: null })])
    expect((await fetchBoard())[0]).toMatchObject({ id: '7', scope: 'company', department_id: null })
  })

  // spectra-scenario: announcement-api / 回應格式不正確
  it.each([
    ['data 不是陣列', { id: '1' }],
    ['少了 expire_at', [raw({ expire_at: undefined })]],
    ['部門名稱認不得', [raw({ department: 'legal' })]],
    ['狀態認不得', [raw({ status: 'draft' })]],
    ['created_by 不是數字', [raw({ created_by: 'abc' })]],
  ])('%s 時視為回應格式不正確', async (_name, data) => {
    request.mockResolvedValue(data)
    await expect(fetchBoard()).rejects.toMatchObject({ status: 0, message: '伺服器回應的格式不正確' })
  })
})

describe('公告管理與歷史的分頁讀取', () => {
  // spectra-scenario: announcement-api / 搜尋字超過後端上限
  it('搜尋字超過 100 字時只送前 100 字（後端超過會回 400）；後端回傳的公告帶有「狀態來自後端」的標記', async () => {
    envelope.mockResolvedValue(page([]))
    await fetchManagePage({ ...DEFAULT_MANAGE_QUERY, search: `  ${'健'.repeat(150)}  ` }, lookup)
    await fetchHistoryPage({ ...DEFAULT_HISTORY_QUERY, search: 'a'.repeat(101) }, lookup)
    const sent = envelope.mock.calls.map(([path]) => new URL(String(path), 'https://api.test').searchParams.get('q'))
    expect(sent).toEqual(['健'.repeat(100), 'a'.repeat(100)])
  })

  // spectra-scenario: announcement-api / 查詢參數 / 條件與查詢參數
  it.each([
    [DEFAULT_MANAGE_QUERY, 'page=1'],
    [{ ...DEFAULT_MANAGE_QUERY, region: 'company' as const }, 'page=1&scope=company'],
    [
      { ...DEFAULT_MANAGE_QUERY, region: 'sales' as const, status: 'scheduled' as const },
      'page=1&scope=department&department_id=3&status=scheduled',
    ],
    [
      { page: 2, region: 'all' as const, status: 'published' as const, search: '健康' },
      `page=2&status=published&q=${encodeURIComponent('健康')}`,
    ],
  ])('條件 %o → %s', async (query, expected) => {
    envelope.mockResolvedValue(page([]))
    await fetchManagePage(query, lookup)
    expect(envelope).toHaveBeenCalledWith(`/api/announcements/manage?${expected}`)
  })

  // spectra-scenario: announcement-api / 歷史的查詢參數
  it('歷史公告：財務部＋搜尋「報帳」', async () => {
    envelope.mockResolvedValue(page([]))
    await fetchHistoryPage({ ...DEFAULT_HISTORY_QUERY, region: 'finance', search: '報帳' }, lookup)
    expect(envelope).toHaveBeenCalledWith(
      `/api/announcements/history?page=1&scope=department&department_id=2&q=${encodeURIComponent('報帳')}`,
    )
  })

  // spectra-scenario: announcement-api / 筆數與頁數來自後端
  it('回傳這一頁的公告與後端的總筆數、總頁數', async () => {
    envelope.mockResolvedValue(page([raw(), raw({ id: '43' })], 31, 3))
    const result = await fetchManagePage(DEFAULT_MANAGE_QUERY, lookup)
    expect(result).toMatchObject({ total: 31, pageCount: 3, page: 1 })
    expect(result.rows.map((item) => item.id)).toEqual(['42', '43'])
  })

  it('沒有資料時總頁數至少 1', async () => {
    envelope.mockResolvedValue(page([], 0, 0))
    expect(await fetchHistoryPage(DEFAULT_HISTORY_QUERY, lookup)).toMatchObject({ rows: [], total: 0, pageCount: 1 })
  })

  it('回應沒有 pagination 時視為格式不正確', async () => {
    envelope.mockResolvedValue({ message: 'ok', data: [] })
    await expect(fetchManagePage(DEFAULT_MANAGE_QUERY, lookup)).rejects.toMatchObject({ status: 0, message: '伺服器回應的格式不正確' })
  })

  it('部門篩選需要對照表；對照表讀不到時這次讀取失敗，不送出列表請求', async () => {
    await expect(fetchManagePage({ ...DEFAULT_MANAGE_QUERY, region: 'sales' }, brokenLookup)).rejects.toBeInstanceOf(ApiError)
    expect(envelope).not.toHaveBeenCalled()
  })
})

describe('單則公告', () => {
  it('讀到時回傳公告', async () => {
    request.mockResolvedValue(raw())
    expect(await fetchAnnouncement('42')).toMatchObject({ id: '42', title: '業務部週會改期' })
    expect(request).toHaveBeenCalledWith('/api/announcements/42')
  })

  it('403（後端明確拒絕）也回傳 null：和已不存在一樣，不留著舊內容', async () => {
    request.mockRejectedValueOnce(new ApiError(403, 'Forbidden'))
    expect(await fetchAnnouncement('42')).toBeNull()
  })

  it('404（已不存在或看不到）回傳 null；其他失敗照樣丟出', async () => {
    request.mockRejectedValueOnce(new ApiError(404, 'Announcement not found'))
    expect(await fetchAnnouncement('42')).toBeNull()
    request.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    await expect(fetchAnnouncement('42')).rejects.toMatchObject({ status: 0 })
  })
})

describe('部門對照表', () => {
  it('讀到後留著，同一個對照只讀一次', async () => {
    request.mockResolvedValue([
      { id: '3', name: 'sales', description: null },
      { id: '9', name: 'legal' },
    ])
    const departments = createDepartmentLookup()
    expect(await departments()).toEqual({ sales: 3 })
    await departments()
    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith('/api/departments')
  })

  it('讀不到時不留下失敗的結果，下次用到再讀', async () => {
    request.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    const departments = createDepartmentLookup()
    await expect(departments()).rejects.toMatchObject({ status: 0 })
    request.mockResolvedValueOnce([{ id: '3', name: 'sales' }])
    expect(await departments()).toEqual({ sales: 3 })
  })
})

describe('新增與重新發布', () => {
  // spectra-scenario: announcement-api / 立即發布
  it('立即發布的全公司公告：publish_at 與 department_id 都是 null，文字去掉頭尾空白', async () => {
    request.mockResolvedValue(raw({ scope: 'company', department: null, department_id: null }))
    const result = await createAnnouncement(FORM, { lookup })
    expect(result.ok).toBe(true)
    expect(request).toHaveBeenCalledWith('/api/announcements', {
      method: 'POST',
      signal: undefined,
      body: {
        title: '年終聚餐',
        content: '12/30 晚上',
        scope: 'company',
        department_id: null,
        publish_at: null,
        expire_at: at(600).toISOString(),
        is_pinned: false,
      },
    })
  })

  // spectra-scenario: announcement-api / 新增部門公告帶後端的部門 id
  it('排程的部門公告：帶後端的部門 id 與 ISO 的發布時間', async () => {
    request.mockResolvedValue(raw())
    await createAnnouncement(
      { ...FORM, scope: 'department', department_id: 'sales', publish_mode: 'scheduled', publish_at: local(120) },
      { lookup },
    )
    expect(request.mock.calls[0][1]?.body).toMatchObject({ scope: 'department', department_id: 3, publish_at: at(120).toISOString() })
  })

  // spectra-scenario: announcement-api / 對照表讀不到
  it('部門對照表讀不到：不送出請求，回報失敗而且不是「無法確認」', async () => {
    const result = await createAnnouncement({ ...FORM, scope: 'department', department_id: 'sales' }, { lookup: brokenLookup })
    expect(request).not.toHaveBeenCalled()
    expect(result).toEqual({ ok: false, reason: 'failed', message: '無法連線到伺服器' })
  })

  it('已經取消時不送出', async () => {
    const controller = new AbortController()
    controller.abort()
    expect(await createAnnouncement(FORM, { lookup, signal: controller.signal })).toEqual({ ok: false, reason: 'cancelled' })
    expect(request).not.toHaveBeenCalled()
  })

  // spectra-scenario: announcement-api / 送出之後取消
  it('送出途中取消：回傳 cancelled，並標記請求已經送出（後端可能已經完成）', async () => {
    const controller = new AbortController()
    request.mockImplementation(async () => {
      controller.abort()
      throw new DOMException('Aborted', 'AbortError')
    })
    expect(await createAnnouncement(FORM, { lookup, signal: controller.signal })).toEqual({ ok: false, reason: 'cancelled', sent: true })
  })

  it('已寫入但回應看不懂：當成無法確認', async () => {
    request.mockResolvedValue({ id: '1' })
    expect(await createAnnouncement(FORM, { lookup })).toMatchObject({ ok: false, reason: 'failed', uncertain: true })
  })
})

describe('編輯只送出改過的欄位', () => {
  const current: Announcement = {
    id: '42',
    title: '週會改期',
    content: '舊內容',
    scope: 'company',
    department_id: null,
    publish_at: at(-60).toISOString(),
    expire_at: at(600).toISOString(),
    status: 'published',
    is_pinned: false,
    created_by: 8,
    created_at: at(-120).toISOString(),
    updated_at: at(-60).toISOString(),
  }
  const scheduled: Announcement = { ...current, status: 'scheduled', publish_at: at(120).toISOString() }
  const formOf = (item: Announcement, changes: Partial<AnnouncementFormValues> = {}): AnnouncementFormValues => ({
    title: item.title,
    scope: item.scope,
    department_id: item.department_id ?? '',
    publish_mode: 'scheduled',
    publish_at: toLocalInputValue(new Date(item.publish_at)),
    expire_at: toLocalInputValue(new Date(item.expire_at)),
    is_pinned: item.is_pinned,
    content: item.content,
    ...changes,
  })

  // spectra-scenario: announcement-api / 只改內文
  it('已發布的公告只改內文：只送 content', async () => {
    request.mockResolvedValue(raw())
    const patch = changedFields(formOf(current, { content: '新內容' }), current, true)
    expect(patch).toEqual({ content: '新內容' })
    await updateAnnouncement('42', patch, { lookup })
    expect(request).toHaveBeenCalledWith('/api/announcements/42', { method: 'PATCH', body: { content: '新內容' }, signal: undefined })
  })

  it('已發布的公告改下架時間：送 ISO 的 expire_at；鎖定欄位就算不同也不送', async () => {
    expect(changedFields(formOf(current, { expire_at: local(900), title: '改過的標題', is_pinned: true }), current, true)).toEqual({
      expire_at: at(900).toISOString(),
    })
  })

  // spectra-scenario: announcement-api / 排程中的公告改成立即發布
  it('排程中的公告改成立即發布：publish_at 送 null', () => {
    expect(changedFields(formOf(scheduled, { publish_mode: 'now', publish_at: '' }), scheduled, false)).toEqual({ publish_at: null })
  })

  it('排程中的公告改標題、置頂、發布時間、範圍與部門', async () => {
    const patch = changedFields(
      formOf(scheduled, { title: '新標題', is_pinned: true, publish_at: local(180), scope: 'department', department_id: 'sales' }),
      scheduled,
      false,
    )
    expect(patch).toEqual({ title: '新標題', is_pinned: true, publish_at: at(180).toISOString(), scope: 'department', department: 'sales' })
    request.mockResolvedValue(raw())
    await updateAnnouncement('42', patch, { lookup })
    // 部門代碼換成後端的部門 id
    expect(request.mock.calls[0][1]?.body).toEqual({
      title: '新標題',
      is_pinned: true,
      publish_at: at(180).toISOString(),
      scope: 'department',
      department_id: 3,
    })
  })

  it('部門公告改成全公司：只送 scope，部門由後端清掉', () => {
    const department: Announcement = { ...scheduled, scope: 'department', department_id: 'sales' }
    expect(changedFields(formOf(department, { scope: 'company' }), department, false)).toEqual({ scope: 'company' })
  })

  // spectra-scenario: announcement-api / 沒有改任何欄位
  it('沒有改任何欄位：不發請求，視為成功', async () => {
    const patch = changedFields(formOf(current), current, true)
    expect(patch).toEqual({})
    expect(await updateAnnouncement('42', patch, { lookup })).toEqual({ ok: true, updated: null })
    expect(request).not.toHaveBeenCalled()
  })

  it('已寫入但回應看不懂：和新增一樣當成無法確認，不回報成功', async () => {
    request.mockResolvedValue({ id: '42' })
    expect(await updateAnnouncement('42', { content: '新內容' }, { lookup })).toMatchObject({
      ok: false,
      reason: 'failed',
      uncertain: true,
    })
  })

  it('送出途中取消：回傳 cancelled，並標記請求已經送出', async () => {
    const controller = new AbortController()
    request.mockImplementation(async () => {
      controller.abort()
      throw new DOMException('Aborted', 'AbortError')
    })
    expect(await updateAnnouncement('42', { content: '新內容' }, { lookup, signal: controller.signal })).toEqual({
      ok: false,
      reason: 'cancelled',
      sent: true,
    })
  })

  it('成功時回傳後端更新後的公告', async () => {
    request.mockResolvedValue(raw({ content: '新內容' }))
    expect(await updateAnnouncement('42', { content: '新內容' }, { lookup })).toMatchObject({
      ok: true,
      updated: { id: '42', content: '新內容' },
    })
  })

  it('要換部門而對照表讀不到：不送出請求', async () => {
    expect(await updateAnnouncement('42', { scope: 'department', department: 'sales' }, { lookup: brokenLookup })).toMatchObject({
      ok: false,
      reason: 'failed',
    })
    expect(request).not.toHaveBeenCalled()
  })
})

describe('提前下架與刪除', () => {
  it('提前下架送 PUT /:id/end；刪除送 DELETE /:id', async () => {
    request.mockResolvedValue(undefined)
    expect(await endAnnouncement('42')).toEqual({ ok: true })
    expect(request).toHaveBeenLastCalledWith('/api/announcements/42/end', { method: 'PUT' })
    expect(await deleteAnnouncement('42')).toEqual({ ok: true })
    expect(request).toHaveBeenLastCalledWith('/api/announcements/42', { method: 'DELETE' })
  })
})

describe('後端拒絕寫入時的結果', () => {
  const reject = (status: number, code?: string, errors: { field: string; message: string }[] = []) =>
    request.mockRejectedValueOnce(new ApiError(status, 'English message', code, errors))
  const create = (values: Partial<AnnouncementFormValues> = {}) => createAnnouncement({ ...FORM, ...values }, { lookup })
  const update = (patch = { content: '新內容' } as Parameters<typeof updateAnnouncement>[1]) => updateAnnouncement('42', patch, { lookup })

  // spectra-scenario: announcement-api / 依錯誤代碼顯示提示 / 錯誤代碼與提示
  it('新增、重新發布、編輯：欄位錯誤', async () => {
    reject(400, 'PUBLISH_IN_PAST')
    expect(await create()).toEqual({ ok: false, reason: 'invalid', errors: { publish_at: '發布時間不可早於現在' } })

    // INVALID_PERIOD 用送出的兩個時間分辨，不看這台電腦的時間：送出了發布時間而且下架不晚於它 → 先後順序
    reject(400, 'INVALID_PERIOD')
    expect(await create({ publish_mode: 'scheduled', publish_at: local(700), expire_at: local(600) })).toEqual({
      ok: false,
      reason: 'invalid',
      errors: { expire_at: '下架時間不能早於發布時間' },
    })

    // 其餘是後端判定下架時間已過——即使在這台電腦看來還沒到（電腦時間比後端慢）
    reject(400, 'INVALID_PERIOD')
    expect(await create({ expire_at: local(600) })).toEqual({ ok: false, reason: 'invalid', errors: { expire_at: '下架時間不能早於現在' } })
    reject(400, 'INVALID_PERIOD')
    expect(await update({ expire_at: at(600).toISOString() })).toEqual({
      ok: false,
      reason: 'invalid',
      errors: { expire_at: '下架時間不能早於現在' },
    })

    reject(400, 'INVALID_PERIOD')
    expect(await update({ expire_at: at(-5).toISOString() })).toEqual({
      ok: false,
      reason: 'invalid',
      errors: { expire_at: '下架時間不能早於現在' },
    })

    reject(400, 'INVALID_SCOPE')
    expect(await update()).toEqual({ ok: false, reason: 'invalid', errors: { department_id: '請選擇部門' } })

    reject(403, 'OUT_OF_SCOPE')
    expect(await create()).toEqual({
      ok: false,
      reason: 'invalid',
      errors: { department_id: '你沒有在此部門發布公告的權限，請改選其他部門' },
    })

    reject(400, undefined, [{ field: 'title', message: 'Too long' }])
    expect(await create()).toEqual({ ok: false, reason: 'invalid', errors: { title: '標題不符規定' } })

    reject(400, undefined, [
      { field: 'content', message: 'Required' },
      { field: 'unknown', message: 'x' },
    ])
    expect(await update()).toEqual({ ok: false, reason: 'invalid', errors: { content: '內文不符規定' } })
  })

  // spectra-scenario: announcement-api / 依錯誤代碼顯示提示 / 錯誤代碼與提示
  it('編輯：鎖定欄位、已下架、已不存在、不是建立者', async () => {
    reject(409, 'LOCKED_FIELDS_CHANGED')
    expect(await update()).toEqual({ ok: false, reason: 'locked_fields_changed' })
    reject(409, 'ALREADY_EXPIRED')
    expect(await update()).toEqual({ ok: false, reason: 'expired' })
    // 原因分開回報：已不存在或看不到（missing）、還看得到但不能管理（forbidden）
    reject(404)
    expect(await update()).toEqual({ ok: false, reason: 'unavailable', cause: 'missing' })
    reject(403, 'NOT_AUTHOR')
    expect(await update()).toEqual({ ok: false, reason: 'unavailable', cause: 'forbidden' })
  })

  // spectra-scenario: announcement-api / 依錯誤代碼顯示提示 / 錯誤代碼與提示
  it.each([
    ['提前下架', endAnnouncement],
    ['刪除', deleteAnnouncement],
  ])('%s：已下架、已不存在、不是建立者', async (_name, write) => {
    reject(409, 'ALREADY_EXPIRED')
    expect(await write('42')).toEqual({ ok: false, reason: 'expired' })
    reject(404)
    expect(await write('42')).toEqual({ ok: false, reason: 'unavailable', cause: 'missing' })
    reject(403, 'NOT_AUTHOR')
    expect(await write('42')).toEqual({ ok: false, reason: 'unavailable', cause: 'forbidden' })
  })

  // spectra-scenario: announcement-api / 依錯誤代碼顯示提示 / 錯誤代碼與提示
  it('排程中的公告不能提前下架', async () => {
    reject(409, 'NOT_PUBLISHED')
    expect(await endAnnouncement('42')).toEqual({
      ok: false,
      reason: 'failed',
      message: '這則公告還沒發布，不能提前下架；要取消請改用刪除',
    })
  })

  // spectra-scenario: announcement-api / 依錯誤代碼顯示提示 / 錯誤代碼與提示
  it.each([
    [401, undefined, '登入已失效，請重新登入'],
    [403, undefined, '沒有權限執行這個操作'],
    [400, undefined, '伺服器發生錯誤，請稍後再試'],
  ])('任何寫入：狀態碼 %i → 「%s」', async (status, code, message) => {
    for (const write of [() => create(), () => update(), () => endAnnouncement('42'), () => deleteAnnouncement('42')]) {
      reject(status, code)
      expect(await write()).toEqual({ ok: false, reason: 'failed', message })
    }
  })
})

describe('無法確認寫入是否完成', () => {
  const SUFFIX = '，無法確認是否已經完成，請先查看目前的公告，再決定要不要重試'
  const writes = [
    ['新增', () => createAnnouncement(FORM, { lookup })],
    ['編輯', () => updateAnnouncement('42', { content: '新內容' }, { lookup })],
    ['提前下架', () => endAnnouncement('42')],
    ['刪除', () => deleteAnnouncement('42')],
  ] as const

  // spectra-scenario: announcement-api / 發布時連線中斷
  // spectra-scenario: announcement-api / 提前下架時後端沒有回應
  it.each(writes)('%s：連線中斷、沒有回應、回應格式不正確都標成無法確認', async (_name, write) => {
    for (const cause of ['無法連線到伺服器', '伺服器沒有回應', '伺服器回應的格式不正確']) {
      request.mockRejectedValueOnce(new ApiError(0, cause))
      expect(await write()).toEqual({ ok: false, reason: 'failed', uncertain: true, message: cause + SUFFIX })
    }
  })

  // spectra-scenario: announcement-api / 後端回 5xx
  it.each(writes)('%s：後端回 500、502、503、504（可能已經寫入）也標成無法確認', async (_name, write) => {
    for (const status of [500, 502, 503, 504]) {
      request.mockRejectedValueOnce(new ApiError(status, 'Bad Gateway'))
      expect(await write()).toEqual({ ok: false, reason: 'failed', uncertain: true, message: '伺服器發生錯誤' + SUFFIX })
    }
  })

  // spectra-scenario: announcement-api / 請求沒有送出
  it.each(writes)('%s：請求還沒送出時不說無法確認', async (_name, write) => {
    for (const cause of ['暫時讀不到登入憑證，請稍後再試', '尚未設定後端網址（VITE_API_BASE_URL）']) {
      request.mockRejectedValueOnce(new ApiError(0, cause))
      expect(await write()).toEqual({ ok: false, reason: 'failed', message: cause })
    }
  })
})
