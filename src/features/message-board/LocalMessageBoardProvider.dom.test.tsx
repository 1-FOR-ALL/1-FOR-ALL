// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { unreadByScope, unreadStats } from './selectors'
import {
  ADMIN,
  HR_STAFF,
  WANG,
  field,
  mountMessageBoard,
  pageText,
  submitFormOf,
  typeInto,
  unmountMessageBoard,
} from './test/mountMessageBoard'
import type { MessageBoardContextValue } from './messageBoardContext'
import { ALL_DEPARTMENTS } from './selectors'
import type { Post } from './types'

/** 目前使用者在一般留言板看得到的全部留言（資料層已經排除看不到的留言板） */
const visiblePosts = (ctx: MessageBoardContextValue) => ctx.boardList(['company', ...ALL_DEPARTMENTS], '').posts

const POSTS_KEY = 'eip.messageBoard'
const READ_KEY = 'eip.messageBoard.read'

const storedPosts = (): Post[] => JSON.parse(localStorage.getItem(POSTS_KEY) ?? '[]') as Post[]

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})
afterEach(() => {
  vi.restoreAllMocks()
  unmountMessageBoard()
})

describe('示範資料層提供新的介面', () => {
  it('列表筆數等於基準：王小明 4＋3，管理頁 11／2／2', async () => {
    const { ctx } = await mountMessageBoard(WANG)
    expect(ctx().boardList(['company'], '').status).toBe('ready')
    expect(visiblePosts(ctx()).filter((post) => post.scope === 'company')).toHaveLength(4)
    expect(visiblePosts(ctx()).filter((post) => post.scope === 'sales')).toHaveLength(3)
    expect(ctx().manageList('normal', 'all', '').posts).toHaveLength(11)
    expect(ctx().manageList('archived', 'all', '').posts).toHaveLength(2)
    expect(ctx().manageList('deleted', 'all', '').posts).toHaveLength(2)
  })

  it('管理員的列表包含五個部門的一般留言', async () => {
    const { ctx } = await mountMessageBoard(ADMIN)
    expect(visiblePosts(ctx()).filter((post) => post.scope !== 'company')).toHaveLength(7)
  })

  it('未讀統計等於原本的 unreadStats 與 unreadByScope', async () => {
    const { ctx } = await mountMessageBoard(WANG)
    const stats = unreadStats(storedPosts(), WANG, {})
    expect(ctx().unread).toEqual({ total: stats.unread, mentioned: stats.mentioned, ...unreadByScope(storedPosts(), WANG, {}) })
    expect(ctx().unread.total).toBe(visiblePosts(ctx()).filter((post) => post.is_unread).length)
    expect(ctx().unread.mentioned).toBe(visiblePosts(ctx()).filter((post) => post.has_new_mention).length)
  })

  it('摘要的回覆統計：回覆數只算未刪除的，回覆者最多三位、最近的在前', async () => {
    const { ctx } = await mountMessageBoard(WANG)
    const party = visiblePosts(ctx()).find((post) => post.id === 'seed-company-year-end-party')!
    // 種子資料的回覆（由舊到新）：林冠宇、王小明、洪詩涵、許家豪
    expect(party.reply_count).toBe(4)
    expect(party.replier_count).toBe(4)
    expect(party.latest_repliers.map((person) => person.name)).toEqual(['許家豪', '洪詩涵', '王小明'])
    expect(party.author_name).toBe('王小明')
  })

  it('單則留言：不存在的 id 回 missing；管理詳情才包含已刪除的回覆', async () => {
    const { ctx } = await mountMessageBoard(WANG)
    expect(ctx().postState('no-such-post')).toEqual({ status: 'missing' })
    const postId = 'seed-company-year-end-party'
    const replyId = storedPosts().find((post) => post.id === postId)!.replies[0].id
    await act(async () => {
      await ctx().deleteReply(postId, storedPosts().find((post) => post.id === postId)!.replies[1].id)
    })
    const visible = ctx().postState(postId)
    const all = ctx().postState(postId, true)
    expect(visible.status === 'ready' && visible.post.replies).toHaveLength(3)
    expect(all.status === 'ready' && all.post.replies).toHaveLength(4)
    expect(all.status === 'ready' && all.post.replies.find((reply) => reply.deleted)?.deleted_by).toBe('author')
    // 別人的回覆不能刪：回報沒有儲存
    expect(await ctx().deleteReply(postId, replyId)).toEqual({ ok: false, uncertain: false, message: '沒有權限，這次的修改沒有儲存' })
  })

  it('寫入立即完成並回傳結果：發布帶回新留言，還原帶回還原後的狀態', async () => {
    const { ctx, setUser } = await mountMessageBoard(WANG)
    let created
    await act(async () => {
      created = await ctx().createPost({ title: ' 新留言 ', body: '內文' }, 'sales')
    })
    expect(created).toMatchObject({ ok: true, value: { title: '新留言', scope: 'sales', author_name: '王小明', reply_count: 0 } })
    // 看不到的留言板不能發
    expect(await ctx().createPost({ title: '標題', body: '內文' }, 'hr')).toMatchObject({ ok: false, uncertain: false })
    await setUser(ADMIN)
    let restored
    await act(async () => {
      await ctx().setStatus('seed-sales-q3-review', 'deleted')
      restored = await ctx().restorePost('seed-sales-q3-review')
    })
    expect(restored).toEqual({ ok: true, value: 'archived' })
  })

  it('同事查詢與提及檢查沿用示範人員名單', async () => {
    const { ctx } = await mountMessageBoard(WANG)
    expect((await ctx().searchMembers('sales', '林')).map((member) => member.name)).toEqual(['林冠宇'])
    expect((await ctx().searchMembers('sales', '')).map((member) => `${member.name}/${member.detail}`)).toEqual([
      '張雅婷/管理員',
      '陳志豪/業務部',
      '林冠宇/業務部',
    ])
    expect(await ctx().findUnreachable('finance', '請 @黃怡君 和 @劉建宏 看一下', [])).toEqual({ ok: true, value: ['黃怡君'] })
  })
})

describe('假資料存在瀏覽器', () => {
  // spectra-scenario: message-board / 重新整理後仍在
  it('重新整理後仍在', async () => {
    const first = await mountMessageBoard(WANG)
    await act(async () => {
      await first.ctx().createPost({ title: '重新整理後還在嗎', body: '內文' }, 'company')
    })
    const second = await mountMessageBoard(WANG)
    expect(visiblePosts(second.ctx()).some((post) => post.title === '重新整理後還在嗎')).toBe(true)
  })

  // spectra-scenario: message-board / 兩個分頁不互相覆蓋
  it('兩個分頁不互相覆蓋', async () => {
    const { ctx } = await mountMessageBoard(WANG)
    // 另一個分頁新增一則留言後刪除，並留下自己的已讀紀錄；本分頁沒有重新整理
    const fromOtherTab = storedPosts().map((post) => (post.id === 'seed-company-dinner' ? { ...post, status: 'deleted' as const } : post))
    const otherRaw = JSON.stringify(fromOtherTab)
    localStorage.setItem(POSTS_KEY, otherRaw)
    localStorage.setItem(READ_KEY, JSON.stringify({ [HR_STAFF.id]: { 'seed-company-seating': '2026-12-01T00:00:00.000Z' } }))
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: POSTS_KEY, newValue: otherRaw }))
    })
    expect(visiblePosts(ctx()).some((post) => post.id === 'seed-company-dinner')).toBe(false)
    // 本分頁打開另一則留言（點擊數 +1、標已讀）
    await act(async () => {
      ctx().openPost('seed-company-seating')
      ctx().markRead('seed-company-seating')
    })
    expect(storedPosts().find((post) => post.id === 'seed-company-dinner')?.status).toBe('deleted')
    const marks = JSON.parse(localStorage.getItem(READ_KEY) ?? '{}') as Record<string, Record<string, string>>
    expect(marks[HR_STAFF.id]['seed-company-seating']).toBe('2026-12-01T00:00:00.000Z')
    expect(marks[WANG.id]['seed-company-seating']).toBeTruthy()
  })

  // spectra-scenario: message-board / 瀏覽器封鎖本機儲存
  it('瀏覽器封鎖本機儲存時資料只存在記憶體', async () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
    // 首頁（留言板以外的頁面）：資料層照常提供資料，沒有錯誤畫面
    const mounted = await mountMessageBoard(WANG, '/')
    expect(pageText()).toContain('其他頁面')
    expect(mounted.ctx().unread.total).toBeGreaterThanOrEqual(0)
    // 留言板、新增頁與詳情頁都能正常顯示
    await mounted.navigate('/message-board')
    expect(pageText()).toContain('共 4 則留言')
    await mounted.navigate('/message-board/new')
    expect(pageText()).toContain('新增留言')
    await mounted.navigate('/message-board/seed-company-seating')
    expect(pageText()).toContain('辦公室座位調整意見調查')
    // 從回覆框送出，回覆出現在畫面上
    await typeInto(field('回覆內容'), '封鎖儲存也能回覆')
    await submitFormOf(field('回覆內容'))
    expect(field('回覆內容').value).toBe('')
    expect(pageText()).toContain('封鎖儲存也能回覆')
    expect(pageText()).not.toContain('找不到這則留言')
  })

  // spectra-scenario: message-board / 儲存資料損毀
  it('儲存資料損毀時改用種子資料', async () => {
    localStorage.setItem(POSTS_KEY, '{不是 JSON')
    const { ctx } = await mountMessageBoard(WANG)
    expect(visiblePosts(ctx()).filter((post) => post.scope === 'company')).toHaveLength(4)
  })
})

describe('被提及時的鈴鐺通知（示範模式）', () => {
  // spectra-scenario: message-board / 回覆提及時鈴鐺出現通知
  it('回覆提及時鈴鐺出現通知', async () => {
    const { ctx, setUser } = await mountMessageBoard(userOfHong())
    await act(async () => {
      await ctx().addReply('seed-company-seating', '@王小明 可以借會議室嗎？')
    })
    await setUser(WANG)
    const replyId = storedPosts()
      .find((post) => post.id === 'seed-company-seating')!
      .replies.at(-1)!.id
    expect(ctx().notifications.find((item) => item.id === `seed-company-seating:${replyId}`)).toMatchObject({
      title: '洪詩涵 在回覆中提及了你',
      detail: '公司留言板｜辦公室座位調整意見調查',
      message: '@王小明 可以借會議室嗎？',
    })
  })
})

function userOfHong() {
  return { id: 15, name: '洪詩涵', role: 'employee' as const, department: 'it' as const }
}

describe('依後端網址選擇留言板的資料來源', () => {
  // spectra-scenario: message-board-api / 沒有設定後端網址時維持示範模式
  it('沒有設定後端網址時維持示範模式，不發出任何請求', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const { ctx } = await mountMessageBoard(WANG, '/message-board')
    expect(ctx().identity).toBe('local')
    expect(pageText()).toContain('共 4 則留言')
    await act(async () => {
      ctx().openPost('seed-company-seating')
      await ctx().searchMembers('company', '林')
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
