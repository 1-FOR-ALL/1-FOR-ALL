// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

      // 定時重讀發現公告已經不在了
      fetchAnnouncement.mockResolvedValue(null)
      await advance(TICK_MS)
      expect(app.ctx().announcementState('42')).toBe('missing')
      expect(app.path()).toBe('/announcements/manage/42')
      expect(pageText()).toContain('編輯公告')
      expect((field('內文') as HTMLTextAreaElement).value).toBe('新內容')

      saving.resolve({ ok: false, reason: 'expired' })
      await settle()
      expect(pageText()).toContain('這則公告已下架，無法再修改')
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
