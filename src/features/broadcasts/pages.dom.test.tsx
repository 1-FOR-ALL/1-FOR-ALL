// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../lib/api/client'
import * as api from './api'
import { SEARCH_DELAY_MS, TICK_MS } from './ApiBroadcastsProvider'
import type { UpdateOutcome } from './broadcastsContext'
import { NOTHING_SAVED_NOTICE, START_LOCKED_NOTICE, START_NOT_APPLIED_NOTICE } from './EditBroadcastPage'
import { toLocalInputValue } from './format'
import {
  broadcast,
  buttonNamed,
  click,
  deferred,
  mountBroadcasts,
  pageText,
  settle,
  typeInto,
  unmountBroadcasts,
  userOf,
  type Mounted,
} from './test/mountBroadcasts'
import type { Broadcast } from './types'
import { REPLACEMENT_UNAVAILABLE_NOTICE, SENT_BEFORE_CANCEL_NOTICE, SLOT_AVAILABLE_NOTICE } from './usePublishFlow'

/*
 * 後端模式下的頁面行為：讀取中與讀取失敗的畫面、後端拒絕或連不上時的提示、建立者姓名、歷史搜尋。
 * 後端的回應由 ./api 的假函式提供（各種回應怎麼轉成結果在 api.test.ts 驗證）。
 */

vi.mock('./api', () => ({
  fetchLive: vi.fn(),
  fetchManage: vi.fn(),
  fetchHistory: vi.fn(),
  createBroadcast: vi.fn(),
  patchBroadcast: vi.fn(),
  endBroadcastById: vi.fn(),
}))
const fetchManage = vi.mocked(api.fetchManage)
const fetchLive = vi.mocked(api.fetchLive)
const fetchHistory = vi.mocked(api.fetchHistory)
const createBroadcast = vi.mocked(api.createBroadcast)
const patchBroadcast = vi.mocked(api.patchBroadcast)
const endBroadcastById = vi.mocked(api.endBroadcastById)

const NOW = new Date('2026-12-26T10:00:00+08:00')
const MANAGER = userOf(8)
const ADMIN = userOf(1)
const OFFLINE = new ApiError(0, '無法連線到伺服器')
/** 連線中斷：請求可能已經送到後端，api.ts 會標成無法確認（見 api.test.ts） */
const UNREACHABLE = {
  ok: false as const,
  reason: 'failed' as const,
  uncertain: true as const,
  message: '無法連線到伺服器，無法確認是否已經完成，請先查看目前的廣播，再決定要不要重試',
}
const FORBIDDEN = { ok: false as const, reason: 'failed' as const, message: '沒有權限執行這個操作' }

/** 後端回傳的一筆廣播（api.ts 轉好的）：狀態是後端判斷的 */
const item = (id: string, overrides: Parameters<typeof broadcast>[2] = {}) => broadcast(id, NOW, { status_from_server: true, ...overrides })
const ended = (id: string, overrides: Partial<Broadcast> = {}) =>
  item(id, {
    status: 'ended',
    startIn: -600,
    endIn: -60,
    ended_at: new Date(NOW.getTime() - 3_600_000).toISOString(),
    end_reason: 'expired',
    ...overrides,
  })
const TOMORROW = toLocalInputValue(new Date(NOW.getTime() + 86_400_000))

/** 以欄位標題找輸入框 */
function field(label: string): HTMLInputElement {
  const found = [...document.body.querySelectorAll('label')].find((element) => element.textContent?.trim() === label)
  const input = found?.htmlFor ? document.getElementById(found.htmlFor) : null
  if (!(input instanceof HTMLInputElement)) throw new Error(`找不到欄位「${label}」`)
  return input
}

const path = (app: Mounted) => app.router?.state.location.pathname

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  sessionStorage.clear()
  vi.mocked(api.fetchLive).mockResolvedValue([])
  fetchManage.mockResolvedValue([])
  fetchHistory.mockResolvedValue([])
})

afterEach(() => {
  unmountBroadcasts()
  vi.clearAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('廣播管理：讀取中與讀取失敗', () => {
  it('第一次讀到之前顯示「載入中…」，讀到後列出後端的廣播與建立者姓名', async () => {
    const pending = deferred<Broadcast[]>()
    fetchManage.mockReturnValue(pending.promise)
    await mountBroadcasts(MANAGER, '/broadcasts')
    expect(pageText()).toContain('載入中…')
    expect(pageText()).not.toContain('目前沒有廣播')
    // 從廣播頁面進站：管理清單只讀一次
    expect(fetchManage).toHaveBeenCalledTimes(1)

    pending.resolve([item('7', { message: '尾牙報名開始', created_by: 21, created_by_name: '林雅婷' })])
    await settle()
    expect(pageText()).not.toContain('載入中…')
    expect(pageText()).toContain('目前廣播（1/3）')
    expect(pageText()).toContain('尾牙報名開始')
    // spectra-scenario: broadcast-api / 顯示後端的員工姓名
    expect(pageText()).toContain('林雅婷')
  })

  // spectra-scenario: broadcast-api / 管理頁讀取失敗後重試
  it('連不上後端時顯示錯誤與「重試」；連線恢復後按「重試」列出廣播', async () => {
    fetchManage.mockRejectedValue(OFFLINE)
    await mountBroadcasts(MANAGER, '/broadcasts')
    await settle()
    expect(pageText()).toContain('無法載入廣播，請稍後再試')
    expect(pageText()).not.toContain('目前沒有廣播')

    fetchManage.mockResolvedValue([item('7', { message: '尾牙報名開始' })])
    await click(buttonNamed('重試'))
    expect(pageText()).not.toContain('無法載入廣播')
    expect(pageText()).toContain('尾牙報名開始')
  })

  // spectra-scenario: broadcast-api / 後端拒絕讀取時清掉清單
  it('讀到過清單之後後端拒絕（403）：清單從畫面消失，顯示沒有權限與「重試」', async () => {
    fetchManage.mockResolvedValue([item('7', { message: '尾牙報名開始' })])
    await mountBroadcasts(MANAGER, '/broadcasts')
    await settle()
    expect(pageText()).toContain('尾牙報名開始')

    fetchManage.mockRejectedValue(new ApiError(403, 'Forbidden'))
    await advance(TICK_MS)
    expect(pageText()).not.toContain('尾牙報名開始')
    expect(pageText()).toContain('你沒有權限查看這些廣播')

    fetchManage.mockResolvedValue([item('7', { message: '尾牙報名開始' })])
    await click(buttonNamed('重試'))
    expect(pageText()).toContain('尾牙報名開始')
  })

  it('後端沒有任何有效廣播時顯示「目前沒有廣播」', async () => {
    await mountBroadcasts(MANAGER, '/broadcasts')
    await settle()
    expect(pageText()).toContain('目前沒有廣播')
  })
})

describe('編輯廣播', () => {
  // spectra-scenario: broadcast-api / 直接開啟編輯頁網址
  it('直接開啟編輯頁網址：清單讀到之前頁籤保持開啟，讀到後顯示這則廣播的表單', async () => {
    const pending = deferred<Broadcast[]>()
    fetchManage.mockReturnValue(pending.promise)
    const app = await mountBroadcasts(MANAGER, '/broadcasts/7/edit')
    await settle()
    expect(path(app)).toBe('/broadcasts/7/edit')
    expect(pageText()).toContain('載入中…')
    expect(app.tabs()?.map((tab) => tab.id)).toEqual(['main', 'edit:7'])

    pending.resolve([item('7', { message: '尾牙報名開始' })])
    await settle()
    expect(path(app)).toBe('/broadcasts/7/edit')
    expect(field('廣播文字 *').value).toBe('尾牙報名開始')
  })

  it('清單讀到後沒有這則廣播：關閉頁籤回到廣播管理', async () => {
    fetchManage.mockResolvedValue([item('8')])
    const app = await mountBroadcasts(MANAGER, '/broadcasts/7/edit')
    await settle()
    expect(path(app)).toBe('/broadcasts')
  })

  it('讀取失敗：顯示錯誤與「重試」，不關閉頁籤', async () => {
    fetchManage.mockRejectedValue(OFFLINE)
    const app = await mountBroadcasts(MANAGER, '/broadcasts/7/edit')
    await settle()
    expect(path(app)).toBe('/broadcasts/7/edit')
    expect(pageText()).toContain('無法載入廣播，請稍後再試')
    fetchManage.mockResolvedValue([item('7', { message: '尾牙報名開始' })])
    await click(buttonNamed('重試'))
    expect(field('廣播文字 *').value).toBe('尾牙報名開始')
  })

  // spectra-scenario: broadcast-api / 清單讀到之前保留編輯頁籤
  it('回到廣播管理時清單還沒讀到、或讀取失敗：別的編輯頁籤先保留；讀到後確定不存在才收掉', async () => {
    // 先開過編輯頁籤（頁籤存在 sessionStorage），再重新載入停在廣播管理
    fetchManage.mockResolvedValue([item('7', { message: '尾牙報名開始' })])
    await mountBroadcasts(MANAGER, '/broadcasts/7/edit')
    await settle()
    const pending = deferred<Broadcast[]>()
    fetchManage.mockReturnValue(pending.promise)
    const app = await mountBroadcasts(MANAGER, '/broadcasts')
    await settle()
    expect(pageText()).toContain('載入中…')
    expect(app.tabs()?.map((tab) => tab.id)).toEqual(['main', 'edit:7'])

    pending.reject(OFFLINE)
    await settle()
    expect(pageText()).toContain('無法載入廣播，請稍後再試')
    expect(app.tabs()?.map((tab) => tab.id)).toEqual(['main', 'edit:7'])

    fetchManage.mockResolvedValue([item('8')])
    await click(buttonNamed('重試'))
    expect(app.tabs()?.map((tab) => tab.id)).toEqual(['main'])
  })

  async function editing() {
    fetchManage.mockResolvedValue([item('7', { message: '尾牙報名開始' })])
    const app = await mountBroadcasts(MANAGER, '/broadcasts/7/edit')
    await settle()
    await typeInto(field('廣播文字 *'), '尾牙報名延長')
    return app
  }

  it('連不上後端：提示顯示在表單，欄位內容保留，再按一次會重新送出', async () => {
    const app = await editing()
    patchBroadcast.mockResolvedValueOnce(UNREACHABLE)
    await click(buttonNamed('儲存變更'))
    expect(pageText()).toContain('無法連線到伺服器')
    expect(pageText()).not.toContain('廣播已更新')
    expect(field('廣播文字 *').value).toBe('尾牙報名延長')
    expect(path(app)).toBe('/broadcasts/7/edit')

    patchBroadcast.mockResolvedValueOnce({ ok: true })
    await click(buttonNamed('儲存變更'))
    expect(patchBroadcast).toHaveBeenCalledTimes(2)
    expect(pageText()).toContain('✓ 廣播已更新')
    expect(pageText()).not.toContain('無法連線到伺服器')
  })

  // spectra-scenario: broadcast-api / 儲存途中廣播已被結束
  it('儲存還沒回來時，重新讀取的清單已經沒有這則：表單保留、請求不取消，等後端回報已下線才說明', async () => {
    const app = await editing()
    const saving = deferred<UpdateOutcome>()
    patchBroadcast.mockReturnValueOnce(saving.promise)
    await click(buttonNamed('儲存變更'))
    // 別人剛結束這則廣播：下一次定時讀取的管理清單裡沒有它
    fetchManage.mockResolvedValue([])
    await advance(TICK_MS)
    expect(path(app)).toBe('/broadcasts/7/edit')
    expect(field('廣播文字 *').value).toBe('尾牙報名延長')
    expect(patchBroadcast.mock.calls[0][3]?.aborted).toBe(false)

    saving.resolve({ ok: false, reason: 'not_editable' })
    await settle()
    expect(pageText()).toContain('這則廣播已經下線')
    expect(pageText()).toContain('這次的變更沒有儲存')
    await click(buttonNamed('確定'))
    expect(path(app)).toBe('/broadcasts')
  })

  // spectra-scenario: broadcast-api / 排程在編輯途中開始播放
  it('排程中的廣播改了文字與開始時間，還沒儲存就開始播放：開始時間鎖定，儲存只送出改過的文字', async () => {
    const scheduled = { message: '尾牙報名開始', status: 'scheduled' as const, startIn: 1, endIn: 600 }
    fetchManage.mockResolvedValue([item('7', scheduled)])
    await mountBroadcasts(MANAGER, '/broadcasts/7/edit')
    await settle()
    await typeInto(field('廣播文字 *'), '尾牙報名延長')
    const startInput = document.body.querySelector<HTMLInputElement>('input[aria-label="排程開始時間"]')!
    const originalStart = startInput.value
    await typeInto(startInput, toLocalInputValue(new Date(NOW.getTime() + 30 * 60_000)))

    // 到了開始時間：後端回報播放中
    fetchManage.mockResolvedValue([item('7', { ...scheduled, status: 'live' })])
    await advance(TICK_MS * 2)
    expect(pageText()).toContain('播放中：開始時間不可改')
    expect(document.body.querySelector('input[aria-label="排程開始時間"]')).toBeNull()

    patchBroadcast.mockResolvedValueOnce({ ok: true })
    await click(buttonNamed('儲存變更'))
    const [, sent, base] = patchBroadcast.mock.calls[0]
    expect(sent.message).toBe('尾牙報名延長')
    expect(sent.start_mode).toBe(base.start_mode)
    expect(sent.start_at).toBe(base.start_at)
    expect(sent.start_at).toBe(originalStart)
    expect(pageText()).toContain('✓ 廣播已更新')
    // 文字存了，開始時間沒有套用：成功視窗要說明
    expect(pageText()).toContain(START_NOT_APPLIED_NOTICE)
  })

  // spectra-scenario: broadcast-api / 只改了開始時間而廣播已經開始播放
  it('排程中的廣播只改了開始時間，還沒儲存就開始播放：按儲存不送出請求、不顯示成功，表單說明沒有儲存任何變更', async () => {
    const scheduled = { message: '尾牙報名開始', status: 'scheduled' as const, startIn: 1, endIn: 600 }
    fetchManage.mockResolvedValue([item('7', scheduled)])
    await mountBroadcasts(MANAGER, '/broadcasts/7/edit')
    await settle()
    await typeInto(
      document.body.querySelector<HTMLInputElement>('input[aria-label="排程開始時間"]')!,
      toLocalInputValue(new Date(NOW.getTime() + 30 * 60_000)),
    )

    fetchManage.mockResolvedValue([item('7', { ...scheduled, status: 'live' })])
    await advance(TICK_MS * 2)
    expect(pageText()).toContain('播放中：開始時間不可改')

    await click(buttonNamed('儲存變更'))
    expect(patchBroadcast).not.toHaveBeenCalled()
    expect(pageText()).not.toContain('✓ 廣播已更新')
    expect(pageText()).toContain(NOTHING_SAVED_NOTICE)
  })

  // spectra-scenario: broadcast-api / 電腦時間比後端快時只改文字
  it('這台電腦的時間比後端快：播放中的廣播只改文字可以儲存；後端回報已下線時照樣說明沒有儲存', async () => {
    // 後端時間 10:00、結束時間 10:01；這台電腦是 10:02
    fetchManage.mockResolvedValue([item('7', { message: '尾牙報名開始', status: 'live', endIn: 1 })])
    vi.setSystemTime(new Date(NOW.getTime() + 2 * 60_000))
    await mountBroadcasts(MANAGER, '/broadcasts/7/edit')
    await settle()
    expect(pageText()).toContain('播放中：開始時間不可改')
    await typeInto(field('廣播文字 *'), '尾牙報名延長')

    patchBroadcast.mockResolvedValueOnce({ ok: false, reason: 'not_editable' })
    await click(buttonNamed('儲存變更'))
    expect(pageText()).not.toContain('結束時間需晚於現在')
    expect(patchBroadcast).toHaveBeenCalledTimes(1)
    expect(patchBroadcast.mock.calls[0][1].message).toBe('尾牙報名延長')
    expect(pageText()).toContain('這則廣播已經下線')
    expect(pageText()).toContain('這次的變更沒有儲存')
  })

  // spectra-scenario: broadcast-api / 排程在編輯途中開始播放
  it('畫面還是排程中、後端回報已經開始播放：表單說明開始時間不能再改，清單更新後再按一次就不送開始時間', async () => {
    const scheduled = { message: '尾牙報名開始', status: 'scheduled' as const, startIn: 1, endIn: 600 }
    fetchManage.mockResolvedValue([item('7', scheduled)])
    await mountBroadcasts(MANAGER, '/broadcasts/7/edit')
    await settle()
    await typeInto(field('廣播文字 *'), '尾牙報名延長')
    await typeInto(
      document.body.querySelector<HTMLInputElement>('input[aria-label="排程開始時間"]')!,
      toLocalInputValue(new Date(NOW.getTime() + 30 * 60_000)),
    )

    // 儲存後的重新讀取，後端回報播放中
    fetchManage.mockResolvedValue([item('7', { ...scheduled, status: 'live' })])
    patchBroadcast.mockResolvedValueOnce({
      ok: false,
      reason: 'invalid',
      errors: { start_at: '廣播已開始播放，開始時間不能再修改' },
      startLocked: true,
    })
    await click(buttonNamed('儲存變更'))
    expect(pageText()).toContain(START_LOCKED_NOTICE)
    expect(pageText()).toContain('播放中：開始時間不可改')
    expect(field('廣播文字 *').value).toBe('尾牙報名延長')

    patchBroadcast.mockResolvedValueOnce({ ok: true })
    await click(buttonNamed('儲存變更'))
    const [, sent, base] = patchBroadcast.mock.calls[1]
    expect(sent.start_at).toBe(base.start_at)
    expect(sent.message).toBe('尾牙報名延長')
    expect(pageText()).toContain('✓ 廣播已更新')
  })

  // spectra-scenario: broadcast-api / 管理清單已經沒有這則廣播
  it('管理清單讀到後已經沒有這則、播放清單這次讀取失敗還留著它：編輯頁照樣關閉，頁籤移除', async () => {
    vi.mocked(api.fetchLive).mockResolvedValue([item('7')])
    fetchManage.mockResolvedValue([item('7')])
    const app = await mountBroadcasts(MANAGER, '/broadcasts/7/edit')
    await settle()
    expect(path(app)).toBe('/broadcasts/7/edit')

    fetchManage.mockResolvedValue([])
    vi.mocked(api.fetchLive).mockRejectedValue(OFFLINE)
    await advance(TICK_MS)
    expect(path(app)).toBe('/broadcasts')
    expect(app.tabs()?.map((tab) => tab.id)).toEqual(['main'])
  })

  // spectra-scenario: broadcast-api / 後端回報的欄位與狀態錯誤 / 回應與提示
  it('後端回報欄位錯誤：顯示在對應欄位；回報已下線：說明這則廣播已經下線', async () => {
    await editing()
    patchBroadcast.mockResolvedValueOnce({ ok: false, reason: 'invalid', errors: { end_at: '結束時間需晚於現在' } })
    await click(buttonNamed('儲存變更'))
    expect(pageText()).toContain('結束時間需晚於現在')
    expect(field('廣播文字 *').value).toBe('尾牙報名延長')

    patchBroadcast.mockResolvedValueOnce({ ok: false, reason: 'not_editable' })
    await click(buttonNamed('儲存變更'))
    expect(pageText()).toContain('這則廣播已經下線')
  })
})

describe('建立廣播', () => {
  async function filled() {
    const app = await mountBroadcasts(MANAGER, '/broadcasts/new')
    await settle()
    await typeInto(field('廣播文字 *'), '年終聚餐報名')
    await typeInto(field('結束時間 *'), TOMORROW)
    return app
  }

  // spectra-scenario: broadcast-api / 連不上後端
  it('連不上後端：表單顯示提示，欄位內容保留，再按一次發布會重新送出', async () => {
    await filled()
    createBroadcast.mockResolvedValueOnce(UNREACHABLE)
    await click(buttonNamed('發布廣播'))
    expect(pageText()).toContain('無法連線到伺服器')
    expect(pageText()).not.toContain('廣播已上線')
    expect(field('廣播文字 *').value).toBe('年終聚餐報名')
    expect(field('結束時間 *').value).toBe(TOMORROW)

    createBroadcast.mockResolvedValueOnce({ ok: true, created: item('9', { message: '年終聚餐報名' }) })
    await click(buttonNamed('發布廣播'))
    expect(createBroadcast).toHaveBeenCalledTimes(2)
    expect(pageText()).toContain('✓ 廣播已上線')
    expect(pageText()).not.toContain('無法連線到伺服器')
  })

  // spectra-scenario: broadcast-bar / 電腦時間比後端慢
  it('立即上線、但這台電腦的時間比後端慢：成功視窗是「已上線」，不是「已排程」', async () => {
    await filled()
    // 後端用它的時間當開始時間，比這台電腦的現在晚 2 分鐘；後端回報的狀態是播放中
    createBroadcast.mockResolvedValueOnce({ ok: true, created: item('9', { message: '年終聚餐報名', startIn: 2, status: 'live' }) })
    await click(buttonNamed('發布廣播'))
    expect(pageText()).toContain('✓ 廣播已上線')
    expect(pageText()).not.toContain('廣播已排程')
  })

  // spectra-scenario: broadcast-api / 不用這台電腦的時間判斷是否早於現在
  describe('這台電腦的時間比後端快 10 分鐘', () => {
    const SKEW = 10 * 60_000
    const serverTime = (minutes: number) => toLocalInputValue(new Date(NOW.getTime() + minutes * 60_000))
    beforeEach(() => vi.setSystemTime(new Date(NOW.getTime() + SKEW)))
    const chooseScheduled = async (value: string) => {
      await click(document.body.querySelector<HTMLInputElement>('input[type="radio"]:not(:checked)')!)
      await typeInto(document.body.querySelector<HTMLInputElement>('input[aria-label="排程開始時間"]')!, value)
    }

    it('時間選擇器不用這台電腦的時間限制最早可選的時間', async () => {
      await filled()
      await chooseScheduled(serverTime(5))
      expect(document.body.querySelector('input[aria-label="排程開始時間"]')?.hasAttribute('min')).toBe(false)
      expect(field('結束時間 *').hasAttribute('min')).toBe(false)
    })

    it('排程的開始時間在後端還沒到、在這台電腦已經過了：照樣送出，不顯示「開始時間不可早於現在」', async () => {
      await filled()
      await chooseScheduled(serverTime(5))
      createBroadcast.mockResolvedValueOnce({ ok: true, created: item('9', { status: 'scheduled', startIn: 5 }) })
      await click(buttonNamed('發布廣播'))
      expect(createBroadcast).toHaveBeenCalledTimes(1)
      expect(createBroadcast.mock.calls[0][0].start_at).toBe(serverTime(5))
      expect(pageText()).not.toContain('開始時間不可早於現在')
      expect(pageText()).toContain('廣播已排程')
    })

    it('立即上線、結束時間在後端還沒到、在這台電腦已經過了：照樣送出', async () => {
      await filled()
      await typeInto(field('結束時間 *'), serverTime(5))
      createBroadcast.mockResolvedValueOnce({ ok: true, created: item('9', { endIn: 5 }) })
      await click(buttonNamed('發布廣播'))
      expect(createBroadcast).toHaveBeenCalledTimes(1)
      expect(pageText()).not.toContain('結束時間需晚於')
      expect(pageText()).toContain('✓ 廣播已上線')
    })

    it('時間真的已經過了：由後端回報，錯誤顯示在對應欄位，表單內容保留', async () => {
      await filled()
      await chooseScheduled(serverTime(-30))
      createBroadcast.mockResolvedValueOnce({ ok: false, reason: 'invalid', errors: { start_at: '開始時間不可早於現在' } })
      await click(buttonNamed('發布廣播'))
      expect(createBroadcast).toHaveBeenCalledTimes(1)
      expect(pageText()).toContain('開始時間不可早於現在')
      expect(field('廣播文字 *').value).toBe('年終聚餐報名')
    })

    it('取代視窗確認時也不用這台電腦的時間重新擋下', async () => {
      fetchManage.mockResolvedValue([item('1'), item('2'), item('3')])
      await filled()
      await typeInto(field('結束時間 *'), serverTime(5))
      createBroadcast.mockResolvedValueOnce({ ok: false, reason: 'limit_reached' })
      await click(buttonNamed('發布廣播'))
      await click(document.body.querySelectorAll<HTMLInputElement>('input[name="replace"]')[0])
      createBroadcast.mockResolvedValueOnce({ ok: true, created: item('9', { endIn: 5 }) })
      await click(buttonNamed('確認取代'))
      expect(createBroadcast).toHaveBeenCalledTimes(2)
      expect(pageText()).toContain('✓ 廣播已上線')
    })

    it('不必知道現在時間的檢查照樣在前端做：排程的結束時間不晚於開始時間時不送出', async () => {
      await filled()
      await chooseScheduled(serverTime(60))
      await typeInto(field('結束時間 *'), serverTime(30))
      await click(buttonNamed('發布廣播'))
      expect(createBroadcast).not.toHaveBeenCalled()
      expect(pageText()).toContain('結束時間需晚於開始時間')
    })
  })

  async function replacing() {
    fetchManage.mockResolvedValue([item('1'), item('2'), item('3')])
    const app = await filled()
    createBroadcast.mockResolvedValueOnce({ ok: false, reason: 'limit_reached' })
    await click(buttonNamed('發布廣播'))
    return app
  }
  const pick = async (index: number) => click(document.body.querySelectorAll<HTMLInputElement>('input[name="replace"]')[index])

  // spectra-scenario: broadcast-api / 名額已滿
  it('後端回報名額已滿：開啟取代視窗，列出有效廣播與建立者，表單內容保留', async () => {
    await replacing()
    expect(pageText()).toContain('已達 3 則上限，要取代哪一則？')
    expect(document.body.querySelectorAll('input[name="replace"]')).toHaveLength(3)
    expect(pageText()).toContain('建立者 林雅婷')
    expect(field('廣播文字 *').value).toBe('年終聚餐報名')

    createBroadcast.mockResolvedValueOnce({ ok: true, created: item('9') })
    await pick(1)
    await click(buttonNamed('確認取代'))
    expect(createBroadcast.mock.calls[1][1]).toBe('2')
    expect(pageText()).toContain('✓ 廣播已上線')
  })

  // spectra-scenario: broadcast-api / 取代對象已下線 / 依 has_free_slot 顯示的提示
  it('取代對象已下線而且沒有空位：取代視窗保持開啟，提示重新選擇', async () => {
    await replacing()
    createBroadcast.mockResolvedValueOnce({ ok: false, reason: 'replacement_unavailable', slotAvailable: false })
    await pick(0)
    await click(buttonNamed('確認取代'))
    expect(pageText()).toContain('已達 3 則上限，要取代哪一則？')
    expect(pageText()).toContain(REPLACEMENT_UNAVAILABLE_NOTICE)
  })

  // spectra-scenario: broadcast-api / 取代對象已下線 / 依 has_free_slot 顯示的提示
  it('取代對象已下線但已有空位：取代視窗關閉，表單提示直接再按一次發布', async () => {
    await replacing()
    createBroadcast.mockResolvedValueOnce({ ok: false, reason: 'replacement_unavailable', slotAvailable: true })
    await pick(0)
    await click(buttonNamed('確認取代'))
    expect(pageText()).not.toContain('已達 3 則上限，要取代哪一則？')
    expect(pageText()).toContain(SLOT_AVAILABLE_NOTICE)
  })

  it('確認取代時連不上後端：提示顯示在取代視窗，可以直接再按一次', async () => {
    await replacing()
    createBroadcast.mockResolvedValueOnce(UNREACHABLE)
    await pick(0)
    await click(buttonNamed('確認取代'))
    expect(pageText()).toContain('已達 3 則上限，要取代哪一則？')
    expect(pageText()).toContain('無法連線到伺服器')

    createBroadcast.mockResolvedValueOnce({ ok: true, created: item('9') })
    await click(buttonNamed('確認取代'))
    expect(pageText()).toContain('✓ 廣播已上線')
  })

  // spectra-scenario: broadcast-api / 取代視窗讀不到目前的廣播
  it('名額已滿、但管理清單讀取失敗：取代視窗顯示錯誤與「重試」，重試後列出廣播，表單內容保留', async () => {
    fetchManage.mockRejectedValue(OFFLINE)
    await filled()
    createBroadcast.mockResolvedValueOnce({ ok: false, reason: 'limit_reached' })
    await click(buttonNamed('發布廣播'))
    expect(pageText()).toContain('已達 3 則上限，要取代哪一則？')
    expect(document.body.querySelectorAll('input[name="replace"]')).toHaveLength(0)
    expect(pageText()).toContain('無法載入目前的廣播，請稍後再試')
    expect(buttonNamed('確認取代').disabled).toBe(true)

    const retry = deferred<Broadcast[]>()
    fetchManage.mockReturnValue(retry.promise)
    await click(buttonNamed('重試'))
    expect(pageText()).toContain('載入中…')
    retry.resolve([item('1'), item('2'), item('3')])
    await settle()
    expect(document.body.querySelectorAll('input[name="replace"]')).toHaveLength(3)
    expect(pageText()).not.toContain('無法載入目前的廣播')
    expect(field('廣播文字 *').value).toBe('年終聚餐報名')
  })

  // spectra-scenario: broadcast-api / 請求送出後才取消
  it('確認取代的請求送出後按「取消」關掉取代視窗：表單提醒先查看目前的廣播', async () => {
    await replacing()
    const pending = deferred<Awaited<ReturnType<typeof api.createBroadcast>>>()
    createBroadcast.mockReturnValueOnce(pending.promise)
    await pick(0)
    await click(buttonNamed('確認取代'))
    const signal = createBroadcast.mock.calls[1][2]
    // 表單和取代視窗各有一個「取消」：按視窗裡的那個
    const dialogCancel = [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
      (button) => button.textContent?.trim() === '取消',
    )
    await click(dialogCancel!)
    expect(signal?.aborted).toBe(true)
    expect(pageText()).not.toContain('已達 3 則上限，要取代哪一則？')

    pending.resolve({ ok: false, reason: 'cancelled', sent: true })
    await settle()
    expect(pageText()).toContain(SENT_BEFORE_CANCEL_NOTICE)
    expect(field('廣播文字 *').value).toBe('年終聚餐報名')
  })

  // spectra-scenario: broadcast-management / 換人登入看不到前一位的草稿
  it('同一個分頁換人登入：看不到前一位還沒發布的草稿；換回來時自己的草稿還在', async () => {
    const app = await filled()
    expect(field('廣播文字 *').value).toBe('年終聚餐報名')

    await app.setUser(ADMIN)
    await settle()
    expect(field('廣播文字 *').value).toBe('')
    expect(sessionStorage.getItem(`eip.broadcastTabs.${ADMIN.id}`)).not.toContain('年終聚餐報名')

    await app.setUser(MANAGER)
    await settle()
    expect(field('廣播文字 *').value).toBe('年終聚餐報名')
  })

  it('舊版不分登入者的草稿不再讀取，進入模組時清掉', async () => {
    sessionStorage.setItem(
      'eip.broadcastTabs',
      JSON.stringify({
        tabs: [
          {
            id: 'new',
            dirty: true,
            draft: { message: '別人的草稿', button_text: '', link_url: '', start_mode: 'now', start_at: '', end_at: '' },
          },
        ],
      }),
    )
    await mountBroadcasts(MANAGER, '/broadcasts/new')
    await settle()
    expect(field('廣播文字 *').value).toBe('')
    expect(sessionStorage.getItem('eip.broadcastTabs')).toBeNull()
  })

  // spectra-scenario: broadcast-api / 發布途中關閉頁籤
  it('發布途中關閉頁籤並放棄變更：請求被取消，沒有成功視窗也沒有錯誤提示', async () => {
    const app = await filled()
    const pending = deferred<Awaited<ReturnType<typeof api.createBroadcast>>>()
    createBroadcast.mockReturnValueOnce(pending.promise)
    await click(buttonNamed('發布廣播'))
    const signal = createBroadcast.mock.calls[0][2]
    expect(signal?.aborted).toBe(false)

    await act(async () =>
      app
        .tabs()
        ?.find((tab) => tab.id === 'new')
        ?.onClose?.(),
    )
    await click(buttonNamed('放棄變更'))
    expect(signal?.aborted).toBe(true)
    expect(path(app)).toBe('/broadcasts')

    pending.resolve({ ok: false, reason: 'cancelled' })
    await settle()
    expect(pageText()).not.toContain('廣播已上線')
    expect(pageText()).not.toContain('無法連線到伺服器')
  })
})

describe('提前結束', () => {
  async function ending() {
    fetchManage.mockResolvedValue([item('7', { message: '尾牙報名開始' })])
    await mountBroadcasts(MANAGER, '/broadcasts')
    await settle()
    await click(buttonNamed('結束廣播'))
  }

  // spectra-scenario: broadcast-api / 無法確認是否完成
  it('連不上後端：結果視窗說明無法確認、請先查看目前的廣播，不說「沒有變動」', async () => {
    await ending()
    endBroadcastById.mockResolvedValueOnce(UNREACHABLE)
    await click(buttonNamed('確認結束'))
    expect(endBroadcastById).toHaveBeenCalledWith('7')
    expect(pageText()).toContain('無法結束廣播')
    expect(pageText()).toContain('無法連線到伺服器，無法確認是否已經完成，請先查看目前的廣播')
    expect(pageText()).not.toContain('沒有變動')
    expect(pageText()).not.toContain('✓ 廣播已結束')
  })

  // spectra-scenario: broadcast-api / 無法確認是否完成
  it('後端回 5xx（api.ts 標成無法確認）：結果視窗不說「沒有變動」', async () => {
    await ending()
    endBroadcastById.mockResolvedValueOnce({
      ok: false,
      reason: 'failed',
      uncertain: true,
      message: '伺服器發生錯誤，無法確認是否已經完成，請先查看目前的廣播，再決定要不要重試',
    })
    await click(buttonNamed('確認結束'))
    expect(pageText()).toContain('伺服器發生錯誤，無法確認是否已經完成')
    expect(pageText()).not.toContain('沒有變動')
  })

  it('後端明確拒絕（沒有權限）：結果視窗說明這則廣播沒有變動', async () => {
    await ending()
    endBroadcastById.mockResolvedValueOnce(FORBIDDEN)
    await click(buttonNamed('確認結束'))
    expect(pageText()).toContain('無法結束廣播')
    expect(pageText()).toContain('沒有權限執行這個操作。這則廣播沒有變動，可以再試一次。')
  })

  // spectra-scenario: broadcast-api / 後端回報的欄位與狀態錯誤 / 回應與提示
  it('後端回報已下線：結果視窗說明這則廣播已經下線', async () => {
    await ending()
    endBroadcastById.mockResolvedValueOnce({ ok: false, reason: 'already_ended' })
    await click(buttonNamed('確認結束'))
    expect(pageText()).toContain('這則廣播已經下線')
  })

  it('成功：顯示已結束，清單重新讀取後不再列出', async () => {
    await ending()
    endBroadcastById.mockResolvedValueOnce({ ok: true })
    fetchManage.mockResolvedValue([])
    await click(buttonNamed('確認結束'))
    expect(pageText()).toContain('✓ 廣播已結束')
    expect(pageText()).toContain('目前沒有廣播')
  })
})

describe('歷史廣播', () => {
  const rows = () => document.body.querySelectorAll('button[role="row"]')
  const searchBox = () => document.body.querySelector<HTMLInputElement>('input[type="search"]')

  it('讀到之前顯示「載入中…」；讀取失敗顯示錯誤與「重試」', async () => {
    const pending = deferred<Broadcast[]>()
    fetchHistory.mockReturnValueOnce(pending.promise)
    await mountBroadcasts(ADMIN, '/broadcasts/history')
    expect(pageText()).toContain('載入中…')
    expect(pageText()).not.toContain('還沒有歷史廣播')
    pending.reject(OFFLINE)
    await settle()
    expect(pageText()).toContain('無法載入廣播，請稍後再試')

    fetchHistory.mockResolvedValue([ended('1', { message: '停電通知' })])
    await click(buttonNamed('重試'))
    expect(pageText()).toContain('停電通知')
  })

  // spectra-scenario: broadcast-api / 後端拒絕讀取時清掉清單 / 較早發出的讀取在拒絕之後才回來
  it('被拒絕（403）之後，較早發出的讀取才成功回來：維持沒有權限，不列出拒絕之前的資料；按「重試」成功後才列出', async () => {
    const pending = deferred<Broadcast[]>()
    fetchHistory.mockReturnValueOnce(pending.promise).mockRejectedValueOnce(new ApiError(403, 'Forbidden'))
    const app = await mountBroadcasts(MANAGER, '/broadcasts/history')
    await advance(TICK_MS)
    expect(app.ctx().loadState.history).toBe('forbidden')
    expect(pageText()).toContain('你沒有權限查看這些廣播')

    pending.resolve([ended('7')])
    await settle()
    expect(app.ctx().loadState.history).toBe('forbidden')
    expect(app.ctx().historyBroadcasts).toEqual([])
    expect(pageText()).not.toContain('廣播 7')
    expect(pageText()).toContain('你沒有權限查看這些廣播')

    fetchHistory.mockResolvedValue([ended('8')])
    await click(buttonNamed('重試'))
    expect(app.ctx().loadState.history).toBe('ready')
    expect(pageText()).toContain('廣播 8')
    expect(pageText()).not.toContain('廣播 7')
  })

  it('後端沒有任何歷史廣播：顯示「還沒有歷史廣播」', async () => {
    await mountBroadcasts(ADMIN, '/broadcasts/history')
    await settle()
    expect(pageText()).toContain('還沒有歷史廣播')
    expect(searchBox()).toBeNull()
  })

  it('每頁 15 筆，顯示後端回傳的建立者姓名；點一列開啟重新發布，視窗裡也是後端的姓名', async () => {
    fetchHistory.mockResolvedValue(Array.from({ length: 20 }, (_, index) => ended(String(index + 1), { created_by_name: '林雅婷' })))
    await mountBroadcasts(ADMIN, '/broadcasts/history')
    await settle()
    expect(pageText()).toContain('共 20 筆')
    expect(rows()).toHaveLength(15)
    expect(rows()[0].textContent).toContain('林雅婷')

    await click(rows()[0] as HTMLElement)
    expect(pageText()).toContain('重新發布廣播')
    expect(pageText()).toContain('建立者 林雅婷')
  })

  // spectra-scenario: broadcast-api / 搜尋沒有結果
  it('搜尋沒有結果：顯示查無結果的提示，搜尋框仍在，不顯示「還沒有歷史廣播」', async () => {
    fetchHistory.mockResolvedValue(Array.from({ length: 20 }, (_, index) => ended(String(index + 1))))
    await mountBroadcasts(ADMIN, '/broadcasts/history')
    await settle()

    fetchHistory.mockResolvedValue([])
    await typeInto(searchBox()!, '不存在的字')
    expect(searchBox()?.value).toBe('不存在的字')
    await advance(SEARCH_DELAY_MS)
    expect(fetchHistory).toHaveBeenLastCalledWith('不存在的字')
    expect(pageText()).toContain('找不到符合的廣播')
    expect(pageText()).toContain('共 0 筆')
    expect(pageText()).not.toContain('還沒有歷史廣播')
    expect(searchBox()).not.toBeNull()
  })

  // spectra-scenario: broadcast-api / 搜尋結果回來之前不顯示上一個搜尋字的結果
  // spectra-scenario: broadcast-api / 搜尋失敗後重試
  it('換了搜尋字：結果回來前顯示「搜尋中…」而不是上一個字的列表；失敗時顯示錯誤，按「重試」後列出結果', async () => {
    fetchHistory.mockResolvedValue(Array.from({ length: 20 }, (_, index) => ended(String(index + 1))))
    await mountBroadcasts(ADMIN, '/broadcasts/history')
    await settle()
    expect(pageText()).toContain('共 20 筆')

    const slow = deferred<Broadcast[]>()
    fetchHistory.mockReturnValueOnce(slow.promise)
    await typeInto(searchBox()!, '尾牙')
    await advance(SEARCH_DELAY_MS)
    expect(pageText()).toContain('搜尋中…')
    expect(pageText()).not.toContain('共 20 筆')
    expect(rows()).toHaveLength(0)
    expect(searchBox()?.value).toBe('尾牙')

    slow.reject(OFFLINE)
    await settle()
    expect(pageText()).toContain('搜尋失敗，請稍後再試')
    expect(pageText()).not.toContain('搜尋中…')
    expect(rows()).toHaveLength(0)
    expect(searchBox()?.value).toBe('尾牙')

    fetchHistory.mockResolvedValue([ended('30', { message: '尾牙抽獎名單' })])
    await click(buttonNamed('重試'))
    expect(fetchHistory).toHaveBeenLastCalledWith('尾牙')
    expect(pageText()).toContain('共 1 筆')
    expect(pageText()).toContain('尾牙抽獎名單')
    expect(pageText()).not.toContain('搜尋失敗')
  })

  it('離開歷史廣播再回來：搜尋字清空，從全部開始', async () => {
    fetchHistory.mockResolvedValue([ended('1')])
    const app = await mountBroadcasts(ADMIN, '/broadcasts/history')
    await settle()
    await typeInto(searchBox()!, '年終')
    await advance(SEARCH_DELAY_MS)
    await act(async () => {
      await app.router?.navigate('/broadcasts')
    })
    await settle()
    await act(async () => {
      await app.router?.navigate('/broadcasts/history')
    })
    await settle()
    expect(searchBox()?.value).toBe('')
    expect(fetchHistory).toHaveBeenLastCalledWith('')
  })
})

describe('第五輪審查後補上的行為', () => {
  const rows = () => document.body.querySelectorAll('button[role="row"]')
  const searchBox = () => document.body.querySelector<HTMLInputElement>('input[type="search"]')
  const DENIED = () => new ApiError(403, 'Forbidden')
  const endButtons = () => [...document.body.querySelectorAll('button')].filter((button) => button.textContent?.trim() === '結束廣播')

  // spectra-scenario: broadcast-api / 後端拒絕讀取時清掉清單 / 較早發出的讀取在拒絕之後才回來
  it('換了搜尋字之後，舊搜尋字的讀取才被拒絕（403）：一樣清掉清單，不再列出拒絕之前的資料', async () => {
    const old = deferred<Broadcast[]>()
    fetchHistory
      .mockResolvedValueOnce([ended('7')])
      .mockReturnValueOnce(old.promise)
      .mockRejectedValue(OFFLINE)
    const app = await mountBroadcasts(MANAGER, '/broadcasts/history')
    await settle()
    expect(pageText()).toContain('廣播 7')
    // 定時重新讀取（沒有搜尋字）還沒回來，使用者改了搜尋字，新的搜尋連不上
    await advance(TICK_MS)
    await typeInto(searchBox()!, 'new')
    await advance(SEARCH_DELAY_MS)
    expect(fetchHistory).toHaveBeenLastCalledWith('new')

    old.reject(DENIED())
    await settle()
    expect(app.ctx().loadState.history).toBe('forbidden')
    expect(app.ctx().historyBroadcasts).toEqual([])
    expect(pageText()).toContain('你沒有權限查看這些廣播')
    expect(pageText()).not.toContain('廣播 7')
  })

  it('較新的讀取已經成功之後，較早發出的讀取才被拒絕（403）：忽略，清單照常顯示', async () => {
    const old = deferred<Broadcast[]>()
    fetchHistory
      .mockResolvedValueOnce([ended('7')])
      .mockReturnValueOnce(old.promise)
      .mockResolvedValue([ended('8')])
    const app = await mountBroadcasts(MANAGER, '/broadcasts/history')
    await settle()
    await advance(TICK_MS)
    await advance(TICK_MS)
    expect(pageText()).toContain('廣播 8')
    old.reject(DENIED())
    await settle()
    expect(app.ctx().loadState.history).toBe('ready')
    expect(pageText()).toContain('廣播 8')
  })

  // spectra-scenario: broadcast-api / 後端拒絕讀取時清掉清單 / 拒絕時開著的重新發布視窗
  it('開著重新發布視窗時被拒絕（403），之後權限恢復：視窗不會帶著拒絕之前的廣播自己重開', async () => {
    fetchHistory.mockResolvedValueOnce([ended('7')]).mockRejectedValueOnce(DENIED())
    await mountBroadcasts(MANAGER, '/broadcasts/history')
    await settle()
    await click(rows()[0] as HTMLElement)
    expect(pageText()).toContain('重新發布廣播')

    await advance(TICK_MS)
    expect(pageText()).toContain('你沒有權限查看這些廣播')
    expect(pageText()).not.toContain('重新發布廣播')

    fetchHistory.mockResolvedValue([ended('8')])
    await click(buttonNamed('重試'))
    expect(pageText()).toContain('廣播 8')
    expect(pageText()).not.toContain('重新發布廣播')
    expect(document.body.innerHTML).not.toContain('廣播 7')

    await click(rows()[0] as HTMLElement)
    expect(pageText()).toContain('重新發布廣播')
  })

  // spectra-scenario: broadcast-api / 搜尋沒有結果
  it('有搜尋字時被拒絕（403），重試後這個字沒有結果：搜尋框還在、顯示查無結果，不說「還沒有歷史廣播」；清空後列出全部', async () => {
    fetchHistory.mockResolvedValue(Array.from({ length: 3 }, (_, index) => ended(String(index + 1))))
    await mountBroadcasts(MANAGER, '/broadcasts/history')
    await settle()
    fetchHistory.mockRejectedValueOnce(DENIED())
    await typeInto(searchBox()!, 'zzz')
    await advance(SEARCH_DELAY_MS)
    expect(pageText()).toContain('你沒有權限查看這些廣播')

    fetchHistory.mockResolvedValue([])
    await click(buttonNamed('重試'))
    expect(fetchHistory).toHaveBeenLastCalledWith('zzz')
    expect(searchBox()?.value).toBe('zzz')
    expect(pageText()).toContain('找不到符合的廣播')
    expect(pageText()).not.toContain('還沒有歷史廣播')

    fetchHistory.mockResolvedValue([ended('1')])
    await typeInto(searchBox()!, '')
    await advance(SEARCH_DELAY_MS)
    expect(fetchHistory).toHaveBeenLastCalledWith('')
    expect(pageText()).toContain('廣播 1')
  })

  it('沒有搜尋字時被拒絕（403），重試後後端沒有任何歷史廣播：顯示「還沒有歷史廣播」', async () => {
    fetchHistory.mockResolvedValueOnce([ended('7')]).mockRejectedValueOnce(DENIED())
    await mountBroadcasts(MANAGER, '/broadcasts/history')
    await settle()
    await advance(TICK_MS)
    fetchHistory.mockResolvedValue([])
    await click(buttonNamed('重試'))
    expect(pageText()).toContain('還沒有歷史廣播')
    expect(searchBox()).toBeNull()
  })

  // spectra-scenario: broadcast-api / 結果回來前不能重複結束
  it('結束廣播的結果回來前：那一則的「結束廣播」停用，不能再送一次；其他廣播不受影響', async () => {
    fetchManage.mockResolvedValue([item('7', { message: '尾牙報名開始' }), item('8', { message: '停電通知' })])
    const pending = deferred<{ ok: true }>()
    endBroadcastById.mockReturnValueOnce(pending.promise)
    await mountBroadcasts(MANAGER, '/broadcasts')
    await settle()
    await click(endButtons()[0])
    await click(buttonNamed('確認結束'))
    expect(endButtons()[0].disabled).toBe(true)
    expect(endButtons()[1].disabled).toBe(false)
    await click(endButtons()[0])
    expect(pageText()).not.toContain('結束這則廣播？')

    fetchManage.mockResolvedValue([item('8', { message: '停電通知' })])
    pending.resolve({ ok: true })
    await settle()
    expect(endBroadcastById).toHaveBeenCalledTimes(1)
    expect(pageText()).toContain('✓ 廣播已結束')
  })

  it('結束廣播沒有完成：結果回來後「結束廣播」恢復，可以再試一次', async () => {
    fetchManage.mockResolvedValue([item('7', { message: '尾牙報名開始' })])
    const pending = deferred<typeof FORBIDDEN>()
    endBroadcastById.mockReturnValueOnce(pending.promise)
    await mountBroadcasts(MANAGER, '/broadcasts')
    await settle()
    await click(endButtons()[0])
    await click(buttonNamed('確認結束'))
    expect(endButtons()[0].disabled).toBe(true)
    pending.resolve(FORBIDDEN)
    await settle()
    expect(pageText()).toContain('無法結束廣播')
    expect(endButtons()[0].disabled).toBe(false)
  })

  // spectra-scenario: broadcast-api / 離開管理頁再回來仍不能重複結束
  it('結束請求還在等：切到歷史頁再回來，那一則仍停用、不會再送一次；其他廣播照常；失敗後可以重試', async () => {
    fetchManage.mockResolvedValue([item('7', { message: '尾牙報名開始' }), item('8', { message: '停電通知' })])
    fetchHistory.mockResolvedValue([])
    const pending = deferred<typeof FORBIDDEN>()
    endBroadcastById.mockReturnValueOnce(pending.promise)
    const app = await mountBroadcasts(MANAGER, '/broadcasts')
    await settle()
    await click(endButtons()[0])
    await click(buttonNamed('確認結束'))
    await click(buttonNamed('歷史廣播 →'))
    await settle()
    await act(async () =>
      app
        .tabs()
        ?.find((tab) => tab.id === 'main')
        ?.onSelect(),
    )
    await settle()
    expect(endButtons()[0].disabled).toBe(true)
    expect(endButtons()[1].disabled).toBe(false)
    await click(endButtons()[0])
    expect(pageText()).not.toContain('結束這則廣播？')
    // 繞過停用的按鈕直接呼叫資料層：共用進行中的那次請求
    void app.ctx().endBroadcast('7')
    expect(endBroadcastById.mock.calls.map(([id]) => id)).toEqual(['7'])

    pending.resolve(FORBIDDEN)
    await settle()
    expect(endButtons()[0].disabled).toBe(false)
    endBroadcastById.mockResolvedValueOnce({ ok: true })
    fetchManage.mockResolvedValue([item('8', { message: '停電通知' })])
    await click(endButtons()[0])
    await click(buttonNamed('確認結束'))
    await settle()
    expect(endBroadcastById.mock.calls.map(([id]) => id)).toEqual(['7', '7'])
    expect(pageText()).toContain('✓ 廣播已結束')
  })

  // spectra-scenario: broadcast-api / 結束成功後清單還沒更新
  it.each([
    ['重讀成功', (refresh: ReturnType<typeof deferred<Broadcast[]>>) => refresh.resolve([])],
    ['重讀斷線', (refresh: ReturnType<typeof deferred<Broadcast[]>>) => refresh.reject(OFFLINE)],
  ])('結束成功、清單還沒重讀完：那一則已經從清單移除，不能再送一次（之後%s）', async (_name, finish) => {
    const refresh = deferred<Broadcast[]>()
    fetchManage.mockResolvedValueOnce([item('7', { message: '尾牙報名開始' })]).mockReturnValue(refresh.promise)
    endBroadcastById.mockResolvedValue({ ok: true })
    await mountBroadcasts(MANAGER, '/broadcasts')
    await settle()
    await click(endButtons()[0])
    await click(buttonNamed('確認結束'))
    await settle()
    expect(pageText()).toContain('✓ 廣播已結束')
    await click(buttonNamed('確定'))
    expect(pageText()).not.toContain('尾牙報名開始')
    expect(endButtons()).toHaveLength(0)
    finish(refresh)
    await settle()
    expect(pageText()).not.toContain('尾牙報名開始')
    expect(endBroadcastById.mock.calls.map(([id]) => id)).toEqual(['7'])
  })

  it('確認時廣播已經下線、清單還沒重讀完：那一則也從清單移除', async () => {
    const refresh = deferred<Broadcast[]>()
    fetchManage.mockResolvedValueOnce([item('7', { message: '尾牙報名開始' })]).mockReturnValue(refresh.promise)
    endBroadcastById.mockResolvedValue({ ok: false, reason: 'already_ended' })
    await mountBroadcasts(MANAGER, '/broadcasts')
    await settle()
    await click(endButtons()[0])
    await click(buttonNamed('確認結束'))
    await settle()
    expect(endButtons()).toHaveLength(0)
  })

  it('結束成功後，播放中的廣播列也立刻不再有那一則', async () => {
    fetchManage.mockResolvedValue([item('7', { message: '尾牙報名開始' })])
    fetchLive.mockResolvedValueOnce([item('7', { message: '尾牙報名開始' })]).mockReturnValue(new Promise(() => {}))
    endBroadcastById.mockResolvedValue({ ok: true })
    const app = await mountBroadcasts(MANAGER, '/broadcasts')
    await settle()
    expect(app.ctx().liveBroadcasts.map((b) => b.id)).toEqual(['7'])
    await act(async () => void (await app.ctx().endBroadcast('7')))
    expect(app.ctx().liveBroadcasts).toEqual([])
  })

  it('登入者換人：前一位還沒回來的結束請求不會讓新登入者的按鈕停用', async () => {
    fetchManage.mockResolvedValue([item('7', { message: '尾牙報名開始' })])
    endBroadcastById.mockReturnValueOnce(new Promise(() => {}))
    const app = await mountBroadcasts(MANAGER, '/broadcasts')
    await settle()
    await click(endButtons()[0])
    await click(buttonNamed('確認結束'))
    expect(endButtons()[0].disabled).toBe(true)
    await app.setUser(ADMIN)
    await settle()
    expect(endButtons()[0].disabled).toBe(false)
  })

  describe('同時結束不同的廣播：每個結果各顯示一次', () => {
    type End = Awaited<ReturnType<typeof api.endBroadcastById>>
    const ALREADY = { ok: false as const, reason: 'already_ended' as const }
    const dialogs = () => [...document.body.querySelectorAll('[role="dialog"]')].map((dialog) => dialog.textContent ?? '')
    const sentIds = () => endBroadcastById.mock.calls.map(([id]) => id)
    let mounted: Mounted

    /** 廣播 7「尾牙報名」與 8「停電通知」的結束請求都已送出、都還沒回來 */
    async function bothEnding() {
      fetchManage.mockResolvedValue([item('7', { message: '尾牙報名' }), item('8', { message: '停電通知' })])
      const first = deferred<End>()
      const second = deferred<End>()
      endBroadcastById.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
      mounted = await mountBroadcasts(MANAGER, '/broadcasts')
      await settle()
      fetchManage.mockResolvedValue([])
      await click(endButtons()[0])
      await click(buttonNamed('確認結束'))
      await click(endButtons()[1])
      await click(buttonNamed('確認結束'))
      expect(sentIds()).toEqual(['7', '8'])
      expect(dialogs()).toEqual([])
      return { first, second }
    }
    /** 目前只有一個結果視窗，內容包含這些文字；按「確定」關掉它 */
    async function expectResult(...texts: string[]) {
      expect(dialogs()).toHaveLength(1)
      for (const text of texts) expect(dialogs()[0]).toContain(text)
      await click(buttonNamed('確定'))
    }

    // spectra-scenario: broadcast-api / 同時結束兩則廣播
    it('兩個結果在同一輪回來：先顯示「尾牙報名」已結束，按確定後才顯示「停電通知」已經下線', async () => {
      const { first, second } = await bothEnding()
      await act(async () => {
        first.resolve({ ok: true })
        second.resolve(ALREADY)
      })
      await settle()
      expect(dialogs()[0]).not.toContain('停電通知')
      await expectResult('尾牙報名', '✓ 廣播已結束')
      await expectResult('停電通知', '這則廣播已經下線')
      expect(dialogs()).toEqual([])
      expect(sentIds()).toEqual(['7', '8'])
    })

    it('回應的順序相反：兩個結果仍各顯示一次，文字和結果配對正確', async () => {
      const { first, second } = await bothEnding()
      await act(async () => {
        second.resolve(ALREADY)
        first.resolve({ ok: true })
      })
      await settle()
      await expectResult('停電通知', '這則廣播已經下線')
      await expectResult('尾牙報名', '✓ 廣播已結束')
      expect(dialogs()).toEqual([])
      expect(sentIds()).toEqual(['7', '8'])
    })

    it('結果視窗開著時收到下一筆：第一筆仍顯示，關閉後才看到第二筆', async () => {
      const { first, second } = await bothEnding()
      first.resolve({ ok: true })
      await settle()
      expect(dialogs()).toHaveLength(1)
      second.resolve(ALREADY)
      await settle()
      expect(dialogs()[0]).not.toContain('這則廣播已經下線')
      await expectResult('尾牙報名', '✓ 廣播已結束')
      await expectResult('停電通知', '這則廣播已經下線')
      expect(dialogs()).toEqual([])
      expect(sentIds()).toEqual(['7', '8'])
    })

    it('一筆逾時、一筆成功：同時只有一個結果視窗，逾時那筆保留無法確認的提示，看得出是哪一則', async () => {
      const { first, second } = await bothEnding()
      await act(async () => {
        first.resolve(UNREACHABLE)
        second.resolve({ ok: true })
      })
      await settle()
      expect(dialogs()[0]).not.toContain('沒有變動')
      await expectResult('尾牙報名', '無法結束廣播', '無法確認是否已經完成')
      await expectResult('停電通知', '✓ 廣播已結束')
      expect(dialogs()).toEqual([])
      expect(sentIds()).toEqual(['7', '8'])
    })

    it('一筆被拒絕、一筆成功：被拒絕那筆說明沒有變動，看得出是哪一則', async () => {
      const { first, second } = await bothEnding()
      await act(async () => {
        second.resolve(FORBIDDEN)
        first.resolve({ ok: true })
      })
      await settle()
      await expectResult('停電通知', '沒有權限執行這個操作。這則廣播沒有變動，可以再試一次。')
      await expectResult('尾牙報名', '✓ 廣播已結束')
      expect(dialogs()).toEqual([])
    })

    // spectra-scenario: broadcast-api / 確認另一則時結果先等著
    it('正在確認另一則廣播時結果回來：確認視窗關掉之後才顯示結果，兩個對話框不重疊', async () => {
      fetchManage.mockResolvedValue([item('7', { message: '尾牙報名' }), item('8', { message: '停電通知' })])
      const first = deferred<End>()
      endBroadcastById.mockReturnValueOnce(first.promise)
      await mountBroadcasts(MANAGER, '/broadcasts')
      await settle()
      await click(endButtons()[0])
      await click(buttonNamed('確認結束'))
      await click(endButtons()[1])
      first.resolve(FORBIDDEN)
      await settle()
      expect(dialogs()).toHaveLength(1)
      expect(dialogs()[0]).toContain('結束這則廣播？')
      await click(buttonNamed('取消'))
      await expectResult('尾牙報名', '無法結束廣播')
      expect(dialogs()).toEqual([])
      expect(sentIds()).toEqual(['7'])
    })

    it('登入者換人：前一位還沒看的結果、之後才回來的結果都不顯示給下一位', async () => {
      const { first, second } = await bothEnding()
      first.resolve({ ok: true })
      await settle()
      expect(dialogs()).toHaveLength(1)
      await mounted.setUser(ADMIN)
      await settle()
      expect(dialogs()).toEqual([])
      second.resolve(ALREADY)
      await settle()
      expect(dialogs()).toEqual([])
    })

    it('只結束一則：結果視窗寫出是哪一則廣播', async () => {
      fetchManage.mockResolvedValue([item('7', { message: '尾牙報名' })])
      endBroadcastById.mockResolvedValueOnce({ ok: true })
      await mountBroadcasts(MANAGER, '/broadcasts')
      await settle()
      await click(endButtons()[0])
      await click(buttonNamed('確認結束'))
      await settle()
      await expectResult('尾牙報名', '✓ 廣播已結束', '已移到歷史廣播（下線原因：提前結束）')
    })
  })

  describe('管理清單被拒絕或廣播已不在清單時，不留著舊的確認與結果視窗', () => {
    const dialogs = () => [...document.body.querySelectorAll('[role="dialog"]')].map((dialog) => dialog.textContent ?? '')
    const DENIED = new ApiError(403, 'Forbidden')
    const NO_ACCESS = '你沒有權限查看這些廣播'
    const old = () => item('7', { message: '舊受限廣播' })
    const current = () => item('8', { message: '目前可見廣播' })

    // spectra-scenario: broadcast-api / 管理清單被拒絕後不留舊的視窗
    it('確認視窗開著時管理清單被拒絕（403）：重試後視窗不會重開，不會對已不在清單的廣播送出結束請求', async () => {
      fetchManage.mockResolvedValueOnce([old()]).mockRejectedValueOnce(DENIED).mockResolvedValue([current()])
      const app = await mountBroadcasts(MANAGER, '/broadcasts')
      await settle()
      await click(endButtons()[0])
      expect(dialogs()[0]).toContain('舊受限廣播')
      await advance(TICK_MS)
      expect(app.ctx().loadState.manage).toBe('forbidden')
      expect(pageText()).toContain(NO_ACCESS)
      await click(buttonNamed('重試'))
      await settle()
      expect(app.ctx().activeBroadcasts.map((b) => b.id)).toEqual(['8'])
      expect(dialogs()).toEqual([])
      expect(pageText()).not.toContain('舊受限廣播')
      expect(endBroadcastById).not.toHaveBeenCalled()
      // 主動選 8 仍能正常操作
      endBroadcastById.mockResolvedValueOnce({ ok: true })
      await click(endButtons()[0])
      await click(buttonNamed('確認結束'))
      await settle()
      expect(endBroadcastById.mock.calls.map(([id]) => id)).toEqual(['8'])
      expect(dialogs()[0]).toContain('✓ 廣播已結束')
      expect(dialogs()[0]).toContain('目前可見廣播')
    })

    it('結果視窗開著時管理清單被拒絕（403）：重試後舊的結果與舊文字不會再出現', async () => {
      fetchManage.mockResolvedValueOnce([old()]).mockResolvedValueOnce([])
      endBroadcastById.mockResolvedValueOnce({ ok: true })
      const app = await mountBroadcasts(MANAGER, '/broadcasts')
      await settle()
      await click(endButtons()[0])
      await click(buttonNamed('確認結束'))
      await settle()
      expect(dialogs()[0]).toContain('舊受限廣播')
      // 寫入後的重讀已經完成，下一次定時讀取才被拒絕
      fetchManage.mockRejectedValueOnce(DENIED).mockResolvedValue([current()])
      await advance(TICK_MS)
      expect(app.ctx().loadState.manage).toBe('forbidden')
      await click(buttonNamed('重試'))
      await settle()
      expect(app.ctx().activeBroadcasts.map((b) => b.id)).toEqual(['8'])
      expect(dialogs()).toEqual([])
      expect(pageText()).not.toContain('舊受限廣播')
    })

    it('結束請求還沒回來時管理清單被拒絕（403）：之後才回來的結果不會重建視窗', async () => {
      fetchManage.mockResolvedValueOnce([old()]).mockRejectedValueOnce(DENIED).mockResolvedValue([current()])
      const pending = deferred<{ ok: true }>()
      endBroadcastById.mockReturnValueOnce(pending.promise)
      const app = await mountBroadcasts(MANAGER, '/broadcasts')
      await settle()
      await click(endButtons()[0])
      await click(buttonNamed('確認結束'))
      await advance(TICK_MS)
      expect(app.ctx().loadState.manage).toBe('forbidden')
      pending.resolve({ ok: true })
      await settle()
      expect(app.ctx().activeBroadcasts.map((b) => b.id)).toEqual(['8'])
      expect(dialogs()).toEqual([])
      expect(pageText()).not.toContain('舊受限廣播')
      expect(endBroadcastById.mock.calls.map(([id]) => id)).toEqual(['7'])
    })

    it('一般斷線（不是 403）：確認視窗與清單都保留，仍可以送出', async () => {
      fetchManage.mockResolvedValueOnce([old()]).mockRejectedValueOnce(OFFLINE).mockResolvedValue([old()])
      endBroadcastById.mockResolvedValueOnce({ ok: true })
      await mountBroadcasts(MANAGER, '/broadcasts')
      await settle()
      await click(endButtons()[0])
      await advance(TICK_MS)
      expect(dialogs()).toHaveLength(1)
      expect(dialogs()[0]).toContain('結束這則廣播？')
      expect(dialogs()[0]).toContain('舊受限廣播')
      await click(buttonNamed('確認結束'))
      await settle()
      expect(endBroadcastById.mock.calls.map(([id]) => id)).toEqual(['7'])
      expect(dialogs()[0]).toContain('✓ 廣播已結束')
    })

    it('一般斷線時結果視窗也保留', async () => {
      fetchManage.mockResolvedValueOnce([old()]).mockResolvedValueOnce([])
      endBroadcastById.mockResolvedValueOnce({ ok: true })
      await mountBroadcasts(MANAGER, '/broadcasts')
      await settle()
      await click(endButtons()[0])
      await click(buttonNamed('確認結束'))
      await settle()
      fetchManage.mockRejectedValue(OFFLINE)
      await advance(TICK_MS)
      expect(dialogs()).toHaveLength(1)
      expect(dialogs()[0]).toContain('舊受限廣播')
    })

    // spectra-scenario: broadcast-api / 確認前廣播已不在清單
    it('確認視窗開著時那則廣播從清單消失（清單仍讀得到）：視窗關閉，不送出結束請求', async () => {
      fetchManage.mockResolvedValueOnce([old(), current()]).mockResolvedValue([current()])
      await mountBroadcasts(MANAGER, '/broadcasts')
      await settle()
      await click(endButtons()[0])
      expect(dialogs()[0]).toContain('舊受限廣播')
      await advance(TICK_MS)
      expect(dialogs()).toEqual([])
      expect(endBroadcastById).not.toHaveBeenCalled()
      expect(endButtons()).toHaveLength(1)
    })
  })

  describe('確認與結果視窗寫出完整的廣播文字與 ID', () => {
    type End = Awaited<ReturnType<typeof api.endBroadcastById>>
    const ALREADY = { ok: false as const, reason: 'already_ended' as const }
    const dialogs = () => [...document.body.querySelectorAll('[role="dialog"]')].map((dialog) => dialog.textContent ?? '')
    const TAIPEI = '本週五晚間系統維護通知：台北'
    const TAICHUNG = '本週五晚間系統維護通知：台中'

    /** 兩則廣播的結束請求都已送出、都還沒回來；送出前的確認視窗各自認得出是哪一則 */
    async function bothEnding(first7: string, second8: string) {
      fetchManage.mockResolvedValue([item('7', { message: first7 }), item('8', { message: second8 })])
      const first = deferred<End>()
      const second = deferred<End>()
      endBroadcastById.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
      await mountBroadcasts(MANAGER, '/broadcasts')
      await settle()
      fetchManage.mockResolvedValue([])
      await click(endButtons()[0])
      expect(dialogs()).toHaveLength(1)
      expect(dialogs()[0]).toContain(first7)
      expect(dialogs()[0]).toContain('ID 7')
      expect(dialogs()[0]).not.toContain('ID 8')
      await click(buttonNamed('確認結束'))
      await click(endButtons()[1])
      expect(dialogs()[0]).toContain(second8)
      expect(dialogs()[0]).toContain('ID 8')
      expect(dialogs()[0]).not.toContain('ID 7')
      await click(buttonNamed('確認結束'))
      return { first, second }
    }
    /** 唯一的結果視窗包含 has 的每段文字、不包含 not 的任何一段；按「確定」關掉 */
    async function expectOnly(has: string[], not: string[]) {
      expect(dialogs()).toHaveLength(1)
      for (const text of has) expect(dialogs()[0]).toContain(text)
      for (const text of not) expect(dialogs()[0]).not.toContain(text)
      await click(buttonNamed('確定'))
    }

    // spectra-scenario: broadcast-api / 文字開頭相同的兩則廣播
    it.each([
      ['7 先回來', true],
      ['8 先回來', false],
    ])('前 12 個字相同的兩則廣播：地點、ID 與結果一一對應，各出現一次（%s）', async (_name, sevenFirst) => {
      const { first, second } = await bothEnding(TAIPEI, TAICHUNG)
      await act(async () => {
        if (sevenFirst) first.resolve({ ok: true })
        second.resolve(ALREADY)
        if (!sevenFirst) first.resolve({ ok: true })
      })
      await settle()
      const seven = () => expectOnly(['台北', 'ID 7', '✓ 廣播已結束'], ['台中', 'ID 8', '已經下線'])
      const eight = () => expectOnly(['台中', 'ID 8', '這則廣播已經下線'], ['台北', 'ID 7', '廣播已結束'])
      if (sevenFirst) {
        await seven()
        await eight()
      } else {
        await eight()
        await seven()
      }
      expect(dialogs()).toEqual([])
      expect(endBroadcastById.mock.calls.map(([id]) => id)).toEqual(['7', '8'])
    })

    it('文字完全相同的兩則廣播：仍可依 ID 分辨', async () => {
      const { first, second } = await bothEnding(TAIPEI, TAIPEI)
      await act(async () => {
        first.resolve({ ok: true })
        second.resolve(ALREADY)
      })
      await settle()
      await expectOnly(['ID 7', '✓ 廣播已結束'], ['ID 8'])
      await expectOnly(['ID 8', '這則廣播已經下線'], ['ID 7'])
      expect(dialogs()).toEqual([])
    })

    it('超過 50 個字的廣播文字：只列出前 50 個字加上省略號，仍有 ID', async () => {
      const long = '維護'.repeat(30)
      fetchManage.mockResolvedValue([item('7', { message: long })])
      await mountBroadcasts(MANAGER, '/broadcasts')
      await settle()
      await click(endButtons()[0])
      expect(dialogs()[0]).toContain(`「${'維護'.repeat(25)}…」`)
      expect(dialogs()[0]).not.toContain('維護'.repeat(26))
      expect(dialogs()[0]).toContain('ID 7')
    })
  })
})
