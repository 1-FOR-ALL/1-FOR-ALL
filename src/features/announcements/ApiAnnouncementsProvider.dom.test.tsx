// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { ApiError } from '../../lib/api/client'
import * as api from './api'
import { TICK_MS } from './ApiAnnouncementsProvider'
import { DEFAULT_MANAGE_QUERY, type ManageQuery } from './announcementsContext'
import { toLocalInputValue } from './format'
import { announcement, deferred, mountAnnouncements, settle, unmountAnnouncements, userOf, type Mounted } from './test/mountAnnouncements'
import type { Announcement } from './types'
import { announcementToForm } from './useAnnouncementForm'
import type { AnnouncementFormValues } from './validation'

/*
 * 後端模式的資料層：什麼時候讀、條件換了之後怎麼處理舊的結果、定時重讀、登入者換人、寫入之後的重讀。
 * 後端由 ./api 的假函式扮演（各種回應怎麼轉成結果在 api.test.ts 驗證）。
 */

vi.mock('./api', async (original) => {
  const actual = await original<typeof import('./api')>()
  return {
    // 表單和公告的差異照實計算，才看得到實際會送出哪些欄位
    changedFields: actual.changedFields,
    createDepartmentLookup: vi.fn(() => async () => ({ hr: 1, finance: 2, sales: 3, marketing: 4, it: 5 })),
    fetchBoard: vi.fn(),
    fetchManagePage: vi.fn(),
    fetchHistoryPage: vi.fn(),
    fetchAnnouncement: vi.fn(),
    createAnnouncement: vi.fn(),
    updateAnnouncement: vi.fn(),
    endAnnouncement: vi.fn(),
    deleteAnnouncement: vi.fn(),
  }
})
const fetchBoard = vi.mocked(api.fetchBoard)
const fetchManagePage = vi.mocked(api.fetchManagePage)
const fetchHistoryPage = vi.mocked(api.fetchHistoryPage)
const fetchAnnouncement = vi.mocked(api.fetchAnnouncement)
const createAnnouncement = vi.mocked(api.createAnnouncement)
const updateAnnouncement = vi.mocked(api.updateAnnouncement)
const endAnnouncement = vi.mocked(api.endAnnouncement)
const deleteAnnouncement = vi.mocked(api.deleteAnnouncement)

const NOW = new Date('2026-12-26T10:00:00+08:00')
const ADMIN = userOf(1)
const CHEN = userOf(8)
const OFFLINE = new ApiError(0, '無法連線到伺服器')

const item = (id: string, overrides: Parameters<typeof announcement>[2] = {}) => announcement(id, NOW, overrides)
const pageOf = (rows: Announcement[], total = rows.length): api.AnnouncementPage => ({
  rows,
  total,
  page: 1,
  pageCount: Math.max(1, Math.ceil(total / 15)),
})
const many = (count: number) => Array.from({ length: count }, (_, index) => item(String(index + 1)))

const FORM: AnnouncementFormValues = {
  title: '年終聚餐',
  scope: 'company',
  department_id: '',
  publish_mode: 'now',
  publish_at: '',
  expire_at: toLocalInputValue(new Date(NOW.getTime() + 86_400_000)),
  is_pinned: false,
  content: '12/30 晚上',
}

/** 時間往前推，並讓這段時間內的計時器與 React 更新跑完 */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
  await settle()
}

let visibility: DocumentVisibilityState = 'visible'
async function setVisibility(next: DocumentVisibilityState) {
  visibility = next
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await settle()
}

/** 在資料層上做一件事（宣告使用清單、改條件、寫入），並等它引起的更新跑完 */
async function run<T>(app: Mounted, action: (ctx: ReturnType<Mounted['ctx']>) => T): Promise<T> {
  let result!: T
  await act(async () => {
    result = action(app.ctx())
  })
  await settle()
  return result
}

/** 開始一個還不會有結果的寫入：不等它完成，回傳它的 Promise（包在物件裡，避免被 await 展開） */
async function begin<T>(app: Mounted, action: (ctx: ReturnType<Mounted['ctx']>) => Promise<T>): Promise<{ result: Promise<T> }> {
  let result!: Promise<T>
  await act(async () => {
    result = action(app.ctx())
  })
  await settle()
  return { result }
}

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(NOW)
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  localStorage.clear()
  sessionStorage.clear()
  fetchBoard.mockResolvedValue([])
  fetchManagePage.mockResolvedValue(pageOf([]))
  fetchHistoryPage.mockResolvedValue(pageOf([]))
  fetchAnnouncement.mockResolvedValue(null)
})

afterEach(() => {
  unmountAnnouncements()
  vi.clearAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('什麼時候讀取', () => {
  it('登入後讀公告區的清單；讀到之前是 loading', async () => {
    const pending = deferred<Announcement[]>()
    fetchBoard.mockReturnValue(pending.promise)
    const app = await mountAnnouncements(CHEN)
    expect(app.ctx().board).toEqual({ state: 'loading', items: [] })
    pending.resolve([item('1'), item('2')])
    await settle()
    expect(app.ctx().board.state).toBe('ready')
    // 首頁模組用的欄位和公告區是同一份
    expect(app.ctx().announcements.map((entry) => entry.id)).toEqual(['1', '2'])
    expect(app.ctx().loadFailed).toBe(false)
  })

  // spectra-scenario: announcement-api / 不在公告管理頁面時不讀取管理與歷史列表
  it('沒有頁面使用時不讀公告管理與歷史公告，30 秒後也不讀', async () => {
    await mountAnnouncements(CHEN)
    await advance(TICK_MS)
    expect(fetchManagePage).not.toHaveBeenCalled()
    expect(fetchHistoryPage).not.toHaveBeenCalled()
    // 公告區的清單（首頁也在用）照常重讀
    expect(fetchBoard).toHaveBeenCalledTimes(2)
  })

  // spectra-scenario: announcement-management / 設定後端網址時不產生種子資料
  it('頁面開始使用時讀取目前條件的那一頁；不產生種子資料也不寫入瀏覽器', async () => {
    fetchManagePage.mockResolvedValue(pageOf(many(15), 31))
    const app = await mountAnnouncements(CHEN)
    expect(app.ctx().manage.state).toBe('loading')
    await run(app, (ctx) => ctx.watch('manage'))
    expect(fetchManagePage).toHaveBeenCalledTimes(1)
    expect(fetchManagePage.mock.calls[0][0]).toEqual(DEFAULT_MANAGE_QUERY)
    expect(app.ctx().manage).toMatchObject({ state: 'ready', total: 31, pageCount: 3, hasAny: true })
    expect(app.ctx().manage.rows).toHaveLength(15)
    expect(localStorage.getItem('eip.announcements')).toBeNull()
  })

  it('最後一個頁面離開後清掉資料與條件，下次進來從 loading 開始', async () => {
    fetchManagePage.mockResolvedValue(pageOf(many(3)))
    const app = await mountAnnouncements(CHEN)
    const stop = await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.setManageQuery({ search: '健康' }))
    await run(app, () => stop())
    expect(app.ctx().manageQuery).toEqual(DEFAULT_MANAGE_QUERY)
    expect(app.ctx().manage.state).toBe('loading')
  })
})

describe('條件改變', () => {
  // spectra-scenario: announcement-api / 搜尋結果回來之前
  it('新條件的結果回來之前是 loading，不帶上一組條件的資料', async () => {
    fetchManagePage.mockResolvedValue(pageOf(many(15), 18))
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    expect(app.ctx().manage.total).toBe(18)

    const pending = deferred<api.AnnouncementPage>()
    fetchManagePage.mockReturnValue(pending.promise)
    await run(app, (ctx) => ctx.setManageQuery({ search: '健康' }))
    expect(app.ctx().manageQuery.search).toBe('健康')
    expect(app.ctx().manage).toMatchObject({ state: 'loading', rows: [], total: 0 })

    pending.resolve(pageOf([item('9', { title: '健康檢查' })]))
    await settle()
    expect(app.ctx().manage).toMatchObject({ state: 'ready', total: 1 })
  })

  // spectra-scenario: announcement-api / 改篩選後回到第 1 頁
  it('改區域、狀態或搜尋字時回到第 1 頁；只翻頁時保留條件', async () => {
    fetchManagePage.mockResolvedValue(pageOf(many(15), 40))
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.setManageQuery({ page: 2 }))
    expect(fetchManagePage.mock.lastCall?.[0]).toEqual({ ...DEFAULT_MANAGE_QUERY, page: 2 })
    await run(app, (ctx) => ctx.setManageQuery({ status: 'scheduled' }))
    expect(fetchManagePage.mock.lastCall?.[0]).toEqual({ ...DEFAULT_MANAGE_QUERY, page: 1, status: 'scheduled' })
    await run(app, (ctx) => ctx.setManageQuery({ page: 3 }))
    expect(fetchManagePage.mock.lastCall?.[0]).toEqual({ ...DEFAULT_MANAGE_QUERY, page: 3, status: 'scheduled' })
  })

  // spectra-scenario: announcement-api / 新條件讀取失敗
  it('新條件讀取失敗是 error；重新載入後讀到', async () => {
    fetchManagePage.mockResolvedValue(pageOf(many(15), 31))
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    fetchManagePage.mockRejectedValueOnce(OFFLINE)
    await run(app, (ctx) => ctx.setManageQuery({ page: 2 }))
    expect(app.ctx().manage.state).toBe('error')

    fetchManagePage.mockResolvedValue({ ...pageOf(many(15), 31), page: 2 })
    await run(app, (ctx) => ctx.reload('manage'))
    expect(app.ctx().manage).toMatchObject({ state: 'ready', page: 2 })
  })

  // spectra-scenario: announcement-api / 舊條件的回應比較晚回來
  it('較早送出的條件比較晚回來時丟棄', async () => {
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    const health = deferred<api.AnnouncementPage>()
    const party = deferred<api.AnnouncementPage>()
    fetchManagePage.mockImplementation((query: ManageQuery) => (query.search === '健康' ? health.promise : party.promise))
    await run(app, (ctx) => ctx.setManageQuery({ search: '健康' }))
    await run(app, (ctx) => ctx.setManageQuery({ search: '尾牙' }))
    party.resolve(pageOf([item('2', { title: '尾牙報名' })]))
    await settle()
    health.resolve(pageOf([item('1', { title: '健康檢查' })]))
    await settle()
    expect(app.ctx().manage.rows.map((entry) => entry.title)).toEqual(['尾牙報名'])
  })

  // spectra-scenario: announcement-api / 篩選後沒有結果但其實有公告
  it('篩選後 0 筆時另外確認不看篩選有沒有公告', async () => {
    fetchManagePage.mockImplementation(async (query: ManageQuery) => (query.search ? pageOf([]) : pageOf(many(15), 18)))
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.setManageQuery({ search: '尾牙餐廳' }))
    expect(app.ctx().manage).toMatchObject({ state: 'ready', total: 0, hasAny: true })
    expect(fetchManagePage.mock.lastCall?.[0]).toEqual(DEFAULT_MANAGE_QUERY)
  })

  // spectra-scenario: announcement-api / 完全沒有公告
  it('不帶篩選就是 0 筆：hasAny 為假，不必多讀一次', async () => {
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watch('manage'))
    expect(app.ctx().manage).toMatchObject({ state: 'ready', total: 0, hasAny: false })
    expect(fetchManagePage).toHaveBeenCalledTimes(1)
  })

  it('這一頁已經沒有資料時改讀最後一頁', async () => {
    fetchManagePage.mockImplementation(async (query: ManageQuery) =>
      query.page === 3 ? { rows: [], total: 30, page: 3, pageCount: 2 } : { rows: many(15), total: 30, page: query.page, pageCount: 2 },
    )
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.setManageQuery({ page: 3 }))
    expect(app.ctx().manageQuery.page).toBe(2)
    expect(app.ctx().manage).toMatchObject({ state: 'ready', page: 2, pageCount: 2 })
  })

  // spectra-scenario: announcement-api / 沒有歷史
  it('歷史公告：讀目前條件的一頁，沒有狀態篩選', async () => {
    fetchHistoryPage.mockResolvedValue(pageOf([item('5', { publishIn: -600, expireIn: -60 })], 5))
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watch('history'))
    expect(fetchHistoryPage.mock.calls[0][0]).toEqual({ page: 1, region: 'all', search: '' })
    expect(app.ctx().history).toMatchObject({ state: 'ready', total: 5, hasAny: true })

    fetchHistoryPage.mockResolvedValue(pageOf([]))
    await run(app, (ctx) => ctx.setHistoryQuery({ region: 'company' }))
    await run(app, (ctx) => ctx.setHistoryQuery({ region: 'all' }))
    expect(app.ctx().history).toMatchObject({ state: 'ready', total: 0, hasAny: false })
  })
})

describe('定時重新讀取', () => {
  // spectra-scenario: announcement-api / 別人發布的公告在 30 秒內出現
  it('每 30 秒重讀公告區與目前這一頁', async () => {
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watch('manage'))
    expect(app.ctx().board.items).toEqual([])
    fetchBoard.mockResolvedValue([item('7', { title: '新公告' })])
    fetchManagePage.mockResolvedValue(pageOf([item('7', { title: '新公告' })]))
    await advance(TICK_MS)
    expect(app.ctx().board.items.map((entry) => entry.title)).toEqual(['新公告'])
    expect(app.ctx().manage.rows.map((entry) => entry.title)).toEqual(['新公告'])
  })

  // spectra-scenario: announcement-api / 分頁在背景時不讀取
  it('分頁在背景時不讀取，回到前景立即補讀', async () => {
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watch('manage'))
    await setVisibility('hidden')
    fetchBoard.mockClear()
    fetchManagePage.mockClear()
    await advance(TICK_MS * 3)
    expect(fetchBoard).not.toHaveBeenCalled()
    expect(fetchManagePage).not.toHaveBeenCalled()
    await setVisibility('visible')
    expect(fetchBoard).toHaveBeenCalledTimes(1)
    expect(fetchManagePage).toHaveBeenCalledTimes(1)
  })

  // spectra-scenario: announcement-api / 重新讀取失敗時保留畫面
  it('讀到過之後的重讀失敗：保留原本的資料', async () => {
    fetchBoard.mockResolvedValue([item('1')])
    fetchManagePage.mockResolvedValue(pageOf(many(15), 18))
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    fetchBoard.mockRejectedValue(OFFLINE)
    fetchManagePage.mockRejectedValue(OFFLINE)
    await advance(TICK_MS)
    expect(app.ctx().board).toMatchObject({ state: 'ready' })
    expect(app.ctx().board.items).toHaveLength(1)
    expect(app.ctx().manage).toMatchObject({ state: 'ready', total: 18 })
  })

  it('從未讀到而失敗是 error；公告區重新載入後讀到', async () => {
    fetchBoard.mockRejectedValue(OFFLINE)
    const app = await mountAnnouncements(CHEN)
    expect(app.ctx().board.state).toBe('error')
    expect(app.ctx().loadFailed).toBe(true)
    fetchBoard.mockResolvedValue([item('1')])
    await run(app, (ctx) => ctx.reload('board'))
    expect(app.ctx().board).toMatchObject({ state: 'ready' })
  })

  // spectra-scenario: announcement-management / 不用重新整理就過期
  it('公告是否已下架以後端為準：這台電腦已過下架時間、後端還列著它時照樣顯示；後端不再列出後 30 秒內從管理列表消失', async () => {
    const soon = item('1', { expireIn: 0.2 })
    fetchManagePage.mockResolvedValue(pageOf([soon, item('2')]))
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    expect(app.ctx().manage.rows).toHaveLength(2)
    // 這台電腦的時間已過下架時間，後端（時間較慢）仍回傳它是已發布
    await advance(TICK_MS)
    expect(app.ctx().manage.rows.map((entry) => entry.id)).toEqual(['1', '2'])
    // 後端判斷已下架：下一次重讀就不在管理列表
    fetchManagePage.mockResolvedValue(pageOf([item('2')]))
    await advance(TICK_MS)
    expect(app.ctx().manage.rows.map((entry) => entry.id)).toEqual(['2'])
    expect(app.ctx().manage.total).toBe(1)
  })

  // spectra-scenario: announcement-api / 後端回應超過 30 秒
  describe('回應比 30 秒慢', () => {
    it('公告區：上一次讀取還沒回來時，定時重讀不再發出；回來後採用，下一次照常重讀', async () => {
      const slow = deferred<Announcement[]>()
      fetchBoard.mockReturnValueOnce(slow.promise)
      const app = await mountAnnouncements(CHEN)
      await advance(TICK_MS)
      expect(fetchBoard).toHaveBeenCalledTimes(1)
      // 第 35 秒才回來：不能因為第 30 秒的定時重讀而被丟棄
      await advance(5_000)
      slow.resolve([item('1')])
      await settle()
      expect(app.ctx().board.state).toBe('ready')
      expect(app.ctx().board.items.map((entry) => entry.id)).toEqual(['1'])
      await advance(TICK_MS - 5_000)
      expect(fetchBoard).toHaveBeenCalledTimes(2)
    })

    it('公告管理與單則公告：同一組條件、同一則還在讀時跳過；回到前景的補讀也一樣', async () => {
      const slowPage = deferred<api.AnnouncementPage>()
      const slowItem = deferred<Announcement | null>()
      fetchManagePage.mockReturnValueOnce(slowPage.promise)
      fetchAnnouncement.mockReturnValueOnce(slowItem.promise)
      const app = await mountAnnouncements(CHEN)
      await run(app, (ctx) => ctx.watch('manage'))
      await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
      await advance(TICK_MS)
      await setVisibility('hidden')
      await setVisibility('visible')
      expect(fetchManagePage).toHaveBeenCalledTimes(1)
      expect(fetchAnnouncement).toHaveBeenCalledTimes(1)

      await advance(5_000)
      slowPage.resolve(pageOf([item('1')]))
      slowItem.resolve(item('42'))
      await settle()
      expect(app.ctx().manage.state).toBe('ready')
      expect(app.ctx().announcementState('42')).toBe('ready')
      await advance(TICK_MS - 5_000)
      expect(fetchManagePage).toHaveBeenCalledTimes(2)
      expect(fetchAnnouncement).toHaveBeenCalledTimes(2)
    })

    it('條件換了、按重新載入、寫入之後：不等還沒回來的那一次，立即讀取；舊條件的回應不蓋掉新結果', async () => {
      const slow = deferred<api.AnnouncementPage>()
      fetchManagePage.mockReturnValueOnce(slow.promise)
      const app = await mountAnnouncements(CHEN)
      await run(app, (ctx) => ctx.watch('manage'))
      fetchManagePage.mockResolvedValue(pageOf([item('9', { title: '健康檢查' })]))
      await run(app, (ctx) => ctx.setManageQuery({ search: '健康' }))
      expect(fetchManagePage).toHaveBeenCalledTimes(2)
      expect(app.ctx().manage.rows.map((entry) => entry.id)).toEqual(['9'])
      slow.resolve(pageOf([item('1')]))
      await settle()
      expect(app.ctx().manage.rows.map((entry) => entry.id)).toEqual(['9'])

      const pending = deferred<api.AnnouncementPage>()
      fetchManagePage.mockReturnValueOnce(pending.promise)
      await advance(TICK_MS)
      expect(fetchManagePage).toHaveBeenCalledTimes(3)
      await run(app, (ctx) => ctx.reload('manage'))
      expect(fetchManagePage).toHaveBeenCalledTimes(4)
      createAnnouncement.mockResolvedValue({ ok: true, created: item('50') })
      await await run(app, (ctx) => ctx.createAnnouncement(FORM, 'create'))
      await settle()
      expect(fetchManagePage).toHaveBeenCalledTimes(5)
    })
  })
})

describe('單則公告', () => {
  it('依 id 讀取：讀到之前 loading，讀到後 ready', async () => {
    const pending = deferred<Announcement | null>()
    fetchAnnouncement.mockReturnValue(pending.promise)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    expect(app.ctx().announcementState('42')).toBe('loading')
    pending.resolve(item('42', { title: '週會改期' }))
    await settle()
    expect(app.ctx().announcementState('42')).toBe('ready')
    expect(app.ctx().getAnnouncement('42')?.title).toBe('週會改期')
  })

  it('後端說不存在是 missing，不留著最後讀到的內容；之後的讀取失敗不改變已知的狀態', async () => {
    fetchAnnouncement.mockResolvedValue(item('42'))
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    fetchAnnouncement.mockResolvedValue(null)
    await advance(TICK_MS)
    expect(app.ctx().announcementState('42')).toBe('missing')
    expect(app.ctx().getAnnouncement('42')).toBeUndefined()
    // 已經確認不存在：之後連不上後端，不能變回讀取失敗（隱藏的詳情頁籤會重新出現）
    fetchAnnouncement.mockRejectedValue(OFFLINE)
    await advance(TICK_MS)
    expect(app.ctx().announcementState('42')).toBe('missing')
    await run(app, (ctx) => ctx.reloadAnnouncement('42'))
    expect(app.ctx().announcementState('42')).toBe('missing')
    // 後端又回傳它（例如權限恢復）才回到 ready
    fetchAnnouncement.mockResolvedValue(item('42'))
    await advance(TICK_MS)
    expect(app.ctx().announcementState('42')).toBe('ready')
  })

  // spectra-scenario: announcement-api / 清單與單則讀取的回應順序
  describe('清單與單則讀取誰先回來都一樣', () => {
    it('較早發出的清單比單則讀取晚回來：詳情維持新版，清單裡其他公告照常載入', async () => {
      const board = deferred<Announcement[]>()
      fetchBoard.mockReturnValueOnce(board.promise)
      // 晚到的清單比單則快取舊，會再讀一次：這次後端回的是新版
      fetchBoard.mockResolvedValue([item('42', { title: '新版標題' }), item('43')])
      fetchAnnouncement.mockResolvedValue(item('42', { title: '新版標題' }))
      const app = await mountAnnouncements(CHEN)
      await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
      expect(app.ctx().getAnnouncement('42')?.title).toBe('新版標題')

      board.resolve([item('42', { title: '舊版標題' }), item('43')])
      await settle()
      expect(app.ctx().getAnnouncement('42')?.title).toBe('新版標題')
      expect(app.ctx().announcementState('43')).toBe('ready')
      // 清單本身照常顯示，而且用的是較新的那一份
      expect(app.ctx().board.items.map((entry) => entry.title)).toEqual(['新版標題', '公告 43'])
    })

    it('單則讀取先回報不存在、較早發出的清單晚到：維持 missing，不讓它重新出現', async () => {
      const page = deferred<api.AnnouncementPage>()
      fetchManagePage.mockReturnValueOnce(page.promise)
      fetchManagePage.mockResolvedValue(pageOf([item('43')]))
      const app = await mountAnnouncements(CHEN)
      await run(app, (ctx) => ctx.watch('manage'))
      await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
      expect(app.ctx().announcementState('42')).toBe('missing')
      page.resolve(pageOf([item('42'), item('43')]))
      await settle()
      expect(app.ctx().announcementState('42')).toBe('missing')
      expect(app.ctx().getAnnouncement('42')).toBeUndefined()
      expect(app.ctx().announcementState('43')).toBe('ready')
    })

    it('較晚發出的清單照常更新單則公告', async () => {
      fetchAnnouncement.mockResolvedValue(item('42', { title: '舊版標題' }))
      const app = await mountAnnouncements(CHEN)
      await run(app, (ctx) => ctx.watchAnnouncement('42'))
      fetchBoard.mockResolvedValue([item('42', { title: '新版標題' })])
      await advance(TICK_MS)
      expect(app.ctx().getAnnouncement('42')?.title).toBe('新版標題')
    })

    it('關掉詳情再開：序號不重來，前一次開啟時發出、較晚回來的讀取不蓋掉新的', async () => {
      const first = deferred<Announcement | null>()
      const second = deferred<Announcement | null>()
      fetchAnnouncement.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
      const app = await mountAnnouncements(CHEN)
      const close = await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
      await run(app, () => close())
      await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
      second.resolve(item('42', { title: '新版標題' }))
      await settle()
      first.resolve(item('42', { title: '舊版標題' }))
      await settle()
      expect(app.ctx().getAnnouncement('42')?.title).toBe('新版標題')
    })

    it('寫入之後，寫入前發出的單則讀取才回來：不蓋掉寫入的結果', async () => {
      fetchAnnouncement.mockResolvedValue(item('42', { title: '原標題', publishIn: 60 }))
      const app = await mountAnnouncements(CHEN)
      await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
      const before = deferred<Announcement | null>()
      fetchAnnouncement.mockReturnValueOnce(before.promise)
      await advance(TICK_MS)
      const saved = item('42', { title: '改過的標題', publishIn: 60 })
      updateAnnouncement.mockResolvedValue({ ok: true, updated: saved })
      fetchAnnouncement.mockResolvedValue(saved)
      await await run(app, (ctx) =>
        ctx.updateAnnouncement('42', { ...announcementToForm(item('42', { publishIn: 60 })), title: '改過的標題' }),
      )
      await settle()
      before.resolve(item('42', { title: '原標題', publishIn: 60 }))
      await settle()
      expect(app.ctx().getAnnouncement('42')?.title).toBe('改過的標題')
    })
  })

  it('從未讀到而失敗是 error；重新讀取後讀到', async () => {
    fetchAnnouncement.mockRejectedValue(OFFLINE)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    expect(app.ctx().announcementState('42')).toBe('error')
    fetchAnnouncement.mockResolvedValue(item('42'))
    await run(app, (ctx) => ctx.reloadAnnouncement('42'))
    expect(app.ctx().announcementState('42')).toBe('ready')
  })

  it('清單讀過的公告，只需要標題的頁籤開啟時不另外讀；定時重讀時和目前所在的詳情一起讀', async () => {
    fetchManagePage.mockResolvedValue(pageOf([item('1'), item('2')]))
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.watchAnnouncement('1'))
    expect(fetchAnnouncement).not.toHaveBeenCalled()
    expect(app.ctx().announcementState('1')).toBe('ready')
    await run(app, (ctx) => ctx.watchAnnouncement('2', { poll: true }))
    expect(fetchAnnouncement.mock.calls.map(([id]) => id)).toEqual(['2'])
    fetchAnnouncement.mockClear()
    await advance(TICK_MS)
    expect(fetchAnnouncement.mock.calls.map(([id]) => id)).toEqual(['1', '2'])
  })
})

describe('登入者換人', () => {
  // spectra-scenario: announcement-api / 換人後不顯示前一位的清單
  it('清掉前一位的清單、單則公告與查詢條件，重新讀取', async () => {
    fetchBoard.mockResolvedValue([item('1')])
    fetchManagePage.mockResolvedValue(pageOf(many(15), 18))
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.setManageQuery({ search: '健康' }))
    expect(app.ctx().getAnnouncement('1')).toBeDefined()

    const pending = deferred<api.AnnouncementPage>()
    fetchManagePage.mockReturnValue(pending.promise)
    fetchBoard.mockResolvedValue([])
    await app.setUser(CHEN)
    expect(app.ctx().manageQuery).toEqual(DEFAULT_MANAGE_QUERY)
    expect(app.ctx().manage.state).toBe('loading')
    expect(app.ctx().getAnnouncement('1')).toBeUndefined()
    expect(fetchManagePage.mock.lastCall?.[0]).toEqual(DEFAULT_MANAGE_QUERY)
    // 部門對照表也換一份
    expect(api.createDepartmentLookup).toHaveBeenCalledTimes(2)

    pending.resolve(pageOf([item('30', { title: '陳志豪的公告' })]))
    await settle()
    expect(app.ctx().manage.rows.map((entry) => entry.title)).toEqual(['陳志豪的公告'])
  })

  // spectra-scenario: announcement-api / 前一位的回應比較晚回來
  it('前一位登入者較晚回來的回應丟棄', async () => {
    const adminBoard = deferred<Announcement[]>()
    const adminPage = deferred<api.AnnouncementPage>()
    fetchBoard.mockReturnValueOnce(adminBoard.promise)
    fetchManagePage.mockReturnValueOnce(adminPage.promise)
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))

    fetchBoard.mockResolvedValue([item('30', { title: '陳志豪看得到的' })])
    fetchManagePage.mockResolvedValue(pageOf([item('30', { title: '陳志豪看得到的' })]))
    await app.setUser(CHEN)
    adminBoard.resolve([item('1', { title: '管理員的' })])
    adminPage.resolve(pageOf([item('1', { title: '管理員的' })]))
    await settle()
    expect(app.ctx().board.items.map((entry) => entry.title)).toEqual(['陳志豪看得到的'])
    expect(app.ctx().manage.rows.map((entry) => entry.title)).toEqual(['陳志豪看得到的'])
  })
})

describe('登入者換人時還沒回來的寫入', () => {
  const SAVED = item('42', { title: '管理員的公告' })
  const writes = {
    新增: {
      mock: () => createAnnouncement,
      start: (ctx: ReturnType<Mounted['ctx']>) => ctx.createAnnouncement(FORM, 'create'),
      done: { ok: true, created: SAVED },
    },
    編輯: {
      mock: () => updateAnnouncement,
      start: (ctx: ReturnType<Mounted['ctx']>) => ctx.updateAnnouncement('42', { ...announcementToForm(SAVED), content: '新內容' }),
      done: { ok: true, updated: SAVED },
    },
    提前下架: {
      mock: () => endAnnouncement,
      start: (ctx: ReturnType<Mounted['ctx']>) => ctx.unpublishAnnouncement('42'),
      done: { ok: true },
    },
    刪除: { mock: () => deleteAnnouncement, start: (ctx: ReturnType<Mounted['ctx']>) => ctx.deleteAnnouncement('42'), done: { ok: true } },
  } as const

  // spectra-scenario: announcement-api / 前一位的寫入結果比較晚回來
  it.each(Object.keys(writes) as (keyof typeof writes)[])(
    '%s：前一位送出的寫入在換人之後才成功——不寫進這一位的快取、不重讀、結果是 cancelled',
    async (name) => {
      const write = writes[name]
      const pending = deferred<never>()
      ;(write.mock() as unknown as { mockReturnValue: (value: unknown) => void }).mockReturnValue(pending.promise)
      fetchAnnouncement.mockResolvedValue(SAVED)
      const app = await mountAnnouncements(ADMIN)
      await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
      const { result } = await begin<unknown>(app, (ctx) => write.start(ctx))

      // 換成另一位：這一位看不到公告 42
      fetchAnnouncement.mockResolvedValue(null)
      await app.setUser(CHEN)
      await settle()
      expect(app.ctx().announcementState('42')).toBe('missing')
      fetchBoard.mockClear()
      fetchAnnouncement.mockClear()

      pending.resolve(write.done as never)
      expect(await result).toEqual({ ok: false, reason: 'cancelled' })
      await settle()
      expect(app.ctx().announcementState('42')).toBe('missing')
      expect(app.ctx().getAnnouncement('42')).toBeUndefined()
      expect(fetchBoard).not.toHaveBeenCalled()
      expect(fetchAnnouncement).not.toHaveBeenCalled()
    },
  )

  it('換人之後又換回來：上一次登入送出的寫入一樣丟棄', async () => {
    const pending = deferred<never>()
    createAnnouncement.mockReturnValue(pending.promise)
    const app = await mountAnnouncements(ADMIN)
    const { result } = await begin(app, (ctx) => ctx.createAnnouncement(FORM, 'create'))
    await app.setUser(CHEN)
    await app.setUser(ADMIN)
    await settle()
    fetchBoard.mockClear()
    pending.resolve({ ok: true, created: SAVED } as never)
    expect(await result).toEqual({ ok: false, reason: 'cancelled' })
    await settle()
    expect(app.ctx().getAnnouncement('42')).toBeUndefined()
    expect(fetchBoard).not.toHaveBeenCalled()
  })
})

describe('寫入', () => {
  // spectra-scenario: announcement-api / 不用這台電腦的時間判斷是否早於現在
  it('這台電腦的時間比後端快 10 分鐘：排程的發布時間、立即發布的下架時間在這台電腦看來已過，照樣交給後端', async () => {
    const app = await mountAnnouncements(CHEN)
    expect(app.ctx().trustLocalClock).toBe(false)
    vi.setSystemTime(new Date(NOW.getTime() + 10 * 60_000))
    const soon = toLocalInputValue(new Date(NOW.getTime() + 5 * 60_000))
    createAnnouncement.mockResolvedValue({ ok: true, created: item('50') })
    await await run(app, (ctx) => ctx.createAnnouncement({ ...FORM, publish_mode: 'scheduled', publish_at: soon }, 'create'))
    await await run(app, (ctx) => ctx.createAnnouncement({ ...FORM, expire_at: soon }, 'republish'))
    expect(createAnnouncement).toHaveBeenCalledTimes(2)

    // 已發布的公告把下架時間改成這台電腦看來已過的時間：也交給後端
    const original = item('42')
    fetchAnnouncement.mockResolvedValue(original)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    updateAnnouncement.mockResolvedValue({ ok: false, reason: 'invalid', errors: { expire_at: '下架時間不能早於現在' } })
    const result = await run(app, (ctx) => ctx.updateAnnouncement('42', { ...announcementToForm(original), expire_at: soon }))
    expect(await result).toEqual({ ok: false, reason: 'invalid', errors: { expire_at: '下架時間不能早於現在' } })
    expect(updateAnnouncement).toHaveBeenCalledTimes(1)

    // 不必知道現在時間的檢查照樣在前端做
    createAnnouncement.mockClear()
    const order = await run(app, (ctx) =>
      ctx.createAnnouncement({ ...FORM, publish_mode: 'scheduled', publish_at: FORM.expire_at }, 'create'),
    )
    expect(await order).toEqual({ ok: false, reason: 'invalid', errors: { expire_at: '下架時間不能早於發布時間' } })
    expect(createAnnouncement).not.toHaveBeenCalled()
  })

  // spectra-scenario: announcement-api / 欄位沒填好時不送出
  it('新增：前端的欄位檢查沒通過時不發請求', async () => {
    const app = await mountAnnouncements(CHEN)
    const result = await run(app, (ctx) => ctx.createAnnouncement({ ...FORM, title: '  ' }, 'create'))
    expect(await result).toEqual({ ok: false, reason: 'invalid', errors: { title: '請輸入標題' } })
    expect(createAnnouncement).not.toHaveBeenCalled()
  })

  it('新增成功：重新讀取清單，寫入前發出的讀取結果丟棄', async () => {
    const stale = deferred<api.AnnouncementPage>()
    fetchManagePage.mockReturnValueOnce(stale.promise)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watch('manage'))

    const created = item('50', { title: '年終聚餐' })
    createAnnouncement.mockResolvedValue({ ok: true, created })
    fetchManagePage.mockResolvedValue(pageOf([created]))
    fetchBoard.mockClear()
    const result = await run(app, (ctx) => ctx.createAnnouncement(FORM, 'create'))
    expect(await result).toEqual({ ok: true, created })
    await settle()
    expect(fetchBoard).toHaveBeenCalledTimes(1)
    expect(app.ctx().manage.rows.map((entry) => entry.id)).toEqual(['50'])
    // 新公告馬上可以從單則紀錄取得（詳情頁不必再等一次讀取）
    expect(app.ctx().getAnnouncement('50')?.title).toBe('年終聚餐')

    // 寫入前發出的那次讀取現在才回來：不能蓋掉寫入後的結果
    stale.resolve(pageOf([]))
    await settle()
    expect(app.ctx().manage.rows.map((entry) => entry.id)).toEqual(['50'])
  })

  it('無法確認是否完成時也重新讀取；確定沒有完成時不必', async () => {
    const app = await mountAnnouncements(CHEN)
    fetchBoard.mockClear()
    createAnnouncement.mockResolvedValueOnce({ ok: false, reason: 'failed', message: '沒有權限執行這個操作' })
    await await run(app, (ctx) => ctx.createAnnouncement(FORM, 'create'))
    await settle()
    expect(fetchBoard).not.toHaveBeenCalled()

    createAnnouncement.mockResolvedValueOnce({ ok: false, reason: 'failed', uncertain: true, message: '無法連線到伺服器…' })
    await await run(app, (ctx) => ctx.createAnnouncement(FORM, 'create'))
    await settle()
    expect(fetchBoard).toHaveBeenCalledTimes(1)
  })

  it('編輯：只把改過的欄位交給後端；成功後更新單則紀錄', async () => {
    const original = item('42', { title: '週會改期', content: '舊內容' })
    fetchAnnouncement.mockResolvedValue(original)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    const updated = { ...original, content: '新內容' }
    updateAnnouncement.mockResolvedValue({ ok: true, updated })
    fetchAnnouncement.mockResolvedValue(updated)
    const base = announcementToForm(original)
    const result = await run(app, (ctx) => ctx.updateAnnouncement('42', { ...base, content: '新內容' }, { base }))
    expect(await result).toEqual({ ok: true })
    expect(updateAnnouncement.mock.calls[0].slice(0, 2)).toEqual(['42', { content: '新內容' }])
    await settle()
    expect(app.ctx().getAnnouncement('42')?.content).toBe('新內容')
  })

  it('編輯已發布的公告而草稿改到鎖定欄位：不發請求，回傳 locked_fields_changed；只儲存內文與下架時間時才送出', async () => {
    const original = item('42', { title: '週會改期', content: '舊內容' })
    fetchAnnouncement.mockResolvedValue(original)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    const base = announcementToForm(original)
    const draft = { ...base, title: '改過的標題', content: '新內容' }
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', draft, { base }))).toEqual({
      ok: false,
      reason: 'locked_fields_changed',
    })
    expect(updateAnnouncement).not.toHaveBeenCalled()

    updateAnnouncement.mockResolvedValue({ ok: true, updated: null })
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', draft, { base, onlyUnlocked: true }))).toEqual({ ok: true })
    expect(updateAnnouncement.mock.calls[0][1]).toEqual({ content: '新內容' })
  })

  it('編輯：沒讀到這則公告回 unavailable；後端回報已下架回 expired（這台電腦的時間已過下架時間不算）；已取消回 cancelled', async () => {
    const app = await mountAnnouncements(CHEN)
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', FORM))).toEqual({ ok: false, reason: 'unavailable' })

    const original = item('42', { expireIn: 1 })
    fetchAnnouncement.mockResolvedValue(original)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    const controller = new AbortController()
    controller.abort()
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', FORM, { signal: controller.signal }))).toEqual({
      ok: false,
      reason: 'cancelled',
    })
    // 這台電腦的時間已過下架時間，後端還說它是已發布：照樣交給後端
    vi.setSystemTime(new Date(NOW.getTime() + 2 * 60_000))
    updateAnnouncement.mockResolvedValue({ ok: true, updated: null })
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', { ...announcementToForm(original), content: '新內容' }))).toEqual({
      ok: true,
    })
    expect(updateAnnouncement).toHaveBeenCalledTimes(1)
    // 後端回報已下架：不發請求
    updateAnnouncement.mockClear()
    fetchAnnouncement.mockResolvedValue({ ...original, status: 'expired' })
    await advance(TICK_MS)
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', { ...announcementToForm(original), content: '新內容' }))).toEqual({
      ok: false,
      reason: 'expired',
    })
    expect(updateAnnouncement).not.toHaveBeenCalled()
  })

  it('提前下架與刪除：成功後重新讀取；刪除後這一則變成 missing', async () => {
    fetchAnnouncement.mockResolvedValue(item('42'))
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    endAnnouncement.mockResolvedValue({ ok: true })
    fetchManagePage.mockClear()
    expect(await await run(app, (ctx) => ctx.unpublishAnnouncement('42'))).toEqual({ ok: true })
    await settle()
    expect(fetchManagePage).toHaveBeenCalledTimes(1)

    deleteAnnouncement.mockResolvedValue({ ok: true })
    fetchAnnouncement.mockResolvedValue(null)
    expect(await await run(app, (ctx) => ctx.deleteAnnouncement('42'))).toEqual({ ok: true })
    await settle()
    expect(app.ctx().announcementState('42')).toBe('missing')
  })
})

const DENIED = new ApiError(403, 'Forbidden')

// spectra-scenario: announcement-api / 後端拒絕讀取清單
// spectra-scenario: announcement-api / 公告已不存在或已看不到時不留舊內容
describe('權限失效或公告已不存在：不留著舊內容', () => {
  it('成功 → 清單 403：公告區、公告管理、歷史公告都清掉並標記沒有權限', async () => {
    fetchBoard.mockResolvedValue([item('42')])
    fetchManagePage.mockResolvedValue(pageOf([item('42')]))
    fetchHistoryPage.mockResolvedValue(pageOf([item('7', { publishIn: -600, expireIn: -5 })]))
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.watch('history'))
    expect(app.ctx().board.items).toHaveLength(1)
    expect(app.ctx().manage.rows).toHaveLength(1)
    expect(app.ctx().history.rows).toHaveLength(1)

    fetchBoard.mockRejectedValue(DENIED)
    fetchManagePage.mockRejectedValue(DENIED)
    fetchHistoryPage.mockRejectedValue(DENIED)
    await advance(TICK_MS)
    expect(app.ctx().board).toMatchObject({ state: 'error', denied: true, items: [] })
    expect(app.ctx().announcements).toEqual([])
    expect(app.ctx().manage).toMatchObject({ state: 'error', denied: true, rows: [] })
    expect(app.ctx().history).toMatchObject({ state: 'error', denied: true, rows: [] })
  })

  it('成功 → 暫時斷線：清單與單則都保留上次讀到的內容', async () => {
    fetchBoard.mockResolvedValue([item('42')])
    fetchManagePage.mockResolvedValue(pageOf([item('42')]))
    fetchAnnouncement.mockResolvedValue(item('42'))
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    fetchBoard.mockRejectedValue(OFFLINE)
    fetchManagePage.mockRejectedValue(OFFLINE)
    fetchAnnouncement.mockRejectedValue(OFFLINE)
    await advance(TICK_MS)
    expect(app.ctx().board).toMatchObject({ state: 'ready' })
    expect(app.ctx().board.denied).toBeFalsy()
    expect(app.ctx().board.items.map((entry) => entry.id)).toEqual(['42'])
    expect(app.ctx().manage.rows.map((entry) => entry.id)).toEqual(['42'])
    expect(app.ctx().announcementState('42')).toBe('ready')
    expect(app.ctx().getAnnouncement('42')?.can_manage).toBe(true)
  })

  it('成功 → 單則已不存在或看不到：missing，取不到舊紀錄與管理權限，各清單也移除這一則並重讀', async () => {
    fetchBoard.mockResolvedValue([item('42'), item('43')])
    fetchManagePage.mockResolvedValue(pageOf([item('42'), item('43')]))
    fetchAnnouncement.mockResolvedValue(item('42'))
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    expect(app.ctx().getAnnouncement('42')?.can_manage).toBe(true)

    // 清單的重讀還沒回來，單則先回報已經看不到
    const board = deferred<Announcement[]>()
    const page = deferred<api.AnnouncementPage>()
    fetchBoard.mockReturnValue(board.promise)
    fetchManagePage.mockReturnValue(page.promise)
    fetchAnnouncement.mockResolvedValue(null)
    fetchBoard.mockClear()
    fetchManagePage.mockClear()
    await advance(TICK_MS)
    expect(app.ctx().announcementState('42')).toBe('missing')
    expect(app.ctx().getAnnouncement('42')).toBeUndefined()
    expect(app.ctx().board.items.map((entry) => entry.id)).toEqual(['43'])
    expect(app.ctx().announcements.map((entry) => entry.id)).toEqual(['43'])
    expect(app.ctx().manage.rows.map((entry) => entry.id)).toEqual(['43'])
    // 筆數與分頁要由後端校正：受影響的清單在定時重讀之外再讀一次
    expect(fetchBoard).toHaveBeenCalledTimes(2)
    expect(fetchManagePage).toHaveBeenCalledTimes(2)
  })

  it('已確認不存在之後儲存：有改動和沒改動都不發 PATCH，不回報成功', async () => {
    const original = item('42', { content: '舊內容' })
    fetchAnnouncement.mockResolvedValue(original)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    fetchAnnouncement.mockResolvedValue(null)
    await advance(TICK_MS)
    const base = announcementToForm(original)
    for (const form of [base, { ...base, content: '新內容' }]) {
      expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', form, { base }))).toEqual({ ok: false, reason: 'unavailable' })
    }
    expect(updateAnnouncement).not.toHaveBeenCalled()
  })

  it('畫面還是舊的、後端其實已經不存在，原樣儲存：先向後端確認，不發 PATCH 也不回報成功', async () => {
    const original = item('42')
    fetchAnnouncement.mockResolvedValue(original)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    fetchAnnouncement.mockResolvedValue(null)
    const base = announcementToForm(original)
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', base, { base }))).toEqual({ ok: false, reason: 'unavailable' })
    expect(updateAnnouncement).not.toHaveBeenCalled()
    expect(app.ctx().announcementState('42')).toBe('missing')
  })

  it('原樣儲存而公告還在：不發 PATCH，回報完成', async () => {
    const original = item('42')
    fetchAnnouncement.mockResolvedValue(original)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    const base = announcementToForm(original)
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', base, { base }))).toEqual({ ok: true })
    expect(updateAnnouncement).not.toHaveBeenCalled()
  })

  it('後端說已經不能管理（can_manage 為 false）：有改動也不發 PATCH', async () => {
    const original = item('42', { content: '舊內容' })
    fetchAnnouncement.mockResolvedValue(original)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    fetchAnnouncement.mockResolvedValue({ ...original, can_manage: false })
    await advance(TICK_MS)
    const base = announcementToForm(original)
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', { ...base, content: '新內容' }, { base }))).toEqual({
      ok: false,
      reason: 'unavailable',
    })
    expect(updateAnnouncement).not.toHaveBeenCalled()
  })
})

// spectra-scenario: announcement-api / 清單顯示每一則最新採用的內容
describe('清單和單則公告用同一份最新的內容', () => {
  it('詳情先回新版、較早發出的公告區清單晚到：清單與首頁用的資料都顯示新版，其他公告照常出現', async () => {
    const board = deferred<Announcement[]>()
    // 晚到的清單比單則快取舊，會再讀一次校正；這一次先不回來，看的是晚到當下畫面用的清單
    fetchBoard.mockReturnValueOnce(board.promise).mockReturnValue(deferred<Announcement[]>().promise)
    fetchAnnouncement.mockResolvedValue(item('42', { title: '新版標題' }))
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    board.resolve([item('42', { title: '舊版標題' }), item('43')])
    await settle()
    expect(app.ctx().board.items.map((entry) => entry.title)).toEqual(['新版標題', '公告 43'])
    expect(app.ctx().announcements.map((entry) => entry.title)).toEqual(['新版標題', '公告 43'])
    // 再讀一次，讓後端校正排序與筆數
    expect(fetchBoard).toHaveBeenCalledTimes(2)
  })

  it('詳情先回報不存在、較早發出的管理清單晚到：清單只有另一則，這一則維持 missing', async () => {
    const page = deferred<api.AnnouncementPage>()
    fetchManagePage.mockReturnValueOnce(page.promise).mockReturnValue(deferred<api.AnnouncementPage>().promise)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    page.resolve(pageOf([item('42'), item('43')]))
    await settle()
    expect(app.ctx().manage.rows.map((entry) => entry.id)).toEqual(['43'])
    expect(app.ctx().announcementState('42')).toBe('missing')
    // 筆數與分頁要由後端校正：再讀一次這一頁
    expect(fetchManagePage).toHaveBeenCalledTimes(2)
  })

  it('詳情先回報不存在、較早發出的公告區清單晚到：卡片與首頁輪播的資料都沒有這一則', async () => {
    const board = deferred<Announcement[]>()
    fetchBoard.mockReturnValueOnce(board.promise).mockReturnValue(deferred<Announcement[]>().promise)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    board.resolve([item('42'), item('43')])
    await settle()
    expect(app.ctx().board.items.map((entry) => entry.id)).toEqual(['43'])
    expect(app.ctx().announcements.map((entry) => entry.id)).toEqual(['43'])
    expect(app.ctx().announcementState('42')).toBe('missing')
  })

  it('清單先回、詳情後回：已經顯示的清單跟著換成新版標題', async () => {
    fetchBoard.mockResolvedValue([item('42', { title: '舊版標題' }), item('43')])
    fetchManagePage.mockResolvedValue(pageOf([item('42', { title: '舊版標題' }), item('43')]))
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watch('manage'))
    expect(app.ctx().board.items[0].title).toBe('舊版標題')
    // 詳情回來後會重讀這兩份清單校正；重讀先不回來，看的是詳情回來當下畫面用的清單
    fetchBoard.mockReturnValue(deferred<Announcement[]>().promise)
    fetchManagePage.mockReturnValue(deferred<api.AnnouncementPage>().promise)
    fetchAnnouncement.mockResolvedValue(item('42', { title: '新版標題' }))
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    expect(app.ctx().board.items.map((entry) => entry.title)).toEqual(['新版標題', '公告 43'])
    expect(app.ctx().manage.rows.map((entry) => entry.title)).toEqual(['新版標題', '公告 43'])
  })

  it('清單先回、詳情後回報已下架：公告區與公告管理都移除這一則', async () => {
    fetchBoard.mockResolvedValue([item('42'), item('43')])
    fetchManagePage.mockResolvedValue(pageOf([item('42'), item('43')]))
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watch('manage'))
    // 清單的重讀還沒回來
    fetchBoard.mockReturnValue(deferred<Announcement[]>().promise)
    fetchManagePage.mockReturnValue(deferred<api.AnnouncementPage>().promise)
    fetchAnnouncement.mockResolvedValue(item('42', { status: 'expired' }))
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    expect(app.ctx().board.items.map((entry) => entry.id)).toEqual(['43'])
    expect(app.ctx().manage.rows.map((entry) => entry.id)).toEqual(['43'])
  })

  it('單則回報不存在之後，較晚發出的清單又列出這一則：以清單為準，重新出現', async () => {
    fetchBoard.mockResolvedValue([item('42')])
    const app = await mountAnnouncements(CHEN)
    // 單則回報不存在時會重讀受影響的清單；這次重讀比單則讀取晚發出，後端仍然列出它
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    expect(app.ctx().board.items.map((entry) => entry.id)).toEqual(['42'])
    expect(app.ctx().announcementState('42')).toBe('ready')
  })
})

// spectra-scenario: announcement-api / 送出時公告剛好發布
describe('只儲存內文與下架時間', () => {
  const scheduled = item('42', { title: '週會改期', content: '舊內容', publishIn: 30 })

  it('畫面上還是排程中：確認只儲存內文與下架時間後，只送內文，不送標題', async () => {
    fetchAnnouncement.mockResolvedValue(scheduled)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    const base = announcementToForm(scheduled)
    const draft = { ...base, title: '改過的標題', content: '新內文', is_pinned: true }
    updateAnnouncement.mockResolvedValue({ ok: true, updated: null })
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', draft, { base, onlyUnlocked: true }))).toEqual({ ok: true })
    expect(updateAnnouncement.mock.calls[0][1]).toEqual({ content: '新內文' })
  })

  it('後端回報鎖定欄位被改：立即重讀這一則，不等下一次定時重讀', async () => {
    fetchAnnouncement.mockResolvedValue(scheduled)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    const base = announcementToForm(scheduled)
    updateAnnouncement.mockResolvedValue({ ok: false, reason: 'locked_fields_changed' })
    fetchAnnouncement.mockClear()
    fetchAnnouncement.mockResolvedValue({ ...scheduled, status: 'published' })
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', { ...base, title: '改過的標題' }, { base }))).toEqual({
      ok: false,
      reason: 'locked_fields_changed',
    })
    await settle()
    expect(fetchAnnouncement).toHaveBeenCalledTimes(1)
    expect(app.ctx().getAnnouncement('42')?.status).toBe('published')
  })
})

// spectra-scenario: announcement-api / 同一則公告的兩次寫入回應順序相反
describe('同一則公告有兩筆寫入還沒回來', () => {
  it('較晚送出的先回來、較早送出的後回來：不讓較早的結果蓋掉較晚的；重讀失敗也一樣', async () => {
    const original = item('42', { content: '原本的內容' })
    fetchAnnouncement.mockResolvedValue(original)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    const base = announcementToForm(original)
    const first = deferred<Awaited<ReturnType<typeof api.updateAnnouncement>>>()
    const second = deferred<Awaited<ReturnType<typeof api.updateAnnouncement>>>()
    updateAnnouncement.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const early = await begin(app, (ctx) => ctx.updateAnnouncement('42', { ...base, content: '第一次' }, { base }))
    const late = await begin(app, (ctx) => ctx.updateAnnouncement('42', { ...base, content: '第二次' }, { base }))
    // 寫入之後的重讀都連不上
    fetchAnnouncement.mockRejectedValue(OFFLINE)

    second.resolve({ ok: true, updated: { ...original, content: '第二次' } })
    expect(await late.result).toEqual({ ok: true })
    await settle()
    expect(app.ctx().getAnnouncement('42')?.content).toBe('第二次')

    first.resolve({ ok: true, updated: { ...original, content: '第一次' } })
    expect(await early.result).toEqual({ ok: true })
    await settle()
    expect(app.ctx().getAnnouncement('42')?.content).toBe('第二次')
  })

  it('兩筆都回來之後用後端的內容重新同步', async () => {
    const original = item('42', { content: '原本的內容' })
    fetchAnnouncement.mockResolvedValue(original)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    const base = announcementToForm(original)
    const first = deferred<Awaited<ReturnType<typeof api.updateAnnouncement>>>()
    const second = deferred<Awaited<ReturnType<typeof api.updateAnnouncement>>>()
    updateAnnouncement.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const early = await begin(app, (ctx) => ctx.updateAnnouncement('42', { ...base, content: '第一次' }, { base }))
    const late = await begin(app, (ctx) => ctx.updateAnnouncement('42', { ...base, content: '第二次' }, { base }))
    second.resolve({ ok: true, updated: { ...original, content: '第二次' } })
    await late.result
    fetchAnnouncement.mockClear()
    fetchAnnouncement.mockResolvedValue({ ...original, content: '後端最後的內容' })
    first.resolve({ ok: true, updated: { ...original, content: '第一次' } })
    await early.result
    await settle()
    expect(fetchAnnouncement).toHaveBeenCalled()
    expect(app.ctx().getAnnouncement('42')?.content).toBe('後端最後的內容')
  })

  it('刪除先回來、較早送出的編輯後回來：這一則維持 missing', async () => {
    const original = item('42')
    fetchAnnouncement.mockResolvedValue(original)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    const base = announcementToForm(original)
    const saving = deferred<Awaited<ReturnType<typeof api.updateAnnouncement>>>()
    updateAnnouncement.mockReturnValueOnce(saving.promise)
    const edit = await begin(app, (ctx) => ctx.updateAnnouncement('42', { ...base, content: '新內容' }, { base }))
    deleteAnnouncement.mockResolvedValue({ ok: true })
    fetchAnnouncement.mockRejectedValue(OFFLINE)
    expect(await await run(app, (ctx) => ctx.deleteAnnouncement('42'))).toEqual({ ok: true })
    saving.resolve({ ok: true, updated: { ...original, content: '新內容' } })
    await edit.result
    await settle()
    expect(app.ctx().announcementState('42')).toBe('missing')
  })
})

// spectra-scenario: announcement-api / 送出之後取消
describe('已經送出的寫入被取消', () => {
  it('新增送出後取消：後端可能已經建立，重新讀取清單；還沒送出就取消的不必', async () => {
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watch('manage'))
    fetchManagePage.mockClear()
    createAnnouncement.mockResolvedValue({ ok: false, reason: 'cancelled' })
    expect(await await run(app, (ctx) => ctx.createAnnouncement(FORM, 'create'))).toEqual({ ok: false, reason: 'cancelled' })
    await settle()
    expect(fetchManagePage).not.toHaveBeenCalled()

    createAnnouncement.mockResolvedValue({ ok: false, reason: 'cancelled', sent: true })
    expect(await await run(app, (ctx) => ctx.createAnnouncement(FORM, 'create'))).toMatchObject({ ok: false, reason: 'cancelled' })
    await settle()
    expect(fetchManagePage).toHaveBeenCalledTimes(1)
  })

  it('編輯送出後取消：重新讀取這一則', async () => {
    const original = item('42', { content: '舊內容' })
    fetchAnnouncement.mockResolvedValue(original)
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    const base = announcementToForm(original)
    updateAnnouncement.mockResolvedValue({ ok: false, reason: 'cancelled', sent: true })
    fetchAnnouncement.mockClear()
    fetchAnnouncement.mockResolvedValue({ ...original, content: '新內容' })
    await await run(app, (ctx) => ctx.updateAnnouncement('42', { ...base, content: '新內容' }, { base }))
    await settle()
    expect(fetchAnnouncement).toHaveBeenCalledTimes(1)
    expect(app.ctx().getAnnouncement('42')?.content).toBe('新內容')
  })
})

// spectra-scenario: announcement-api / 沒有選取的詳情頁籤也跟著重讀
describe('沒有選取的詳情頁籤', () => {
  it('每 30 秒與回到前景時一起重讀：到期或被下架後狀態跟著更新', async () => {
    fetchManagePage.mockResolvedValue(pageOf([item('1')]))
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watch('manage'))
    // 只需要標題的頁籤（沒有選取的詳情）：清單讀過就不另外讀
    await run(app, (ctx) => ctx.watchAnnouncement('1'))
    expect(fetchAnnouncement).not.toHaveBeenCalled()

    // 後端已經把它移到歷史：管理清單不再列出，單則讀到的是已下架
    fetchManagePage.mockResolvedValue(pageOf([]))
    fetchAnnouncement.mockResolvedValue(item('1', { status: 'expired' }))
    await advance(TICK_MS)
    expect(fetchAnnouncement.mock.calls.map(([id]) => id)).toEqual(['1'])
    expect(app.ctx().getAnnouncement('1')?.status).toBe('expired')

    fetchAnnouncement.mockClear()
    await setVisibility('hidden')
    await setVisibility('visible')
    expect(fetchAnnouncement.mock.calls.map(([id]) => id)).toEqual(['1'])
  })
})

describe('後端拒絕管理操作：當下就更新，不等重讀（重讀可能失敗）', () => {
  const original = item('42', { title: '週會改期', content: '舊內容' })
  const base = announcementToForm(original)
  const edited = { ...base, content: '新內容' }
  const GONE = { ok: false, reason: 'unavailable', cause: 'missing' } as const
  const NOT_AUTHOR = { ok: false, reason: 'unavailable', cause: 'forbidden' } as const

  /** 管理員開著公告管理與公告 42 的詳情 */
  async function opened() {
    fetchBoard.mockResolvedValue([original])
    fetchManagePage.mockResolvedValue(pageOf([original]))
    fetchAnnouncement.mockResolvedValue(original)
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    expect(app.ctx().getAnnouncement('42')?.can_manage).toBe(true)
    return app
  }
  /** 之後的重讀都先不回來；回傳讓它們全部斷線的函式 */
  function holdRereads() {
    const item42 = deferred<Announcement | null>()
    const board = deferred<Announcement[]>()
    const page = deferred<api.AnnouncementPage>()
    fetchAnnouncement.mockReturnValue(item42.promise)
    fetchBoard.mockReturnValue(board.promise)
    fetchManagePage.mockReturnValue(page.promise)
    return async () => {
      item42.reject(OFFLINE)
      board.reject(OFFLINE)
      page.reject(OFFLINE)
      await settle()
    }
  }

  // spectra-scenario: announcement-api / 後端拒絕管理操作後重讀失敗
  it('PATCH 回 404 → 重讀斷線：等待中與失敗後都是 missing，取不到舊原文，再按儲存不會多送', async () => {
    const app = await opened()
    updateAnnouncement.mockResolvedValue(GONE)
    const disconnect = holdRereads()
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', edited, { base }))).toMatchObject({ reason: 'unavailable' })
    const check = async () => {
      expect(app.ctx().announcementState('42')).toBe('missing')
      expect(app.ctx().getAnnouncement('42')).toBeUndefined()
      expect(app.ctx().manage.rows).toEqual([])
      expect(app.ctx().board.items).toEqual([])
      expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', edited, { base }))).toEqual({ ok: false, reason: 'unavailable' })
      expect(await await run(app, (ctx) => ctx.unpublishAnnouncement('42'))).toEqual({ ok: false, reason: 'unavailable' })
      expect(await await run(app, (ctx) => ctx.deleteAnnouncement('42'))).toEqual({ ok: false, reason: 'unavailable' })
    }
    await check()
    await disconnect()
    await check()
    expect(updateAnnouncement).toHaveBeenCalledTimes(1)
    expect(endAnnouncement).not.toHaveBeenCalled()
    expect(deleteAnnouncement).not.toHaveBeenCalled()
  })

  // spectra-scenario: announcement-api / 後端拒絕管理操作後重讀失敗
  it('PATCH 回 NOT_AUTHOR → 重讀斷線：內容還看得到，管理權限收回，再按編輯、下架、刪除都不會送出；重新授權後恢復', async () => {
    const app = await opened()
    updateAnnouncement.mockResolvedValue(NOT_AUTHOR)
    const disconnect = holdRereads()
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', edited, { base }))).toMatchObject({ reason: 'unavailable' })
    const check = async () => {
      expect(app.ctx().announcementState('42')).toBe('ready')
      expect(app.ctx().getAnnouncement('42')).toMatchObject({ content: '舊內容', can_manage: false })
      // 清單上的這一則也跟著收回
      expect(app.ctx().manage.rows.map((row) => row.can_manage)).toEqual([false])
      expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', edited, { base }))).toEqual({ ok: false, reason: 'unavailable' })
      expect(await await run(app, (ctx) => ctx.unpublishAnnouncement('42'))).toEqual({ ok: false, reason: 'unavailable' })
      expect(await await run(app, (ctx) => ctx.deleteAnnouncement('42'))).toEqual({ ok: false, reason: 'unavailable' })
    }
    await check()
    await disconnect()
    await check()
    expect(updateAnnouncement).toHaveBeenCalledTimes(1)
    expect(endAnnouncement).not.toHaveBeenCalled()
    expect(deleteAnnouncement).not.toHaveBeenCalled()

    // 後端較晚的成功回應說可以管理：恢復
    fetchAnnouncement.mockResolvedValue(original)
    fetchBoard.mockResolvedValue([original])
    fetchManagePage.mockResolvedValue(pageOf([original]))
    await advance(TICK_MS)
    expect(app.ctx().getAnnouncement('42')?.can_manage).toBe(true)
    updateAnnouncement.mockResolvedValue({ ok: true, updated: { ...original, content: '新內容' } })
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', edited, { base }))).toEqual({ ok: true })
    expect(updateAnnouncement).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['提前下架', endAnnouncement, (ctx: ReturnType<Mounted['ctx']>) => ctx.unpublishAnnouncement('42')],
    ['刪除', deleteAnnouncement, (ctx: ReturnType<Mounted['ctx']>) => ctx.deleteAnnouncement('42')],
  ] as const)('%s被拒絕（404 或 NOT_AUTHOR）→ 重讀斷線：一樣當下更新，不會再送第二次', async (_name, write, action) => {
    for (const [rejection, state] of [
      [NOT_AUTHOR, 'ready'],
      [GONE, 'missing'],
    ] as const) {
      unmountAnnouncements()
      write.mockClear()
      const app = await opened()
      write.mockResolvedValue(rejection)
      const disconnect = holdRereads()
      expect(await await run(app, action)).toMatchObject({ reason: 'unavailable' })
      await disconnect()
      expect(app.ctx().announcementState('42')).toBe(state)
      expect(app.ctx().getAnnouncement('42')?.can_manage ?? false).toBe(false)
      expect(await await run(app, action)).toEqual({ ok: false, reason: 'unavailable' })
      expect(write).toHaveBeenCalledTimes(1)
    }
  })

  // spectra-scenario: announcement-api / 公告管理被拒絕時收回管理權限
  it('公告管理的清單回 403、同時單則重讀斷線：開著的詳情內容留著、管理權限收回，公告區照常；權限恢復後可以操作', async () => {
    const app = await opened()
    fetchManagePage.mockRejectedValue(DENIED)
    fetchAnnouncement.mockRejectedValue(OFFLINE)
    await advance(TICK_MS)
    expect(app.ctx().manage).toMatchObject({ state: 'error', denied: true, rows: [] })
    expect(app.ctx().announcementState('42')).toBe('ready')
    expect(app.ctx().getAnnouncement('42')).toMatchObject({ content: '舊內容', can_manage: false })
    expect(app.ctx().board.items.map((entry) => entry.id)).toEqual(['42'])
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', edited, { base }))).toEqual({ ok: false, reason: 'unavailable' })
    expect(await await run(app, (ctx) => ctx.deleteAnnouncement('42'))).toEqual({ ok: false, reason: 'unavailable' })
    expect(updateAnnouncement).not.toHaveBeenCalled()
    expect(deleteAnnouncement).not.toHaveBeenCalled()

    // 單則繼續斷線：不會自己恢復
    await advance(TICK_MS)
    expect(app.ctx().getAnnouncement('42')?.can_manage).toBe(false)

    fetchManagePage.mockResolvedValue(pageOf([original]))
    fetchAnnouncement.mockResolvedValue(original)
    await advance(TICK_MS)
    expect(app.ctx().manage.state).toBe('ready')
    expect(app.ctx().getAnnouncement('42')?.can_manage).toBe(true)
  })

  it('單純斷線（沒有被拒絕）：寫入失敗後內容與管理權限都不動', async () => {
    const app = await opened()
    updateAnnouncement.mockResolvedValue({ ok: false, reason: 'failed', message: '無法連線到伺服器', uncertain: true })
    const disconnect = holdRereads()
    await run(app, (ctx) => ctx.updateAnnouncement('42', edited, { base }))
    await disconnect()
    expect(app.ctx().announcementState('42')).toBe('ready')
    expect(app.ctx().getAnnouncement('42')).toMatchObject({ content: '舊內容', can_manage: true })
  })
})

describe('詳情更新後，清單用全部條件（含搜尋字）重新判斷，筆數跟著校正', () => {
  const a42 = item('42', { title: 'original 42' })
  const a43 = item('43', { title: 'original 43' })
  const past = (id: string, title: string) => item(id, { title, publishIn: -6000, expireIn: -60 })

  /** 公告管理搜尋 original，讀到 rows；公告 42 的詳情開著 */
  async function searching(rows: Announcement[]) {
    fetchManagePage.mockResolvedValue(pageOf(rows))
    fetchAnnouncement.mockResolvedValue(a42)
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.setManageQuery({ search: 'original' }))
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    expect(app.ctx().manage.rows.map((row) => row.id)).toEqual(rows.map((row) => row.id))
    return app
  }

  // spectra-scenario: announcement-api / 改名後不再符合搜尋
  it('詳情改名後不再符合搜尋：這一則立即從搜尋結果移除，另一則留著；校正失敗時提示，重試成功後恢復', async () => {
    const app = await searching([a42, a43])
    const page = deferred<api.AnnouncementPage>()
    fetchManagePage.mockReturnValue(page.promise)
    fetchAnnouncement.mockResolvedValue({ ...a42, title: 'different' })
    await advance(TICK_MS)
    // 校正還沒回來
    expect(app.ctx().manage).toMatchObject({ state: 'ready', total: 1 })
    expect(app.ctx().manage.rows.map((row) => row.id)).toEqual(['43'])
    expect(app.ctx().manage.outdated).toBeFalsy()

    page.reject(OFFLINE)
    await settle()
    expect(app.ctx().manage).toMatchObject({ state: 'ready', total: 1, outdated: true })
    expect(app.ctx().manage.rows.map((row) => row.id)).toEqual(['43'])

    fetchManagePage.mockResolvedValue(pageOf([a43]))
    await run(app, (ctx) => ctx.reload('manage'))
    expect(app.ctx().manage).toMatchObject({ state: 'ready', total: 1, pageCount: 1 })
    expect(app.ctx().manage.rows.map((row) => row.id)).toEqual(['43'])
    expect(app.ctx().manage.outdated).toBeFalsy()
  })

  // spectra-scenario: announcement-api / 唯一的搜尋結果被移除
  it('唯一的搜尋結果改名、之後又不存在，清單重讀都失敗：不會同時顯示「共 1 筆」和空的清單', async () => {
    const app = await searching([a42])
    fetchManagePage.mockRejectedValue(OFFLINE)
    fetchAnnouncement.mockResolvedValue({ ...a42, title: 'different' })
    await advance(TICK_MS)
    expect(app.ctx().manage).toMatchObject({ state: 'ready', rows: [], total: 0, pageCount: 1, hasAny: true, outdated: true })

    fetchAnnouncement.mockResolvedValue(null)
    await advance(TICK_MS)
    expect(app.ctx().manage).toMatchObject({ state: 'ready', rows: [], total: 0, pageCount: 1, outdated: true })

    // 重試成功：依後端的結果
    fetchManagePage.mockResolvedValue(pageOf([]))
    await run(app, (ctx) => ctx.reload('manage'))
    expect(app.ctx().manage).toMatchObject({ state: 'ready', rows: [], total: 0 })
    expect(app.ctx().manage.outdated).toBeFalsy()
  })

  it('沒有篩選、唯一的公告不存在了而清單重讀失敗：筆數是 0，顯示成沒有任何公告', async () => {
    fetchManagePage.mockResolvedValue(pageOf([a42]))
    fetchAnnouncement.mockResolvedValue(a42)
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    fetchManagePage.mockRejectedValue(OFFLINE)
    fetchAnnouncement.mockResolvedValue(null)
    await advance(TICK_MS)
    expect(app.ctx().manage).toMatchObject({ state: 'ready', rows: [], total: 0, hasAny: false, outdated: true })
  })

  // spectra-scenario: announcement-api / 改名後不再符合搜尋
  it('歷史公告也一樣：改名後不符合搜尋的移除並扣掉筆數，不存在的也移除', async () => {
    const h42 = past('42', 'original 42')
    const h43 = past('43', 'original 43')
    fetchHistoryPage.mockResolvedValue(pageOf([h42, h43]))
    fetchAnnouncement.mockResolvedValue(h42)
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('history'))
    await run(app, (ctx) => ctx.setHistoryQuery({ search: 'original' }))
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    expect(app.ctx().history.total).toBe(2)

    const page = deferred<api.AnnouncementPage>()
    fetchHistoryPage.mockReturnValue(page.promise)
    fetchAnnouncement.mockResolvedValue({ ...h42, title: 'different' })
    await advance(TICK_MS)
    expect(app.ctx().history.rows.map((row) => row.id)).toEqual(['43'])
    expect(app.ctx().history.total).toBe(1)
    page.reject(OFFLINE)
    await settle()
    expect(app.ctx().history).toMatchObject({ state: 'ready', total: 1, outdated: true })

    fetchHistoryPage.mockRejectedValue(OFFLINE)
    fetchAnnouncement.mockResolvedValue(null)
    await advance(TICK_MS)
    expect(app.ctx().history.rows.map((row) => row.id)).toEqual(['43'])
    expect(app.ctx().history.total).toBe(1)

    fetchHistoryPage.mockResolvedValue(pageOf([h43]))
    await run(app, (ctx) => ctx.reload('history'))
    expect(app.ctx().history).toMatchObject({ state: 'ready', total: 1 })
    expect(app.ctx().history.outdated).toBeFalsy()
  })

  // spectra-scenario: announcement-api / 最後一頁清空而重讀失敗
  it('最後一頁唯一的一則不存在了：重讀回來之前是載入中，重讀失敗顯示載入失敗（不是空的清單配上筆數），重試後回到前一頁', async () => {
    const last = item('16')
    fetchManagePage.mockImplementation(async (query: ManageQuery) =>
      query.page === 2 ? { rows: [last], total: 16, page: 2, pageCount: 2 } : pageOf(many(15), 16),
    )
    fetchAnnouncement.mockResolvedValue(last)
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.setManageQuery({ page: 2 }))
    await run(app, (ctx) => ctx.watchAnnouncement('16', { poll: true }))
    expect(app.ctx().manage.rows.map((row) => row.id)).toEqual(['16'])

    const page = deferred<api.AnnouncementPage>()
    fetchManagePage.mockReturnValue(page.promise)
    fetchAnnouncement.mockResolvedValue(null)
    await advance(TICK_MS)
    expect(app.ctx().manage).toMatchObject({ state: 'loading', rows: [] })
    page.reject(OFFLINE)
    await settle()
    expect(app.ctx().manage).toMatchObject({ state: 'error', rows: [] })
    expect(app.ctx().manage.denied).toBeFalsy()

    fetchManagePage.mockImplementation(async (query: ManageQuery) =>
      query.page === 2 ? { rows: [], total: 15, page: 2, pageCount: 1 } : pageOf(many(15), 15),
    )
    await run(app, (ctx) => ctx.reload('manage'))
    expect(app.ctx().manage).toMatchObject({ state: 'ready', total: 15, page: 1, pageCount: 1 })
    expect(app.ctx().manage.rows).toHaveLength(15)
  })
})

describe('被拒絕之前發出的請求晚到：內容照用，管理權限不放回', () => {
  const original = item('42', { title: '週會改期', content: '舊內容' })
  const base = announcementToForm(original)
  const edited = { ...base, content: '新內容' }
  type Ctx = ReturnType<Mounted['ctx']>

  /** 三個寫入方法都回 unavailable，而且沒有發出任何請求 */
  async function expectNoWrites(app: Mounted) {
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', edited, { base }))).toEqual({ ok: false, reason: 'unavailable' })
    expect(await await run(app, (ctx) => ctx.unpublishAnnouncement('42'))).toEqual({ ok: false, reason: 'unavailable' })
    expect(await await run(app, (ctx) => ctx.deleteAnnouncement('42'))).toEqual({ ok: false, reason: 'unavailable' })
    expect(updateAnnouncement).not.toHaveBeenCalled()
    expect(endAnnouncement).not.toHaveBeenCalled()
    expect(deleteAnnouncement).not.toHaveBeenCalled()
  }
  /** 之後的公告區讀取都不回來（不讓較晚發出的成功回應恢復權限） */
  const holdBoard = () => fetchBoard.mockReturnValue(deferred<Announcement[]>().promise)

  // spectra-scenario: announcement-api / 管理清單被拒絕時還沒讀到的公告
  it('管理清單回 403 時公告還沒進快取，較早發出的公告區回應之後才回來：看得到內容，不能管理；拒絕後發出的讀取說可以才恢復', async () => {
    const board = deferred<Announcement[]>()
    fetchBoard.mockReturnValue(board.promise)
    fetchManagePage.mockRejectedValue(DENIED)
    fetchAnnouncement.mockRejectedValue(OFFLINE)
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    expect(app.ctx().manage.denied).toBe(true)
    expect(app.ctx().getAnnouncement('42')).toBeUndefined()

    holdBoard()
    board.resolve([original])
    await settle()
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    const check = async () => {
      expect(app.ctx().board.items.map((entry) => [entry.id, entry.can_manage])).toEqual([['42', false]])
      expect(app.ctx().getAnnouncement('42')).toMatchObject({ content: '舊內容', can_manage: false })
      await expectNoWrites(app)
    }
    await check()
    // 單則重讀繼續斷線
    await advance(TICK_MS)
    await check()

    // 管理清單還在回 403 時，單則讀取說可以管理也不算（它比這一輪的 403 早發出）
    fetchAnnouncement.mockResolvedValue(original)
    await advance(TICK_MS)
    await check()

    // 管理清單不再拒絕，之後發出的單則讀取成功而且說可以管理：恢復
    fetchManagePage.mockResolvedValue(pageOf([original]))
    await advance(TICK_MS)
    expect(app.ctx().getAnnouncement('42')?.can_manage).toBe(true)
  })

  // spectra-scenario: announcement-api / 已經收回權限之後再被拒絕一次
  it('權限已經收回，之後發出的公告區讀取還沒回來時管理清單又回 403：那個公告區回應回來也不恢復', async () => {
    fetchBoard.mockResolvedValue([original])
    fetchManagePage.mockResolvedValue(pageOf([original]))
    fetchAnnouncement.mockResolvedValue(original)
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    fetchBoard.mockResolvedValue([])
    fetchManagePage.mockRejectedValue(DENIED)
    fetchAnnouncement.mockRejectedValue(OFFLINE)
    // 第一次 403：收回
    await advance(TICK_MS)
    expect(app.ctx().getAnnouncement('42')?.can_manage).toBe(false)
    // 收回之後才發出公告區的讀取，停著
    const board = deferred<Announcement[]>()
    fetchBoard.mockReturnValue(board.promise)
    await run(app, (ctx) => ctx.reload('board'))
    // 第二次 403，之後才放行剛才的公告區回應
    await run(app, (ctx) => ctx.reload('manage'))
    expect(app.ctx().manage.denied).toBe(true)
    holdBoard()
    board.resolve([original])
    await settle()
    expect(app.ctx().board.items.map((entry) => entry.id)).toEqual(['42'])
    expect(app.ctx().getAnnouncement('42')).toMatchObject({ content: '舊內容', can_manage: false })
    await expectNoWrites(app)
    await advance(TICK_MS)
    expect(app.ctx().getAnnouncement('42')?.can_manage).toBe(false)
    await expectNoWrites(app)
  })

  it('儲存送出後管理清單回 403，儲存的成功回應才回來：新內容採用，管理權限不放回', async () => {
    fetchBoard.mockResolvedValue([original])
    fetchManagePage.mockResolvedValue(pageOf([original]))
    fetchAnnouncement.mockResolvedValue(original)
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    const patch = deferred<Awaited<ReturnType<typeof api.updateAnnouncement>>>()
    updateAnnouncement.mockReturnValue(patch.promise)
    const saving = await begin(app, (ctx) => ctx.updateAnnouncement('42', edited, { base }))
    holdBoard()
    fetchManagePage.mockRejectedValue(DENIED)
    fetchAnnouncement.mockRejectedValue(OFFLINE)
    await run(app, (ctx) => ctx.reload('manage'))
    expect(app.ctx().getAnnouncement('42')?.can_manage).toBe(false)
    // 儲存之後的重讀都停著（不讓再一次的 403 把權限收回，要看的是儲存的回應本身）
    fetchManagePage.mockReturnValue(deferred<api.AnnouncementPage>().promise)
    fetchAnnouncement.mockReturnValue(deferred<Announcement | null>().promise)
    patch.resolve({ ok: true, updated: { ...original, content: '新內容' } })
    expect(await saving.result).toEqual({ ok: true })
    await settle()
    expect(app.ctx().getAnnouncement('42')).toMatchObject({ content: '新內容', can_manage: false })
  })

  it.each([
    ['提前下架', endAnnouncement, (ctx: Ctx) => ctx.unpublishAnnouncement('42')],
    ['刪除', deleteAnnouncement, (ctx: Ctx) => ctx.deleteAnnouncement('42')],
  ] as const)('還沒讀到的公告%s被回 NOT_AUTHOR，較早發出的單則讀取之後才回來：看得到內容，不能管理', async (_name, write, action) => {
    const detail = deferred<Announcement | null>()
    // 只有第一次單則讀取會回來；被拒絕之後的重讀都停著
    fetchAnnouncement.mockReturnValueOnce(detail.promise).mockReturnValue(deferred<Announcement | null>().promise)
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    write.mockResolvedValue({ ok: false, reason: 'unavailable', cause: 'forbidden' })
    expect(await await run(app, action)).toMatchObject({ reason: 'unavailable' })
    detail.resolve(original)
    await settle()
    expect(app.ctx().getAnnouncement('42')).toMatchObject({ content: '舊內容', can_manage: false })
    expect(await await run(app, action)).toEqual({ ok: false, reason: 'unavailable' })
    expect(write).toHaveBeenCalledTimes(1)
  })

  // spectra-scenario: announcement-api / 拒絕紀錄依登入者分開
  it('換了登入者：前一位的拒絕紀錄不影響這一位，前一位晚到的 403 也不算', async () => {
    const board = deferred<Announcement[]>()
    const lateDenial = deferred<api.AnnouncementPage>()
    fetchManagePage.mockRejectedValue(DENIED)
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    expect(app.ctx().manage.denied).toBe(true)
    // 管理員又發出一次管理清單（還沒回來）就換人
    fetchManagePage.mockReturnValue(lateDenial.promise)
    await run(app, (ctx) => ctx.reload('manage'))
    fetchBoard.mockReturnValue(board.promise)
    fetchManagePage.mockResolvedValue(pageOf([]))
    await app.setUser(CHEN)
    lateDenial.reject(DENIED)
    await settle()
    board.resolve([original])
    await settle()
    expect(app.ctx().getAnnouncement('42')?.can_manage).toBe(true)
    expect(app.ctx().manage.denied).toBeFalsy()
  })
})

describe.each([
  ['公告管理', 'manage'],
  ['歷史公告', 'history'],
] as const)('%s：有公告被移除之後，後端確認之前不提供頁碼', (_name, scope) => {
  const fetchPage = (scope === 'manage' ? fetchManagePage : fetchHistoryPage) as unknown as Mock<
    (query: { page: number }) => Promise<api.AnnouncementPage>
  >
  const rowsOf = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      item(String(index + 1), { title: `original ${index + 1}`, ...(scope === 'history' ? { publishIn: -6000, expireIn: -60 } : {}) }),
    )
  /** 後端照頁碼回傳 all 裡的那一頁（每頁 15 筆） */
  const serve = (all: Announcement[]) =>
    fetchPage.mockImplementation(async ({ page }) => ({
      rows: all.slice((page - 1) * 15, page * 15),
      total: all.length,
      page,
      pageCount: Math.max(1, Math.ceil(all.length / 15)),
    }))
  const setQuery = (ctx: ReturnType<Mounted['ctx']>, patch: { page?: number; search?: string }) =>
    scope === 'manage' ? ctx.setManageQuery(patch) : ctx.setHistoryQuery(patch)

  /** 搜尋 original 共 count 筆，第 1 頁的公告 1 改名後不再符合；清單的校正請求先停著 */
  async function renamed(count: number) {
    const all = rowsOf(count)
    serve(all)
    fetchAnnouncement.mockResolvedValue(all[0])
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch(scope))
    await run(app, (ctx) => setQuery(ctx, { search: 'original' }))
    await run(app, (ctx) => ctx.watchAnnouncement('1', { poll: true }))
    const view = () => app.ctx()[scope]
    expect(view()).toMatchObject({ state: 'ready', total: count, pageCount: 2 })
    expect(view().pagingPending).toBeFalsy()

    const correction = deferred<api.AnnouncementPage>()
    fetchPage.mockReturnValue(correction.promise)
    fetchAnnouncement.mockResolvedValue({ ...all[0], title: 'different' })
    await advance(TICK_MS)
    return { app, view, correction, rest: all.slice(1) }
  }

  // spectra-scenario: announcement-api / 移除後分頁還沒確認
  it('16 → 15 筆：校正等待中與斷線後都不提供頁碼，其餘 14 則與提示留著；重試成功後只剩 1 頁', async () => {
    const { app, view, correction, rest } = await renamed(16)
    expect(view()).toMatchObject({ state: 'ready', total: 15, pagingPending: true })
    expect(view().rows).toHaveLength(14)
    correction.reject(OFFLINE)
    await settle()
    expect(view()).toMatchObject({ state: 'ready', total: 15, outdated: true, pagingPending: true })
    expect(view().rows).toHaveLength(14)

    serve(rest)
    await run(app, (ctx) => ctx.reload(scope))
    expect(view()).toMatchObject({ state: 'ready', total: 15, page: 1, pageCount: 1 })
    expect(view().rows).toHaveLength(15)
    expect(view().pagingPending).toBeFalsy()
    expect(view().outdated).toBeFalsy()
  })

  it('17 → 16 筆：校正成功後第 2 頁照常可用', async () => {
    const { app, view, correction, rest } = await renamed(17)
    expect(view()).toMatchObject({ state: 'ready', total: 16, pagingPending: true })
    serve(rest)
    correction.resolve({ rows: rest.slice(0, 15), total: 16, page: 1, pageCount: 2 })
    await settle()
    expect(view()).toMatchObject({ state: 'ready', total: 16, page: 1, pageCount: 2 })
    expect(view().pagingPending).toBeFalsy()
    await run(app, (ctx) => setQuery(ctx, { page: 2 }))
    expect(view()).toMatchObject({ state: 'ready', page: 2, pageCount: 2 })
    expect(view().rows.map((row) => row.id)).toEqual(['17'])
  })
})
