// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from './api'
import { toLocalInputValue } from './format'
import { broadcast, mountBroadcasts, settle, unmountBroadcasts, userOf } from './test/mountBroadcasts'

vi.mock('./api', () => ({
  fetchLive: vi.fn(),
  fetchManage: vi.fn(),
  fetchHistory: vi.fn(),
  createBroadcast: vi.fn(),
  patchBroadcast: vi.fn(),
  endBroadcastById: vi.fn(),
}))

const STORAGE_KEY = 'eip.broadcasts'
const ADMIN = userOf(1)

beforeEach(() => {
  localStorage.clear()
  vi.mocked(api.fetchLive).mockResolvedValue([])
  vi.mocked(api.fetchManage).mockResolvedValue([])
  vi.mocked(api.fetchHistory).mockResolvedValue([])
})

afterEach(() => {
  unmountBroadcasts()
  vi.clearAllMocks()
  vi.unstubAllEnvs()
})

describe('沒有設定後端網址（示範模式）', () => {
  // spectra-scenario: broadcast-management / 第一次造訪
  it('資料存在瀏覽器：沒有存檔時建立範例資料，不呼叫後端', async () => {
    const app = await mountBroadcasts(ADMIN)
    await settle()
    expect(app.ctx().activeBroadcasts).toHaveLength(3)
    expect(app.ctx().historyBroadcasts).toHaveLength(20)
    expect(app.ctx().hasHistory).toBe(true)
    expect(app.ctx().loadState).toEqual({ live: 'ready', manage: 'ready', history: 'ready' })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')).toHaveLength(23)
    expect(api.fetchLive).not.toHaveBeenCalled()
  })

  it('歷史廣播的可見範圍與搜尋在瀏覽器處理：主管只看自己建立的，搜尋比對文字與 mock 使用者姓名', async () => {
    const admin = await mountBroadcasts(ADMIN)
    await settle()
    const all = admin.ctx().historyBroadcasts
    // 挑一位建立過歷史廣播的主管（管理員看得到全部，分不出有沒有篩選）
    const creator = all.map((item) => item.created_by).find((id) => userOf(id).role === 'manager')
    if (creator === undefined) throw new Error('範例資料裡沒有主管建立的歷史廣播')
    const mine = all.filter((item) => item.created_by === creator)
    expect(mine.length).toBeGreaterThan(0)
    expect(mine.length).toBeLessThan(all.length)

    const manager = await mountBroadcasts(userOf(creator))
    await settle()
    expect(
      manager
        .ctx()
        .historyBroadcasts.map((item) => item.id)
        .sort(),
    ).toEqual(mine.map((item) => item.id).sort())

    await act(async () => manager.ctx().setHistoryQuery(` ${userOf(creator).name} `))
    expect(manager.ctx().historyBroadcasts).toHaveLength(mine.length)
    await act(async () => manager.ctx().setHistoryQuery('不存在的字'))
    expect(manager.ctx().historyBroadcasts).toEqual([])
    expect(manager.ctx().hasHistory).toBe(true)
  })

  // spectra-scenario: broadcast-management / 重新整理後資料仍在
  it('主管建立廣播後重新整理：新廣播仍在列表中', async () => {
    const manager = userOf(8)
    const app = await mountBroadcasts(manager)
    await settle()
    // 範例資料已有 3 則有效廣播：先結束一則空出名額
    await act(async () => {
      expect(await app.ctx().endBroadcast(app.ctx().activeBroadcasts[0].id)).toEqual({ ok: true })
    })
    const end_at = toLocalInputValue(new Date(Date.now() + 86_400_000))
    const form = { message: '年終聚餐報名', button_text: '', link_url: '', start_mode: 'now' as const, start_at: '', end_at }
    let createdId = ''
    await act(async () => {
      const result = await app.ctx().publishBroadcast(form, { mode: 'create' })
      if (!result.ok) throw new Error(`發布失敗：${result.reason}`)
      createdId = result.created.id
      expect(result.created.created_by).toBe(manager.id)
    })

    // 重新掛載相當於重新整理頁面：資料從 localStorage 讀回
    const reloaded = await mountBroadcasts(manager)
    await settle()
    expect(reloaded.ctx().activeBroadcasts.map((item) => item.id)).toContain(createdId)
    expect(reloaded.ctx().getBroadcast(createdId)?.message).toBe('年終聚餐報名')
  })

  it('watch 與 reload 不做任何事', async () => {
    const app = await mountBroadcasts(ADMIN)
    const release = app.ctx().watch('manage')
    app.ctx().reload('history')
    release()
    expect(api.fetchManage).not.toHaveBeenCalled()
    expect(api.fetchHistory).not.toHaveBeenCalled()
  })
})

describe('設定了後端網址', () => {
  beforeEach(() => vi.stubEnv('VITE_API_BASE_URL', 'https://api.test'))

  // spectra-scenario: broadcast-management / 設定後端網址時不建立種子資料
  it('不建立範例資料，也不寫入 eip.broadcasts', async () => {
    const app = await mountBroadcasts(ADMIN)
    await settle()
    expect(api.fetchLive).toHaveBeenCalledTimes(1)
    expect(app.ctx().liveBroadcasts).toEqual([])
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  // spectra-scenario: broadcast-api / 不使用瀏覽器裡的示範資料
  it('瀏覽器裡已有示範資料：只顯示後端回傳的廣播，存檔內容不變', async () => {
    const now = new Date()
    const saved = JSON.stringify([broadcast('local-1', now, { message: '示範廣播' })])
    localStorage.setItem(STORAGE_KEY, saved)
    vi.mocked(api.fetchLive).mockResolvedValue([broadcast('7', now, { message: '後端的廣播' })])
    const app = await mountBroadcasts(ADMIN)
    await settle()
    expect(app.ctx().liveBroadcasts.map((item) => item.message)).toEqual(['後端的廣播'])
    expect(app.container.textContent).not.toContain('示範廣播')
    expect(localStorage.getItem(STORAGE_KEY)).toBe(saved)
  })
})
