import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authorizedRequest } from '../../auth/authApi'
import { ApiError } from '../../lib/api/client'
import { changedFields, createBroadcast, endBroadcastById, fetchHistory, fetchLive, fetchManage, patchBroadcast } from './api'
import { toLocalInputValue } from './format'
import type { BroadcastFormValues } from './validation'

vi.mock('../../auth/authApi', () => ({ authorizedRequest: vi.fn() }))
const request = vi.mocked(authorizedRequest)

const NOW = new Date('2026-12-26T10:00:00+08:00')
const local = (minutes: number) => toLocalInputValue(new Date(NOW.getTime() + minutes * 60_000))
const iso = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000).toISOString()

/** 後端回傳的一筆廣播（bigint 欄位是字串） */
const row = (overrides: Record<string, unknown> = {}) => ({
  id: '7',
  message: '尾牙報名開始',
  button_text: '我要報名',
  link_url: 'https://forms.example.com/party',
  status: 'live',
  start_at: iso(-60),
  end_at: iso(60),
  ended_at: null,
  end_reason: null,
  created_by: '21',
  created_by_name: '林雅婷',
  created_at: iso(-60),
  updated_at: iso(-60),
  ...overrides,
})

const form = (overrides: Partial<BroadcastFormValues> = {}): BroadcastFormValues => ({
  message: '尾牙報名開始',
  button_text: '我要報名',
  link_url: 'https://forms.example.com/party',
  start_mode: 'scheduled',
  start_at: local(60),
  end_at: local(120),
  ...overrides,
})

const rejected = (
  status: number,
  code?: string,
  options: { errors?: { field: string; message: string }[]; data?: Record<string, unknown> } = {},
) => new ApiError(status, 'backend message in English', code, options.errors, options.data)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  request.mockReset()
  vi.useRealTimers()
})

/** 無法確認有沒有完成時接在原因後面的說明 */
const UNCERTAIN = '，無法確認是否已經完成，請先查看目前的廣播，再決定要不要重試'

describe('讀取', () => {
  // spectra-scenario: broadcast-api / 顯示後端的員工姓名
  it('後端的資料轉成 Broadcast：id 是字串、created_by 轉成數字、保留 created_by_name', async () => {
    request.mockResolvedValue([row()])
    const [item] = await fetchLive()
    expect(request).toHaveBeenCalledWith('/api/broadcasts', { signal: undefined })
    expect(item).toMatchObject({ id: '7', created_by: 21, created_by_name: '林雅婷', message: '尾牙報名開始', status: 'live' })
    // 狀態是後端判斷的：畫面直接採用，不用這台電腦的時間推算
    expect(item.status_from_server).toBe(true)
  })

  it('管理與歷史清單各讀自己的網址；歷史的搜尋字去掉前後空白後放進 q', async () => {
    request.mockResolvedValue([])
    await fetchManage()
    await fetchHistory('')
    await fetchHistory('  雅婷 ')
    expect(request.mock.calls.map(([path]) => path)).toEqual([
      '/api/broadcasts/manage',
      '/api/broadcasts/history',
      `/api/broadcasts/history?q=${encodeURIComponent('雅婷')}`,
    ])
  })

  it('已下線的廣播保留下線時間與原因', async () => {
    request.mockResolvedValue([row({ status: 'ended', ended_at: iso(-5), end_reason: 'replaced' })])
    const [item] = await fetchHistory('')
    expect(item).toMatchObject({ status: 'ended', ended_at: iso(-5), end_reason: 'replaced' })
  })

  it.each([
    ['不是陣列', { rows: [] }],
    ['缺少必要欄位', [{ id: '7' }]],
    ['created_by 不是數字', [row({ created_by: 'abc' })]],
    ['狀態不認得', [row({ status: 'paused' })]],
  ])('回應的格式不對（%s）時視為讀取失敗', async (_label, payload) => {
    request.mockResolvedValue(payload)
    await expect(fetchLive()).rejects.toMatchObject({ status: 0, message: '伺服器回應的格式不正確' })
  })

  it('後端拒絕時把 ApiError 交給呼叫端', async () => {
    request.mockRejectedValue(rejected(403))
    await expect(fetchManage()).rejects.toMatchObject({ status: 403 })
  })
})

describe('發布', () => {
  it('送出表單內容；時間是帶時區的 ISO 字串，空的按鈕與連結送 null', async () => {
    request.mockResolvedValue(row({ id: '9' }))
    const result = await createBroadcast(form({ button_text: ' ', link_url: '', message: '  年終聚餐 ' }))
    expect(request).toHaveBeenCalledWith('/api/broadcasts', {
      method: 'POST',
      body: { message: '年終聚餐', button_text: null, link_url: null, start_at: iso(60), end_at: iso(120) },
      signal: undefined,
    })
    expect(result).toMatchObject({ ok: true, created: { id: '9', created_by: 21 } })
  })

  it('立即上線的開始時間送 null，由後端決定；取代時帶上 replace_id', async () => {
    request.mockResolvedValue(row())
    await createBroadcast(form({ start_mode: 'now', start_at: '' }), '3')
    expect(request.mock.calls[0][1]?.body).toMatchObject({ start_at: null, replace_id: '3' })
  })

  // spectra-scenario: broadcast-api / 名額已滿
  it('409 LIMIT_REACHED：名額已滿，需選一則取代', async () => {
    request.mockRejectedValue(rejected(409, 'LIMIT_REACHED'))
    expect(await createBroadcast(form())).toEqual({ ok: false, reason: 'limit_reached' })
  })

  // spectra-scenario: broadcast-api / 取代對象已下線 / 依 has_free_slot 顯示的提示
  it.each([
    [{ has_free_slot: true }, true],
    [{ has_free_slot: false }, false],
    [undefined, false],
  ])('409 REPLACEMENT_UNAVAILABLE，附帶 %o：slotAvailable 為 %s', async (data, slotAvailable) => {
    request.mockRejectedValue(rejected(409, 'REPLACEMENT_UNAVAILABLE', { data }))
    expect(await createBroadcast(form(), '3')).toEqual({ ok: false, reason: 'replacement_unavailable', slotAvailable })
  })

  // spectra-scenario: broadcast-api / 無法確認是否完成
  it('回應看不懂時不當成發布成功，也不說沒有完成：提醒先查看目前的廣播', async () => {
    request.mockResolvedValue({ unexpected: true })
    expect(await createBroadcast(form())).toEqual({
      ok: false,
      reason: 'failed',
      uncertain: true,
      message: `伺服器回應的格式不正確${UNCERTAIN}`,
    })
  })
})

describe('後端回報的欄位與狀態錯誤', () => {
  // spectra-scenario: broadcast-api / 後端回報的欄位與狀態錯誤 / 回應與提示
  it.each([
    ['START_IN_PAST', 400, form(), { start_at: '開始時間不可早於現在' }],
    // INVALID_PERIOD 用表單自己的兩個時間分辨，不看這台電腦的時間：排程的結束不晚於開始 → 起訖順序；其餘 → 後端判定結束時間已過
    ['INVALID_PERIOD', 400, form({ end_at: local(30) }), { end_at: '結束時間需晚於開始時間' }],
    ['INVALID_PERIOD', 400, form({ start_mode: 'now', start_at: '', end_at: local(-10) }), { end_at: '結束時間需晚於現在' }],
    // 這台電腦比後端慢：結束時間在這台電腦看來還沒到，後端說已經過了
    ['INVALID_PERIOD', 400, form({ start_mode: 'now', start_at: '', end_at: local(30) }), { end_at: '結束時間需晚於現在' }],
    ['INVALID_PERIOD', 400, form({ end_at: local(120) }), { end_at: '結束時間需晚於現在' }],
    ['PERIOD_TOO_LONG', 400, form(), { end_at: '結束時間最多為開始後 30 天' }],
    ['BUTTON_INCOMPLETE', 400, form({ button_text: '' }), { button_text: '請輸入按鈕文字' }],
    ['BUTTON_INCOMPLETE', 400, form({ link_url: '' }), { link_url: '請輸入跳轉連結' }],
    ['ALREADY_STARTED', 409, form(), { start_at: '廣播已開始播放，開始時間不能再修改' }],
  ])('%s（%i）顯示在對應的欄位', async (code, status, values, errors) => {
    request.mockRejectedValue(rejected(status, code))
    // 已經開始播放另外標記 startLocked：畫面的清單更新後開始時間欄位會鎖定，編輯頁要在表單上說明
    const expected = { ok: false, reason: 'invalid', errors, ...(code === 'ALREADY_STARTED' ? { startLocked: true } : null) }
    expect(await createBroadcast(values)).toEqual(expected)
    expect(await patchBroadcast('7', values, form({ message: '舊的文字' }))).toEqual(expected)
  })

  it('400 的 errors 明細依欄位顯示中文提示，不顯示後端的英文訊息', async () => {
    request.mockRejectedValue(
      rejected(400, undefined, {
        errors: [
          { field: 'link_url', message: 'Must be a valid https:// URL' },
          { field: 'message', message: 'Too long' },
          { field: 'replace_id', message: 'Expected number' },
        ],
      }),
    )
    expect(await createBroadcast(form())).toEqual({
      ok: false,
      reason: 'invalid',
      errors: { link_url: '連結格式不正確', message: '廣播文字不符規定' },
    })
  })

  it('400 的 errors 沒有任何認得的欄位時當成無法完成', async () => {
    request.mockRejectedValue(rejected(400, undefined, { errors: [{ field: 'id', message: 'Expected number' }] }))
    expect(await patchBroadcast('abc', form(), form({ message: '舊的文字' }))).toEqual({
      ok: false,
      reason: 'failed',
      message: '伺服器發生錯誤，請稍後再試',
    })
  })

  it.each([
    [409, 'ALREADY_ENDED'],
    [404, undefined],
  ])('編輯與提前結束遇到 %i %s：這則廣播已經下線', async (status, code) => {
    request.mockRejectedValue(rejected(status, code))
    expect(await patchBroadcast('7', form(), form({ message: '舊的文字' }))).toEqual({ ok: false, reason: 'not_editable' })
    expect(await endBroadcastById('7')).toEqual({ ok: false, reason: 'already_ended' })
  })
})

describe('無法完成', () => {
  // spectra-scenario: broadcast-api / 連不上後端 / 其他無法完成的情況
  it.each([
    // 請求還沒送出：確定沒有完成
    [new ApiError(0, '暫時讀不到登入憑證，請稍後再試'), '暫時讀不到登入憑證，請稍後再試'],
    [new ApiError(0, '尚未設定後端網址（VITE_API_BASE_URL）'), '尚未設定後端網址（VITE_API_BASE_URL）'],
    [rejected(403), '沒有權限執行這個操作'],
    [rejected(401), '登入已失效，請重新登入'],
    // 認不出來的 4xx：後端明確拒絕，沒有完成
    [rejected(422), '伺服器發生錯誤，請稍後再試'],
    [new Error('unexpected'), '伺服器發生錯誤，請稍後再試'],
  ])('%o → 「%s」', async (error, message) => {
    request.mockRejectedValue(error)
    const expected = { ok: false, reason: 'failed', message }
    expect(await createBroadcast(form())).toEqual(expected)
    expect(await patchBroadcast('7', form(), form({ message: '舊的文字' }))).toEqual(expected)
    expect(await endBroadcastById('7')).toEqual(expected)
  })
})

describe('無法確認是否完成', () => {
  // spectra-scenario: broadcast-api / 無法確認是否完成
  // spectra-scenario: broadcast-api / 連不上後端
  it.each([
    [new ApiError(0, '無法連線到伺服器'), '無法連線到伺服器'],
    [new ApiError(0, '伺服器沒有回應'), '伺服器沒有回應'],
    [new ApiError(0, '伺服器回應的格式不正確'), '伺服器回應的格式不正確'],
    // 認不出來的狀態 0：寧可提醒先查看，也不說沒有完成
    [new ApiError(0, '其他沒看過的情況'), '其他沒看過的情況'],
    // 5xx：後端或中間的閘道出錯時可能已經寫入
    [rejected(500), '伺服器發生錯誤'],
    [rejected(502), '伺服器發生錯誤'],
    [rejected(504), '伺服器發生錯誤'],
  ])('%o：請求可能已經送到後端，結果標成 uncertain 並提醒先查看目前的廣播', async (error, cause) => {
    request.mockRejectedValue(error)
    const expected = { ok: false, reason: 'failed', uncertain: true, message: `${cause}${UNCERTAIN}` }
    expect(await createBroadcast(form())).toEqual(expected)
    expect(await patchBroadcast('7', form(), form({ message: '舊的文字' }))).toEqual(expected)
    expect(await endBroadcastById('7')).toEqual(expected)
  })
})

describe('編輯只送出改過的欄位', () => {
  const base = form()

  // spectra-scenario: broadcast-api / 只改結束時間
  // spectra-scenario: broadcast-api / 其他人同時改了別的欄位
  it('只改結束時間：請求內容只有 end_at，別人改過的文字不會被舊表單蓋回', async () => {
    request.mockResolvedValue(row())
    expect(await patchBroadcast('7', form({ end_at: local(180) }), base)).toEqual({ ok: true })
    expect(request).toHaveBeenCalledWith('/api/broadcasts/7', { method: 'PATCH', body: { end_at: iso(180) }, signal: undefined })
  })

  it('清空按鈕文字與連結：兩個欄位都送 null', async () => {
    request.mockResolvedValue(row())
    await patchBroadcast('7', form({ button_text: '', link_url: '  ' }), base)
    expect(request.mock.calls[0][1]?.body).toEqual({ button_text: null, link_url: null })
  })

  it('改成立即上線：start_at 送 null；改排程時間：送 ISO 時間', () => {
    expect(changedFields(form({ start_mode: 'now' }), base)).toEqual({ start_at: null })
    expect(changedFields(form({ start_at: local(90) }), base)).toEqual({ start_at: iso(90) })
  })

  it('改了文字：送去掉前後空白的文字', () => {
    expect(changedFields(form({ message: ' 年終聚餐改期 ' }), base)).toEqual({ message: '年終聚餐改期' })
  })

  // spectra-scenario: broadcast-api / 沒有改動
  it('沒有改動：不發出請求，直接成功', async () => {
    expect(await patchBroadcast('7', form(), base)).toEqual({ ok: true })
    expect(request).not.toHaveBeenCalled()
  })

  it('清空了結束時間：不發出請求，提示選擇結束時間', async () => {
    expect(await patchBroadcast('7', form({ end_at: '' }), base)).toEqual({
      ok: false,
      reason: 'invalid',
      errors: { end_at: '請選擇結束時間' },
    })
    expect(request).not.toHaveBeenCalled()
  })
})

describe('離開表單時取消寫入', () => {
  const abortError = () => new DOMException('The operation was aborted.', 'AbortError')

  // spectra-scenario: broadcast-api / 發布途中關閉頁籤
  it('請求途中取消：回傳 cancelled，不是 failed；標上 sent 表示請求已經送出、後端可能已經完成', async () => {
    const controller = new AbortController()
    request.mockImplementation(async () => {
      controller.abort()
      throw abortError()
    })
    expect(await createBroadcast(form(), undefined, controller.signal)).toEqual({ ok: false, reason: 'cancelled', sent: true })
    expect(await patchBroadcast('7', form({ end_at: local(180) }), form(), new AbortController().signal)).toEqual({
      ok: false,
      reason: 'cancelled',
      sent: true,
    })
    expect(request.mock.calls[0][1]?.signal).toBe(controller.signal)
  })

  it('送出前就已取消：不發出請求，結果沒有 sent', async () => {
    const controller = new AbortController()
    controller.abort()
    expect(await createBroadcast(form(), undefined, controller.signal)).toEqual({ ok: false, reason: 'cancelled' })
    expect(await patchBroadcast('7', form({ end_at: local(180) }), form(), controller.signal)).toEqual({ ok: false, reason: 'cancelled' })
    expect(request).not.toHaveBeenCalled()
  })

  it('取消的同時後端回了錯誤：仍然是 cancelled', async () => {
    const controller = new AbortController()
    request.mockImplementation(async () => {
      controller.abort()
      throw rejected(409, 'LIMIT_REACHED')
    })
    expect(await createBroadcast(form(), undefined, controller.signal)).toEqual({ ok: false, reason: 'cancelled', sent: true })
  })
})
