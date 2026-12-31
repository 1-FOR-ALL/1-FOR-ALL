// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mountAnnouncements, settle, unmountAnnouncements, userOf, type Mounted } from './test/mountAnnouncements'

/*
 * 示範模式（沒有設定後端網址）的資料層：用種子資料確認「依查詢條件給一頁」的介面，
 * 筆數和這次修改前由頁面自己篩選時相同。
 */

const NOW = new Date('2026-12-26T10:00:00+08:00')
const ADMIN = userOf(1)
const CHEN = userOf(8)
const YANG = userOf(11)

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', '')
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
  sessionStorage.clear()
})

afterEach(() => {
  unmountAnnouncements()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

async function update(app: Mounted, change: (ctx: ReturnType<Mounted['ctx']>) => void) {
  await act(async () => change(app.ctx()))
  await settle()
}

describe('公告管理列表', () => {
  it('管理員：18 筆、2 頁，第 2 頁 3 筆', async () => {
    const app = await mountAnnouncements(ADMIN)
    const { manage } = app.ctx()
    expect(manage).toMatchObject({ state: 'ready', total: 18, page: 1, pageCount: 2, hasAny: true })
    expect(manage.rows).toHaveLength(15)
    await update(app, (ctx) => ctx.setManageQuery({ page: 2 }))
    expect(app.ctx().manage.rows).toHaveLength(3)
  })

  it('篩選狀態、區域、搜尋；改篩選時回到第 1 頁', async () => {
    const app = await mountAnnouncements(ADMIN)
    await update(app, (ctx) => ctx.setManageQuery({ page: 2 }))
    await update(app, (ctx) => ctx.setManageQuery({ status: 'scheduled' }))
    expect(app.ctx().manageQuery).toMatchObject({ page: 1, status: 'scheduled' })
    expect(app.ctx().manage.total).toBe(4)

    await update(app, (ctx) => ctx.setManageQuery({ status: 'all', region: 'sales' }))
    expect(app.ctx().manage.rows.length).toBeGreaterThan(0)
    expect(app.ctx().manage.rows.every((item) => item.scope === 'department' && item.department_id === 'sales')).toBe(true)

    await update(app, (ctx) => ctx.setManageQuery({ region: 'all', search: '尾牙餐廳' }))
    // 查無結果但其實有公告：hasAny 仍為真
    expect(app.ctx().manage).toMatchObject({ total: 0, hasAny: true })
  })

  it('頁面不再使用時查詢條件還原', async () => {
    const app = await mountAnnouncements(ADMIN)
    let stop = () => {}
    await update(app, (ctx) => {
      stop = ctx.watch('manage')
      ctx.setManageQuery({ search: '健康' })
    })
    expect(app.ctx().manageQuery.search).toBe('健康')
    await act(async () => stop())
    expect(app.ctx().manageQuery).toEqual({ page: 1, region: 'all', status: 'all', search: '' })
  })
})

describe('歷史公告', () => {
  it('管理員：20 筆，第 2 頁 5 列', async () => {
    const app = await mountAnnouncements(ADMIN)
    expect(app.ctx().history).toMatchObject({ state: 'ready', total: 20, pageCount: 2, hasAny: true })
    await update(app, (ctx) => ctx.setHistoryQuery({ page: 2 }))
    expect(app.ctx().history.rows).toHaveLength(5)
  })

  it('陳志豪只看到自己建立的 5 筆；楊淑芬沒有歷史', async () => {
    const app = await mountAnnouncements(CHEN)
    expect(app.ctx().history.total).toBe(5)
    expect(app.ctx().history.rows.every((item) => item.created_by === CHEN.id)).toBe(true)
    await app.setUser(YANG)
    expect(app.ctx().history).toMatchObject({ total: 0, hasAny: false })
  })
})

describe('單則公告與公告區', () => {
  it('看得到的公告是 ready；不存在或看不到的是 missing', async () => {
    const app = await mountAnnouncements(CHEN)
    const visible = app.ctx().manage.rows[0]
    expect(app.ctx().announcementState(visible.id)).toBe('ready')
    expect(app.ctx().getAnnouncement(visible.id)?.title).toBe(visible.title)
    expect(app.ctx().announcementState('不存在')).toBe('missing')
    // 已下架的公告不在公告管理的可見範圍
    const expired = app.ctx().history.rows[0]
    expect(app.ctx().announcementState(expired.id)).toBe('missing')
  })

  it('公告區拿到整份公告，首頁用的 announcements 與 loadFailed 也還在', async () => {
    const app = await mountAnnouncements(ADMIN)
    const ctx = app.ctx()
    expect(ctx.board.state).toBe('ready')
    expect(ctx.board.items).toHaveLength(38)
    expect(ctx.announcements).toBe(ctx.board.items)
    expect(ctx.loadFailed).toBe(false)
  })
})

describe('種子資料', () => {
  // spectra-scenario: announcement-management / 儲存資料損毀時改用種子資料
  it('存檔不是有效的 JSON 時改用種子資料', async () => {
    localStorage.setItem('eip.announcements', '{壞掉的內容')
    const app = await mountAnnouncements(ADMIN)
    expect(app.ctx().manage.total).toBe(18)
    expect(app.ctx().history.total).toBe(20)
  })
})
