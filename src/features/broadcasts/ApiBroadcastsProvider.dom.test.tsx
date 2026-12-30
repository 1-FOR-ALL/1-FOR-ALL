// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../lib/api/client'
import * as api from './api'
import { RECHECK_MS, SEARCH_DELAY_MS, TICK_MS } from './ApiBroadcastsProvider'
import { broadcast, deferred, mountBroadcasts, settle, unmountBroadcasts, userOf } from './test/mountBroadcasts'
import type { Broadcast } from './types'
import type { BroadcastFormValues } from './validation'

vi.mock('./api', () => ({
  fetchLive: vi.fn(),
  fetchManage: vi.fn(),
  fetchHistory: vi.fn(),
  createBroadcast: vi.fn(),
  patchBroadcast: vi.fn(),
  endBroadcastById: vi.fn(),
}))
const fetchLive = vi.mocked(api.fetchLive)
const fetchManage = vi.mocked(api.fetchManage)
const fetchHistory = vi.mocked(api.fetchHistory)
const createBroadcast = vi.mocked(api.createBroadcast)

const NOW = new Date('2026-12-26T10:00:00+08:00')
const MANAGER = userOf(8)
const EMPLOYEE = userOf(9)
const ADMIN = userOf(1)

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

const FORM: BroadcastFormValues = {
  message: '年終聚餐',
  button_text: '',
  link_url: '',
  start_mode: 'now',
  start_at: '',
  end_at: '2026-12-27T10:00',
}

/** 時間往前推，並讓這段時間內的計時器與 React 更新跑完 */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

let visibility: DocumentVisibilityState = 'visible'
async function setVisibility(next: DocumentVisibilityState) {
  visibility = next
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await settle()
}

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(NOW)
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  localStorage.clear()
  fetchLive.mockResolvedValue([])
  fetchManage.mockResolvedValue([])
  fetchHistory.mockResolvedValue([])
})

afterEach(() => {
  unmountBroadcasts()
  vi.clearAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  Reflect.deleteProperty(document, 'visibilityState')
})

describe('讀取哪些清單', () => {
  // spectra-scenario: broadcast-api / 一般員工不讀取管理與歷史清單
  it('登入後只讀播放中的清單；沒有頁面使用時不讀管理與歷史', async () => {
    fetchLive.mockResolvedValue([item('1'), item('2')])
    const app = await mountBroadcasts(EMPLOYEE)
    await advance(TICK_MS * 3)
    expect(app.ctx().liveBroadcasts.map((b) => b.id)).toEqual(['1', '2'])
    expect(fetchLive).toHaveBeenCalledTimes(4)
    expect(fetchManage).not.toHaveBeenCalled()
    expect(fetchHistory).not.toHaveBeenCalled()
  })

  it('watch 期間才讀取並跟著輪詢；取消後停止讀取並清掉清單', async () => {
    fetchManage.mockResolvedValue([item('1'), item('2', { startIn: 30, status: 'scheduled' })])
    const app = await mountBroadcasts(MANAGER)
    expect(app.ctx().loadState.manage).toBe('loading')

    let release!: () => void
    await act(async () => {
      release = app.ctx().watch('manage')
    })
    await settle()
    expect(fetchManage).toHaveBeenCalledTimes(1)
    expect(app.ctx().loadState.manage).toBe('ready')
    expect(app.ctx().activeBroadcasts.map((b) => b.id)).toEqual(['1', '2'])
    expect(app.ctx().getBroadcast('2')?.message).toBe('廣播 2')

    await advance(TICK_MS)
    expect(fetchManage).toHaveBeenCalledTimes(2)

    await act(async () => release())
    expect(app.ctx().activeBroadcasts).toEqual([])
    expect(app.ctx().loadState.manage).toBe('loading')
    await advance(TICK_MS * 2)
    expect(fetchManage).toHaveBeenCalledTimes(2)
  })

  it('兩個頁面同時使用同一份清單：都取消之後才停止', async () => {
    const app = await mountBroadcasts(MANAGER)
    let first!: () => void
    let second!: () => void
    await act(async () => {
      first = app.ctx().watch('manage')
      second = app.ctx().watch('manage')
    })
    await settle()
    expect(fetchManage).toHaveBeenCalledTimes(1)
    await act(async () => first())
    await advance(TICK_MS)
    expect(fetchManage).toHaveBeenCalledTimes(2)
    await act(async () => second())
    await advance(TICK_MS)
    expect(fetchManage).toHaveBeenCalledTimes(2)
  })

  it('登入者換人：清掉前一位的清單重新讀取，前一位還沒回來的回應不採用', async () => {
    fetchLive.mockResolvedValueOnce([item('1')])
    const app = await mountBroadcasts(MANAGER)
    expect(app.ctx().liveBroadcasts).toHaveLength(1)

    const slow = deferred<Broadcast[]>()
    fetchLive.mockReturnValueOnce(slow.promise)
    await advance(TICK_MS)
    const next = deferred<Broadcast[]>()
    fetchLive.mockReturnValueOnce(next.promise)
    await app.setUser(EMPLOYEE)
    expect(app.ctx().liveBroadcasts).toEqual([])
    expect(app.ctx().loadState.live).toBe('loading')

    next.resolve([item('5')])
    await settle()
    slow.resolve([item('1'), item('2')])
    await settle()
    expect(app.ctx().liveBroadcasts.map((b) => b.id)).toEqual(['5'])
  })
})

describe('定時重新讀取', () => {
  // spectra-scenario: broadcast-api / 另一位使用者看得到剛發布的廣播
  // spectra-scenario: broadcast-bar / 其他使用者提前結束廣播
  it('每 30 秒重新讀取：別人發布的廣播出現、別人結束的廣播消失', async () => {
    const app = await mountBroadcasts(EMPLOYEE)
    expect(app.container.querySelector('[data-app-banner]')).toBeNull()

    fetchLive.mockResolvedValue([item('1', { message: '停電通知' })])
    await advance(TICK_MS)
    expect(app.container.querySelector('[data-app-banner]')?.textContent).toContain('停電通知')
    expect(app.container.textContent).toContain('廣播 1／1')

    fetchLive.mockResolvedValue([])
    await advance(TICK_MS)
    expect(app.container.querySelector('[data-app-banner]')).toBeNull()
  })

  // spectra-scenario: broadcast-api / 背景分頁暫停讀取
  it('分頁在背景時不讀取，回到前景立即讀一次', async () => {
    await mountBroadcasts(EMPLOYEE)
    expect(fetchLive).toHaveBeenCalledTimes(1)
    await setVisibility('hidden')
    await advance(120_000)
    expect(fetchLive).toHaveBeenCalledTimes(1)
    await setVisibility('visible')
    expect(fetchLive).toHaveBeenCalledTimes(2)
  })

  // spectra-scenario: broadcast-api / 定時讀取失敗時保留畫面
  it('讀到過資料之後讀取失敗：繼續顯示原本的廣播，不算讀取失敗', async () => {
    fetchLive.mockResolvedValue([item('1'), item('2')])
    const app = await mountBroadcasts(EMPLOYEE)
    fetchLive.mockRejectedValue(new ApiError(0, '無法連線到伺服器'))
    await advance(TICK_MS)
    expect(app.ctx().liveBroadcasts).toHaveLength(2)
    expect(app.ctx().loadState.live).toBe('ready')
    expect(app.container.textContent).toContain('廣播 1／2')
  })

  it('從未讀到就失敗：讀取失敗、廣播列不顯示；之後讀到就恢復', async () => {
    fetchLive.mockRejectedValue(new ApiError(0, '無法連線到伺服器'))
    const app = await mountBroadcasts(EMPLOYEE)
    expect(app.ctx().loadState.live).toBe('error')
    expect(app.container.querySelector('[data-app-banner]')).toBeNull()
    fetchLive.mockResolvedValue([item('1')])
    await advance(TICK_MS)
    expect(app.ctx().loadState.live).toBe('ready')
    expect(app.ctx().liveBroadcasts).toHaveLength(1)
  })

  it('reload：讀取失敗後重試，回到讀取中，讀到後列出資料', async () => {
    fetchManage.mockRejectedValue(new ApiError(0, '無法連線到伺服器'))
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
    })
    await settle()
    expect(app.ctx().loadState.manage).toBe('error')

    const retry = deferred<Broadcast[]>()
    fetchManage.mockReturnValue(retry.promise)
    await act(async () => app.ctx().reload('manage'))
    expect(app.ctx().loadState.manage).toBe('loading')
    retry.resolve([item('1')])
    await settle()
    expect(app.ctx().loadState.manage).toBe('ready')
    expect(app.ctx().activeBroadcasts).toHaveLength(1)
  })

  it('較早發出的讀取比較晚發出的晚回來：丟棄較早的結果', async () => {
    const first = deferred<Broadcast[]>()
    const second = deferred<Broadcast[]>()
    fetchLive.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const app = await mountBroadcasts(EMPLOYEE)
    await advance(TICK_MS)
    expect(fetchLive).toHaveBeenCalledTimes(2)

    second.resolve([item('new')])
    await settle()
    first.resolve([item('old')])
    await settle()
    expect(app.ctx().liveBroadcasts.map((b) => b.id)).toEqual(['new'])
  })

  it('較早發出的讀取先回來：先採用，較晚的回來後再換成新的', async () => {
    const first = deferred<Broadcast[]>()
    const second = deferred<Broadcast[]>()
    fetchLive.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const app = await mountBroadcasts(EMPLOYEE)
    await advance(TICK_MS)
    first.resolve([item('old')])
    await settle()
    expect(app.ctx().liveBroadcasts.map((b) => b.id)).toEqual(['old'])
    second.resolve([item('new')])
    await settle()
    expect(app.ctx().liveBroadcasts.map((b) => b.id)).toEqual(['new'])
  })

  // spectra-scenario: broadcast-bar / 電腦時間比後端快
  it('這台電腦的時間過了結束時間、後端還沒說下線：繼續顯示；排程中的也等後端說開始才出現', async () => {
    fetchLive.mockResolvedValueOnce([item('ending', { endIn: 0.3 }), item('later', { startIn: 0.4, status: 'scheduled' })])
    const app = await mountBroadcasts(EMPLOYEE)
    expect(app.ctx().liveBroadcasts.map((b) => b.id)).toEqual(['ending'])
    // 之後的讀取都還沒回來：這台電腦的時間過了 30 秒，畫面不變
    fetchLive.mockReturnValue(new Promise(() => {}))
    await advance(TICK_MS)
    expect(app.ctx().liveBroadcasts.map((b) => b.id)).toEqual(['ending'])
    expect(app.container.textContent).toContain('廣播 1／1')
  })

  // spectra-scenario: broadcast-bar / 瀏覽中過期
  it('2 則播放中、其中 1 則到期：下一次重新讀取後端不再回傳它，廣播列的計數從 2 則變成 1 則', async () => {
    fetchLive.mockResolvedValueOnce([item('ending', { endIn: 0.3 }), item('staying')])
    const app = await mountBroadcasts(EMPLOYEE)
    expect(app.container.textContent).toContain('廣播 1／2')
    fetchLive.mockResolvedValue([item('staying')])
    await advance(TICK_MS)
    expect(app.ctx().liveBroadcasts.map((b) => b.id)).toEqual(['staying'])
    expect(app.container.textContent).toContain('廣播 1／1')
    expect(app.container.textContent).not.toContain('廣播 1／2')
  })

  it('排程中的廣播到了開始時間：下一次重新讀取後端回報播放中，就出現在廣播列', async () => {
    fetchLive.mockResolvedValueOnce([])
    const app = await mountBroadcasts(EMPLOYEE)
    expect(app.container.querySelector('[data-app-banner]')).toBeNull()
    fetchLive.mockResolvedValue([item('later', { startIn: 0.4, status: 'live' })])
    await advance(TICK_MS)
    expect(app.ctx().liveBroadcasts.map((b) => b.id)).toEqual(['later'])
  })

  // spectra-scenario: broadcast-bar / 電腦時間比後端慢
  it('後端說已經播放中、這台電腦的時間卻還沒到開始時間：照樣顯示在廣播列', async () => {
    fetchLive.mockResolvedValue([item('7', { message: '年終聚餐', startIn: 2, status: 'live' })])
    const app = await mountBroadcasts(EMPLOYEE)
    expect(app.ctx().liveBroadcasts.map((b) => b.id)).toEqual(['7'])
    expect(app.container.textContent).toContain('年終聚餐')
  })
})

describe('後端拒絕讀取（403）', () => {
  const DENIED = new ApiError(403, 'Forbidden')

  // spectra-scenario: broadcast-api / 後端拒絕讀取時清掉清單
  it('讀到過資料之後被拒絕：清掉那份清單，狀態是 forbidden，不再顯示舊資料', async () => {
    fetchManage.mockResolvedValue([item('1'), item('2')])
    fetchHistory.mockResolvedValue([ended('9')])
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
      app.ctx().watch('history')
    })
    await settle()
    expect(app.ctx().activeBroadcasts).toHaveLength(2)
    expect(app.ctx().hasHistory).toBe(true)

    fetchManage.mockRejectedValue(DENIED)
    fetchHistory.mockRejectedValue(DENIED)
    await advance(TICK_MS)
    expect(app.ctx().loadState.manage).toBe('forbidden')
    expect(app.ctx().loadState.history).toBe('forbidden')
    expect(app.ctx().activeBroadcasts).toEqual([])
    expect(app.ctx().historyBroadcasts).toEqual([])
    expect(app.ctx().hasHistory).toBe(false)
    expect(app.ctx().getBroadcast('1')).toBeUndefined()
    // 播放中的清單沒有被拒絕：不受影響
    expect(app.ctx().loadState.live).toBe('ready')
  })

  // spectra-scenario: broadcast-api / 後端拒絕讀取時清掉清單 / 較早發出的讀取在拒絕之後才回來
  it.each(['live', 'manage', 'history'] as const)(
    '%s：被拒絕之後，較早發出的讀取才成功回來——不把拒絕之前的資料放回畫面；之後發出的讀取成功才恢復',
    async (scope) => {
      const fetch = { live: fetchLive, manage: fetchManage, history: fetchHistory }[scope]
      const rows = (id: string) => (scope === 'history' ? [ended(id)] : [item(id)])
      const shown = (app: Awaited<ReturnType<typeof mountBroadcasts>>) =>
        ({ live: app.ctx().liveBroadcasts, manage: app.ctx().activeBroadcasts, history: app.ctx().historyBroadcasts })[scope].map(
          (row) => row.id,
        )
      const first = deferred<Broadcast[]>()
      const third = deferred<Broadcast[]>()
      fetch.mockReturnValueOnce(first.promise).mockRejectedValueOnce(DENIED).mockReturnValueOnce(third.promise)
      const app = await mountBroadcasts(MANAGER)
      if (scope !== 'live') {
        await act(async () => {
          app.ctx().watch(scope)
        })
      }
      await settle()
      expect(app.ctx().loadState[scope]).toBe('loading')

      // 第二次讀取先回來，被拒絕
      await advance(TICK_MS)
      expect(fetch).toHaveBeenCalledTimes(2)
      expect(app.ctx().loadState[scope]).toBe('forbidden')

      // 第一次讀取（拒絕之前發出的）這時才成功回來：丟棄
      await act(async () => {
        first.resolve(rows('7'))
      })
      await settle()
      expect(app.ctx().loadState[scope]).toBe('forbidden')
      expect(shown(app)).toEqual([])
      expect(app.ctx().getBroadcast('7')).toBeUndefined()
      if (scope === 'history') expect(app.ctx().hasHistory).toBe(false)

      // 拒絕之後才發出的讀取成功：權限恢復，列出資料
      await act(async () => {
        app.ctx().reload(scope)
      })
      await act(async () => {
        third.resolve(rows('8'))
      })
      await settle()
      expect(app.ctx().loadState[scope]).toBe('ready')
      expect(shown(app)).toEqual(['8'])
    },
  )

  it('連續兩次被拒絕、較早的那次較晚回來，中間夾著更早的成功回應：一樣維持 forbidden', async () => {
    const first = deferred<Broadcast[]>()
    const second = deferred<Broadcast[]>()
    fetchManage.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockRejectedValueOnce(DENIED)
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
    })
    await advance(TICK_MS * 2)
    expect(app.ctx().loadState.manage).toBe('forbidden')
    await act(async () => {
      first.resolve([item('7')])
      second.reject(DENIED)
    })
    await settle()
    expect(app.ctx().loadState.manage).toBe('forbidden')
    expect(app.ctx().activeBroadcasts).toEqual([])
  })

  it('連不上後端不算後端的答覆：較早發出的讀取之後成功回來，照樣列出資料', async () => {
    const first = deferred<Broadcast[]>()
    fetchManage.mockReturnValueOnce(first.promise).mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
    })
    await advance(TICK_MS)
    expect(app.ctx().loadState.manage).toBe('error')
    await act(async () => {
      first.resolve([item('7')])
    })
    await settle()
    expect(app.ctx().loadState.manage).toBe('ready')
    expect(app.ctx().activeBroadcasts.map((row) => row.id)).toEqual(['7'])
  })

  it('被拒絕之後連不上後端：維持 forbidden；權限恢復後下一次讀取就列出資料', async () => {
    fetchManage.mockRejectedValue(DENIED)
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
    })
    await settle()
    expect(app.ctx().loadState.manage).toBe('forbidden')

    fetchManage.mockRejectedValue(new ApiError(0, '無法連線到伺服器'))
    await advance(TICK_MS)
    expect(app.ctx().loadState.manage).toBe('forbidden')

    fetchManage.mockResolvedValue([item('1')])
    await advance(TICK_MS)
    expect(app.ctx().loadState.manage).toBe('ready')
    expect(app.ctx().activeBroadcasts).toHaveLength(1)
  })

  it('reload：被拒絕後按重試，回到讀取中', async () => {
    fetchManage.mockRejectedValue(DENIED)
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
    })
    await settle()
    const retry = deferred<Broadcast[]>()
    fetchManage.mockReturnValue(retry.promise)
    await act(async () => app.ctx().reload('manage'))
    expect(app.ctx().loadState.manage).toBe('loading')
    retry.resolve([item('1')])
    await settle()
    expect(app.ctx().loadState.manage).toBe('ready')
  })
})

describe('寫入', () => {
  // spectra-scenario: broadcast-api / 發布後管理頁立即更新
  it('寫入完成後立即重新讀取播放中與使用中的清單，不等下一次定時讀取', async () => {
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
    })
    await settle()
    const created = item('9', { message: '年終聚餐' })
    createBroadcast.mockResolvedValue({ ok: true, created })
    fetchLive.mockResolvedValue([created])
    fetchManage.mockResolvedValue([created])

    let result: Awaited<ReturnType<typeof createBroadcast>> | undefined
    await act(async () => {
      result = await app.ctx().publishBroadcast(FORM, { mode: 'create' })
    })
    await settle()
    expect(result).toEqual({ ok: true, created })
    expect(createBroadcast).toHaveBeenCalledWith(FORM, undefined, undefined)
    expect(fetchLive).toHaveBeenCalledTimes(2)
    expect(fetchManage).toHaveBeenCalledTimes(2)
    expect(fetchHistory).not.toHaveBeenCalled()
    expect(app.ctx().activeBroadcasts.map((b) => b.id)).toEqual(['9'])
    expect(app.container.textContent).toContain('年終聚餐')
  })

  // spectra-scenario: broadcast-api / 請求送出後才取消
  it('請求送出後才取消：立即重新讀取之外，稍後再讀一次（後端可能這時才完成）', async () => {
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
    })
    await settle()
    createBroadcast.mockResolvedValue({ ok: false, reason: 'cancelled', sent: true })
    await act(async () => {
      await app.ctx().publishBroadcast(FORM, { mode: 'create' })
    })
    await settle()
    expect(fetchManage).toHaveBeenCalledTimes(2)
    expect(app.ctx().activeBroadcasts).toEqual([])

    // 後端其實做完了：稍後那次讀取才看得到
    fetchManage.mockResolvedValue([item('9')])
    await advance(RECHECK_MS)
    expect(fetchManage).toHaveBeenCalledTimes(3)
    expect(app.ctx().activeBroadcasts.map((b) => b.id)).toEqual(['9'])
  })

  it('送出前就取消：只照常重新讀取一次，不再多讀', async () => {
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
    })
    await settle()
    createBroadcast.mockResolvedValue({ ok: false, reason: 'cancelled' })
    await act(async () => {
      await app.ctx().publishBroadcast(FORM, { mode: 'create' })
    })
    await settle()
    await advance(RECHECK_MS)
    expect(fetchManage).toHaveBeenCalledTimes(2)
  })

  it('寫入前發出、寫入後才回來的讀取是舊資料：不採用', async () => {
    const app = await mountBroadcasts(MANAGER)
    const stale = deferred<Broadcast[]>()
    fetchLive.mockReturnValueOnce(stale.promise)
    await advance(TICK_MS)

    const created = item('9')
    createBroadcast.mockResolvedValue({ ok: true, created })
    const fresh = deferred<Broadcast[]>()
    fetchLive.mockReturnValueOnce(fresh.promise)
    await act(async () => {
      await app.ctx().publishBroadcast(FORM, { mode: 'create' })
    })
    stale.resolve([])
    await settle()
    fresh.resolve([created])
    await settle()
    expect(app.ctx().liveBroadcasts.map((b) => b.id)).toEqual(['9'])
  })

  it('編輯：欄位空白時先在前端提示，不發出請求；通過後交給後端', async () => {
    const patch = vi.mocked(api.patchBroadcast)
    patch.mockResolvedValue({ ok: true })
    fetchManage.mockResolvedValue([item('1')])
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
    })
    await settle()
    const base: BroadcastFormValues = { ...FORM, start_mode: 'scheduled', start_at: '2026-12-26T09:00' }

    expect(await app.ctx().updateBroadcast('1', { ...base, message: ' ' }, base)).toEqual({
      ok: false,
      reason: 'invalid',
      errors: { message: '請輸入廣播文字' },
    })
    expect(patch).not.toHaveBeenCalled()

    const controller = new AbortController()
    await act(async () => {
      expect(await app.ctx().updateBroadcast('1', { ...base, message: '改過的文字' }, base, controller.signal)).toEqual({ ok: true })
    })
    expect(patch).toHaveBeenCalledWith('1', { ...base, message: '改過的文字' }, base, controller.signal)
    expect(fetchManage).toHaveBeenCalledTimes(2)
  })

  // spectra-scenario: broadcast-api / 排程在編輯途中開始播放
  it('編輯播放中的廣播：草稿裡改過的開始時間換回原始值再交給後端，其他欄位照送', async () => {
    const patch = vi.mocked(api.patchBroadcast)
    patch.mockResolvedValue({ ok: true })
    fetchManage.mockResolvedValue([item('1', { status: 'live' })])
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
    })
    await settle()
    const base: BroadcastFormValues = { ...FORM, start_mode: 'scheduled', start_at: '2026-12-26T09:00' }

    // 還在排程時改了開始時間，之後才開始播放
    await act(async () => {
      await app.ctx().updateBroadcast('1', { ...base, message: '改過的文字', start_at: '2026-12-26T12:00' }, base)
    })
    expect(patch).toHaveBeenLastCalledWith('1', { ...base, message: '改過的文字' }, base, undefined)

    // 還在排程時改成「立即上線」，之後才開始播放
    await act(async () => {
      await app.ctx().updateBroadcast('1', { ...base, message: '改過的文字', start_mode: 'now', start_at: '' }, base)
    })
    expect(patch).toHaveBeenLastCalledWith('1', { ...base, message: '改過的文字' }, base, undefined)
  })

  // spectra-scenario: broadcast-api / 只改了開始時間而廣播已經開始播放
  it('編輯播放中的廣播、草稿只改了開始時間：不發出請求，回報沒有儲存任何變更，不是成功', async () => {
    const patch = vi.mocked(api.patchBroadcast)
    fetchManage.mockResolvedValue([item('1', { status: 'live' })])
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
    })
    await settle()
    const base: BroadcastFormValues = { ...FORM, start_mode: 'scheduled', start_at: '2026-12-26T09:00' }
    const expected = { ok: false, reason: 'invalid', errors: {}, startLocked: true, nothingSaved: true }
    expect(await app.ctx().updateBroadcast('1', { ...base, start_at: '2026-12-26T12:00' }, base)).toEqual(expected)
    expect(await app.ctx().updateBroadcast('1', { ...base, start_mode: 'now', start_at: '' }, base)).toEqual(expected)
    expect(patch).not.toHaveBeenCalled()
  })

  it('編輯播放中的廣播、草稿改了文字與開始時間：文字儲存成功，並標記開始時間沒有套用', async () => {
    const patch = vi.mocked(api.patchBroadcast)
    patch.mockResolvedValue({ ok: true })
    fetchManage.mockResolvedValue([item('1', { status: 'live' })])
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
    })
    await settle()
    const base: BroadcastFormValues = { ...FORM, start_mode: 'scheduled', start_at: '2026-12-26T09:00' }
    let result: unknown
    await act(async () => {
      result = await app.ctx().updateBroadcast('1', { ...base, message: '改過的文字', start_at: '2026-12-26T12:00' }, base)
    })
    expect(result).toEqual({ ok: true, startNotApplied: true })
    // 沒改開始時間的儲存不帶這個標記
    await act(async () => {
      result = await app.ctx().updateBroadcast('1', { ...base, message: '改過的文字' }, base)
    })
    expect(result).toEqual({ ok: true })
  })

  // spectra-scenario: broadcast-api / 電腦時間比後端快時只改文字
  it('這台電腦的時間比後端快、已經過了結束時間，後端說還在播放：只改文字照樣交給後端，不被「結束時間需晚於現在」擋下', async () => {
    const patch = vi.mocked(api.patchBroadcast)
    patch.mockResolvedValue({ ok: true })
    // 後端時間 10:00、結束時間 10:01；這台電腦是 10:02
    fetchManage.mockResolvedValue([item('1', { status: 'live', endIn: 1 })])
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
    })
    await settle()
    vi.setSystemTime(new Date(NOW.getTime() + 2 * 60_000))
    const base: BroadcastFormValues = { ...FORM, start_mode: 'scheduled', start_at: '2026-12-26T09:00', end_at: '2026-12-26T10:01' }

    let result: unknown
    await act(async () => {
      result = await app.ctx().updateBroadcast('1', { ...base, message: '改過的文字' }, base)
    })
    expect(result).toEqual({ ok: true })
    expect(patch).toHaveBeenCalledTimes(1)

    // 後端判斷已經下線：照後端的結果
    patch.mockResolvedValue({ ok: false, reason: 'not_editable' })
    await act(async () => {
      result = await app.ctx().updateBroadcast('1', { ...base, message: '改過的文字' }, base)
    })
    expect(result).toEqual({ ok: false, reason: 'not_editable' })

    // 使用者改過的結束時間也一樣：10:01:30 在這台電腦看來已經過了，後端的時間還沒到——照樣交給後端，不在前端擋下
    patch.mockClear()
    patch.mockResolvedValue({ ok: true })
    const earlier = { ...base, end_at: '2026-12-26T10:01' }
    const later = { ...base, end_at: '2026-12-26T10:02' }
    await act(async () => {
      result = await app.ctx().updateBroadcast('1', earlier, later)
    })
    expect(result).toEqual({ ok: true })
    expect(patch).toHaveBeenCalledTimes(1)

    // 真的已經過了：由後端回報，顯示它的結果
    const rejected = { ok: false as const, reason: 'invalid' as const, errors: { end_at: '結束時間需晚於現在' } }
    patch.mockResolvedValue(rejected)
    await act(async () => {
      result = await app.ctx().updateBroadcast('1', { ...base, end_at: '2026-12-26T09:30' }, base)
    })
    expect(result).toEqual(rejected)
    expect(patch).toHaveBeenCalledTimes(2)
  })

  // spectra-scenario: broadcast-api / 不用這台電腦的時間判斷是否早於現在 / 仍在前端檢查的項目
  it('不必知道現在時間的檢查照樣在前端做：必填、起訖順序、期間上限都不發出請求', async () => {
    const patch = vi.mocked(api.patchBroadcast)
    fetchManage.mockResolvedValue([item('1', { status: 'scheduled', startIn: 60, endIn: 600 })])
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
    })
    await settle()
    const base: BroadcastFormValues = { ...FORM, start_mode: 'scheduled', start_at: '2026-12-26T11:00', end_at: '2026-12-26T20:00' }
    const check = async (values: BroadcastFormValues) => {
      const result = await app.ctx().updateBroadcast('1', values, base)
      return result.ok || result.reason !== 'invalid' ? result : result.errors
    }
    expect(await check({ ...base, message: '  ' })).toEqual({ message: '請輸入廣播文字' })
    expect(await check({ ...base, start_at: '' })).toEqual({ start_at: '請選擇開始時間' })
    expect(await check({ ...base, end_at: '' })).toEqual({ end_at: '請選擇結束時間' })
    expect(await check({ ...base, end_at: '2026-12-26T11:00' })).toEqual({ end_at: '結束時間需晚於開始時間' })
    expect(await check({ ...base, end_at: '2027-01-25T11:01' })).toEqual({ end_at: '結束時間最多為開始後 30 天' })
    expect(patch).not.toHaveBeenCalled()
  })

  it('編輯還在排程中的廣播：改過的開始時間照樣交給後端', async () => {
    const patch = vi.mocked(api.patchBroadcast)
    patch.mockResolvedValue({ ok: true })
    fetchManage.mockResolvedValue([item('1', { status: 'scheduled', startIn: 60, endIn: 600 })])
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      app.ctx().watch('manage')
    })
    await settle()
    const base: BroadcastFormValues = { ...FORM, start_mode: 'scheduled', start_at: '2026-12-26T11:00' }
    const values = { ...base, start_at: '2026-12-26T12:00' }
    await act(async () => {
      await app.ctx().updateBroadcast('1', values, base)
    })
    expect(patch).toHaveBeenLastCalledWith('1', values, base, undefined)
  })

  it('getBroadcast：管理清單讀到之後只看管理清單，不拿還留著的播放清單來當成還能編輯', async () => {
    fetchLive.mockResolvedValue([item('7')])
    fetchManage.mockResolvedValue([item('7')])
    const app = await mountBroadcasts(MANAGER)
    // 管理清單還沒讀到：先用播放中的清單
    expect(app.ctx().getBroadcast('7')?.id).toBe('7')
    await act(async () => {
      app.ctx().watch('manage')
    })
    await settle()
    expect(app.ctx().getBroadcast('7')?.id).toBe('7')

    // 管理清單已經沒有這則，播放清單這次讀取失敗、還留著它
    fetchManage.mockResolvedValue([])
    fetchLive.mockRejectedValue(new ApiError(0, '無法連線到伺服器'))
    await advance(TICK_MS)
    expect(app.ctx().liveBroadcasts.map((b) => b.id)).toEqual(['7'])
    expect(app.ctx().getBroadcast('7')).toBeUndefined()
  })

  it('提前結束：把後端的結果交給頁面，並重新讀取', async () => {
    vi.mocked(api.endBroadcastById).mockResolvedValue({ ok: false, reason: 'already_ended' })
    const app = await mountBroadcasts(MANAGER)
    await act(async () => {
      expect(await app.ctx().endBroadcast('1')).toEqual({ ok: false, reason: 'already_ended' })
    })
    expect(fetchLive).toHaveBeenCalledTimes(2)
  })
})

describe('歷史廣播的搜尋', () => {
  async function onHistory(rows: Broadcast[]) {
    fetchHistory.mockResolvedValue(rows)
    const app = await mountBroadcasts(ADMIN)
    let release!: () => void
    await act(async () => {
      release = app.ctx().watch('history')
    })
    await settle()
    return { app, release }
  }
  const search = async (app: Awaited<ReturnType<typeof mountBroadcasts>>, text: string) => {
    await act(async () => app.ctx().setHistoryQuery(text))
  }

  // spectra-scenario: broadcast-api / 搜尋建立者姓名
  it('停止輸入 300 毫秒後，把去掉前後空白的搜尋字交給後端', async () => {
    const { app } = await onHistory([ended('1'), ended('2')])
    expect(fetchHistory).toHaveBeenLastCalledWith('')
    expect(app.ctx().historyBroadcasts).toHaveLength(2)

    fetchHistory.mockResolvedValue([ended('2')])
    await search(app, ' 雅婷 ')
    expect(app.ctx().historyQuery).toBe(' 雅婷 ')
    await advance(SEARCH_DELAY_MS - 1)
    expect(fetchHistory).toHaveBeenCalledTimes(1)
    await advance(1)
    expect(fetchHistory).toHaveBeenCalledTimes(2)
    expect(fetchHistory).toHaveBeenLastCalledWith('雅婷')
    expect(app.ctx().historyBroadcasts.map((b) => b.id)).toEqual(['2'])
  })

  // spectra-scenario: broadcast-api / 連續輸入只讀取一次
  it('300 毫秒內連續輸入：只以最後的搜尋字讀取一次', async () => {
    const { app } = await onHistory([ended('1')])
    await search(app, '年')
    await advance(100)
    await search(app, '年終')
    await advance(SEARCH_DELAY_MS)
    expect(fetchHistory).toHaveBeenCalledTimes(2)
    expect(fetchHistory).toHaveBeenLastCalledWith('年終')
  })

  it('只多了空白、搜尋字其實沒變：不重新讀取', async () => {
    const { app } = await onHistory([ended('1')])
    await search(app, '   ')
    await advance(SEARCH_DELAY_MS)
    expect(fetchHistory).toHaveBeenCalledTimes(1)
  })

  // spectra-scenario: broadcast-api / 搜尋沒有結果
  it('有歷史廣播但搜尋沒有結果：hasHistory 仍為 true；本來就沒有歷史廣播時為 false', async () => {
    const { app } = await onHistory([ended('1'), ended('2')])
    expect(app.ctx().hasHistory).toBe(true)
    fetchHistory.mockResolvedValue([])
    await search(app, '不存在的字')
    await advance(SEARCH_DELAY_MS)
    expect(app.ctx().historyBroadcasts).toEqual([])
    expect(app.ctx().hasHistory).toBe(true)

    const empty = await onHistory([])
    expect(empty.app.ctx().hasHistory).toBe(false)
  })

  it('搜尋字換了之後，前一個搜尋字的結果才回來：不採用', async () => {
    const { app } = await onHistory([ended('1')])
    const slow = deferred<Broadcast[]>()
    fetchHistory.mockReturnValueOnce(slow.promise)
    await search(app, '年')
    await advance(SEARCH_DELAY_MS)
    fetchHistory.mockResolvedValue([ended('3')])
    await search(app, '年終')
    await advance(SEARCH_DELAY_MS)
    slow.resolve([ended('1'), ended('2')])
    await settle()
    expect(app.ctx().historyBroadcasts.map((b) => b.id)).toEqual(['3'])
  })

  // spectra-scenario: broadcast-api / 搜尋結果回來之前不顯示上一個搜尋字的結果
  it('換了搜尋字、結果還沒回來：historySearch 是 searching；回來後是 ready', async () => {
    const { app } = await onHistory([ended('1')])
    expect(app.ctx().historySearch).toBe('ready')
    const slow = deferred<Broadcast[]>()
    fetchHistory.mockReturnValueOnce(slow.promise)
    await search(app, '年終')
    // 還在等停止輸入的 300 毫秒：清單已經不是這個字的結果
    expect(app.ctx().historySearch).toBe('searching')
    await advance(SEARCH_DELAY_MS)
    expect(app.ctx().historySearch).toBe('searching')
    slow.resolve([ended('3')])
    await settle()
    expect(app.ctx().historySearch).toBe('ready')
    expect(app.ctx().historyBroadcasts.map((b) => b.id)).toEqual(['3'])
  })

  it('只在前後多打空白：搜尋字沒變，不算搜尋中', async () => {
    const { app } = await onHistory([ended('1')])
    await search(app, '  ')
    expect(app.ctx().historySearch).toBe('ready')
  })

  // spectra-scenario: broadcast-api / 搜尋失敗後重試
  it('新搜尋字的讀取失敗：historySearch 是 error；reload 回到 searching，讀到後是 ready', async () => {
    const { app } = await onHistory([ended('1')])
    fetchHistory.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    await search(app, '年終')
    await advance(SEARCH_DELAY_MS)
    expect(app.ctx().historySearch).toBe('error')
    expect(app.ctx().loadState.history).toBe('ready')

    const retry = deferred<Broadcast[]>()
    fetchHistory.mockReturnValueOnce(retry.promise)
    await act(async () => app.ctx().reload('history'))
    expect(app.ctx().historySearch).toBe('searching')
    retry.resolve([ended('3')])
    await settle()
    expect(app.ctx().historySearch).toBe('ready')
    expect(app.ctx().historyBroadcasts.map((b) => b.id)).toEqual(['3'])
  })

  // spectra-scenario: broadcast-api / 搜尋失敗後只改前後空白
  it('搜尋失敗後只在前後補空白：送給後端的字沒變，維持 error、不多讀一次；按重試後回到 ready', async () => {
    const { app } = await onHistory([ended('1')])
    fetchHistory.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    await search(app, 'abc')
    await advance(SEARCH_DELAY_MS)
    expect(app.ctx().historySearch).toBe('error')
    const calls = fetchHistory.mock.calls.length

    await search(app, 'abc ')
    await advance(SEARCH_DELAY_MS)
    expect(app.ctx().historyQuery).toBe('abc ')
    expect(app.ctx().historySearch).toBe('error')
    expect(fetchHistory).toHaveBeenCalledTimes(calls)

    fetchHistory.mockResolvedValue([ended('3')])
    await act(async () => app.ctx().reload('history'))
    await settle()
    expect(fetchHistory).toHaveBeenLastCalledWith('abc')
    expect(app.ctx().historySearch).toBe('ready')
    expect(app.ctx().historyBroadcasts.map((b) => b.id)).toEqual(['3'])
  })

  // spectra-scenario: broadcast-api / 搜尋失敗後改掉又改回來
  it('搜尋失敗後 300 毫秒內改成別的字又改回來：不多讀一次，回到 error；按重試後回到 ready', async () => {
    const { app } = await onHistory([ended('1')])
    fetchHistory.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    await search(app, 'abc')
    await advance(SEARCH_DELAY_MS)
    expect(app.ctx().historySearch).toBe('error')
    const calls = fetchHistory.mock.calls.length

    await search(app, 'abcd')
    expect(app.ctx().historySearch).toBe('searching')
    await advance(SEARCH_DELAY_MS - 100)
    await search(app, 'abc')
    await advance(SEARCH_DELAY_MS)
    expect(app.ctx().historySearch).toBe('error')
    expect(fetchHistory).toHaveBeenCalledTimes(calls)

    fetchHistory.mockResolvedValue([ended('3')])
    await act(async () => app.ctx().reload('history'))
    await settle()
    expect(fetchHistory).toHaveBeenLastCalledWith('abc')
    expect(app.ctx().historySearch).toBe('ready')
  })

  it('搜尋失敗後換成別的字並送出搜尋：上一個字的失敗不再相關，新的字照常等結果', async () => {
    const { app } = await onHistory([ended('1')])
    fetchHistory.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    await search(app, 'abc')
    await advance(SEARCH_DELAY_MS)
    expect(app.ctx().historySearch).toBe('error')

    const next = deferred<Broadcast[]>()
    fetchHistory.mockReturnValueOnce(next.promise)
    await search(app, 'abcd')
    await advance(SEARCH_DELAY_MS)
    // 再改回 abc：這次會用 abc 重新讀取，等結果期間是搜尋中，不是上一次的失敗
    const again = deferred<Broadcast[]>()
    fetchHistory.mockReturnValueOnce(again.promise)
    await search(app, 'abc')
    await advance(SEARCH_DELAY_MS)
    expect(fetchHistory).toHaveBeenLastCalledWith('abc')
    expect(app.ctx().historySearch).toBe('searching')
    again.resolve([ended('3')])
    await settle()
    expect(app.ctx().historySearch).toBe('ready')
  })

  it('搜尋失敗後把搜尋字改回清單原本的字：清單就是它的結果，回到 ready', async () => {
    const { app } = await onHistory([ended('1')])
    fetchHistory.mockRejectedValueOnce(new ApiError(0, '無法連線到伺服器'))
    await search(app, '年終')
    await advance(SEARCH_DELAY_MS)
    expect(app.ctx().historySearch).toBe('error')
    await search(app, '')
    expect(app.ctx().historySearch).toBe('ready')
  })

  // spectra-scenario: broadcast-api / 定時讀取失敗時保留畫面
  it('同一個搜尋字的定時重新讀取失敗：清單仍是這個字的結果，不算搜尋失敗', async () => {
    const { app } = await onHistory([ended('1')])
    fetchHistory.mockResolvedValueOnce([ended('3')])
    await search(app, '年終')
    await advance(SEARCH_DELAY_MS)
    fetchHistory.mockRejectedValue(new ApiError(0, '無法連線到伺服器'))
    await advance(TICK_MS)
    expect(app.ctx().historySearch).toBe('ready')
    expect(app.ctx().historyBroadcasts.map((b) => b.id)).toEqual(['3'])
  })

  it('登入者換人：前一位的搜尋字（包含還沒送出的）不帶給下一位', async () => {
    const { app } = await onHistory([ended('1')])
    await search(app, '年終')
    await advance(SEARCH_DELAY_MS)
    expect(fetchHistory).toHaveBeenLastCalledWith('年終')
    await search(app, '年終聚餐')
    await app.setUser(MANAGER)
    await settle()
    expect(app.ctx().historyQuery).toBe('')
    expect(fetchHistory).toHaveBeenLastCalledWith('')
    const calls = fetchHistory.mock.calls.length
    await advance(SEARCH_DELAY_MS)
    expect(fetchHistory).toHaveBeenCalledTimes(calls)
    expect(app.ctx().historySearch).toBe('ready')
  })

  it('歷史清單依下線時間由新到舊；離開頁面後清空的搜尋字，下次進來直接用', async () => {
    const older = ended('old', { ended_at: new Date(NOW.getTime() - 7_200_000).toISOString() })
    const { app, release } = await onHistory([older, ended('new')])
    expect(app.ctx().historyBroadcasts.map((b) => b.id)).toEqual(['new', 'old'])

    await search(app, '年終')
    await advance(SEARCH_DELAY_MS)
    await act(async () => {
      release()
      app.ctx().setHistoryQuery('')
    })
    await act(async () => {
      app.ctx().watch('history')
    })
    await settle()
    expect(fetchHistory).toHaveBeenLastCalledWith('')
  })
})
