// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
  it('到了下架時間的公告，30 秒內從管理列表消失（不必等後端）', async () => {
    const soon = item('1', { expireIn: 0.2 })
    fetchManagePage.mockResolvedValue(pageOf([soon, item('2')]))
    const app = await mountAnnouncements(ADMIN)
    await run(app, (ctx) => ctx.watch('manage'))
    expect(app.ctx().manage.rows).toHaveLength(2)
    // 後端的回應還停在舊的（模擬下一次讀取還沒回來）
    fetchManagePage.mockReturnValue(new Promise(() => {}))
    await advance(TICK_MS)
    expect(app.ctx().manage.rows.map((entry) => entry.id)).toEqual(['2'])
    expect(app.ctx().manage.total).toBe(1)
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

  it('後端說不存在是 missing，最後讀到的內容仍保留；之後的讀取失敗不改變已知的狀態', async () => {
    fetchAnnouncement.mockResolvedValue(item('42'))
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watchAnnouncement('42', { poll: true }))
    fetchAnnouncement.mockResolvedValue(null)
    await advance(TICK_MS)
    expect(app.ctx().announcementState('42')).toBe('missing')
    expect(app.ctx().getAnnouncement('42')?.id).toBe('42')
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

  it('清單讀過的公告，只需要標題的頁籤不另外讀；目前所在的詳情才定時重讀', async () => {
    fetchManagePage.mockResolvedValue(pageOf([item('1'), item('2')]))
    const app = await mountAnnouncements(CHEN)
    await run(app, (ctx) => ctx.watch('manage'))
    await run(app, (ctx) => ctx.watchAnnouncement('1'))
    expect(fetchAnnouncement).not.toHaveBeenCalled()
    expect(app.ctx().announcementState('1')).toBe('ready')
    await run(app, (ctx) => ctx.watchAnnouncement('2', { poll: true }))
    fetchAnnouncement.mockClear()
    await advance(TICK_MS)
    expect(fetchAnnouncement.mock.calls.map(([id]) => id)).toEqual(['2'])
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

describe('寫入', () => {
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

  it('編輯：沒讀到這則公告回 unavailable；這台電腦的時間已過下架時間回 expired；已取消回 cancelled', async () => {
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
    vi.setSystemTime(new Date(NOW.getTime() + 2 * 60_000))
    expect(await await run(app, (ctx) => ctx.updateAnnouncement('42', announcementToForm(original)))).toEqual({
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
