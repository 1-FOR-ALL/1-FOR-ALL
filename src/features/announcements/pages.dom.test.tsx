// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { ApiError } from '../../lib/api/client'
import * as api from './api'
import { TICK_MS } from './ApiAnnouncementsProvider'
import { DEFAULT_MANAGE_QUERY, type ManageQuery } from './announcementsContext'
import { toLocalInputValue } from './format'
import {
  announcement,
  buttonNamed,
  cardTitles,
  click,
  deferred,
  hasButton,
  historyRows,
  mountAnnouncements,
  pageText,
  search,
  settle,
  typeInto,
  unmountAnnouncements,
  userOf,
} from './test/mountAnnouncements'
import type { Announcement } from './types'

/*
 * 頁面的行為。前半是示範模式（沒有設定後端網址）：改用新的資料層介面之後，種子資料的筆數與畫面不變。
 * 後半是後端模式：讀取中與讀取失敗的畫面、後端拒絕或連不上時的提示、詳情依 id 讀取。
 * 後端的回應由 ./api 的假函式提供（各種回應怎麼轉成結果在 api.test.ts 驗證）。
 */

vi.mock('./api', async (original) => {
  const actual = await original<typeof import('./api')>()
  return {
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
const WANG = userOf(9)
const YANG = userOf(11)
const OFFLINE = new ApiError(0, '無法連線到伺服器')
const UNCERTAIN = '，無法確認是否已經完成，請先查看目前的公告，再決定要不要重試'
const TOMORROW = toLocalInputValue(new Date(NOW.getTime() + 86_400_000))

const item = (id: string, overrides: Parameters<typeof announcement>[2] = {}) => announcement(id, NOW, overrides)
const many = (count: number) => Array.from({ length: count }, (_, index) => item(String(index + 1)))
const pageOf = (rows: Announcement[], total = rows.length): api.AnnouncementPage => ({
  rows,
  total,
  page: 1,
  pageCount: Math.max(1, Math.ceil(total / 15)),
})

/** 以欄位標題找輸入框（標題可能帶 🔒） */
function field(label: string): HTMLInputElement | HTMLTextAreaElement {
  const found = [...document.body.querySelectorAll('label')].find((element) => element.textContent?.trim().startsWith(label))
  const input = found?.htmlFor ? document.getElementById(found.htmlFor) : null
  if (!(input instanceof HTMLInputElement) && !(input instanceof HTMLTextAreaElement)) throw new Error(`找不到欄位「${label}」`)
  return input
}

const tabNamed = (name: string) => {
  const found = [...document.body.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent?.trim() === name)
  if (!found) throw new Error(`找不到頁籤「${name}」`)
  return found
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
  await settle()
}

function useFakeClock() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  sessionStorage.clear()
}

afterEach(() => {
  unmountAnnouncements()
  vi.clearAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('示範模式：畫面和修改前相同', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    useFakeClock()
  })

  it('新增公告：時間選擇器照舊用這台電腦的時間限制最早可選的時間', async () => {
    const app = await mountAnnouncements(ADMIN, '/announcements/manage/new')
    expect(app.ctx().trustLocalClock).toBe(true)
    expect(field('下架時間').getAttribute('min')).toBe(toLocalInputValue(NOW))
  })

  // spectra-scenario: announcement-api / 沒有設定後端網址時維持示範模式
  it('公告管理：管理員看到種子資料 18 筆（第 1 頁 15 張卡片），沒有發出任何請求', async () => {
    await mountAnnouncements(ADMIN, '/announcements/manage')
    expect(pageText()).toContain('共 18 筆')
    expect(cardTitles()).toHaveLength(15)
    await click(buttonNamed('下一頁'))
    expect(cardTitles()).toHaveLength(3)
    for (const call of [fetchBoard, fetchManagePage, fetchHistoryPage, fetchAnnouncement]) expect(call).not.toHaveBeenCalled()
    expect(localStorage.getItem('eip.announcements')).not.toBeNull()
  })

  it('組合篩選與搜尋：排程中 4 筆；搜尋只留標題符合的；查無結果可以清除搜尋', async () => {
    await mountAnnouncements(ADMIN, '/announcements/manage')
    await click(buttonNamed('下一頁'))
    await click(buttonNamed('排程中'))
    // 改篩選後回到第 1 頁
    expect(pageText()).toContain('共 4 筆')
    expect(cardTitles()).toHaveLength(4)

    await click(buttonNamed('全部'))
    await search('健康')
    expect(pageText()).toContain('｜搜尋「健康」')
    expect(cardTitles().length).toBeGreaterThan(0)
    expect(cardTitles().every((title) => title.includes('健康'))).toBe(true)

    await search('尾牙餐廳')
    expect(pageText()).toContain('共 0 筆｜搜尋「尾牙餐廳」')
    expect(pageText()).toContain('查無符合「尾牙餐廳」的公告')
    expect(pageText()).not.toContain('目前沒有公告')
    await click(buttonNamed('清除搜尋'))
    expect(pageText()).toContain('共 18 筆')
  })

  it('歷史公告：管理員 20 筆（第 2 頁 5 列）；陳志豪 5 筆；楊淑芬沒有歷史', async () => {
    const app = await mountAnnouncements(ADMIN, '/announcements/manage/history')
    expect(pageText()).toContain('共 20 筆')
    expect(historyRows()).toBe(15)
    await click(buttonNamed('下一頁'))
    expect(historyRows()).toBe(5)

    await app.setUser(CHEN)
    expect(pageText()).toContain('共 5 筆')
    expect(historyRows()).toBe(5)
    expect(pageText()).not.toContain('張雅婷')

    await app.setUser(YANG)
    expect(pageText()).toContain('還沒有歷史公告')
  })

  it('歷史公告：點一列開重新發布視窗，帶入原公告的內容；換了登入者就關閉', async () => {
    const app = await mountAnnouncements(CHEN, '/announcements/manage/history')
    const row = document.body.querySelector<HTMLElement>('button[role="row"]')
    const title = row?.querySelector('[role="cell"]')?.textContent ?? ''
    await click(row!)
    expect(pageText()).toContain('重新發布公告')
    expect((field('標題') as HTMLInputElement).value).toBe(title)
    await app.setUser(ADMIN)
    expect(pageText()).not.toContain('重新發布公告')
  })

  it('公告區：員工看到全公司與自己部門的頁籤，只列已發布的公告', async () => {
    const app = await mountAnnouncements(WANG, '/announcements')
    expect(tabNamed('全公司公告')).toBeDefined()
    expect(tabNamed('業務部')).toBeDefined()
    const published = app
      .ctx()
      .board.items.filter(
        (entry) => entry.status === 'published' && Date.parse(entry.expire_at) > NOW.getTime() && entry.scope === 'company',
      )
    expect(pageText()).toContain(`共 ${published.length} 筆`)
  })

  it('公告詳情：看不到的公告回到列表；排程中的公告有編輯與刪除、沒有提前下架', async () => {
    const probe = await mountAnnouncements(ADMIN)
    const all = probe.ctx().board.items
    const finance = all.find((entry) => entry.scope === 'department' && entry.department_id === 'finance' && entry.status === 'published')
    const scheduled = all.find((entry) => entry.status === 'scheduled')
    if (!finance || !scheduled) throw new Error('種子資料缺少測試需要的公告')

    const chen = await mountAnnouncements(CHEN, `/announcements/manage/${finance.id}`)
    expect(chen.path()).toBe('/announcements/manage')

    const admin = await mountAnnouncements(ADMIN, `/announcements/manage/${scheduled.id}`)
    expect(admin.path()).toBe(`/announcements/manage/${scheduled.id}`)
    expect(pageText()).toContain(scheduled.title)
    expect(hasButton('編輯')).toBe(true)
    expect(hasButton('刪除')).toBe(true)
    expect(hasButton('提前下架')).toBe(false)
  })

  it('公告詳情：主管打開別人建立的公告，沒有管理按鈕；自己的公告提前下架後移到歷史', async () => {
    const probe = await mountAnnouncements(ADMIN)
    const all = probe.ctx().board.items
    const others = all.find((entry) => entry.scope === 'company' && entry.status === 'published' && entry.created_by !== CHEN.id)
    const own = all.find((entry) => entry.status === 'published' && entry.created_by === CHEN.id)
    if (!others || !own) throw new Error('種子資料缺少測試需要的公告')

    await mountAnnouncements(CHEN, `/announcements/manage/${others.id}`)
    expect(pageText()).toContain(others.title)
    expect(hasButton('編輯')).toBe(false)

    const app = await mountAnnouncements(CHEN, `/announcements/manage/${own.id}`)
    await click(buttonNamed('提前下架'))
    await click(buttonNamed('確認下架'))
    expect(pageText()).toContain('✓ 公告已下架')
    await click(buttonNamed('確定'))
    expect(app.path()).toBe('/announcements/manage')
    expect(app.ctx().history.total).toBe(6)
  })
})

describe('後端模式', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    useFakeClock()
    fetchBoard.mockResolvedValue([])
    fetchManagePage.mockResolvedValue(pageOf([]))
    fetchHistoryPage.mockResolvedValue(pageOf([]))
    fetchAnnouncement.mockResolvedValue(null)
  })

  describe('公告區', () => {
    // spectra-scenario: announcement-api / 讀到之前
    it('讀到之前顯示「載入中…」，沒有卡片也沒有筆數', async () => {
      fetchBoard.mockReturnValue(new Promise(() => {}))
      await mountAnnouncements(WANG, '/announcements')
      expect(pageText()).toContain('載入中…')
      expect(pageText()).not.toContain('共 0 筆')
      expect(pageText()).not.toContain('目前沒有公告')
    })

    // spectra-scenario: announcement-api / 讀到之後依頁籤顯示
    it('讀到之後依內容頁籤顯示後端的公告', async () => {
      fetchBoard.mockResolvedValue([
        item('1'),
        item('2'),
        item('3'),
        item('4', { scope: 'department', department_id: 'sales' }),
        item('5', { scope: 'department', department_id: 'sales' }),
      ])
      await mountAnnouncements(WANG, '/announcements')
      expect(pageText()).toContain('共 3 筆')
      expect(cardTitles()).toEqual(['公告 1', '公告 2', '公告 3'])
      await click(tabNamed('業務部'))
      expect(pageText()).toContain('共 2 筆')
    })

    // spectra-scenario: announcement-api / 讀取失敗後重新載入
    it('讀取失敗顯示「公告載入失敗」，重新載入後顯示公告', async () => {
      fetchBoard.mockRejectedValue(OFFLINE)
      await mountAnnouncements(WANG, '/announcements')
      expect(pageText()).toContain('公告載入失敗')
      fetchBoard.mockResolvedValue([item('1'), item('2'), item('3')])
      await click(buttonNamed('重新載入'))
      expect(pageText()).not.toContain('公告載入失敗')
      expect(cardTitles()).toHaveLength(3)
    })

    // spectra-scenario: announcement-api / 後端拒絕讀取清單
    it('讀到之後後端回 403：卡片清掉，顯示沒有權限（不是請檢查網路連線）', async () => {
      fetchBoard.mockResolvedValue([item('1', { title: '尾牙報名' })])
      await mountAnnouncements(WANG, '/announcements')
      expect(cardTitles()).toEqual(['尾牙報名'])
      fetchBoard.mockRejectedValue(new ApiError(403, 'Forbidden'))
      await advance(TICK_MS)
      expect(cardTitles()).toEqual([])
      expect(pageText()).not.toContain('尾牙報名')
      expect(pageText()).toContain('沒有權限查看公告')
      expect(pageText()).not.toContain('請檢查網路連線')
    })

    it('網址指定的公告：清單讀到之前不清掉網址，讀到後打開詳情', async () => {
      const pending = deferred<Announcement[]>()
      fetchBoard.mockReturnValue(pending.promise)
      const app = await mountAnnouncements(WANG, '/announcements?announcement=2')
      expect(app.path()).toBe('/announcements?announcement=2')
      pending.resolve([item('1'), item('2', { title: '年終聚餐', content: '12/30 晚上六點' })])
      await settle()
      expect(pageText()).toContain('12/30 晚上六點')
    })
  })

  describe('公告管理', () => {
    // spectra-scenario: announcement-api / 設定後端網址時讀後端
    // spectra-scenario: announcement-api / 筆數與頁數來自後端
    it('顯示後端回傳的那一頁，筆數與頁數用後端的；不寫入瀏覽器', async () => {
      fetchManagePage.mockResolvedValue(pageOf(many(15), 31))
      await mountAnnouncements(CHEN, '/announcements/manage')
      expect(cardTitles()).toHaveLength(15)
      expect(pageText()).toContain('共 31 筆')
      expect(hasButton('3')).toBe(true)
      expect(hasButton('4')).toBe(false)
      expect(localStorage.getItem('eip.announcements')).toBeNull()

      await click(buttonNamed('3'))
      expect(fetchManagePage.mock.lastCall?.[0]).toEqual({ ...DEFAULT_MANAGE_QUERY, page: 3 })
    })

    it('讀到之前顯示「載入中…」，不顯示空狀態', async () => {
      fetchManagePage.mockReturnValue(new Promise(() => {}))
      await mountAnnouncements(CHEN, '/announcements/manage')
      expect(pageText()).toContain('載入中…')
      expect(pageText()).not.toContain('目前沒有公告')
    })

    // spectra-scenario: announcement-api / 搜尋結果回來之前
    it('搜尋結果回來之前不顯示原本的卡片與筆數，搜尋框保留輸入的文字', async () => {
      fetchManagePage.mockResolvedValue(pageOf(many(15), 18))
      await mountAnnouncements(ADMIN, '/announcements/manage')
      expect(pageText()).toContain('共 18 筆')

      const pending = deferred<api.AnnouncementPage>()
      fetchManagePage.mockReturnValue(pending.promise)
      await search('健康')
      expect(pageText()).toContain('載入中…')
      expect(pageText()).not.toContain('共 18 筆')
      expect(cardTitles()).toEqual([])
      expect(document.body.querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe('健康')
      expect(fetchManagePage.mock.lastCall?.[0]).toEqual({ ...DEFAULT_MANAGE_QUERY, search: '健康' })

      pending.resolve(pageOf([item('9', { title: '健康檢查' })]))
      await settle()
      expect(pageText()).toContain('共 1 筆｜搜尋「健康」')
      expect(cardTitles()).toEqual(['健康檢查'])
    })

    // spectra-scenario: announcement-api / 新條件讀取失敗
    it('翻頁讀取失敗顯示「公告載入失敗」，重新載入後顯示那一頁', async () => {
      fetchManagePage.mockResolvedValue(pageOf(many(15), 31))
      await mountAnnouncements(ADMIN, '/announcements/manage')
      fetchManagePage.mockRejectedValueOnce(OFFLINE)
      await click(buttonNamed('2'))
      expect(pageText()).toContain('公告載入失敗')
      expect(cardTitles()).toEqual([])

      fetchManagePage.mockResolvedValue({ rows: [item('16'), item('17')], total: 31, page: 2, pageCount: 3 })
      await click(buttonNamed('重新載入'))
      expect(cardTitles()).toEqual(['公告 16', '公告 17'])
    })

    // spectra-scenario: announcement-api / 篩選後沒有結果但其實有公告
    it('搜尋沒有結果但其實有公告：顯示查無符合，不顯示「目前沒有公告」', async () => {
      fetchManagePage.mockImplementation(async (query: ManageQuery) => (query.search ? pageOf([]) : pageOf(many(15), 18)))
      await mountAnnouncements(ADMIN, '/announcements/manage')
      await search('尾牙餐廳')
      expect(pageText()).toContain('共 0 筆｜搜尋「尾牙餐廳」')
      expect(pageText()).toContain('查無符合「尾牙餐廳」的公告')
      expect(pageText()).not.toContain('目前沒有公告')
    })

    // spectra-scenario: announcement-api / 完全沒有公告
    it('完全沒有公告：顯示空狀態與新增按鈕', async () => {
      await mountAnnouncements(CHEN, '/announcements/manage')
      expect(pageText()).toContain('目前沒有公告')
      expect(pageText()).toContain('點下方按鈕，發布第一則公告')
    })

    it('狀態篩選按鈕把條件交給後端', async () => {
      fetchManagePage.mockResolvedValue(pageOf(many(3)))
      await mountAnnouncements(ADMIN, '/announcements/manage')
      await click(buttonNamed('排程中'))
      expect(fetchManagePage.mock.lastCall?.[0]).toEqual({ ...DEFAULT_MANAGE_QUERY, status: 'scheduled' })
    })
  })

  describe('歷史公告', () => {
    const past = (id: string, overrides: Partial<Announcement> = {}) => item(id, { publishIn: -6000, expireIn: -60, ...overrides })

    // spectra-scenario: announcement-api / 主管只看到後端回傳的歷史
    it('顯示後端回傳的列與筆數', async () => {
      fetchHistoryPage.mockResolvedValue(pageOf([past('1'), past('2'), past('3'), past('4'), past('5')], 5))
      await mountAnnouncements(CHEN, '/announcements/manage/history')
      expect(historyRows()).toBe(5)
      expect(pageText()).toContain('共 5 筆')
      // 建立者用後端回傳的姓名
      expect(pageText()).toContain('林雅婷')
    })

    // spectra-scenario: announcement-api / 沒有歷史
    it('沒有歷史：顯示空狀態', async () => {
      await mountAnnouncements(YANG, '/announcements/manage/history')
      expect(pageText()).toContain('還沒有歷史公告')
    })

    it('讀到之前顯示「載入中…」；讀取失敗可以重新載入', async () => {
      fetchHistoryPage.mockRejectedValueOnce(OFFLINE)
      await mountAnnouncements(CHEN, '/announcements/manage/history')
      expect(pageText()).toContain('公告載入失敗')
      expect(pageText()).not.toContain('還沒有歷史公告')
      fetchHistoryPage.mockResolvedValue(pageOf([past('1')]))
      await click(buttonNamed('重新載入'))
      expect(historyRows()).toBe(1)
    })

    // spectra-scenario: announcement-api / 重新發布建立新公告
    it('重新發布：用那一列的內容建立新公告，原本那列還在', async () => {
      const original = past('7', { title: '消防演練', content: '請準時集合' })
      fetchHistoryPage.mockResolvedValue(pageOf([original]))
      await mountAnnouncements(ADMIN, '/announcements/manage/history')
      await click(document.body.querySelector<HTMLElement>('button[role="row"]')!)
      expect((field('標題') as HTMLInputElement).value).toBe('消防演練')
      await typeInto(field('新的下架時間'), TOMORROW)

      createAnnouncement.mockResolvedValue({ ok: true, created: item('70', { title: '消防演練' }) })
      await click(buttonNamed('重新發布'))
      expect(createAnnouncement).toHaveBeenCalledTimes(1)
      expect(createAnnouncement.mock.calls[0][0]).toMatchObject({
        title: '消防演練',
        content: '請準時集合',
        publish_mode: 'now',
        expire_at: TOMORROW,
      })
      expect(pageText()).toContain('✓ 公告已重新發布')
      expect(pageText()).toContain('已建立新公告並立即發布')
      await click(buttonNamed('確定'))
      expect(historyRows()).toBe(1)
    })

    // spectra-scenario: announcement-api / 寫入期間表單鎖定
    it('重新發布的結果回來之前：欄位與按鈕停用並顯示「發布中…」', async () => {
      fetchHistoryPage.mockResolvedValue(pageOf([past('7', { title: '消防演練' })]))
      await mountAnnouncements(ADMIN, '/announcements/manage/history')
      await click(document.body.querySelector<HTMLElement>('button[role="row"]')!)
      await typeInto(field('新的下架時間'), TOMORROW)
      const publishing = deferred<Awaited<ReturnType<typeof api.createAnnouncement>>>()
      createAnnouncement.mockReturnValue(publishing.promise)
      await click(buttonNamed('重新發布'))
      expect(buttonNamed('發布中…').disabled).toBe(true)
      expect(field('標題').disabled).toBe(true)
      expect(field('內文').disabled).toBe(true)
      await click(buttonNamed('發布中…'))
      expect(createAnnouncement).toHaveBeenCalledTimes(1)
      publishing.resolve({ ok: false, reason: 'failed', message: '沒有權限執行這個操作' })
      await settle()
      expect(buttonNamed('重新發布').disabled).toBe(false)
      expect(field('標題').disabled).toBe(false)
    })

    it('重新發布時後端沒有完成：訊息顯示在視窗裡，表單內容保留', async () => {
      fetchHistoryPage.mockResolvedValue(pageOf([past('7', { title: '消防演練' })]))
      await mountAnnouncements(ADMIN, '/announcements/manage/history')
      await click(document.body.querySelector<HTMLElement>('button[role="row"]')!)
      await typeInto(field('新的下架時間'), TOMORROW)
      createAnnouncement.mockResolvedValue({ ok: false, reason: 'failed', message: '沒有權限執行這個操作' })
      await click(buttonNamed('重新發布'))
      expect(pageText()).toContain('沒有權限執行這個操作')
      expect((field('標題') as HTMLInputElement).value).toBe('消防演練')
    })
  })

  describe('公告詳情', () => {
    // spectra-scenario: announcement-api / 用網址直接打開詳情
    it('讀到之前顯示「載入中…」且頁籤還在，讀到後顯示內容', async () => {
      const pending = deferred<Announcement | null>()
      fetchAnnouncement.mockReturnValue(pending.promise)
      const app = await mountAnnouncements(CHEN, '/announcements/manage/42')
      expect(pageText()).toContain('載入中…')
      expect(app.path()).toBe('/announcements/manage/42')
      expect(app.tabs()?.some((tab) => tab.id === 'detail:42')).toBe(true)
      expect(fetchAnnouncement).toHaveBeenCalledWith('42')

      pending.resolve(item('42', { title: '週會改期', content: '改到週四下午' }))
      await settle()
      expect(pageText()).toContain('週會改期')
      expect(pageText()).toContain('改到週四下午')
      expect(app.tabs()?.find((tab) => tab.id === 'detail:42')?.label).toContain('週會改期')
    })

    // spectra-scenario: announcement-api / 公告已不存在
    it('後端說不存在：關閉頁籤回到列表', async () => {
      fetchAnnouncement.mockResolvedValue(null)
      const app = await mountAnnouncements(CHEN, '/announcements/manage/42')
      expect(app.path()).toBe('/announcements/manage')
    })

    it('讀到的公告已下架：關閉頁籤回到列表', async () => {
      fetchAnnouncement.mockResolvedValue(item('42', { publishIn: -600, expireIn: -5 }))
      const app = await mountAnnouncements(ADMIN, '/announcements/manage/42')
      expect(app.path()).toBe('/announcements/manage')
    })

    // spectra-scenario: announcement-api / 讀取失敗時不關閉頁籤
    it('讀取失敗：顯示「公告載入失敗」，頁籤還在；重新載入後顯示內容', async () => {
      fetchAnnouncement.mockRejectedValue(OFFLINE)
      const app = await mountAnnouncements(CHEN, '/announcements/manage/42')
      expect(pageText()).toContain('公告載入失敗')
      expect(app.path()).toBe('/announcements/manage/42')
      fetchAnnouncement.mockResolvedValue(item('42', { title: '週會改期' }))
      await click(buttonNamed('重新載入'))
      expect(pageText()).toContain('週會改期')
    })

    // spectra-scenario: announcement-api / 別人的公告不顯示管理按鈕
    // spectra-scenario: announcement-api / 公告已不存在或已看不到時不留舊內容
    it('成功 → 403 或 404：不再顯示原本的內容，開著的確認視窗關閉，頁籤關閉回到列表', async () => {
      fetchAnnouncement.mockResolvedValue(item('42', { title: '週會改期', content: '改到週四下午' }))
      const app = await mountAnnouncements(ADMIN, '/announcements/manage/42')
      await click(buttonNamed('刪除'))
      expect(pageText()).toContain('刪除此公告？')
      fetchAnnouncement.mockResolvedValue(null)
      await advance(TICK_MS)
      expect(pageText()).not.toContain('刪除此公告？')
      expect(pageText()).not.toContain('改到週四下午')
      expect(app.path()).toBe('/announcements/manage')
      expect(deleteAnnouncement).not.toHaveBeenCalled()
    })

    it('成功 → 後端說已經不能管理：管理按鈕消失，開著的確認視窗關閉；權限恢復後不會自己再跳出來', async () => {
      const shown = item('42', { title: '週會改期' })
      fetchAnnouncement.mockResolvedValue(shown)
      await mountAnnouncements(ADMIN, '/announcements/manage/42')
      await click(buttonNamed('提前下架'))
      expect(hasButton('確認下架')).toBe(true)
      fetchAnnouncement.mockResolvedValue({ ...shown, can_manage: false })
      await advance(TICK_MS)
      expect(hasButton('確認下架')).toBe(false)
      expect(hasButton('提前下架')).toBe(false)
      expect(hasButton('編輯')).toBe(false)
      expect(pageText()).toContain('週會改期')
      fetchAnnouncement.mockResolvedValue(shown)
      await advance(TICK_MS)
      expect(hasButton('提前下架')).toBe(true)
      expect(hasButton('確認下架')).toBe(false)
    })

    it('成功 → 暫時斷線：原本的詳情與管理按鈕都還在', async () => {
      fetchAnnouncement.mockResolvedValue(item('42', { title: '週會改期' }))
      await mountAnnouncements(ADMIN, '/announcements/manage/42')
      fetchAnnouncement.mockRejectedValue(OFFLINE)
      await advance(TICK_MS)
      expect(pageText()).toContain('週會改期')
      expect(hasButton('編輯')).toBe(true)
    })

    // spectra-scenario: announcement-api / 沒有選取的詳情頁籤也跟著重讀
    it('沒有選取的詳情頁籤：公告到期後，下一次定時重讀就從頂部列消失', async () => {
      fetchAnnouncement.mockImplementation(async (id) => item(id))
      const app = await mountAnnouncements(ADMIN, '/announcements/manage/42')
      await act(async () => {
        await app.router?.navigate('/announcements/manage/43')
      })
      await settle()
      expect(app.tabs()?.map((tab) => tab.id)).toEqual(['main', 'detail:42', 'detail:43'])
      fetchAnnouncement.mockImplementation(async (id) => item(id, id === '42' ? { status: 'expired' } : {}))
      await advance(TICK_MS)
      expect(app.tabs()?.map((tab) => tab.id)).toEqual(['main', 'detail:43'])
    })

    it('can_manage 為 false：沒有編輯、提前下架、刪除', async () => {
      // 建立者 id 和登入者相同也一樣：以後端的判斷為準
      fetchAnnouncement.mockResolvedValue(item('42', { can_manage: false, created_by: CHEN.id }))
      await mountAnnouncements(CHEN, '/announcements/manage/42')
      expect(pageText()).toContain('公告 42')
      for (const name of ['編輯', '提前下架', '刪除']) expect(hasButton(name)).toBe(false)
    })

    // spectra-scenario: announcement-api / 建立者姓名來自後端
    it('建立者顯示後端回傳的姓名（示範人員名單沒有這個 id）', async () => {
      fetchAnnouncement.mockResolvedValue(item('42', { created_by: 99, created_by_name: '王大同' }))
      await mountAnnouncements(CHEN, '/announcements/manage/42')
      expect(pageText()).toContain('王大同')
      expect(pageText()).not.toContain('未知使用者')
    })

    it('其他開著的詳情頁籤：確定不存在的才隱藏，還沒讀到的先保留', async () => {
      sessionStorage.setItem(
        `eip.announcementTabs.${CHEN.id}`,
        JSON.stringify({ tabs: [{ id: 'detail:1' }, { id: 'detail:2' }, { id: 'detail:3' }] }),
      )
      fetchAnnouncement.mockImplementation(async (id) => {
        if (id === '1') return item('1', { title: '還在的公告' })
        if (id === '2') return null
        return new Promise(() => {})
      })
      fetchManagePage.mockResolvedValue(pageOf([]))
      const app = await mountAnnouncements(CHEN, '/announcements/manage')
      const ids = app.tabs()?.map((tab) => tab.id)
      expect(ids).toContain('detail:1')
      expect(ids).not.toContain('detail:2')
      expect(ids).toContain('detail:3')
    })
  })

  // spectra-scenario: announcement-management / 頁籤與草稿依登入者分開
  describe('頁籤與草稿依登入者分開', () => {
    it('同一個分頁換人登入：看不到前一位還沒發布的草稿；換回來時自己的草稿還在；舊版不分登入者的儲存鍵清掉', async () => {
      sessionStorage.setItem(
        'eip.announcementTabs',
        JSON.stringify({ tabs: [{ id: 'new', draft: { title: '別人的舊草稿' }, dirty: true }] }),
      )
      const app = await mountAnnouncements(CHEN, '/announcements/manage/new')
      expect(sessionStorage.getItem('eip.announcementTabs')).toBeNull()
      expect((field('標題') as HTMLInputElement).value).toBe('')
      await typeInto(field('標題'), '陳志豪還沒發布的公告')
      expect(sessionStorage.getItem(`eip.announcementTabs.${CHEN.id}`)).toContain('陳志豪還沒發布的公告')

      await app.setUser(ADMIN)
      await settle()
      expect((field('標題') as HTMLInputElement).value).toBe('')
      expect(sessionStorage.getItem(`eip.announcementTabs.${ADMIN.id}`) ?? '').not.toContain('陳志豪還沒發布的公告')

      await app.setUser(CHEN)
      await settle()
      expect((field('標題') as HTMLInputElement).value).toBe('陳志豪還沒發布的公告')
    })
  })

  // spectra-scenario: announcement-api / 不用這台電腦的時間判斷是否早於現在
  describe('時間選擇器與搜尋框', () => {
    it('後端模式的時間選擇器不用這台電腦的時間限制最早可選的時間', async () => {
      await mountAnnouncements(CHEN, '/announcements/manage/new')
      expect(field('下架時間').hasAttribute('min')).toBe(false)
    })

    // spectra-scenario: announcement-api / 搜尋字超過後端上限
    it('搜尋框最多輸入 100 字；貼上更長的文字時只套用前 100 字，不會讀取失敗', async () => {
      fetchManagePage.mockResolvedValue(pageOf([item('1')]))
      const app = await mountAnnouncements(CHEN, '/announcements/manage')
      await settle()
      expect(document.body.querySelector<HTMLInputElement>('input[type="search"]')?.maxLength).toBe(100)
      await search('健'.repeat(150))
      expect(app.ctx().manageQuery.search).toBe('健'.repeat(100))
      expect(pageText()).not.toContain('公告載入失敗')
    })
  })

  describe('新增', () => {
    async function fillAndPreview() {
      await typeInto(field('標題'), '年終聚餐')
      await typeInto(field('下架時間'), TOMORROW)
      await typeInto(field('內文'), '12/30 晚上六點')
      await click(buttonNamed('預覽並發布'))
    }

    // spectra-scenario: announcement-api / 立即發布
    it('確認後送出，成功時顯示「✓ 公告已發布」', async () => {
      const app = await mountAnnouncements(CHEN, '/announcements/manage/new')
      await fillAndPreview()
      // 預覽的建立者是目前登入者
      expect(pageText()).toContain('建立者：陳志豪')
      createAnnouncement.mockResolvedValue({ ok: true, created: item('50', { title: '年終聚餐' }) })
      await click(buttonNamed('確認發布'))
      expect(createAnnouncement.mock.calls[0][0]).toMatchObject({
        title: '年終聚餐',
        scope: 'company',
        publish_mode: 'now',
        expire_at: TOMORROW,
      })
      expect(pageText()).toContain('✓ 公告已發布')
      await click(buttonNamed('確定'))
      expect(app.path()).toBe('/announcements/manage')
    })

    // spectra-scenario: announcement-api / 欄位沒填好時不送出
    // spectra-scenario: announcement-api / 寫入期間表單鎖定
    it('發布的結果回來之前：欄位與按鈕停用並顯示「發布中…」，內容不能再改；失敗後恢復', async () => {
      await mountAnnouncements(CHEN, '/announcements/manage/new')
      await fillAndPreview()
      const publishing = deferred<Awaited<ReturnType<typeof api.createAnnouncement>>>()
      createAnnouncement.mockReturnValue(publishing.promise)
      await click(buttonNamed('確認發布'))
      expect(buttonNamed('發布中…').disabled).toBe(true)
      expect(field('標題').disabled).toBe(true)
      expect(field('內文').disabled).toBe(true)
      expect(field('下架時間').disabled).toBe(true)
      await click(buttonNamed('發布中…'))
      expect(createAnnouncement).toHaveBeenCalledTimes(1)

      publishing.resolve({ ok: false, reason: 'failed', message: '沒有權限執行這個操作' })
      await settle()
      expect(buttonNamed('預覽並發布').disabled).toBe(false)
      expect(field('內文').disabled).toBe(false)
      expect((field('內文') as HTMLTextAreaElement).value).toBe('12/30 晚上六點')
    })

    it('標題是空的：顯示「請輸入標題」，不開預覽也不發請求', async () => {
      await mountAnnouncements(CHEN, '/announcements/manage/new')
      await click(buttonNamed('預覽並發布'))
      expect(pageText()).toContain('請輸入標題')
      expect(hasButton('確認發布')).toBe(false)
      expect(createAnnouncement).not.toHaveBeenCalled()
    })

    // spectra-scenario: announcement-api / 後端拒絕後表單內容還在
    it('後端拒絕（發布時間已過）：預覽關閉，欄位顯示錯誤，內容都還在', async () => {
      await mountAnnouncements(CHEN, '/announcements/manage/new')
      await fillAndPreview()
      createAnnouncement.mockResolvedValue({ ok: false, reason: 'invalid', errors: { publish_at: '發布時間不可早於現在' } })
      await click(buttonNamed('確認發布'))
      expect(hasButton('確認發布')).toBe(false)
      expect(pageText()).toContain('發布時間不可早於現在')
      expect((field('標題') as HTMLInputElement).value).toBe('年終聚餐')
      expect((field('內文') as HTMLTextAreaElement).value).toBe('12/30 晚上六點')
      expect((field('下架時間') as HTMLInputElement).value).toBe(TOMORROW)
    })

    // spectra-scenario: announcement-api / 發布時連線中斷
    it('連線中斷：提示無法確認是否完成，內容保留', async () => {
      await mountAnnouncements(CHEN, '/announcements/manage/new')
      await fillAndPreview()
      createAnnouncement.mockResolvedValue({ ok: false, reason: 'failed', uncertain: true, message: `無法連線到伺服器${UNCERTAIN}` })
      await click(buttonNamed('確認發布'))
      expect(pageText()).toContain(`無法連線到伺服器${UNCERTAIN}`)
      expect(pageText()).not.toContain('✓ 公告已發布')
      expect((field('標題') as HTMLInputElement).value).toBe('年終聚餐')
    })

    // spectra-scenario: announcement-api / 請求沒有送出
    it('暫時讀不到登入憑證：只顯示原因，沒有「無法確認」', async () => {
      await mountAnnouncements(CHEN, '/announcements/manage/new')
      await fillAndPreview()
      createAnnouncement.mockResolvedValue({ ok: false, reason: 'failed', message: '暫時讀不到登入憑證，請稍後再試' })
      await click(buttonNamed('確認發布'))
      expect(pageText()).toContain('暫時讀不到登入憑證，請稍後再試')
      expect(pageText()).not.toContain('無法確認是否已經完成')
    })
  })

  describe('提前下架與刪除', () => {
    const open = async (overrides: Parameters<typeof item>[1] = {}) => {
      fetchAnnouncement.mockResolvedValue(item('42', { title: '尾牙報名', ...overrides }))
      return mountAnnouncements(ADMIN, '/announcements/manage/42')
    }

    // spectra-scenario: announcement-api / 提前下架
    it('提前下架成功：顯示「✓ 公告已下架」，確定後回到列表', async () => {
      const app = await open()
      await click(buttonNamed('提前下架'))
      endAnnouncement.mockResolvedValue({ ok: true })
      // 下架之後後端回傳的是已下架的公告
      fetchAnnouncement.mockResolvedValue(item('42', { title: '尾牙報名', publishIn: -600, expireIn: 0 }))
      await click(buttonNamed('確認下架'))
      expect(endAnnouncement).toHaveBeenCalledWith('42')
      expect(pageText()).toContain('✓ 公告已下架')
      expect(pageText()).toContain('已移至「歷史公告」')
      await click(buttonNamed('確定'))
      expect(app.path()).toBe('/announcements/manage')
    })

    // spectra-scenario: announcement-api / 提前下架與刪除不重複送出
    it('提前下架的結果回來之前：編輯、提前下架、刪除都停用，不能再送出第二次', async () => {
      await open()
      const pending = deferred<{ ok: true }>()
      endAnnouncement.mockReturnValue(pending.promise)
      await click(buttonNamed('提前下架'))
      await click(buttonNamed('確認下架'))
      expect(hasButton('確認下架')).toBe(false)
      for (const name of ['編輯', '提前下架', '刪除']) expect(buttonNamed(name).disabled).toBe(true)
      await click(buttonNamed('提前下架'))
      await click(buttonNamed('刪除'))
      expect(hasButton('確認下架')).toBe(false)
      expect(endAnnouncement).toHaveBeenCalledTimes(1)
      expect(deleteAnnouncement).not.toHaveBeenCalled()

      pending.resolve({ ok: true })
      await settle()
      expect(pageText()).toContain('✓ 公告已下架')
    })

    it('刪除的結果回來之前也一樣；沒有完成時按鈕恢復，可以再試一次', async () => {
      await open()
      const pending = deferred<{ ok: false; reason: 'failed'; message: string }>()
      deleteAnnouncement.mockReturnValue(pending.promise)
      await click(buttonNamed('刪除'))
      await typeInto(field('請輸入公告標題'), '尾牙報名')
      await click([...document.body.querySelectorAll('button')].filter((button) => button.textContent?.trim() === '刪除').at(-1)!)
      for (const name of ['編輯', '提前下架', '刪除']) expect(buttonNamed(name).disabled).toBe(true)
      expect(deleteAnnouncement).toHaveBeenCalledTimes(1)

      pending.resolve({ ok: false, reason: 'failed', message: '沒有權限執行這個操作' })
      await settle()
      expect(pageText()).toContain('沒有權限執行這個操作')
      await click(buttonNamed('確定'))
      for (const name of ['編輯', '提前下架', '刪除']) expect(buttonNamed(name).disabled).toBe(false)
    })

    // spectra-scenario: announcement-api / 刪除
    it('刪除成功：顯示「✓ 公告已刪除」，確定後回到列表', async () => {
      const app = await open()
      await click(buttonNamed('刪除'))
      await typeInto(field('請輸入公告標題'), '尾牙報名')
      deleteAnnouncement.mockResolvedValue({ ok: true })
      fetchAnnouncement.mockResolvedValue(null)
      const confirm = [...document.body.querySelectorAll('button')].filter((button) => button.textContent?.trim() === '刪除').at(-1)!
      await click(confirm)
      expect(deleteAnnouncement).toHaveBeenCalledWith('42')
      expect(pageText()).toContain('✓ 公告已刪除')
      expect(pageText()).toContain('「尾牙報名」已永久刪除')
      await click(buttonNamed('確定'))
      expect(app.path()).toBe('/announcements/manage')
    })

    // spectra-scenario: announcement-api / 提前下架時後端沒有回應
    it('後端沒有回應：提示無法確認是否完成，不說「沒有變動」', async () => {
      const app = await open()
      await click(buttonNamed('提前下架'))
      endAnnouncement.mockResolvedValue({ ok: false, reason: 'failed', uncertain: true, message: `伺服器沒有回應${UNCERTAIN}` })
      await click(buttonNamed('確認下架'))
      expect(pageText()).toContain('無法確認是否完成')
      expect(pageText()).toContain(`伺服器沒有回應${UNCERTAIN}`)
      expect(pageText()).not.toContain('沒有變動')
      await click(buttonNamed('確定'))
      // 公告還在：留在詳情
      expect(app.path()).toBe('/announcements/manage/42')
    })

    it('後端說已下架或已不存在：顯示原本的對話框', async () => {
      await open()
      await click(buttonNamed('提前下架'))
      endAnnouncement.mockResolvedValue({ ok: false, reason: 'expired' })
      await click(buttonNamed('確認下架'))
      expect(pageText()).toContain('這則公告已經下架')
    })

    it('排程中的公告被後端拒絕下架：顯示後端的原因', async () => {
      await open()
      await click(buttonNamed('提前下架'))
      endAnnouncement.mockResolvedValue({ ok: false, reason: 'failed', message: '這則公告還沒發布，不能提前下架；要取消請改用刪除' })
      await click(buttonNamed('確認下架'))
      expect(pageText()).toContain('無法完成這個操作')
      expect(pageText()).toContain('這則公告還沒發布，不能提前下架；要取消請改用刪除')
    })
  })

  describe('編輯', () => {
    const original = item('42', { title: '週會改期', content: '舊內容' })
    async function openEditor() {
      fetchAnnouncement.mockResolvedValue(original)
      const app = await mountAnnouncements(CHEN, '/announcements/manage/42')
      await click(buttonNamed('編輯'))
      await typeInto(field('內文'), '新內容')
      return app
    }

    it('儲存成功：只送改過的欄位，回到詳情並顯示「✓ 公告已更新」', async () => {
      await openEditor()
      updateAnnouncement.mockResolvedValue({ ok: true, updated: { ...original, content: '新內容' } })
      fetchAnnouncement.mockResolvedValue({ ...original, content: '新內容' })
      await click(buttonNamed('儲存變更'))
      expect(updateAnnouncement.mock.calls[0].slice(0, 2)).toEqual(['42', { content: '新內容' }])
      expect(pageText()).toContain('✓ 公告已更新')
      await click(buttonNamed('確定'))
      expect(pageText()).toContain('新內容')
    })

    it('後端沒有完成：訊息顯示在表單上，草稿保留', async () => {
      await openEditor()
      updateAnnouncement.mockResolvedValue({ ok: false, reason: 'failed', uncertain: true, message: `無法連線到伺服器${UNCERTAIN}` })
      await click(buttonNamed('儲存變更'))
      expect(pageText()).toContain(`無法連線到伺服器${UNCERTAIN}`)
      expect((field('內文') as HTMLTextAreaElement).value).toBe('新內容')
    })

    // spectra-scenario: announcement-api / 儲存途中公告被別人下架
    it('儲存途中公告被別人下架：表單一直都在，結果回來後顯示已下架的提示', async () => {
      const app = await openEditor()
      const saving = deferred<Awaited<ReturnType<typeof api.updateAnnouncement>>>()
      updateAnnouncement.mockReturnValue(saving.promise)
      await click(buttonNamed('儲存變更'))

      // 定時重讀發現公告已經下架
      fetchAnnouncement.mockResolvedValue({ ...original, status: 'expired' })
      await advance(TICK_MS)
      expect(app.path()).toBe('/announcements/manage/42')
      expect(pageText()).toContain('編輯公告')
      expect((field('內文') as HTMLTextAreaElement).value).toBe('新內容')

      saving.resolve({ ok: false, reason: 'expired' })
      await settle()
      expect(pageText()).toContain('這則公告已下架，無法再修改')
      expect((field('內文') as HTMLTextAreaElement).value).toBe('新內容')
    })

    // spectra-scenario: announcement-api / 編輯途中公告已不存在或已看不到
    describe('編輯途中公告已不存在、看不到或不能管理', () => {
      it('編輯中 → 404：不再顯示原文也不能儲存，自己改過的內容還看得到；有改動時不發 PATCH、不顯示更新成功', async () => {
        const app = await openEditor()
        fetchAnnouncement.mockResolvedValue(null)
        await advance(TICK_MS)
        expect(app.ctx().announcementState('42')).toBe('missing')
        // 頁籤還在：草稿沒有被丟掉
        expect(app.path()).toBe('/announcements/manage/42')
        expect(pageText()).toContain('這則公告已不存在，或你已無法查看或管理它')
        expect(pageText()).toContain('新內容')
        // 沒改過的欄位是後端的原文，不再顯示
        expect(pageText()).not.toContain('週會改期')
        expect(pageText()).not.toContain('舊內容')
        expect(document.body.querySelector('textarea')).toBeNull()
        expect(hasButton('儲存變更')).toBe(false)
        expect(hasButton('提前下架')).toBe(false)
        expect(hasButton('刪除')).toBe(false)
        expect(updateAnnouncement).not.toHaveBeenCalled()
        expect(pageText()).not.toContain('✓ 公告已更新')

        await click(buttonNamed('放棄草稿'))
        expect(app.path()).toBe('/announcements/manage')
      })

      it('編輯中 → 404，還沒改任何內容：直接關閉頁籤，不發 PATCH、不顯示更新成功', async () => {
        fetchAnnouncement.mockResolvedValue(original)
        const app = await mountAnnouncements(CHEN, '/announcements/manage/42')
        await click(buttonNamed('編輯'))
        fetchAnnouncement.mockResolvedValue(null)
        await advance(TICK_MS)
        expect(app.path()).toBe('/announcements/manage')
        expect(updateAnnouncement).not.toHaveBeenCalled()
        expect(pageText()).not.toContain('✓ 公告已更新')
      })

      it('畫面還沒更新就原樣按儲存、後端其實已經 404：不發 PATCH、不顯示更新成功', async () => {
        fetchAnnouncement.mockResolvedValue(original)
        const app = await mountAnnouncements(CHEN, '/announcements/manage/42')
        await click(buttonNamed('編輯'))
        fetchAnnouncement.mockResolvedValue(null)
        await click(buttonNamed('儲存變更'))
        expect(updateAnnouncement).not.toHaveBeenCalled()
        expect(pageText()).not.toContain('✓ 公告已更新')
        expect(app.path()).toBe('/announcements/manage')
      })

      it('編輯中 → 後端說已經不能管理：表單換成草稿，不能儲存；放棄草稿後回到唯讀的詳情', async () => {
        const app = await openEditor()
        fetchAnnouncement.mockResolvedValue({ ...original, can_manage: false })
        await advance(TICK_MS)
        expect(pageText()).toContain('這則公告已不存在，或你已無法查看或管理它')
        expect(pageText()).toContain('新內容')
        expect(hasButton('儲存變更')).toBe(false)
        await click(buttonNamed('放棄草稿'))
        expect(app.path()).toBe('/announcements/manage/42')
        expect(pageText()).toContain('舊內容')
        expect(hasButton('編輯')).toBe(false)
      })

      it('編輯中 → 暫時斷線：表單與草稿都保留，可以繼續儲存', async () => {
        await openEditor()
        fetchAnnouncement.mockRejectedValue(OFFLINE)
        await advance(TICK_MS)
        expect(pageText()).toContain('編輯公告')
        expect((field('內文') as HTMLTextAreaElement).value).toBe('新內容')
        expect((field('標題') as HTMLInputElement).value).toBe('週會改期')
        expect(hasButton('儲存變更')).toBe(true)
      })
    })

    // spectra-scenario: announcement-api / 送出時公告剛好發布
    describe('排程中的公告在送出時已經發布', () => {
      const scheduled = item('42', { title: '週會改期', content: '舊內文', publishIn: 30 })
      const LOCKED = { ok: false, reason: 'locked_fields_changed' } as const
      async function saveLocked(expire?: string) {
        fetchAnnouncement.mockResolvedValue(scheduled)
        const app = await mountAnnouncements(CHEN, '/announcements/manage/42')
        await click(buttonNamed('編輯'))
        await typeInto(field('標題'), '改過的標題')
        await typeInto(field('內文'), '新內文')
        if (expire) await typeInto(field('下架時間'), expire)
        // 第一次 PATCH 被後端拒絕；收到之後的重讀先不回來
        updateAnnouncement.mockResolvedValueOnce(LOCKED)
        const reread = deferred<Announcement | null>()
        fetchAnnouncement.mockClear()
        fetchAnnouncement.mockReturnValue(reread.promise)
        await click(buttonNamed('儲存變更'))
        return { app, reread }
      }

      it('第一次被拒絕後立即重讀；重讀回來之前就確認：第二次 PATCH 只有內文，成功後只顯示一次更新成功', async () => {
        const { reread } = await saveLocked()
        expect(updateAnnouncement.mock.calls[0][1]).toEqual({ title: '改過的標題', content: '新內文' })
        expect(fetchAnnouncement).toHaveBeenCalledTimes(1)
        expect(pageText()).toContain('公告已發布，目前只能修改內文與下架時間')

        const published = { ...scheduled, status: 'published' as const, content: '新內文' }
        updateAnnouncement.mockResolvedValueOnce({ ok: true, updated: published })
        await click(buttonNamed('只儲存內文與下架時間'))
        expect(updateAnnouncement).toHaveBeenCalledTimes(2)
        // 完整比對：標題、範圍、部門、發布時間、置頂都沒有送出
        expect(updateAnnouncement.mock.calls[1][1]).toEqual({ content: '新內文' })
        reread.resolve(published)
        await settle()
        expect(pageText().split('✓ 公告已更新')).toHaveLength(2)
        await click(buttonNamed('確定'))
        expect(pageText()).not.toContain('✓ 公告已更新')
        expect(updateAnnouncement).toHaveBeenCalledTimes(2)
      })

      it('有改下架時間時才多送 expire_at', async () => {
        const later = toLocalInputValue(new Date(NOW.getTime() + 3 * 86_400_000))
        await saveLocked(later)
        updateAnnouncement.mockResolvedValueOnce({ ok: true, updated: null })
        await click(buttonNamed('只儲存內文與下架時間'))
        expect(updateAnnouncement.mock.calls[1][1]).toEqual({ content: '新內文', expire_at: new Date(later).toISOString() })
      })

      it('取消確認（繼續編輯）：草稿保留，不送第二次 PATCH', async () => {
        await saveLocked()
        await click(buttonNamed('繼續編輯'))
        expect(updateAnnouncement).toHaveBeenCalledTimes(1)
        expect((field('標題') as HTMLInputElement).value).toBe('改過的標題')
        expect((field('內文') as HTMLTextAreaElement).value).toBe('新內文')
        expect(pageText()).not.toContain('✓ 公告已更新')
      })

      it('重讀已確認公告下架：確認後不送出，草稿保留', async () => {
        const { reread } = await saveLocked()
        reread.resolve({ ...scheduled, status: 'expired' })
        await settle()
        await click(buttonNamed('只儲存內文與下架時間'))
        expect(updateAnnouncement).toHaveBeenCalledTimes(1)
        expect(pageText()).toContain('這則公告已下架，無法再修改')
        expect((field('內文') as HTMLTextAreaElement).value).toBe('新內文')
      })

      it('重讀已確認不能管理：不能再送出，自己改過的內容還看得到', async () => {
        const { reread } = await saveLocked()
        reread.resolve({ ...scheduled, status: 'published', can_manage: false })
        await settle()
        expect(hasButton('只儲存內文與下架時間')).toBe(false)
        expect(updateAnnouncement).toHaveBeenCalledTimes(1)
        expect(pageText()).toContain('新內文')
        expect(pageText()).toContain('改過的標題')
      })
    })

    // spectra-scenario: announcement-api / 寫入期間表單鎖定
    it('儲存的結果回來之前：欄位與儲存按鈕停用並顯示「儲存中…」；失敗後恢復，草稿還在', async () => {
      await openEditor()
      const saving = deferred<Awaited<ReturnType<typeof api.updateAnnouncement>>>()
      updateAnnouncement.mockReturnValue(saving.promise)
      await click(buttonNamed('儲存變更'))
      expect(buttonNamed('儲存中…').disabled).toBe(true)
      expect(field('內文').disabled).toBe(true)
      expect(field('下架時間').disabled).toBe(true)
      await click(buttonNamed('儲存中…'))
      expect(updateAnnouncement).toHaveBeenCalledTimes(1)

      saving.resolve({ ok: false, reason: 'failed', message: '沒有權限執行這個操作' })
      await settle()
      expect(buttonNamed('儲存變更').disabled).toBe(false)
      expect(field('內文').disabled).toBe(false)
      expect((field('內文') as HTMLTextAreaElement).value).toBe('新內容')
    })

    // spectra-scenario: announcement-api / 儲存途中離開表單
    it('儲存途中關閉頁籤並放棄變更：請求被取消，不顯示任何結果', async () => {
      const app = await openEditor()
      const saving = deferred<Awaited<ReturnType<typeof api.updateAnnouncement>>>()
      updateAnnouncement.mockReturnValue(saving.promise)
      await click(buttonNamed('儲存變更'))
      const signal = updateAnnouncement.mock.calls[0][2].signal
      expect(signal?.aborted).toBe(false)

      await act(async () =>
        app
          .tabs()
          ?.find((tab) => tab.id === 'detail:42')
          ?.onClose?.(),
      )
      await click(buttonNamed('放棄變更'))
      expect(signal?.aborted).toBe(true)
      expect(app.path()).toBe('/announcements/manage')

      saving.resolve({ ok: false, reason: 'cancelled' })
      await settle()
      expect(pageText()).not.toContain('✓ 公告已更新')
      expect(pageText()).not.toContain('無法')
    })
  })
})

describe('後端模式：後端拒絕管理操作、清單校正失敗（PR 複查後補上）', () => {
  const original = item('42', { title: '週會改期', content: '舊內容' })
  beforeEach(() => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    useFakeClock()
    fetchBoard.mockResolvedValue([])
    fetchManagePage.mockResolvedValue(pageOf([]))
    fetchHistoryPage.mockResolvedValue(pageOf([]))
    fetchAnnouncement.mockResolvedValue(original)
  })
  const confirmDelete = async () => {
    await click(buttonNamed('刪除'))
    await typeInto(field('請輸入公告標題'), '週會改期')
    await click([...document.body.querySelectorAll('button')].filter((button) => button.textContent?.trim() === '刪除').at(-1)!)
  }

  // spectra-scenario: announcement-api / 後端拒絕管理操作後重讀失敗
  it('詳情：刪除被拒絕（不是建立者）而重讀斷線——內容還在，編輯、提前下架、刪除都消失，不能再送第二次', async () => {
    const app = await mountAnnouncements(ADMIN, '/announcements/manage/42')
    deleteAnnouncement.mockResolvedValue({ ok: false, reason: 'unavailable', cause: 'forbidden' })
    fetchAnnouncement.mockRejectedValue(OFFLINE)
    await confirmDelete()
    expect(pageText()).toContain('無法完成這個操作')
    await click(buttonNamed('確定'))
    expect(app.path()).toBe('/announcements/manage/42')
    expect(pageText()).toContain('舊內容')
    expect(hasButton('編輯')).toBe(false)
    expect(hasButton('提前下架')).toBe(false)
    expect(hasButton('刪除')).toBe(false)
    await advance(TICK_MS)
    expect(hasButton('刪除')).toBe(false)
    expect(deleteAnnouncement).toHaveBeenCalledTimes(1)

    // 重新授權（後端較晚的成功回應）：按鈕回來
    fetchAnnouncement.mockResolvedValue(original)
    await advance(TICK_MS)
    expect(hasButton('刪除')).toBe(true)
  })

  it('詳情：提前下架被拒絕（404）而重讀斷線——不再顯示原文，確定後關閉頁籤', async () => {
    const app = await mountAnnouncements(ADMIN, '/announcements/manage/42')
    endAnnouncement.mockResolvedValue({ ok: false, reason: 'unavailable', cause: 'missing' })
    fetchAnnouncement.mockRejectedValue(OFFLINE)
    await click(buttonNamed('提前下架'))
    await click(buttonNamed('確認下架'))
    expect(pageText()).toContain('無法完成這個操作')
    expect(pageText()).not.toContain('舊內容')
    await click(buttonNamed('確定'))
    expect(app.path()).toBe('/announcements/manage')
    expect(endAnnouncement).toHaveBeenCalledTimes(1)
  })

  // spectra-scenario: announcement-api / 後端拒絕管理操作後重讀失敗
  it.each([
    ['404', 'missing', false],
    ['不是建立者', 'forbidden', true],
  ] as const)('編輯：儲存被拒絕（%s）而重讀斷線——表單換成自己改過的內容，不能再儲存', async (_name, cause, readable) => {
    const app = await mountAnnouncements(CHEN, '/announcements/manage/42')
    await click(buttonNamed('編輯'))
    await typeInto(field('內文'), '新內容')
    updateAnnouncement.mockResolvedValue({ ok: false, reason: 'unavailable', cause })
    fetchAnnouncement.mockRejectedValue(OFFLINE)
    await click(buttonNamed('儲存變更'))
    await advance(TICK_MS)
    expect(pageText()).toContain('這則公告已不存在，或你已無法查看或管理它')
    expect(pageText()).toContain('新內容')
    expect(document.body.querySelector('textarea')).toBeNull()
    expect(hasButton('儲存變更')).toBe(false)
    expect(updateAnnouncement).toHaveBeenCalledTimes(1)
    expect(pageText()).not.toContain('✓ 公告已更新')
    await click(buttonNamed('放棄草稿'))
    expect(app.path()).toBe(readable ? '/announcements/manage/42' : '/announcements/manage')
    if (readable) {
      expect(pageText()).toContain('舊內容')
      expect(hasButton('編輯')).toBe(false)
    }
  })

  // spectra-scenario: announcement-api / 唯一的搜尋結果被移除
  it('公告管理：搜尋結果的那一則改名後不符合搜尋、清單重讀失敗——不列出它，筆數跟著扣掉並提示；重新載入成功後提示消失', async () => {
    const found = item('42', { title: 'original 42' })
    const other = item('43', { title: 'original 43' })
    fetchManagePage.mockResolvedValue(pageOf([found, other]))
    fetchAnnouncement.mockResolvedValue(found)
    const app = await mountAnnouncements(ADMIN, '/announcements/manage')
    await search('original')
    expect(pageText()).toContain('共 2 筆｜搜尋「original」')
    await act(async () => {
      app.ctx().watchAnnouncement('42', { poll: true })
    })
    await settle()

    fetchManagePage.mockRejectedValue(OFFLINE)
    fetchAnnouncement.mockResolvedValue({ ...found, title: 'different' })
    await advance(TICK_MS)
    expect(cardTitles()).toEqual(['original 43'])
    expect(pageText()).toContain('共 1 筆｜搜尋「original」')
    expect(pageText()).toContain('清單更新失敗')

    fetchManagePage.mockResolvedValue(pageOf([other]))
    await click(buttonNamed('重新載入'))
    expect(cardTitles()).toEqual(['original 43'])
    expect(pageText()).toContain('共 1 筆')
    expect(pageText()).not.toContain('清單更新失敗')
  })

  it('公告管理：唯一的搜尋結果不存在了、清單重讀失敗——顯示共 0 筆與查無符合，不是「共 1 筆」配空的清單', async () => {
    const found = item('42', { title: 'original 42' })
    fetchManagePage.mockResolvedValue(pageOf([found]))
    fetchAnnouncement.mockResolvedValue(found)
    const app = await mountAnnouncements(ADMIN, '/announcements/manage')
    await search('original')
    await act(async () => {
      app.ctx().watchAnnouncement('42', { poll: true })
    })
    await settle()
    fetchManagePage.mockRejectedValue(OFFLINE)
    fetchAnnouncement.mockResolvedValue(null)
    await advance(TICK_MS)
    expect(cardTitles()).toEqual([])
    expect(pageText()).toContain('共 0 筆｜搜尋「original」')
    expect(pageText()).not.toContain('共 1 筆')
    expect(pageText()).toContain('查無符合「original」的公告')
    expect(pageText()).toContain('清單更新失敗')
  })
})

describe('後端模式：較早發出的回應晚到、移除後的頁碼（PR 第四輪複查後補上）', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    useFakeClock()
    fetchBoard.mockResolvedValue([])
    fetchManagePage.mockResolvedValue(pageOf([]))
    fetchHistoryPage.mockResolvedValue(pageOf([]))
    fetchAnnouncement.mockResolvedValue(null)
  })

  // spectra-scenario: announcement-api / 管理清單被拒絕時還沒讀到的公告
  it('管理清單回 403 之後，登入時發出的公告區回應才回來：詳情看得到內容，沒有編輯、提前下架、刪除', async () => {
    const board = deferred<Announcement[]>()
    fetchBoard.mockReturnValueOnce(board.promise).mockReturnValue(deferred<Announcement[]>().promise)
    fetchManagePage.mockRejectedValue(new ApiError(403, 'Forbidden'))
    fetchAnnouncement.mockRejectedValue(OFFLINE)
    const app = await mountAnnouncements(ADMIN, '/announcements/manage')
    expect(app.ctx().manage.denied).toBe(true)
    board.resolve([item('42', { title: '週會改期', content: '改到週四下午' })])
    await settle()
    await act(async () => {
      await app.router?.navigate('/announcements/manage/42')
    })
    await settle()
    const check = () => {
      expect(pageText()).toContain('改到週四下午')
      for (const name of ['編輯', '提前下架', '刪除']) expect(hasButton(name)).toBe(false)
    }
    check()
    await advance(TICK_MS)
    check()
    expect(deleteAnnouncement).not.toHaveBeenCalled()
  })

  // spectra-scenario: announcement-api / 移除後分頁還沒確認
  it.each([
    ['公告管理', '/announcements/manage', fetchManagePage, {}, () => cardTitles().length],
    ['歷史公告', '/announcements/manage/history', fetchHistoryPage, { publishIn: -6000, expireIn: -60 }, historyRows],
  ] as const)(
    '%s：搜尋 16 筆、其中一則改名後不符合——校正等待中與斷線後都沒有頁碼，重新載入成功後只剩 1 頁',
    async (_name, path, mock, times, shown) => {
      const fetchPage = mock as unknown as Mock<(query: { page: number }) => Promise<api.AnnouncementPage>>
      const all = Array.from({ length: 16 }, (_, index) => item(String(index + 1), { title: `original ${index + 1}`, ...times }))
      const serve = (list: Announcement[]) =>
        fetchPage.mockImplementation(async ({ page }) => ({
          rows: list.slice((page - 1) * 15, page * 15),
          total: list.length,
          page,
          pageCount: Math.max(1, Math.ceil(list.length / 15)),
        }))
      serve(all)
      fetchAnnouncement.mockResolvedValue(all[0])
      const app = await mountAnnouncements(ADMIN, path)
      await search('original')
      expect(pageText()).toContain('共 16 筆')
      expect(hasButton('下一頁')).toBe(true)
      await act(async () => {
        app.ctx().watchAnnouncement('1', { poll: true })
      })
      await settle()

      const correction = deferred<api.AnnouncementPage>()
      fetchPage.mockReturnValue(correction.promise)
      fetchAnnouncement.mockResolvedValue({ ...all[0], title: 'different' })
      await advance(TICK_MS)
      expect(shown()).toBe(14)
      expect(pageText()).toContain('共 15 筆')
      expect(hasButton('下一頁')).toBe(false)
      correction.reject(OFFLINE)
      await settle()
      expect(shown()).toBe(14)
      expect(pageText()).toContain('清單更新失敗')
      expect(hasButton('下一頁')).toBe(false)

      serve(all.slice(1))
      await click(buttonNamed('重新載入'))
      expect(shown()).toBe(15)
      expect(pageText()).toContain('共 15 筆')
      expect(pageText()).not.toContain('清單更新失敗')
      expect(hasButton('下一頁')).toBe(false)
    },
  )
})
