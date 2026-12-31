// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../lib/api/client'
import * as api from './api'
import { TICK_MS } from './ApiMessageBoardProvider'
import type { WriteResult } from './messageBoardContext'
import {
  ADMIN,
  SALES_MANAGER,
  WANG,
  buttonNamed,
  click,
  deferred,
  detail,
  field,
  hasButton,
  linkNamed,
  mountMessageBoard,
  pageText,
  pressKey,
  reply,
  settle,
  submitFormOf,
  summary,
  totalCount,
  typeInto,
  unmountMessageBoard,
} from './test/mountMessageBoard'
import type { BoardScope, Member, PostDetail, PostStatus, PostSummary, ScopeFilter } from './types'

/*
 * 後端模式的資料層：讀取、定時重讀、換人、寫入、計點擊與標已讀。後端由假的 ./api 扮演。
 */

vi.mock('./api', () => ({
  LIST_LIMIT: 200,
  fetchPosts: vi.fn(),
  fetchManagedPosts: vi.fn(),
  fetchPost: vi.fn(),
  fetchUnreadCounts: vi.fn(),
  fetchMembers: vi.fn(),
  fetchMentionNotifications: vi.fn(),
  createPost: vi.fn(),
  updatePost: vi.fn(),
  deletePost: vi.fn(),
  archivePost: vi.fn(),
  unarchivePost: vi.fn(),
  setPinned: vi.fn(),
  restorePost: vi.fn(),
  addReply: vi.fn(),
  updateReply: vi.fn(),
  deleteReply: vi.fn(),
  restoreReply: vi.fn(),
  viewPost: vi.fn(),
  markPostRead: vi.fn(),
}))
const fetchPosts = vi.mocked(api.fetchPosts)
const fetchManagedPosts = vi.mocked(api.fetchManagedPosts)
const fetchPost = vi.mocked(api.fetchPost)
const fetchUnreadCounts = vi.mocked(api.fetchUnreadCounts)
const fetchMentionNotifications = vi.mocked(api.fetchMentionNotifications)
const viewPost = vi.mocked(api.viewPost)
const markPostRead = vi.mocked(api.markPostRead)

const OK: WriteResult = { ok: true, value: undefined }
const OFFLINE = new ApiError(0, '無法連線到伺服器')

let visibility: DocumentVisibilityState
let focused: boolean

/** 假的後端：一般列表、各狀態的管理列表、單則留言 */
let posts: PostSummary[]
let details: Map<string, PostDetail>

const company = (count: number) => Array.from({ length: count }, (_, index) => summary(`c${index + 1}`, { title: `公司留言 ${index + 1}` }))
const sales = (count: number) =>
  Array.from({ length: count }, (_, index) => summary(`s${index + 1}`, { scope: 'sales', title: `業務留言 ${index + 1}` }))

const hasText = (post: PostSummary, query: string, withAuthor: boolean) =>
  [post.title, post.body, ...(withAuthor ? [post.author_name] : [])].some((text) => text.toLowerCase().includes(query.toLowerCase()))
/** 讀過的一般列表（範圍與搜尋字） */
const listReads = () => fetchPosts.mock.calls.map(([scope, query = '']) => `${scope}|${query}`)
const pickScope = async (label: string) => {
  await click(document.querySelector<HTMLElement>('button[aria-label="範圍"]')!)
  await click([...document.querySelectorAll<HTMLElement>('[role="option"]')].find((option) => option.textContent?.trim() === label)!)
}
const search = async (text: string) => {
  await typeInto(field('搜尋留言'), text)
  await submitFormOf(field('搜尋留言'))
  await settle()
}

async function tick(ms = TICK_MS) {
  await act(async () => {
    vi.advanceTimersByTime(ms)
  })
  await settle()
}
async function setVisibility(next: DocumentVisibilityState) {
  visibility = next
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await settle()
}
async function setFocused(next: boolean) {
  focused = next
  await act(async () => {
    window.dispatchEvent(new Event(next ? 'focus' : 'blur'))
  })
  await settle()
}
const cardLabel = (title: string) =>
  linkNamed(title).closest('[aria-label]')?.getAttribute('aria-label') ?? linkNamed(title).getAttribute('aria-label')

/** 列表頁兩個內容頁籤有沒有未讀紅點 */
const tabDots = () =>
  Object.fromEntries(
    [...document.querySelectorAll('[role="tab"]')].map((tab) => [
      (tab.textContent ?? '').replace('有未讀留言', '').trim(),
      (tab.textContent ?? '').includes('有未讀留言'),
    ]),
  )

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  visibility = 'visible'
  focused = true
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  vi.spyOn(document, 'hasFocus').mockImplementation(() => focused)
  localStorage.clear()
  sessionStorage.clear()
  posts = []
  details = new Map()
  // 前一個測試排了還沒用掉的回傳值（mockReturnValueOnce）不留到下一個測試
  for (const read of [fetchPosts, fetchManagedPosts, fetchPost]) read.mockReset()
  // 和後端一樣：依範圍與搜尋字篩選（管理列表另外比對發文者），最多回 200 則
  fetchPosts.mockImplementation(async (scope: BoardScope, query = '') =>
    posts.filter((post) => post.status === 'normal' && post.scope === scope && hasText(post, query, false)).slice(0, 200),
  )
  fetchManagedPosts.mockImplementation(async (status: PostStatus, scope: ScopeFilter = 'all', query = '') =>
    posts.filter((post) => post.status === status && (scope === 'all' || post.scope === scope) && hasText(post, query, true)).slice(0, 200),
  )
  fetchPost.mockImplementation(async (postId: string) => details.get(postId) ?? null)
  fetchUnreadCounts.mockResolvedValue({})
  fetchMentionNotifications.mockResolvedValue([])
  viewPost.mockResolvedValue(1)
  markPostRead.mockResolvedValue(undefined)
  for (const write of [
    api.updatePost,
    api.deletePost,
    api.archivePost,
    api.unarchivePost,
    api.setPinned,
    api.addReply,
    api.updateReply,
    api.deleteReply,
    api.restoreReply,
  ]) {
    vi.mocked(write).mockResolvedValue(OK)
  }
})

afterEach(() => {
  unmountMessageBoard()
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('依後端網址選擇留言板的資料來源', () => {
  // spectra-scenario: message-board-api / 設定後端網址時讀後端
  it('設定後端網址時讀後端，不寫入瀏覽器的留言資料', async () => {
    posts = company(2)
    await mountMessageBoard(WANG, '/message-board')
    expect(totalCount()).toBe(2)
    expect(pageText()).toContain('公司留言 1')
    expect(localStorage.getItem('eip.messageBoard')).toBeNull()
    expect(localStorage.getItem('eip.messageBoard.read')).toBeNull()
  })

  // spectra-scenario: message-board / 設定後端網址時不使用瀏覽器的留言資料
  it('設定後端網址時不使用瀏覽器的留言資料：不顯示也不改動', async () => {
    const leftover = JSON.stringify([{ ...detail('old', { title: '示範模式留下的留言' }), replies: [] }])
    const marks = JSON.stringify({ [WANG.id]: { old: '2026-12-01T00:00:00.000Z' } })
    localStorage.setItem('eip.messageBoard', leftover)
    localStorage.setItem('eip.messageBoard.read', marks)
    posts = company(1)
    const mounted = await mountMessageBoard(WANG, '/message-board')
    expect(pageText()).not.toContain('示範模式留下的留言')
    expect(totalCount()).toBe(1)
    await act(async () => {
      mounted.ctx().openPost('c1')
      mounted.ctx().markRead('c1')
    })
    expect(localStorage.getItem('eip.messageBoard')).toBe(leftover)
    expect(localStorage.getItem('eip.messageBoard.read')).toBe(marks)
  })
})

describe('一般留言列表讀取後端', () => {
  // spectra-scenario: message-board-api / 讀到之前
  it('讀到之前顯示載入中，沒有卡片也沒有筆數', async () => {
    fetchPosts.mockReturnValue(new Promise(() => {}))
    await mountMessageBoard(WANG, '/message-board')
    expect(pageText()).toContain('載入中…')
    expect(totalCount()).toBeNull()
    expect(document.querySelectorAll('h2')).toHaveLength(0)
  })

  // spectra-scenario: message-board-api / 讀到之後依頁籤顯示
  it('讀到之後依頁籤顯示', async () => {
    posts = [...company(4), ...sales(3)]
    const mounted = await mountMessageBoard(WANG, '/message-board')
    expect(totalCount()).toBe(4)
    await mounted.navigate('/message-board/dept')
    expect(totalCount()).toBe(3)
    // 每個看得到的留言板各讀一次，都帶範圍
    expect([...new Set(listReads())].sort()).toEqual(['company|', 'sales|'])
  })

  // spectra-scenario: message-board-api / 讀取失敗後重新載入
  it('讀取失敗後重新載入', async () => {
    fetchPosts.mockRejectedValueOnce(OFFLINE)
    posts = company(4)
    await mountMessageBoard(WANG, '/message-board')
    expect(pageText()).toContain('留言載入失敗')
    await click(buttonNamed('重新載入'))
    expect(pageText()).not.toContain('留言載入失敗')
    expect(totalCount()).toBe(4)
  })

  // spectra-scenario: message-board-api / 最新回覆列使用後端的回覆者 / 回覆者文字
  it('最新回覆列使用後端的回覆者', async () => {
    const people = (...names: string[]) => names.map((name, index) => ({ id: 50 + index, name }))
    posts = [
      summary('a', { title: '沒人回', created_at: '2026-12-24T00:00:00.000Z' }),
      summary('b', { title: '一人回', created_at: '2026-12-23T00:00:00.000Z', replier_count: 1, latest_repliers: people('黃怡君') }),
      summary('c', {
        title: '兩人回',
        created_at: '2026-12-22T00:00:00.000Z',
        replier_count: 2,
        latest_repliers: people('黃怡君', '林冠宇'),
      }),
    ]
    await mountMessageBoard(WANG, '/message-board')
    const text = (title: string) => linkNamed(title).textContent ?? ''
    expect(text('沒人回')).not.toContain('已回覆')
    expect(text('一人回')).toContain('黃怡君 已回覆')
    expect(text('兩人回')).toContain('黃怡君、林冠宇等 2 人已回覆')
    posts = [summary('d', { title: '五人回', replier_count: 5, latest_repliers: people('黃怡君', '王小明', '林冠宇') })]
    await tick()
    expect(text('五人回')).toContain('黃怡君、王小明等 5 人已回覆')
    expect(text('五人回')).toContain('黃王林黃怡君')
  })
})

describe('未讀與被提及以後端回傳的為準', () => {
  // spectra-scenario: message-board-api / 紅點與未讀數來自後端
  it('紅點與未讀數來自後端', async () => {
    fetchUnreadCounts.mockResolvedValue({ company: 2, sales: 1 })
    const mounted = await mountMessageBoard(WANG, '/message-board')
    expect(mounted.ctx().unread).toMatchObject({ total: 3, company: true, dept: true })
    expect(pageText()).toContain('未讀留言數：3')
    expect(tabDots()).toEqual({ 公司留言板: true, 業務部: true })
  })

  // spectra-scenario: message-board-api / 紅點與未讀數來自後端 / 管理員的頁籤紅點
  it.each([
    [0, 2, false, true, 2],
    [1, 0, true, false, 1],
    [0, 0, false, false, 0],
  ])('管理員的頁籤紅點：公司 %i、部門合計 %i', async (companyCount, deptCount, companyDot, deptDot, total) => {
    fetchUnreadCounts.mockResolvedValue({ company: companyCount, hr: 0, finance: 0, sales: deptCount, marketing: 0, it: 0 })
    const mounted = await mountMessageBoard(ADMIN, '/message-board')
    expect(mounted.ctx().unread).toMatchObject({ total, company: companyDot, dept: deptDot })
    expect(tabDots()).toEqual({ 公司留言板: companyDot, 所有部門: deptDot })
    expect(pageText()).toContain(`未讀留言數：${total}`)
  })

  // spectra-scenario: message-board-api / 卡片標籤依後端的欄位
  it('卡片標籤依後端的欄位', async () => {
    posts = [
      summary('a', { title: '留言A', author_id: 10, is_unread: true, has_new_mention: true }),
      summary('b', { title: '留言B', author_id: 10, is_unread: true }),
      summary('c', { title: '留言C', author_id: 10 }),
    ]
    await mountMessageBoard(WANG, '/message-board')
    expect(cardLabel('留言A')).toBe('留言A，未讀，有人提及你')
    expect(cardLabel('留言B')).toBe('留言B，未讀')
    expect(cardLabel('留言C')).toBe('留言C')
    expect(pageText()).toContain('被提及留言：1')
  })
})

describe('留言詳情依 id 向後端讀取', () => {
  // spectra-scenario: message-board-api / 用網址直接打開詳情
  it('用網址直接打開詳情', async () => {
    const pending = deferred<PostDetail | null>()
    fetchPost.mockReturnValue(pending.promise)
    await mountMessageBoard(WANG, '/message-board/42')
    expect(pageText()).toContain('載入中…')
    await act(async () => {
      pending.resolve(detail('42', { title: '尾牙報名', body: '請報名', replies: [reply('7', { body: '我要參加' })] }))
    })
    await settle()
    expect(pageText()).toContain('尾牙報名')
    expect(pageText()).toContain('請報名')
    expect(pageText()).toContain('我要參加')
    expect(pageText()).toContain('回覆（1）')
  })

  // spectra-scenario: message-board-api / 留言已不存在或看不到
  // spectra-scenario: message-board-api / 留言被別人刪除後頁籤消失
  it('留言已不存在或看不到：找不到這則留言，沒有頁籤，不送 /view 或 /read', async () => {
    sessionStorage.setItem(
      'eip.messageBoardTabs',
      JSON.stringify({ owner: `api:${WANG.id}`, postIds: ['42'], lastList: '/message-board', titles: { '42': '尾牙報名' } }),
    )
    const mounted = await mountMessageBoard(WANG, '/message-board/42')
    expect(pageText()).toContain('找不到這則留言')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板'])
    expect(viewPost).not.toHaveBeenCalled()
    expect(markPostRead).not.toHaveBeenCalled()
  })

  // spectra-scenario: message-board-api / 管理員在一般留言板打開封存的留言
  it('管理員在一般留言板打開封存的留言', async () => {
    details.set('42', detail('42', { status: 'archived' }))
    const mounted = await mountMessageBoard(ADMIN, '/message-board/42')
    expect(pageText()).toContain('找不到這則留言')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板'])
    expect(viewPost).not.toHaveBeenCalled()
  })

  // spectra-scenario: message-board-api / 讀取失敗
  // spectra-scenario: message-board-api / 讀取失敗時不關閉頁籤
  // spectra-scenario: message-board-api / 重新整理後頁籤還在
  it('讀取失敗：顯示留言載入失敗，頁籤還在，重新載入後顯示留言', async () => {
    sessionStorage.setItem(
      'eip.messageBoardTabs',
      JSON.stringify({ owner: `api:${WANG.id}`, postIds: ['42'], lastList: '/message-board', titles: { '42': '2027 尾牙表演節目徵求' } }),
    )
    fetchPost.mockRejectedValueOnce(OFFLINE)
    details.set('42', detail('42', { title: '2027 尾牙表演節目徵求' }))
    const mounted = await mountMessageBoard(WANG, '/message-board/42')
    expect(pageText()).toContain('留言載入失敗')
    expect(pageText()).not.toContain('找不到這則留言')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板', '2027 尾…'])
    await click(buttonNamed('重新載入'))
    expect(pageText()).toContain('2027 尾牙表演節目徵求')
    // 重新整理後打開的是既有頁籤，不計點擊
    expect(viewPost).not.toHaveBeenCalled()
  })

  // spectra-scenario: message-board-api / 重新整理後頁籤還在
  it('重新整理後、後端還沒回應時：頁籤用存下的標題顯示，畫面是載入中', async () => {
    sessionStorage.setItem(
      'eip.messageBoardTabs',
      JSON.stringify({ owner: `api:${WANG.id}`, postIds: ['42'], lastList: '/message-board', titles: { '42': '2027 尾牙表演節目徵求' } }),
    )
    const pending = deferred<PostDetail | null>()
    fetchPost.mockReturnValue(pending.promise)
    const mounted = await mountMessageBoard(WANG, '/message-board/42')
    expect(pageText()).toContain('載入中')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板', '2027 尾…'])
    pending.resolve(detail('42', { title: '2027 尾牙表演節目徵求' }))
    await settle()
    expect(pageText()).toContain('2027 尾牙表演節目徵求')
    expect(viewPost).not.toHaveBeenCalled()
  })
})

describe('管理列表與管理詳情讀取後端', () => {
  // spectra-scenario: message-board-api / 狀態頁籤對應查詢參數
  it('狀態頁籤對應查詢參數', async () => {
    posts = [summary('1', { title: '一般的' }), summary('2', { title: '封存的', status: 'archived' })]
    const mounted = await mountMessageBoard(ADMIN, '/message-board/manage')
    expect(fetchManagedPosts).toHaveBeenLastCalledWith('normal', 'all', '')
    expect(pageText()).toContain('一般的')
    await mounted.navigate('/message-board/manage/archived')
    expect(fetchManagedPosts).toHaveBeenLastCalledWith('archived', 'all', '')
    expect(pageText()).toContain('封存的')
    expect(pageText()).not.toContain('一般的')
  })

  // spectra-scenario: message-board-api / 範圍與搜尋交給後端
  it('範圍與搜尋交給後端', async () => {
    posts = [
      summary('1', { title: '公司一' }),
      summary('2', { title: '公司二' }),
      summary('3', { title: '業務一', scope: 'sales', author_id: 8, author_name: '陳志豪' }),
    ]
    await mountMessageBoard(ADMIN, '/message-board/manage')
    await pickScope('公司留言板')
    expect(fetchManagedPosts).toHaveBeenLastCalledWith('normal', 'company', '')
    expect(totalCount()).toBe(2)
    await pickScope('全部範圍')
    await search('陳志豪')
    expect(fetchManagedPosts).toHaveBeenLastCalledWith('normal', 'all', '陳志豪')
    expect(totalCount()).toBe(1)
    expect(pageText()).toContain('業務一')
  })

  // spectra-scenario: message-board-api / 管理詳情列出已刪除的回覆
  it('管理詳情列出已刪除的回覆', async () => {
    details.set('42', detail('42', { replies: [reply('7'), reply('8', { deleted: true, deleted_by: 'author' })] }))
    await mountMessageBoard(ADMIN, '/message-board/manage/42')
    expect(fetchPost).toHaveBeenCalledWith('42', true)
    expect(pageText()).toContain('此回覆已由作者刪除')
    expect(pageText()).toContain('回覆（1）')
    expect(pageText()).toContain('還原')
  })

  // spectra-scenario: message-board-api / 已刪除留言的管理詳情網址
  it('已刪除留言的管理詳情網址', async () => {
    details.set('42', detail('42', { status: 'deleted' }))
    const mounted = await mountMessageBoard(ADMIN, '/message-board/manage/42')
    expect(pageText()).toContain('這則留言在已刪除區')
    expect(pageText()).toContain('前往已刪除區')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板管理'])
    expect(viewPost).not.toHaveBeenCalled()
  })

  it('管理列表讀取失敗時顯示留言載入失敗', async () => {
    fetchManagedPosts.mockRejectedValue(OFFLINE)
    await mountMessageBoard(ADMIN, '/message-board/manage')
    expect(pageText()).toContain('留言載入失敗')
  })
})

describe('定時重新讀取留言板', () => {
  // spectra-scenario: message-board-api / 別人發的留言在 30 秒內出現
  it('別人發的留言在 30 秒內出現', async () => {
    posts = company(1)
    await mountMessageBoard(WANG, '/message-board')
    expect(totalCount()).toBe(1)
    posts = company(2)
    await tick()
    expect(totalCount()).toBe(2)
  })

  // spectra-scenario: message-board-api / 分頁在背景時不讀取
  it('分頁在背景時不讀取，變回可見時立即讀一次', async () => {
    await mountMessageBoard(WANG, '/message-board')
    await setVisibility('hidden')
    const before = [fetchPosts.mock.calls.length, fetchUnreadCounts.mock.calls.length]
    await tick(TICK_MS * 3)
    expect([fetchPosts.mock.calls.length, fetchUnreadCounts.mock.calls.length]).toEqual(before)
    await setVisibility('visible')
    // 王小明看得到公司與業務部兩個留言板，各讀一次
    expect([fetchPosts.mock.calls.length, fetchUnreadCounts.mock.calls.length]).toEqual([before[0] + 2, before[1] + 1])
  })

  // spectra-scenario: message-board-api / 重新讀取失敗時保留畫面
  it('重新讀取失敗時保留畫面', async () => {
    posts = company(3)
    await mountMessageBoard(WANG, '/message-board')
    fetchPosts.mockRejectedValue(OFFLINE)
    fetchUnreadCounts.mockRejectedValue(OFFLINE)
    await tick()
    expect(totalCount()).toBe(3)
    expect(pageText()).not.toContain('留言載入失敗')
  })

  // spectra-scenario: message-board-api / 不在留言板時只讀未讀數
  it('不在留言板時只讀未讀數', async () => {
    await mountMessageBoard(WANG, '/calendar')
    await tick()
    expect(fetchUnreadCounts).toHaveBeenCalledTimes(2)
    expect(fetchPosts).not.toHaveBeenCalled()
    expect(fetchManagedPosts).not.toHaveBeenCalled()
  })

  it('較早送出的請求比較晚回來時，結果丟棄', async () => {
    const slow = deferred<PostSummary[]>()
    fetchPosts.mockReturnValueOnce(slow.promise)
    posts = company(2)
    await mountMessageBoard(WANG, '/message-board')
    await tick()
    expect(totalCount()).toBe(2)
    await act(async () => {
      slow.resolve(company(5))
    })
    await settle()
    expect(totalCount()).toBe(2)
  })
})

describe('登入者換人時清掉前一位的留言板資料', () => {
  // spectra-scenario: message-board-api / 換人後不顯示前一位的資料
  it('換人後不顯示前一位的資料', async () => {
    posts = company(4)
    details.set('c1', detail('c1', { title: '公司留言 1' }))
    const mounted = await mountMessageBoard(ADMIN, '/message-board/c1')
    expect(mounted.tabs()).toHaveLength(2)
    await mounted.navigate('/message-board')
    await typeInto(field('搜尋留言'), '公司留言 1')
    await submitFormOf(field('搜尋留言'))
    expect(totalCount()).toBe(1)

    const next = deferred<PostSummary[]>()
    fetchPosts.mockReturnValue(next.promise)
    await mounted.setUser(WANG)
    expect(pageText()).toContain('載入中…')
    expect(pageText()).not.toContain('公司留言 1')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板'])
    await act(async () => {
      next.resolve(company(2))
    })
    await settle()
    expect(totalCount()).toBe(2)
    expect(mounted.ctx().identity).toBe(`api:${WANG.id}`)
  })

  // spectra-scenario: message-board-api / 前一位的回應比較晚回來
  it('前一位的回應比較晚回來時丟棄', async () => {
    const adminList = deferred<PostSummary[]>()
    fetchPosts.mockReturnValueOnce(adminList.promise)
    const mounted = await mountMessageBoard(ADMIN, '/message-board')
    posts = company(1)
    await mounted.setUser(WANG)
    expect(totalCount()).toBe(1)
    await act(async () => {
      adminList.resolve(company(9))
    })
    await settle()
    expect(totalCount()).toBe(1)
  })
})

describe('打開留言時向後端計點擊與標已讀', () => {
  const unread = () => summary('42', { title: '尾牙報名', author_id: 10, author_name: '林冠宇', view_count: 7, is_unread: true })
  const serve = (post: PostSummary) => {
    posts = [post]
    details.set(post.id, { ...post, replies: [] })
  }

  // spectra-scenario: message-board-api / 新開頁籤計一次點擊
  it('新開頁籤計一次點擊，用回傳的點擊數', async () => {
    serve(unread())
    viewPost.mockResolvedValue(8)
    await mountMessageBoard(WANG, '/message-board')
    await click(linkNamed('尾牙報名'))
    expect(viewPost).toHaveBeenCalledTimes(1)
    expect(viewPost).toHaveBeenCalledWith('42')
    expect(pageText()).toContain('點擊數 8')
    expect(markPostRead).not.toHaveBeenCalled()
  })

  // spectra-scenario: message-board-api / 切回既有頁籤不加點擊數
  it('切回既有頁籤不加點擊數，重新整理也不加', async () => {
    serve(unread())
    const mounted = await mountMessageBoard(WANG, '/message-board')
    await click(linkNamed('尾牙報名'))
    serve({ ...unread(), is_unread: false })
    await mounted.navigate('/message-board')
    await click(linkNamed('尾牙報名'))
    expect(viewPost).toHaveBeenCalledTimes(1)
    await mountMessageBoard(WANG, '/message-board/42')
    expect(pageText()).toContain('尾牙報名')
    expect(viewPost).toHaveBeenCalledTimes(1)
  })

  // spectra-scenario: message-board-api / 停在詳情頁時被提及
  it('停在詳情頁時被提及：送 /read，不送 /view', async () => {
    serve({ ...unread(), is_unread: false })
    await mountMessageBoard(WANG, '/message-board/42')
    expect(viewPost).toHaveBeenCalledTimes(1)
    expect(markPostRead).not.toHaveBeenCalled()
    serve({ ...unread(), is_unread: true, has_new_mention: true })
    await tick()
    expect(markPostRead).toHaveBeenCalledTimes(1)
    expect(markPostRead).toHaveBeenCalledWith('42')
    expect(viewPost).toHaveBeenCalledTimes(1)
  })

  // spectra-scenario: message-board-api / 視窗沒有焦點時不標已讀
  it('視窗沒有焦點時不標已讀，取得焦點後才送', async () => {
    serve({ ...unread(), is_unread: false })
    await mountMessageBoard(WANG, '/message-board/42')
    await setFocused(false)
    serve(unread())
    await tick()
    expect(markPostRead).not.toHaveBeenCalled()
    await setFocused(true)
    expect(markPostRead).toHaveBeenCalledTimes(1)
  })

  it('新開頁籤時視窗沒有焦點：等到有焦點才送 /view', async () => {
    serve(unread())
    focused = false
    await mountMessageBoard(WANG, '/message-board/42')
    expect(viewPost).not.toHaveBeenCalled()
    await setFocused(true)
    expect(viewPost).toHaveBeenCalledTimes(1)
    expect(markPostRead).not.toHaveBeenCalled()
  })

  // spectra-scenario: message-board-api / 標已讀後列表立即更新
  it('標已讀後列表立即更新，並重新讀取未讀數', async () => {
    serve(unread())
    const mounted = await mountMessageBoard(WANG, '/message-board')
    expect(cardLabel('尾牙報名')).toContain('未讀')
    const counts = fetchUnreadCounts.mock.calls.length
    // 之後的列表重讀都不回來：卡片沒有「未讀」只能是本機先改的
    fetchPosts.mockReturnValue(new Promise(() => {}))
    await click(linkNamed('尾牙報名'))
    expect(fetchUnreadCounts.mock.calls.length).toBe(counts + 1)
    await mounted.navigate('/message-board')
    expect(cardLabel('尾牙報名')).toBe('尾牙報名')
  })

  it('/view 失敗時不顯示錯誤，未讀的留言改送 /read', async () => {
    serve(unread())
    viewPost.mockRejectedValue(OFFLINE)
    await mountMessageBoard(WANG, '/message-board/42')
    expect(pageText()).toContain('點擊數 7')
    expect(pageText()).not.toContain('失敗')
    expect(markPostRead).toHaveBeenCalledTimes(1)
  })
})

describe('留言與回覆寫入後端', () => {
  // spectra-scenario: message-board-api / 發布後打開新留言
  it('發布後打開新留言', async () => {
    vi.mocked(api.createPost).mockImplementation(async (values, scope) => {
      const created = summary('88', { title: values.title, body: values.body, scope })
      details.set('88', { ...created, replies: [] })
      return { ok: true, value: created }
    })
    const mounted = await mountMessageBoard(WANG, '/message-board/new')
    await typeInto(field('標題'), '客戶回饋整理')
    await typeInto(field('內文'), '這週的客戶回饋')
    await click(buttonNamed('發布'))
    expect(api.createPost).toHaveBeenCalledWith({ title: '客戶回饋整理', body: '這週的客戶回饋' }, 'company')
    expect(mounted.path()).toBe('/message-board/88')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板', '客戶回饋整理'])
    expect(viewPost).toHaveBeenCalledWith('88')
  })

  // spectra-scenario: message-board-api / 送出回覆
  it('送出回覆：回覆出現在最後，回覆數加 1，回覆框清空', async () => {
    details.set('42', detail('42', { replies: [reply('7')] }))
    vi.mocked(api.addReply).mockImplementation(async (_postId, body) => {
      details.set('42', detail('42', { replies: [reply('7'), reply('8', { body, author_id: 9, author_name: '王小明' })] }))
      return OK
    })
    await mountMessageBoard(WANG, '/message-board/42')
    await typeInto(field('回覆內容'), '我也想報名')
    await submitFormOf(field('回覆內容'))
    expect(api.addReply).toHaveBeenCalledWith('42', '我也想報名')
    expect(pageText()).toContain('回覆（2）')
    expect([...document.querySelectorAll('li[aria-label^="回覆"]')].at(-1)?.textContent).toContain('我也想報名')
    expect(field('回覆內容').value).toBe('')
  })

  // spectra-scenario: message-board-api / 結果回來前不能重複送出
  it('結果回來前不能重複送出', async () => {
    const pending = deferred<WriteResult<PostSummary>>()
    vi.mocked(api.createPost).mockReturnValue(pending.promise)
    await mountMessageBoard(WANG, '/message-board/new')
    await typeInto(field('標題'), '標題')
    await typeInto(field('內文'), '內文')
    await click(buttonNamed('發布'))
    expect(buttonNamed('發布').disabled).toBe(true)
    await submitFormOf(field('標題'))
    expect(api.createPost).toHaveBeenCalledTimes(1)
  })

  it('編輯留言時把讀到的原始內容交給 api 比對，只送改過的欄位', async () => {
    details.set('42', detail('42', { title: '原標題', body: '原內文' }))
    const mounted = await mountMessageBoard(WANG, '/message-board/42/edit')
    await typeInto(field('標題'), '新標題')
    await click(buttonNamed('儲存'))
    expect(api.updatePost).toHaveBeenCalledWith(
      '42',
      { title: '新標題', body: '原內文' },
      expect.objectContaining({ title: '原標題', body: '原內文' }),
    )
    expect(mounted.path()).toBe('/message-board/42')
  })

  // spectra-scenario: message-board-api / 後端拒絕後輸入的內容還在
  it('後端拒絕後輸入的內容還在，並重新讀取詳情', async () => {
    details.set('42', detail('42'))
    vi.mocked(api.addReply).mockResolvedValue({ ok: false, uncertain: false, message: '這則留言已被封存或刪除，無法完成這個操作' })
    await mountMessageBoard(WANG, '/message-board/42')
    const reads = fetchPost.mock.calls.length
    await typeInto(field('回覆內容'), '我也想報名')
    await submitFormOf(field('回覆內容'))
    expect(pageText()).toContain('這則留言已被封存或刪除，無法完成這個操作')
    expect(field('回覆內容').value).toBe('我也想報名')
    expect(fetchPost.mock.calls.length).toBe(reads + 1)
  })

  it('作者刪除留言成功後回到列表，頁籤消失', async () => {
    posts = [summary('42', { title: '尾牙報名' })]
    details.set('42', detail('42', { title: '尾牙報名' }))
    vi.mocked(api.deletePost).mockImplementation(async () => {
      posts = []
      details.delete('42')
      return OK
    })
    const mounted = await mountMessageBoard(WANG, '/message-board/42')
    expect(mounted.tabs()).toHaveLength(2)
    await click(buttonNamed('刪除留言'))
    await click(buttonNamed('確定刪除'))
    expect(api.deletePost).toHaveBeenCalledWith('42')
    expect(mounted.path()).toBe('/message-board')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板'])
    expect(pageText()).toContain('這個留言板還沒有留言')
  })
})

describe('管理操作寫入後端', () => {
  const inCard = (title: string, name: string) =>
    [...document.querySelector(`article[aria-label="${title}"]`)!.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === name,
    )!

  // spectra-scenario: message-board-api / 從列表置頂
  it('從列表置頂：顯示完成提示，列表重新讀取', async () => {
    posts = [summary('1', { title: '測試環境部署時段調整' })]
    vi.mocked(api.setPinned).mockImplementation(async () => {
      posts = [summary('1', { title: '測試環境部署時段調整', is_pinned: true })]
      return OK
    })
    await mountMessageBoard(ADMIN, '/message-board/manage')
    await click(inCard('測試環境部署時段調整', '置頂'))
    expect(api.setPinned).toHaveBeenCalledWith('1', true)
    expect(pageText()).toContain('已置頂「測試環境部署時段調整」')
    expect(inCard('測試環境部署時段調整', '取消置頂')).toBeTruthy()
  })

  // spectra-scenario: message-board-api / 還原後的提示依後端的狀態
  it('還原後的提示依後端的狀態，已刪除列表不再有這則留言', async () => {
    posts = [summary('1', { title: 'Q3 業績檢討會議紀錄', status: 'deleted', status_before_delete: 'archived' })]
    vi.mocked(api.restorePost).mockImplementation(async () => {
      posts = [summary('1', { title: 'Q3 業績檢討會議紀錄', status: 'archived' })]
      return { ok: true, value: 'archived' }
    })
    await mountMessageBoard(ADMIN, '/message-board/manage/deleted')
    await click(inCard('Q3 業績檢討會議紀錄', '還原'))
    expect(pageText()).toContain('已還原「Q3 業績檢討會議紀錄」至封存區')
    expect(document.querySelector('article')).toBeNull()
  })

  // spectra-scenario: message-board-api / 管理卡片的操作被拒絕
  it('管理卡片的操作被拒絕：失敗提示列超過 2 秒仍在，列表已重新讀取', async () => {
    posts = [summary('1', { title: '舊公告', status: 'archived' })]
    vi.mocked(api.unarchivePost).mockResolvedValue({
      ok: false,
      uncertain: false,
      message: '這則留言或回覆的狀態已經改變，請查看更新後的內容',
    })
    await mountMessageBoard(ADMIN, '/message-board/manage/archived')
    const reads = fetchManagedPosts.mock.calls.length
    await click(inCard('舊公告', '取消封存'))
    const toast = () => document.querySelector('[role="alert"]')?.textContent ?? ''
    expect(toast()).toContain('失敗')
    expect(toast()).toContain('這則留言或回覆的狀態已經改變，請查看更新後的內容')
    expect(fetchManagedPosts.mock.calls.length).toBe(reads + 1)
    await tick(5000)
    expect(toast()).toContain('失敗')
  })

  it('封存、取消封存、刪除與回覆的刪除、還原各自呼叫對應的 api', async () => {
    const mounted = await mountMessageBoard(ADMIN)
    await act(async () => {
      await mounted.ctx().setStatus('1', 'archived')
      await mounted.ctx().setStatus('1', 'normal')
      await mounted.ctx().setStatus('1', 'deleted')
      await mounted.ctx().setReplyDeleted('1', '7', true)
      await mounted.ctx().setReplyDeleted('1', '7', false)
    })
    expect(api.archivePost).toHaveBeenCalledWith('1')
    expect(api.unarchivePost).toHaveBeenCalledWith('1')
    expect(api.deletePost).toHaveBeenCalledWith('1')
    expect(api.deleteReply).toHaveBeenCalledWith('1', '7')
    expect(api.restoreReply).toHaveBeenCalledWith('1', '7')
  })
})

describe('提及的候選人與醒目標示來自後端', () => {
  const fetchMembers = vi.mocked(api.fetchMembers)
  const options = () => [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent)
  const salesPost = () => details.set('s1', detail('s1', { scope: 'sales', title: '客戶拜訪排程協調' }))

  // spectra-scenario: message-board-api / 選單向後端查詢
  it('選單向後端查詢，顯示姓名與部門，最多 6 位', async () => {
    salesPost()
    fetchMembers.mockResolvedValue([
      { id: 10, name: '林冠宇', detail: '業務部' },
      { id: 1, name: '林管理', detail: '' },
      ...Array.from({ length: 6 }, (_, index) => ({ id: 20 + index, name: `林同事${index}`, detail: '業務部' })),
    ])
    await mountMessageBoard(WANG, '/message-board/s1')
    await typeInto(field('回覆內容'), '請 @林')
    expect(fetchMembers).toHaveBeenLastCalledWith('sales', '林')
    expect(options()).toHaveLength(6)
    expect(options().slice(0, 2)).toEqual(['林林冠宇業務部', '林林管理'])
  })

  // spectra-scenario: message-board-api / 較早的查詢比較晚回來
  it('較早的查詢比較晚回來時丟棄', async () => {
    salesPost()
    const early = deferred<{ id: number; name: string; detail: string }[]>()
    fetchMembers.mockImplementation((_scope, query) =>
      query === '林' ? early.promise : Promise.resolve([{ id: 10, name: '林冠宇', detail: '業務部' }]),
    )
    await mountMessageBoard(WANG, '/message-board/s1')
    await typeInto(field('回覆內容'), '@林')
    expect(options()).toEqual([])
    await typeInto(field('回覆內容'), '@林冠')
    expect(options()).toEqual(['林林冠宇業務部'])
    await act(async () => {
      early.resolve([
        { id: 10, name: '林冠宇', detail: '業務部' },
        { id: 11, name: '林小華', detail: '業務部' },
      ])
    })
    await settle()
    expect(options()).toEqual(['林林冠宇業務部'])
  })

  // spectra-scenario: message-board-api / 名單讀不到
  it('名單讀不到：顯示同事名單載入失敗，Enter 關閉選單並照常送出', async () => {
    salesPost()
    fetchMembers.mockRejectedValue(OFFLINE)
    await mountMessageBoard(WANG, '/message-board/s1')
    await typeInto(field('回覆內容'), '請 @林')
    expect(document.querySelector('[role="listbox"]')?.textContent).toBe('同事名單載入失敗')
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    await act(async () => {
      field('回覆內容').dispatchEvent(enter)
    })
    // Enter 沒有被選單攔下，瀏覽器會照常送出表單
    expect(enter.defaultPrevented).toBe(false)
    expect(document.querySelector('[role="listbox"]')).toBeNull()
    await submitFormOf(field('回覆內容'))
    expect(api.addReply).toHaveBeenCalledWith('s1', '請 @林')
  })

  // spectra-scenario: message-board-api / 醒目標示用後端的提及名單
  it('醒目標示用後端的提及名單', async () => {
    details.set(
      '42',
      detail('42', {
        body: '請 @王小明 和 @不存在 確認',
        mention_names: ['王小明'],
        replies: [reply('7', { body: '@林冠宇 收到 @陳志豪', mention_names: ['陳志豪'] })],
      }),
    )
    await mountMessageBoard(WANG, '/message-board/42')
    const highlighted = [...document.querySelectorAll('span.bg-teal-50')].map((span) => span.textContent)
    expect(highlighted).toEqual(['@王小明', '@陳志豪'])
  })

  // spectra-scenario: message-board-api / 發布到部門前確認提及的人看得到
  it('發布到部門前確認提及的人看得到', async () => {
    fetchMembers.mockImplementation(async (scope) => (scope === 'company' ? [{ id: 4, name: '黃怡君', detail: '人資部' }] : []))
    await mountMessageBoard(ADMIN, '/message-board/new?board=dept')
    await typeInto(field('標題'), '財務公告')
    await typeInto(field('內文'), '請 @黃')
    // 還沒選「發布到」時用公司留言板的名單
    expect(fetchMembers).toHaveBeenLastCalledWith('company', '黃')
    await pressKey(field('內文'), 'Enter')
    expect(field('內文').value).toBe('請 @黃怡君 ')
    await click(document.querySelector<HTMLElement>('button[aria-haspopup="listbox"]')!)
    await click([...document.querySelectorAll<HTMLElement>('[role="option"]')].find((option) => option.textContent?.trim() === '財務部')!)
    await click(buttonNamed('發布'))
    expect(fetchMembers).toHaveBeenLastCalledWith('finance', '黃怡君')
    expect(pageText()).toContain('@黃怡君 看不到財務部的留言，請移除提及或改選部門')
    expect(api.createPost).not.toHaveBeenCalled()

    // 確認用的查詢失敗：不送出
    fetchMembers.mockRejectedValue(OFFLINE)
    await click(buttonNamed('發布'))
    expect(pageText()).toContain('同事名單載入失敗，請稍後再試')
    expect(api.createPost).not.toHaveBeenCalled()

    // 提及的人看得到（或文字已經移除）時照常發布
    fetchMembers.mockResolvedValue([{ id: 4, name: '黃怡君', detail: '人資部' }])
    vi.mocked(api.createPost).mockResolvedValue({ ok: true, value: summary('88', { scope: 'finance' }) })
    await click(buttonNamed('發布'))
    expect(api.createPost).toHaveBeenCalledWith({ title: '財務公告', body: '請 @黃怡君 ' }, 'finance')
  })
})

describe('鈴鐺的提及通知來自後端', () => {
  const mention = { id: 'mention:15', title: '洪詩涵 在回覆中提及了你', detail: '2027 尾牙表演節目徵求', time: '2026-12-22T02:00:00.000Z' }

  // spectra-scenario: message-board-api / 回覆提及時鈴鐺出現通知
  it('登入後讀取通知，不在留言板也會每 30 秒重讀', async () => {
    fetchMentionNotifications.mockResolvedValue([mention])
    const mounted = await mountMessageBoard(WANG)
    expect(mounted.ctx().notifications).toEqual([mention])
    const second = { ...mention, id: 'mention:16' }
    fetchMentionNotifications.mockResolvedValue([second, mention])
    await tick()
    expect(mounted.ctx().notifications).toEqual([second, mention])
  })

  it('讀取失敗時保留原本的通知；從未讀到時是空的清單', async () => {
    fetchMentionNotifications.mockRejectedValueOnce(OFFLINE)
    const mounted = await mountMessageBoard(WANG)
    expect(mounted.ctx().notifications).toEqual([])
    fetchMentionNotifications.mockResolvedValue([mention])
    await tick()
    expect(mounted.ctx().notifications).toEqual([mention])
    fetchMentionNotifications.mockRejectedValue(OFFLINE)
    await tick()
    expect(mounted.ctx().notifications).toEqual([mention])
  })

  it('分頁不可見時不讀通知；換人後清掉前一位的通知', async () => {
    fetchMentionNotifications.mockResolvedValue([mention])
    const mounted = await mountMessageBoard(WANG)
    await setVisibility('hidden')
    const calls = fetchMentionNotifications.mock.calls.length
    await tick(TICK_MS * 2)
    expect(fetchMentionNotifications.mock.calls.length).toBe(calls)
    fetchMentionNotifications.mockReturnValue(new Promise(() => {}))
    await mounted.setUser(ADMIN)
    expect(mounted.ctx().notifications).toEqual([])
  })
})

describe('後端模式的留言頁籤', () => {
  it('最多 6 個留言頁籤，打開第 7 則時關閉最早的', async () => {
    for (let index = 1; index <= 7; index += 1) details.set(`p${index}`, detail(`p${index}`, { title: `留言${index}` }))
    const mounted = await mountMessageBoard(WANG, '/message-board/p1')
    for (let index = 2; index <= 7; index += 1) await mounted.navigate(`/message-board/p${index}`)
    expect(mounted.tabs()?.map((tab) => tab.id)).toEqual(['board', 'post:p2', 'post:p3', 'post:p4', 'post:p5', 'post:p6', 'post:p7'])
    const stored = JSON.parse(sessionStorage.getItem('eip.messageBoardTabs') ?? '{}') as { titles: Record<string, string> }
    expect(Object.keys(stored.titles)).toEqual(['p2', 'p3', 'p4', 'p5', 'p6', 'p7'])
    expect(stored.titles.p7).toBe('留言7')
  })

  it('管理的頁籤：封存的留言可以開，讀取失敗時保留', async () => {
    sessionStorage.setItem(
      'eip.messageBoardManageTabs',
      JSON.stringify({ owner: `api:${ADMIN.id}`, postIds: ['42'], lastList: '/message-board/manage', titles: { '42': '封存的留言' } }),
    )
    fetchPost.mockRejectedValue(OFFLINE)
    const mounted = await mountMessageBoard(ADMIN, '/message-board/manage/42')
    expect(pageText()).toContain('留言載入失敗')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板管理', '封存的留言'])
  })

  it('主管封存成功後，這則留言的頁籤消失', async () => {
    const post = summary('s1', { scope: 'sales', title: '客戶拜訪', author_id: 10, author_name: '林冠宇' })
    posts = [post]
    details.set('s1', { ...post, replies: [] })
    vi.mocked(api.archivePost).mockImplementation(async () => {
      posts = []
      details.delete('s1')
      return OK
    })
    const mounted = await mountMessageBoard(SALES_MANAGER, '/message-board/s1')
    await click(buttonNamed('封存留言'))
    await click(buttonNamed('確定封存'))
    expect(mounted.path()).toBe('/message-board/dept')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板'])
    expect(pageText()).toContain('已封存「客戶拜訪」')
  })
})

describe('驗證後補上的行為', () => {
  const REJECTED: WriteResult<never> = { ok: false, uncertain: false, message: '這則留言已被封存或刪除，無法完成這個操作' }

  // spectra-scenario: message-board-api / 後端拒絕後輸入的內容還在
  it('回覆被拒絕、重讀時留言已經看不到：畫面、提示與打好的字都留著', async () => {
    details.set('42', detail('42', { title: '尾牙報名', author_id: 10, author_name: '林冠宇' }))
    vi.mocked(api.addReply).mockImplementation(async () => {
      details.delete('42')
      return REJECTED
    })
    const mounted = await mountMessageBoard(WANG, '/message-board/42')
    await typeInto(field('回覆內容'), '我也想報名')
    await submitFormOf(field('回覆內容'))
    expect(pageText()).toContain('這則留言已被封存或刪除，無法完成這個操作')
    expect(pageText()).not.toContain('找不到這則留言')
    expect(field('回覆內容').value).toBe('我也想報名')
    // 離開再回來就是找不到
    await mounted.navigate('/message-board')
    await mounted.navigate('/message-board/42')
    expect(pageText()).toContain('找不到這則留言')
  })

  it('管理詳情回覆被拒絕、重讀時留言已封存：回覆框與提示都留著', async () => {
    details.set('42', detail('42', { title: '尾牙報名' }))
    vi.mocked(api.addReply).mockImplementation(async () => {
      details.set('42', detail('42', { title: '尾牙報名', status: 'archived' }))
      return REJECTED
    })
    await mountMessageBoard(ADMIN, '/message-board/manage/42')
    await typeInto(field('回覆內容'), '補充說明')
    await submitFormOf(field('回覆內容'))
    expect(pageText()).toContain('這則留言已被封存或刪除，無法完成這個操作')
    expect(field('回覆內容').value).toBe('補充說明')
  })

  // spectra-scenario: message-board-api / 留言被別人刪除後頁籤消失
  it('留言消失後頁籤從存檔移除，重新整理也不會再出現', async () => {
    details.set('42', detail('42', { title: '尾牙報名' }))
    const mounted = await mountMessageBoard(WANG, '/message-board/42')
    expect(mounted.tabs()).toHaveLength(2)
    details.delete('42')
    await tick()
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板'])
    expect(JSON.parse(sessionStorage.getItem('eip.messageBoardTabs') ?? '{}')).toMatchObject({ postIds: [], titles: {} })
    // 重新整理時後端還沒回應：不會用存下的標題再顯示
    fetchPost.mockReturnValue(new Promise(() => {}))
    const again = await mountMessageBoard(WANG, '/message-board')
    expect(again.tabs()?.map((tab) => tab.label)).toEqual(['留言板'])
  })

  // spectra-scenario: message-board-api / 換人後不顯示前一位的資料
  it('登出後換另一個人登入：不採用前一位存下的頁籤，搜尋框是空的', async () => {
    posts = company(2)
    details.set('c1', detail('c1', { title: '公司留言 1' }))
    const first = await mountMessageBoard(ADMIN, '/message-board/c1')
    expect(first.tabs()).toHaveLength(2)
    // 登出會卸載整個版面；同一個瀏覽器分頁（sessionStorage 還在）換王小明登入
    fetchPost.mockReturnValue(new Promise(() => {}))
    const second = await mountMessageBoard(WANG, '/message-board')
    expect(second.tabs()?.map((tab) => tab.label)).toEqual(['留言板'])
    for (const key of ['eip.messageBoardTabs', 'eip.messageBoardManageTabs']) {
      expect(sessionStorage.getItem(key) ?? '').not.toContain('公司留言 1')
    }
  })

  it('版面沒有卸載就換人：搜尋框的文字也清空', async () => {
    posts = company(3)
    const mounted = await mountMessageBoard(ADMIN, '/message-board')
    await typeInto(field('搜尋留言'), '公司留言 1')
    await submitFormOf(field('搜尋留言'))
    await mounted.setUser(WANG)
    expect(field('搜尋留言').value).toBe('')
    expect(totalCount()).toBe(3)
  })

  it('編輯留言以打開表單時的內容比對：背景重讀到別處改過的內文，不會被當成自己沒改', async () => {
    details.set('42', detail('42', { title: '原標題', body: '原內文' }))
    await mountMessageBoard(WANG, '/message-board/42/edit')
    // 自己在另一個視窗改了內文，這邊的定時重讀讀到了
    details.set('42', detail('42', { title: '原標題', body: '別處改過的內文' }))
    await tick()
    await typeInto(field('標題'), '新標題')
    await click(buttonNamed('儲存'))
    expect(api.updatePost).toHaveBeenCalledWith('42', { title: '新標題', body: '原內文' }, { title: '原標題', body: '原內文' })
  })

  it('/read 失敗後，下一次重讀時再送', async () => {
    const post = summary('42', { author_id: 10, author_name: '林冠宇', is_unread: false })
    details.set('42', { ...post, replies: [] })
    await mountMessageBoard(WANG, '/message-board/42')
    markPostRead.mockRejectedValueOnce(OFFLINE)
    details.set('42', { ...post, is_unread: true, replies: [] })
    await tick()
    expect(markPostRead).toHaveBeenCalledTimes(1)
    await tick()
    expect(markPostRead).toHaveBeenCalledTimes(2)
    // 成功之後不再送
    details.set('42', { ...post, is_unread: false, replies: [] })
    await tick()
    expect(markPostRead).toHaveBeenCalledTimes(2)
  })

  // spectra-scenario: message-board-api / 分頁在背景時不讀取
  it('在背景分頁載入時不讀取，變成可見才讀', async () => {
    visibility = 'hidden'
    await mountMessageBoard(WANG, '/message-board')
    expect(fetchUnreadCounts).not.toHaveBeenCalled()
    expect(fetchMentionNotifications).not.toHaveBeenCalled()
    expect(fetchPosts).not.toHaveBeenCalled()
    await setVisibility('visible')
    expect(fetchUnreadCounts).toHaveBeenCalledTimes(1)
    expect(fetchMentionNotifications).toHaveBeenCalledTimes(1)
    expect(listReads().sort()).toEqual(['company|', 'sales|'])
  })

  // spectra-scenario: message-board-api / 作者姓名來自後端
  it('詳情頁的作者與頭像首字用後端的姓名', async () => {
    details.set('42', detail('42', { author_id: 99, author_name: '王小明' }))
    await mountMessageBoard(ADMIN, '/message-board/42')
    expect(pageText()).toContain('王王小明')
    expect(pageText()).not.toContain('未知使用者')
  })

  // spectra-scenario: message-board-api / 沒有改任何欄位
  it('沒有改任何欄位直接儲存：回到詳情頁', async () => {
    details.set('42', detail('42', { title: '原標題', body: '原內文' }))
    const mounted = await mountMessageBoard(WANG, '/message-board/42/edit')
    await click(buttonNamed('儲存'))
    expect(api.updatePost).toHaveBeenCalledWith('42', { title: '原標題', body: '原內文' }, { title: '原標題', body: '原內文' })
    expect(mounted.path()).toBe('/message-board/42')
  })

  // spectra-scenario: message-board-api / 後端拒絕後輸入的內容還在
  it('編輯留言被拒絕、重讀時留言已經不在：表單、提示與改過的字都留著', async () => {
    details.set('42', detail('42', { title: '原標題', body: '原內文' }))
    vi.mocked(api.updatePost).mockImplementation(async () => {
      details.delete('42')
      return REJECTED
    })
    const mounted = await mountMessageBoard(WANG, '/message-board/42/edit')
    await typeInto(field('標題'), '新標題')
    await click(buttonNamed('儲存'))
    expect(pageText()).toContain('這則留言已被封存或刪除，無法完成這個操作')
    expect(pageText()).not.toContain('找不到這則留言')
    expect(field('標題').value).toBe('新標題')
    expect(mounted.path()).toBe('/message-board/42/edit')
  })

  // spectra-scenario: message-board-api / 後端拒絕後輸入的內容還在
  it('詳情頁刪除留言被拒絕、重讀時留言已經不在：對話框與提示都留著', async () => {
    details.set('42', detail('42', { title: '尾牙報名' }))
    vi.mocked(api.deletePost).mockImplementation(async () => {
      details.delete('42')
      return REJECTED
    })
    await mountMessageBoard(WANG, '/message-board/42')
    await click(buttonNamed('刪除留言'))
    await click(buttonNamed('確定刪除'))
    expect(pageText()).toContain('這則留言已被封存或刪除，無法完成這個操作')
    expect(pageText()).not.toContain('找不到這則留言')
    expect(hasButton('確定刪除')).toBe(true)
    // 關掉對話框後才換成找不到
    await click(buttonNamed('取消'))
    expect(pageText()).toContain('找不到這則留言')
  })

  // spectra-scenario: message-board-api / 後端拒絕後輸入的內容還在
  it('管理詳情刪除留言被拒絕、重讀時留言已被別人刪除：對話框與提示都留著', async () => {
    details.set('42', detail('42', { title: '尾牙報名' }))
    vi.mocked(api.deletePost).mockImplementation(async () => {
      details.set('42', detail('42', { title: '尾牙報名', status: 'deleted' }))
      return REJECTED
    })
    await mountMessageBoard(ADMIN, '/message-board/manage/42')
    await click(buttonNamed('刪除留言'))
    await click(buttonNamed('確定刪除'))
    expect(pageText()).toContain('這則留言已被封存或刪除，無法完成這個操作')
    expect(pageText()).not.toContain('這則留言在已刪除區')
    expect(hasButton('確定刪除')).toBe(true)
  })

  it('刪除成功後、重讀還沒回來時：不會先閃出找不到這則留言', async () => {
    posts = [summary('42', { title: '尾牙報名' })]
    details.set('42', detail('42', { title: '尾牙報名' }))
    const reread = deferred<PostDetail | null>()
    vi.mocked(api.deletePost).mockImplementation(async () => {
      posts = []
      fetchPost.mockReturnValue(reread.promise)
      return OK
    })
    const mounted = await mountMessageBoard(WANG, '/message-board/42')
    await click(buttonNamed('刪除留言'))
    await click(buttonNamed('確定刪除'))
    expect(pageText()).not.toContain('找不到這則留言')
    expect(buttonNamed('確定刪除').disabled).toBe(true)
    reread.resolve(null)
    await settle()
    expect(mounted.path()).toBe('/message-board')
  })
})

describe('管理員先後在一般詳情與管理詳情打開同一則留言', () => {
  const post = (overrides: Partial<PostSummary> = {}) =>
    detail('42', { title: '尾牙報名', author_id: 10, author_name: '林冠宇', ...overrides })
  const openBoth = async () => {
    details.set('42', post())
    const mounted = await mountMessageBoard(ADMIN, '/message-board/42')
    await mounted.navigate('/message-board/manage/42')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板管理', '尾牙報名'])
    return mounted
  }

  // spectra-scenario: message-board-api / 停在詳情頁時被提及
  it('停在管理詳情時被提及：以管理詳情剛讀到的為準，送 /read', async () => {
    await openBoth()
    expect(markPostRead).not.toHaveBeenCalled()
    details.set('42', post({ is_unread: true, has_new_mention: true }))
    await tick()
    expect(markPostRead).toHaveBeenCalledTimes(1)
    expect(markPostRead).toHaveBeenCalledWith('42')
  })

  // spectra-scenario: message-board-api / 留言被別人刪除後頁籤消失
  it('停在管理詳情時留言被別人刪除：管理頁籤移除', async () => {
    const mounted = await openBoth()
    details.set('42', post({ status: 'deleted' }))
    await tick()
    expect(pageText()).toContain('這則留言在已刪除區')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板管理'])
  })

  it('一般詳情看過之後留言被刪除，再開管理詳情：不新增頁籤，也不送 /view', async () => {
    details.set('42', post())
    const mounted = await mountMessageBoard(ADMIN, '/message-board/42')
    expect(viewPost).toHaveBeenCalledTimes(1)
    details.set('42', post({ status: 'deleted' }))
    await mounted.navigate('/message-board/manage/42')
    expect(pageText()).toContain('這則留言在已刪除區')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板管理'])
    expect(viewPost).toHaveBeenCalledTimes(1)
  })

  it('管理詳情看過之後留言被封存，再開一般詳情：找不到這則留言，不新增頁籤，也不送 /view', async () => {
    details.set('42', post())
    const mounted = await mountMessageBoard(ADMIN, '/message-board/manage/42')
    expect(viewPost).toHaveBeenCalledTimes(1)
    details.set('42', post({ status: 'archived' }))
    await mounted.navigate('/message-board/42')
    expect(pageText()).toContain('找不到這則留言')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板'])
    expect(viewPost).toHaveBeenCalledTimes(1)
  })
})

describe('審查後補上的行為', () => {
  const GONE: WriteResult<never> = { ok: false, uncertain: false, message: '這則留言已被封存或刪除，無法完成這個操作' }
  const titles = (mounted: { tabs: () => { label: string }[] | null }) => mounted.tabs()?.map((tab) => tab.label)

  // spectra-scenario: message-board-api / 新開頁籤計一次點擊
  it('留言刪除後還原、再打開：有頁籤、計一次點擊，不會先顯示已刪除區', async () => {
    posts = [summary('42', { title: '尾牙報名' })]
    details.set('42', detail('42', { title: '尾牙報名' }))
    vi.mocked(api.deletePost).mockImplementation(async () => {
      posts = [summary('42', { title: '尾牙報名', status: 'deleted' })]
      details.set('42', detail('42', { title: '尾牙報名', status: 'deleted' }))
      return OK
    })
    vi.mocked(api.restorePost).mockImplementation(async () => {
      posts = [summary('42', { title: '尾牙報名' })]
      return { ok: true, value: 'normal' }
    })
    const mounted = await mountMessageBoard(ADMIN, '/message-board/manage/42')
    expect(viewPost).toHaveBeenCalledTimes(1)
    await click(buttonNamed('刪除留言'))
    await click(buttonNamed('確定刪除'))
    expect(titles(mounted)).toEqual(['留言板管理'])
    await act(async () => {
      await mounted.ctx().restorePost('42')
    })
    // 還原後、重讀回來之前：畫面用還原後的狀態顯示，不是「這則留言在已刪除區」
    const reread = deferred<PostDetail | null>()
    fetchPost.mockReturnValueOnce(reread.promise)
    await mounted.navigate('/message-board/manage/42')
    expect(pageText()).not.toContain('這則留言在已刪除區')
    expect(pageText()).toContain('尾牙報名')
    reread.resolve(detail('42', { title: '尾牙報名' }))
    await settle()
    expect(titles(mounted)).toEqual(['留言板管理', '尾牙報名'])
    expect(viewPost).toHaveBeenCalledTimes(2)
  })

  // spectra-scenario: message-board-api / 新開頁籤計一次點擊
  it('先讀到找不到、之後留言被還原，再打開：有頁籤，也計點擊', async () => {
    const mounted = await mountMessageBoard(WANG, '/message-board/42')
    expect(pageText()).toContain('找不到這則留言')
    expect(viewPost).not.toHaveBeenCalled()
    details.set('42', detail('42', { title: '尾牙報名' }))
    await mounted.navigate('/message-board')
    await mounted.navigate('/message-board/42')
    expect(pageText()).toContain('尾牙報名')
    expect(titles(mounted)).toEqual(['留言板', '尾牙報名'])
    expect(viewPost).toHaveBeenCalledTimes(1)
  })

  // spectra-scenario: message-board-api / 留言已不存在或看不到
  it('點開列表上剛被別人刪掉的留言：不開頁籤，也不送 /view', async () => {
    posts = [summary('42', { title: '尾牙報名' })]
    const mounted = await mountMessageBoard(WANG, '/message-board')
    const reread = deferred<PostDetail | null>()
    fetchPost.mockReturnValue(reread.promise)
    await click(linkNamed('尾牙報名'))
    // 單則還沒讀到：只憑列表上的摘要不開頁籤
    expect(titles(mounted)).toEqual(['留言板'])
    reread.resolve(null)
    await settle()
    expect(pageText()).toContain('找不到這則留言')
    expect(titles(mounted)).toEqual(['留言板'])
    expect(viewPost).not.toHaveBeenCalled()
    expect(markPostRead).not.toHaveBeenCalled()
  })

  // spectra-scenario: message-board-api / 後端拒絕後輸入的內容還在
  it('編輯中的回覆被別人刪除：儲存被拒絕後，編輯框、文字與提示都留著，取消後才消失', async () => {
    const mine = reply('r1', { author_id: 9, author_name: '王小明', body: '原本的回覆' })
    details.set('42', detail('42', { title: '尾牙報名', author_id: 10, author_name: '林冠宇', replies: [mine] }))
    vi.mocked(api.updateReply).mockImplementation(async () => {
      details.set('42', detail('42', { title: '尾牙報名', author_id: 10, author_name: '林冠宇' }))
      return { ...GONE, message: '這則回覆已被刪除' }
    })
    await mountMessageBoard(WANG, '/message-board/42')
    await click(buttonNamed('編輯'))
    await typeInto(field('編輯回覆'), '改過的回覆')
    await submitFormOf(field('編輯回覆'))
    expect(pageText()).toContain('這則回覆已被刪除')
    expect(field('編輯回覆').value).toBe('改過的回覆')
    expect(pageText()).toContain('回覆（0）')
    await click(buttonNamed('取消'))
    expect(pageText()).not.toContain('這則回覆已被刪除')
    expect(document.querySelector('[aria-label="編輯回覆"]')).toBeNull()
  })

  it('同事名單還沒回來時按 Enter：不送出沒寫完的回覆', async () => {
    details.set('42', detail('42'))
    const pending = deferred<Member[]>()
    vi.mocked(api.fetchMembers).mockReturnValue(pending.promise)
    await mountMessageBoard(WANG, '/message-board/42')
    await typeInto(field('回覆內容'), '請 @林')
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    await act(async () => {
      field('回覆內容').dispatchEvent(enter)
    })
    // Enter 被攔下，瀏覽器不會送出表單
    expect(enter.defaultPrevented).toBe(true)
    pending.resolve([{ id: 10, name: '林冠宇', detail: '業務部' }])
    await settle()
    expect(document.querySelector('[role="listbox"]')?.textContent).toContain('林冠宇')
    expect(api.addReply).not.toHaveBeenCalled()
  })

  // spectra-scenario: message-board-api / 結果回來前不能重複送出
  it('確認對話框送出後、結果回來前：不能取消、Esc 沒有作用，失敗的提示顯示在同一個對話框', async () => {
    details.set('42', detail('42', { title: '尾牙報名' }))
    const pending = deferred<WriteResult>()
    vi.mocked(api.deletePost).mockReturnValue(pending.promise)
    await mountMessageBoard(WANG, '/message-board/42')
    await click(buttonNamed('刪除留言'))
    await click(buttonNamed('確定刪除'))
    expect(buttonNamed('取消').disabled).toBe(true)
    expect(buttonNamed('確定刪除').disabled).toBe(true)
    await pressKey(document.body, 'Escape')
    expect(hasButton('確定刪除')).toBe(true)
    pending.resolve(GONE)
    await settle()
    expect(pageText()).toContain('這則留言已被封存或刪除，無法完成這個操作')
    expect(buttonNamed('取消').disabled).toBe(false)
    expect(api.deletePost).toHaveBeenCalledTimes(1)
  })

  // spectra-scenario: message-board-api / 結果回來前不能重複送出
  it('管理列表的刪除對話框送出後、結果回來前：不能取消，Esc 沒有作用', async () => {
    posts = [summary('42', { title: '尾牙報名' })]
    const pending = deferred<WriteResult>()
    vi.mocked(api.deletePost).mockReturnValue(pending.promise)
    await mountMessageBoard(ADMIN, '/message-board/manage')
    await click(buttonNamed('刪除'))
    await click(buttonNamed('確定刪除'))
    expect(buttonNamed('取消').disabled).toBe(true)
    await pressKey(document.body, 'Escape')
    expect(hasButton('確定刪除')).toBe(true)
    posts = []
    pending.resolve(OK)
    await settle()
    expect(hasButton('確定刪除')).toBe(false)
    expect(pageText()).toContain('已將「尾牙報名」移至已刪除區')
  })
})

describe('第二次審查後補上的行為', () => {
  const titles = (mounted: { tabs: () => { label: string }[] | null }) => mounted.tabs()?.map((tab) => tab.label)
  const GONE_NOTICE = '這則留言已經無法使用'

  // spectra-scenario: message-board-api / 送出後離開表單
  it('按「發布」後離開表單：送出期間不能取消，成功時不會被帶到新留言', async () => {
    const pending = deferred<WriteResult<PostSummary>>()
    vi.mocked(api.createPost).mockReturnValue(pending.promise)
    const mounted = await mountMessageBoard(WANG, '/message-board/new')
    await typeInto(field('標題'), '標題')
    await typeInto(field('內文'), '內文')
    await click(buttonNamed('發布'))
    expect(buttonNamed('取消').disabled).toBe(true)
    await mounted.navigate('/calendar')
    pending.resolve({ ok: true, value: summary('88') })
    await settle()
    expect(mounted.path()).toBe('/calendar')
  })

  // spectra-scenario: message-board-api / 送出後離開表單
  it('按「儲存」後離開編輯表單：成功時不會被帶回詳情', async () => {
    details.set('42', detail('42', { title: '原標題', body: '原內文' }))
    const pending = deferred<WriteResult>()
    vi.mocked(api.updatePost).mockReturnValue(pending.promise)
    const mounted = await mountMessageBoard(WANG, '/message-board/42/edit')
    await typeInto(field('標題'), '新標題')
    await click(buttonNamed('儲存'))
    expect(buttonNamed('取消').disabled).toBe(true)
    await mounted.navigate('/message-board')
    pending.resolve(OK)
    await settle()
    expect(mounted.path()).toBe('/message-board')
  })

  // spectra-scenario: message-board-api / 新開頁籤計一次點擊
  it('離開詳情後才讀到「找不到」，之後留言還原再打開：不先顯示找不到，有頁籤，也計點擊', async () => {
    const late = deferred<PostDetail | null>()
    fetchPost.mockReturnValueOnce(late.promise)
    const mounted = await mountMessageBoard(WANG, '/message-board/42')
    await mounted.navigate('/message-board')
    late.resolve(null)
    await settle()
    details.set('42', detail('42', { title: '尾牙報名' }))
    const reread = deferred<PostDetail | null>()
    fetchPost.mockReturnValueOnce(reread.promise)
    await mounted.navigate('/message-board/42')
    expect(pageText()).not.toContain('找不到這則留言')
    reread.resolve(detail('42', { title: '尾牙報名' }))
    await settle()
    expect(titles(mounted)).toEqual(['留言板', '尾牙報名'])
    expect(viewPost).toHaveBeenCalledTimes(1)
  })

  // spectra-scenario: message-board-api / 留言已不存在或看不到
  it('離開詳情後才讀到內容，之後留言被刪除再打開：讀到之前不開頁籤，也不送 /view', async () => {
    const late = deferred<PostDetail | null>()
    fetchPost.mockReturnValueOnce(late.promise)
    const mounted = await mountMessageBoard(WANG, '/message-board/42')
    await mounted.navigate('/message-board')
    late.resolve(detail('42', { title: '尾牙報名' }))
    await settle()
    const reread = deferred<PostDetail | null>()
    fetchPost.mockReturnValueOnce(reread.promise)
    await mounted.navigate('/message-board/42')
    expect(titles(mounted)).toEqual(['留言板'])
    expect(viewPost).not.toHaveBeenCalled()
    reread.resolve(null)
    await settle()
    expect(pageText()).toContain('找不到這則留言')
    expect(titles(mounted)).toEqual(['留言板'])
    expect(viewPost).not.toHaveBeenCalled()
  })

  // spectra-scenario: message-board-api / 結果回來前不能重複送出
  it('儲存回覆後、結果回來前：不能取消', async () => {
    const mine = reply('r1', { author_id: 9, author_name: '王小明', body: '原本的回覆' })
    details.set('42', detail('42', { author_id: 10, author_name: '林冠宇', replies: [mine] }))
    const pending = deferred<WriteResult>()
    vi.mocked(api.updateReply).mockReturnValue(pending.promise)
    await mountMessageBoard(WANG, '/message-board/42')
    await click(buttonNamed('編輯'))
    await typeInto(field('編輯回覆'), '改過的回覆')
    await submitFormOf(field('編輯回覆'))
    expect(buttonNamed('取消').disabled).toBe(true)
    pending.resolve({ ok: false, uncertain: false, message: '沒有權限，這次的修改沒有儲存' })
    await settle()
    expect(buttonNamed('取消').disabled).toBe(false)
    expect(pageText()).toContain('沒有權限，這次的修改沒有儲存')
  })

  // spectra-scenario: message-board-api / 離開詳情後不補送已讀
  it('/read 失敗後離開詳情：之後不補送，留言維持未讀', async () => {
    posts = [summary('42', { title: '尾牙報名', is_unread: true })]
    details.set('42', detail('42', { title: '尾牙報名', is_unread: true }))
    viewPost.mockRejectedValue(OFFLINE)
    markPostRead.mockRejectedValue(OFFLINE)
    const mounted = await mountMessageBoard(WANG, '/message-board/42')
    expect(markPostRead).toHaveBeenCalled()
    await mounted.navigate('/message-board')
    const sent = markPostRead.mock.calls.length
    markPostRead.mockResolvedValue(undefined)
    await tick()
    await setFocused(false)
    await setFocused(true)
    expect(markPostRead).toHaveBeenCalledTimes(sent)
    expect(cardLabel('尾牙報名')).toContain('未讀')
  })

  it('/read 失敗後還停在詳情：下一次重讀後補送', async () => {
    details.set('42', detail('42', { is_unread: true }))
    viewPost.mockRejectedValue(OFFLINE)
    markPostRead.mockRejectedValue(OFFLINE)
    await mountMessageBoard(WANG, '/message-board/42')
    const sent = markPostRead.mock.calls.length
    markPostRead.mockResolvedValue(undefined)
    await tick()
    expect(markPostRead.mock.calls.length).toBeGreaterThan(sent)
  })

  // spectra-scenario: message-board-api / 發布到部門前確認提及的人看得到
  it('發布前只確認文字裡還在的提及：刪掉「@王小明」後留下「@王小明華」不會被擋', async () => {
    const wang = { id: 9, name: '王小明', detail: '業務部' }
    const hua = { id: 99, name: '王小明華', detail: '財務部' }
    vi.mocked(api.fetchMembers).mockImplementation(async (scope, query) =>
      (scope === 'company' ? [wang, hua] : [hua]).filter((member) => member.name.includes(query ?? '')),
    )
    vi.mocked(api.createPost).mockResolvedValue({ ok: true, value: summary('88', { scope: 'finance' }) })
    await mountMessageBoard(ADMIN, '/message-board/new?board=dept')
    await typeInto(field('標題'), '財務公告')
    await typeInto(field('內文'), '@王')
    await pressKey(field('內文'), 'Enter')
    expect(field('內文').value).toBe('@王小明 ')
    await typeInto(field('內文'), '@王小明 @王')
    await pressKey(field('內文'), 'ArrowDown')
    await pressKey(field('內文'), 'Enter')
    expect(field('內文').value).toBe('@王小明 @王小明華 ')
    await typeInto(field('內文'), '@王小明華 ')
    await click(document.querySelector<HTMLElement>('button[aria-haspopup="listbox"]')!)
    await click([...document.querySelectorAll<HTMLElement>('[role="option"]')].find((option) => option.textContent?.trim() === '財務部')!)
    await click(buttonNamed('發布'))
    expect(pageText()).not.toContain('看不到財務部的留言')
    expect(api.createPost).toHaveBeenCalledWith({ title: '財務公告', body: '@王小明華 ' }, 'finance')
  })

  // spectra-scenario: message-board-api / 還沒送出的內容在留言不能使用後仍保留
  it('編輯留言改到一半、留言被封存：表單與改過的字留著，並提示留言已無法使用', async () => {
    details.set('42', detail('42', { title: '原標題', body: '原內文' }))
    await mountMessageBoard(WANG, '/message-board/42/edit')
    await typeInto(field('內文'), '寫了很久的新內文')
    details.delete('42')
    await tick()
    expect(pageText()).not.toContain('找不到這則留言')
    expect(field('內文').value).toBe('寫了很久的新內文')
    expect(pageText()).toContain(GONE_NOTICE)
  })

  it('編輯留言還沒改任何字、留言被封存：顯示找不到這則留言', async () => {
    details.set('42', detail('42', { title: '原標題', body: '原內文' }))
    await mountMessageBoard(WANG, '/message-board/42/edit')
    details.delete('42')
    await tick()
    expect(pageText()).toContain('找不到這則留言')
  })

  // spectra-scenario: message-board-api / 還沒送出的內容在留言不能使用後仍保留
  it('回覆打到一半、留言被刪除：畫面與回覆框的字留著並顯示提示，清空後才換成找不到', async () => {
    details.set('42', detail('42', { title: '尾牙報名' }))
    await mountMessageBoard(WANG, '/message-board/42')
    await typeInto(field('回覆內容'), '我想報名，但是')
    details.delete('42')
    await tick()
    expect(pageText()).not.toContain('找不到這則留言')
    expect(field('回覆內容').value).toBe('我想報名，但是')
    expect(pageText()).toContain(GONE_NOTICE)
    await typeInto(field('回覆內容'), '')
    expect(pageText()).toContain('找不到這則留言')
  })

  // spectra-scenario: message-board-api / 還沒送出的內容在留言不能使用後仍保留
  it('回覆編輯到一半、還沒按儲存，回覆被別人刪除：編輯框與文字留著', async () => {
    const mine = reply('r1', { author_id: 9, author_name: '王小明', body: '原本的回覆' })
    details.set('42', detail('42', { author_id: 10, author_name: '林冠宇', replies: [mine] }))
    await mountMessageBoard(WANG, '/message-board/42')
    await click(buttonNamed('編輯'))
    await typeInto(field('編輯回覆'), '改到一半')
    details.set('42', detail('42', { author_id: 10, author_name: '林冠宇' }))
    await tick()
    expect(field('編輯回覆').value).toBe('改到一半')
    expect(pageText()).toContain('回覆（0）')
    await click(buttonNamed('取消'))
    expect(document.querySelector('[aria-label="編輯回覆"]')).toBeNull()
  })

  // spectra-scenario: message-board-api / 還沒送出的內容在留言不能使用後仍保留
  it('管理詳情回覆打到一半、留言被別人刪除：畫面與回覆框的字留著並顯示提示', async () => {
    details.set('42', detail('42', { title: '尾牙報名' }))
    await mountMessageBoard(ADMIN, '/message-board/manage/42')
    await typeInto(field('回覆內容'), '補充說明')
    details.set('42', detail('42', { title: '尾牙報名', status: 'deleted' }))
    await tick()
    expect(pageText()).not.toContain('這則留言在已刪除區')
    expect(field('回覆內容').value).toBe('補充說明')
    expect(pageText()).toContain(GONE_NOTICE)
  })

  it('自己刪除留言成功：換頁前不顯示「已經無法使用」的提示', async () => {
    details.set('42', detail('42', { title: '尾牙報名' }))
    const reread = deferred<PostDetail | null>()
    vi.mocked(api.deletePost).mockImplementation(async () => {
      details.delete('42')
      return OK
    })
    await mountMessageBoard(WANG, '/message-board/42')
    await typeInto(field('回覆內容'), '還沒送出')
    await click(buttonNamed('刪除留言'))
    fetchPost.mockReturnValueOnce(Promise.resolve(null)).mockReturnValueOnce(reread.promise)
    await click(buttonNamed('確定刪除'))
    expect(pageText()).not.toContain(GONE_NOTICE)
  })
})

describe('列表依範圍與搜尋字向後端讀取（後端一次最多回 200 則）', () => {
  const TRUNCATED = '只顯示最近 200 則'
  const many = (count: number, scope: BoardScope = 'company') =>
    Array.from({ length: count }, (_, index) => summary(`${scope}-${index + 1}`, { scope, title: `${scope} 留言 ${index + 1}` }))

  // spectra-scenario: message-board-api / 公司留言很多時部門頁籤仍有留言
  it('公司留言超過 200 則時，部門頁籤仍顯示部門的留言', async () => {
    posts = [...many(200), ...sales(3)]
    await mountMessageBoard(WANG, '/message-board/dept')
    expect(totalCount()).toBe(3)
    expect(pageText()).toContain('業務留言 1')
  })

  // spectra-scenario: message-board-api / 搜尋交給後端
  it('搜尋交給後端：找得到 200 則以外的舊留言', async () => {
    posts = [...many(200), summary('old', { title: '去年的尾牙抽獎名單' })]
    await mountMessageBoard(WANG, '/message-board')
    expect(pageText()).not.toContain('去年的尾牙抽獎名單')
    await search('尾牙')
    expect(listReads()).toContain('company|尾牙')
    expect(totalCount()).toBe(1)
    expect(pageText()).toContain('去年的尾牙抽獎名單')
  })

  it('搜尋結果讀到之前顯示載入中，不顯示查無結果', async () => {
    posts = company(2)
    await mountMessageBoard(WANG, '/message-board')
    fetchPosts.mockReturnValue(new Promise(() => {}))
    await search('尾牙')
    expect(pageText()).toContain('載入中…')
    expect(pageText()).not.toContain('查無符合')
  })

  it('搜尋中的列表也跟著定時重讀', async () => {
    posts = company(2)
    await mountMessageBoard(WANG, '/message-board')
    await search('尾牙')
    expect(pageText()).toContain('查無符合「尾牙」的留言')
    posts = [...posts, summary('new', { title: '尾牙報名開始' })]
    await tick()
    expect(totalCount()).toBe(1)
  })

  it('清除搜尋後回到原本的列表，不再讀搜尋的結果', async () => {
    posts = company(2)
    await mountMessageBoard(WANG, '/message-board')
    await search('尾牙')
    await click(buttonNamed('清除搜尋'))
    expect(totalCount()).toBe(2)
    fetchPosts.mockClear()
    await tick()
    expect(listReads().some((read) => read.endsWith('|尾牙'))).toBe(false)
  })

  // spectra-scenario: message-board-api / 管理員的所有部門
  it('管理員的「所有部門」：五個部門分開讀再合併', async () => {
    posts = [...many(200), ...sales(2), summary('h1', { scope: 'hr', title: '人資留言' })]
    await mountMessageBoard(ADMIN, '/message-board/dept')
    expect(totalCount()).toBe(3)
    expect([...new Set(listReads())].sort()).toEqual(['company|', 'finance|', 'hr|', 'it|', 'marketing|', 'sales|'])
  })

  // spectra-scenario: message-board-api / 剛好 200 則時提示
  it('剛好讀到 200 則時提示只顯示最近 200 則；不到 200 則時沒有提示', async () => {
    posts = [...many(200), ...sales(3)]
    const mounted = await mountMessageBoard(WANG, '/message-board')
    expect(totalCount()).toBe(200)
    expect(pageText()).toContain(TRUNCATED)
    await mounted.navigate('/message-board/dept')
    expect(pageText()).not.toContain(TRUNCATED)
  })

  // spectra-scenario: message-board-api / 被提及留言不受頁籤與搜尋影響
  it('「被提及留言」算看得到的所有留言板，不受頁籤與搜尋影響', async () => {
    posts = [
      summary('c1', { title: '公司留言', has_new_mention: true, is_unread: true }),
      summary('s1', { scope: 'sales', title: '業務留言', has_new_mention: true, is_unread: true }),
    ]
    await mountMessageBoard(WANG, '/message-board')
    expect(pageText()).toContain('被提及留言：2')
    await search('沒有這種留言')
    expect(pageText()).toContain('被提及留言：2')
  })

  it('從搜尋結果打開留言標為已讀後回到列表：搜尋結果還在，卡片與「被提及留言」不用等重讀就更新', async () => {
    posts = [summary('42', { title: '尾牙報名', is_unread: true, has_new_mention: true })]
    details.set('42', detail('42', { title: '尾牙報名', is_unread: true, has_new_mention: true }))
    const mounted = await mountMessageBoard(WANG, '/message-board')
    await search('尾牙')
    expect(cardLabel('尾牙報名')).toContain('未讀')
    fetchPosts.mockReturnValue(new Promise(() => {}))
    await mounted.navigate('/message-board/42')
    await mounted.navigate('/message-board')
    expect(cardLabel('尾牙報名')).toBe('尾牙報名')
    expect(pageText()).toContain('被提及留言：0')
  })

  it('只留最後用過的搜尋字：更早的搜尋結果回來時重新讀取', async () => {
    posts = [summary('1', { title: '尾牙報名' }), summary('2', { title: '春酒報名' })]
    await mountMessageBoard(WANG, '/message-board')
    await search('尾牙')
    await search('春酒')
    await search('報名')
    fetchPosts.mockReturnValue(new Promise(() => {}))
    await search('尾牙')
    expect(pageText()).toContain('載入中…')
  })

  // spectra-scenario: message-board-api / 已刪除區超過 200 則
  it('已刪除區超過 200 則時，用範圍篩選或搜尋找得到較舊的留言', async () => {
    const deleted = many(200).map((post) => ({ ...post, status: 'deleted' as const }))
    posts = [...deleted, summary('old', { scope: 'sales', title: '舊的業務留言', status: 'deleted', author_name: '陳志豪' })]
    await mountMessageBoard(ADMIN, '/message-board/manage/deleted')
    expect(totalCount()).toBe(200)
    expect(pageText()).toContain(TRUNCATED)
    await pickScope('業務部')
    expect(fetchManagedPosts).toHaveBeenLastCalledWith('deleted', 'sales', '')
    expect(totalCount()).toBe(1)
    expect(pageText()).not.toContain(TRUNCATED)
    await pickScope('全部範圍')
    await search('陳志豪')
    expect(totalCount()).toBe(1)
    expect(pageText()).toContain('舊的業務留言')
  })

  it('管理列表換範圍後定時重讀的是目前的範圍', async () => {
    posts = [summary('1', { title: '公司一' }), summary('3', { title: '業務一', scope: 'sales' })]
    await mountMessageBoard(ADMIN, '/message-board/manage')
    await pickScope('業務部')
    fetchManagedPosts.mockClear()
    await tick()
    expect(fetchManagedPosts.mock.calls).toEqual([['normal', 'sales', '']])
  })

  it('帶搜尋字的讀取失敗時顯示留言載入失敗，重新載入後顯示結果', async () => {
    posts = [summary('1', { title: '尾牙報名' })]
    await mountMessageBoard(WANG, '/message-board')
    fetchPosts.mockRejectedValueOnce(OFFLINE)
    await search('尾牙')
    expect(pageText()).toContain('留言載入失敗')
    await click(buttonNamed('重新載入'))
    expect(totalCount()).toBe(1)
  })
})

describe('第三次審查後補上的行為', () => {
  const unread = () => summary('42', { title: '尾牙報名', is_unread: true, has_new_mention: true })
  const serve = (post: PostSummary) => {
    posts = [post]
    details.set(post.id, { ...post, replies: [] })
  }
  /** 和後端一樣：搜尋字超過 100 個字元（UTF-16 長度）時拒絕 */
  const rejectLongQuery = () => {
    const tooLong = new ApiError(400, 'Validation failed')
    const readPosts = fetchPosts.getMockImplementation()!
    const readManaged = fetchManagedPosts.getMockImplementation()!
    fetchPosts.mockImplementation(async (scope, query = '', signal) => {
      if (query.length > 100) throw tooLong
      return readPosts(scope, query, signal)
    })
    fetchManagedPosts.mockImplementation(async (status, scope, query = '', signal) => {
      if (query.length > 100) throw tooLong
      return readManaged(status, scope, query, signal)
    })
  }

  // spectra-scenario: message-board-api / 搜尋字超過上限
  it('搜尋 101 個字元：送給後端的搜尋字截到 100 個字元，畫面是查無結果而不是載入失敗', async () => {
    posts = company(2)
    rejectLongQuery()
    await mountMessageBoard(WANG, '/message-board')
    expect((field('搜尋留言') as HTMLInputElement).maxLength).toBe(100)
    await search('尾'.repeat(101))
    expect(listReads()).toContain(`company|${'尾'.repeat(100)}`)
    expect(fetchPosts.mock.calls.every(([, query = '']) => query.length <= 100)).toBe(true)
    expect(pageText()).toContain('查無符合')
    expect(pageText()).not.toContain('留言載入失敗')
    expect(field('搜尋留言').value).toBe('尾'.repeat(100))
  })

  it('管理列表搜尋 101 個字元：一樣截到 100 個字元，不顯示載入失敗', async () => {
    posts = company(2)
    rejectLongQuery()
    await mountMessageBoard(ADMIN, '/message-board/manage')
    expect((field('搜尋留言') as HTMLInputElement).maxLength).toBe(100)
    await search(`${'尾'.repeat(99)}😀`)
    expect(fetchManagedPosts.mock.calls.every(([, , query = '']) => query.length <= 100)).toBe(true)
    expect(pageText()).toContain('查無符合')
    expect(pageText()).not.toContain('留言載入失敗')
  })

  it('管理員的「所有部門」有部門讀到 200 則：提示說部分部門留言板，不說這裡只顯示 200 則', async () => {
    posts = [
      ...Array.from({ length: 200 }, (_, index) => summary(`s${index + 1}`, { scope: 'sales', title: `業務留言 ${index + 1}` })),
      summary('h1', { scope: 'hr', title: '人資留言' }),
    ]
    await mountMessageBoard(ADMIN, '/message-board/dept')
    expect(totalCount()).toBe(201)
    expect(pageText()).toContain('部分部門留言板只顯示最近 200 則')
    expect(pageText()).not.toContain('這裡只顯示最近 200 則')
  })

  it.each([
    ['一般詳情', WANG, '/message-board/42'],
    ['管理詳情', ADMIN, '/message-board/manage/42'],
  ])('%s：上一則回覆送出成功時，不清掉之後才打的下一則草稿', async (_name, user, path) => {
    details.set('42', detail('42'))
    const pending = deferred<WriteResult>()
    vi.mocked(api.addReply).mockReturnValue(pending.promise)
    await mountMessageBoard(user, path)
    await typeInto(field('回覆內容'), '第一則')
    await submitFormOf(field('回覆內容'))
    await typeInto(field('回覆內容'), '第二則草稿')
    await act(async () => pending.resolve(OK))
    await settle()
    expect(api.addReply).toHaveBeenCalledTimes(1)
    expect(api.addReply).toHaveBeenCalledWith('42', '第一則')
    expect(field('回覆內容').value).toBe('第二則草稿')
  })

  it.each([
    ['一般詳情', WANG, '/message-board/42'],
    ['管理詳情', ADMIN, '/message-board/manage/42'],
  ])('%s：送出後沒有再改，成功時清空；沒有完成時保留文字', async (_name, user, path) => {
    details.set('42', detail('42'))
    vi.mocked(api.addReply).mockResolvedValueOnce({ ok: false, uncertain: true, message: '無法確認回覆是否送出' })
    await mountMessageBoard(user, path)
    await typeInto(field('回覆內容'), '第一則')
    await submitFormOf(field('回覆內容'))
    expect(field('回覆內容').value).toBe('第一則')
    await submitFormOf(field('回覆內容'))
    expect(field('回覆內容').value).toBe('')
  })

  // spectra-scenario: message-board-api / 離開詳情後不補送已讀
  it('/view 還沒回來就離開詳情，之後才失敗：不改送 /read，留言維持未讀', async () => {
    serve(unread())
    const pending = deferred<number>()
    viewPost.mockReturnValue(pending.promise)
    const mounted = await mountMessageBoard(WANG, '/message-board/42')
    expect(viewPost).toHaveBeenCalledTimes(1)
    await mounted.navigate('/message-board')
    await act(async () => pending.reject(OFFLINE))
    await settle()
    expect(markPostRead).not.toHaveBeenCalled()
    expect(cardLabel('尾牙報名')).toContain('未讀')
  })

  // spectra-scenario: message-board-api / 離開詳情後不補送已讀
  it('視窗沒有焦點時打開留言、離開詳情後才取得焦點：不送 /view；之後切回留言頁籤仍會標已讀', async () => {
    serve(unread())
    focused = false
    const mounted = await mountMessageBoard(WANG, '/message-board/42')
    expect(pageText()).toContain('尾牙報名')
    await mounted.navigate('/message-board')
    await setFocused(true)
    expect(viewPost).not.toHaveBeenCalled()
    expect(markPostRead).not.toHaveBeenCalled()
    await mounted.navigate('/message-board/42')
    expect(viewPost).not.toHaveBeenCalled()
    expect(markPostRead).toHaveBeenCalledTimes(1)
    expect(markPostRead).toHaveBeenCalledWith('42')
  })

  it('管理員從一般詳情換到同一則的管理詳情：還沒送的 /view 留著，取得焦點後送一次', async () => {
    serve(unread())
    focused = false
    const mounted = await mountMessageBoard(ADMIN, '/message-board/42')
    await mounted.navigate('/message-board/manage/42')
    await setFocused(true)
    expect(viewPost).toHaveBeenCalledTimes(1)
  })
})

describe('第四次審查後補上的行為：送出後、結果回來前鎖定輸入', () => {
  const REJECTED: WriteResult = { ok: false, uncertain: false, message: '沒有權限，這次的修改沒有儲存' }
  const listbox = () => document.querySelector('[role="listbox"]')

  // spectra-scenario: message-board-api / 儲存期間不能再改內容
  it('編輯回覆：儲存期間編輯框鎖定，後端只收到按下儲存時的文字，成功後編輯框關閉', async () => {
    const mine = reply('r1', { author_id: 9, author_name: '王小明', body: '原本的回覆' })
    details.set('42', detail('42', { author_id: 10, author_name: '林冠宇', replies: [mine] }))
    const pending = deferred<WriteResult>()
    vi.mocked(api.updateReply).mockReturnValue(pending.promise)
    await mountMessageBoard(WANG, '/message-board/42')
    await click(buttonNamed('編輯'))
    await typeInto(field('編輯回覆'), 'A')
    await submitFormOf(field('編輯回覆'))
    expect(field('編輯回覆').disabled).toBe(true)
    await typeInto(field('編輯回覆'), 'B')
    expect(field('編輯回覆').value).toBe('A')
    await act(async () => pending.resolve(OK))
    await settle()
    expect(api.updateReply).toHaveBeenCalledTimes(1)
    expect(api.updateReply).toHaveBeenCalledWith('42', 'r1', 'A')
    expect(document.querySelector('[aria-label="編輯回覆"]')).toBeNull()
  })

  it('編輯回覆：儲存沒有完成時編輯框解鎖，文字與提示都留著', async () => {
    const mine = reply('r1', { author_id: 9, author_name: '王小明', body: '原本的回覆' })
    details.set('42', detail('42', { author_id: 10, author_name: '林冠宇', replies: [mine] }))
    const pending = deferred<WriteResult>()
    vi.mocked(api.updateReply).mockReturnValue(pending.promise)
    await mountMessageBoard(WANG, '/message-board/42')
    await click(buttonNamed('編輯'))
    await typeInto(field('編輯回覆'), 'A')
    await submitFormOf(field('編輯回覆'))
    await act(async () => pending.resolve(REJECTED))
    await settle()
    expect(field('編輯回覆').disabled).toBe(false)
    expect(field('編輯回覆').value).toBe('A')
    expect(pageText()).toContain('沒有權限，這次的修改沒有儲存')
    await typeInto(field('編輯回覆'), 'AB')
    expect(field('編輯回覆').value).toBe('AB')
  })

  // spectra-scenario: message-board-api / 儲存期間不能再改內容
  it('新增留言：發布期間標題與內文鎖定，後端只收到按下發布時的內容，成功後打開新留言', async () => {
    const pending = deferred<WriteResult<PostSummary>>()
    vi.mocked(api.createPost).mockReturnValue(pending.promise)
    const mounted = await mountMessageBoard(WANG, '/message-board/new')
    await typeInto(field('標題'), '標題')
    await typeInto(field('內文'), 'A')
    await click(buttonNamed('發布'))
    expect(field('標題').disabled).toBe(true)
    expect(field('內文').disabled).toBe(true)
    await typeInto(field('標題'), '改過的標題')
    await typeInto(field('內文'), 'B')
    expect(field('標題').value).toBe('標題')
    expect(field('內文').value).toBe('A')
    details.set('88', detail('88', { title: '標題', body: 'A' }))
    await act(async () => pending.resolve({ ok: true, value: summary('88', { title: '標題', body: 'A' }) }))
    await settle()
    expect(api.createPost).toHaveBeenCalledTimes(1)
    expect(vi.mocked(api.createPost).mock.calls[0][0]).toEqual({ title: '標題', body: 'A' })
    expect(mounted.path()).toBe('/message-board/88')
  })

  it('新增留言：發布沒有完成時欄位解鎖，內容與提示都留著', async () => {
    const pending = deferred<WriteResult<PostSummary>>()
    vi.mocked(api.createPost).mockReturnValue(pending.promise)
    await mountMessageBoard(WANG, '/message-board/new')
    await typeInto(field('標題'), '標題')
    await typeInto(field('內文'), 'A')
    await click(buttonNamed('發布'))
    await act(async () => pending.resolve({ ok: false, uncertain: true, message: '無法確認留言是否發布' }))
    await settle()
    expect(field('標題').disabled).toBe(false)
    expect(field('內文').disabled).toBe(false)
    expect(field('內文').value).toBe('A')
    expect(pageText()).toContain('無法確認留言是否發布')
    await typeInto(field('內文'), 'AB')
    expect(field('內文').value).toBe('AB')
  })

  it('管理員從「所有部門」新增留言：確認提及對象與發布期間「發布到」也鎖定', async () => {
    const pending = deferred<WriteResult<PostSummary>>()
    vi.mocked(api.createPost).mockReturnValue(pending.promise)
    vi.mocked(api.fetchMembers).mockResolvedValue([])
    await mountMessageBoard(ADMIN, '/message-board/new?board=dept')
    const picker = () => document.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')!
    await click(picker())
    await click([...document.querySelectorAll<HTMLElement>('[role="option"]')].find((option) => option.textContent?.trim() === '財務部')!)
    await typeInto(field('標題'), '標題')
    await typeInto(field('內文'), 'A')
    await click(buttonNamed('發布'))
    expect(picker().disabled).toBe(true)
    expect(field('內文').disabled).toBe(true)
    await act(async () => pending.resolve({ ok: false, uncertain: false, message: '沒有權限，這次的修改沒有儲存' }))
    await settle()
    expect(picker().disabled).toBe(false)
    expect(vi.mocked(api.createPost).mock.calls[0][1]).toBe('finance')
  })

  // spectra-scenario: message-board-api / 儲存期間不能再改內容
  it('編輯留言：儲存期間標題與內文鎖定，後端只收到按下儲存時的內容，成功後回到詳情', async () => {
    details.set('42', detail('42', { title: '原標題', body: '原內文', author_id: 9, author_name: '王小明' }))
    const pending = deferred<WriteResult>()
    vi.mocked(api.updatePost).mockReturnValue(pending.promise)
    const mounted = await mountMessageBoard(WANG, '/message-board/42/edit')
    await typeInto(field('標題'), '新標題')
    await click(buttonNamed('儲存'))
    expect(field('標題').disabled).toBe(true)
    expect(field('內文').disabled).toBe(true)
    await typeInto(field('內文'), '等待時改的內文')
    expect(field('內文').value).toBe('原內文')
    await act(async () => pending.resolve(OK))
    await settle()
    expect(api.updatePost).toHaveBeenCalledTimes(1)
    expect(vi.mocked(api.updatePost).mock.calls[0][1]).toEqual({ title: '新標題', body: '原內文' })
    expect(mounted.path()).toBe('/message-board/42')
  })

  it('編輯留言：儲存沒有完成時欄位解鎖，改過的內容與提示都留著', async () => {
    details.set('42', detail('42', { title: '原標題', body: '原內文', author_id: 9, author_name: '王小明' }))
    const pending = deferred<WriteResult>()
    vi.mocked(api.updatePost).mockReturnValue(pending.promise)
    await mountMessageBoard(WANG, '/message-board/42/edit')
    await typeInto(field('標題'), '新標題')
    await click(buttonNamed('儲存'))
    await act(async () => pending.resolve(REJECTED))
    await settle()
    expect(field('標題').disabled).toBe(false)
    expect(field('標題').value).toBe('新標題')
    expect(pageText()).toContain('沒有權限，這次的修改沒有儲存')
  })

  it('提及選單開著時送出：選單關閉，晚回來的同事名單不會再打開選單，也不會改寫內文', async () => {
    const members = deferred<Member[]>()
    const pending = deferred<WriteResult<PostSummary>>()
    vi.mocked(api.fetchMembers).mockReturnValue(members.promise)
    vi.mocked(api.createPost).mockReturnValue(pending.promise)
    await mountMessageBoard(WANG, '/message-board/new')
    await typeInto(field('標題'), '標題')
    await typeInto(field('內文'), '請 @林')
    await click(buttonNamed('發布'))
    await act(async () => members.resolve([{ id: 10, name: '林冠宇', detail: '業務部' }]))
    await settle()
    expect(listbox()).toBeNull()
    await pressKey(field('內文'), 'Enter')
    expect(field('內文').value).toBe('請 @林')
    await act(async () => pending.resolve({ ok: false, uncertain: false, message: '沒有權限，這次的修改沒有儲存' }))
    await settle()
    expect(listbox()).toBeNull()
    expect(field('內文').value).toBe('請 @林')
  })

  it('已經打開的提及選單：送出後消失，點選項也不會插入姓名', async () => {
    vi.mocked(api.fetchMembers).mockResolvedValue([{ id: 10, name: '林冠宇', detail: '業務部' }])
    const mine = reply('r1', { author_id: 9, author_name: '王小明', body: '原本的回覆' })
    details.set('42', detail('42', { author_id: 10, author_name: '林冠宇', replies: [mine] }))
    const pending = deferred<WriteResult>()
    vi.mocked(api.updateReply).mockReturnValue(pending.promise)
    await mountMessageBoard(WANG, '/message-board/42')
    await click(buttonNamed('編輯'))
    await typeInto(field('編輯回覆'), '請 @林')
    expect(listbox()?.textContent).toContain('林冠宇')
    await click(buttonNamed('儲存'))
    expect(listbox()).toBeNull()
    expect(api.updateReply).toHaveBeenCalledWith('42', 'r1', '請 @林')
  })
})
