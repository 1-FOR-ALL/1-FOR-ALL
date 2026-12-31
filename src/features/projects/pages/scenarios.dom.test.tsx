// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { mockUsers } from '../../../mocks/users'
import { byLabel, byText, click, dialog, pageText, press, settle, type, visible } from '../../files/test/mountApp'
import { createProjectStore, parseSnapshot } from '../projectStore'
import { mountProjects, unmountProjects } from '../test/mountProjects'

/*
 * 專案管理規格裡原本沒有自動測試的情境：權限、導頁、對話框與歷史專案。
 * 都在示範模式（沒有設定後端網址）下，用示範專案與示範人員。
 */

afterEach(() => unmountProjects())

const user = (id: number) => mockUsers.find((candidate) => candidate.id === id)!
const ADMIN = 1 // 張雅婷
const MANAGER = 8 // 陳志豪，業務部主管，「官網改版」的擁有者
const EMPLOYEE = 9 // 王小明，「官網改版」的成員
const wait = (ms: number) => act(async () => new Promise<void>((resolve) => setTimeout(resolve, ms)))
const nameInput = () => visible<HTMLInputElement>('input[placeholder="輸入專案名稱"]')[0]
const contentTabs = () => visible<HTMLElement>('[aria-label="專案內容"] [role="tab"]').map((tab) => tab.textContent?.trim())
const hasButton = (text: string) => visible<HTMLElement>('button, a').some((element) => element.textContent?.trim() === text)

describe('工作台與導頁', () => {
  // spectra-scenario: project-management / 從側邊欄打開工作台
  it('從側邊欄點「專案管理」打開工作台', async () => {
    const app = await mountProjects('/files', MANAGER)
    await click(visible<HTMLAnchorElement>('nav a').find((link) => link.textContent?.includes('專案管理'))!)
    expect(app.router.state.location.pathname).toBe('/projects')
    expect(visible('section[aria-label="專案工作台"]')).toHaveLength(1)
  })

  // spectra-scenario: project-management / 點卡片打開專案頁
  it('點專案卡打開專案的任務分頁', async () => {
    const app = await mountProjects('/projects', MANAGER)
    await click(visible<HTMLAnchorElement>('a').find((link) => link.textContent?.startsWith('官網改版'))!)
    expect(app.router.state.location.pathname).toBe('/projects/website-refresh/tasks')
  })

  // spectra-scenario: project-management / 對話框開著時鍵盤不會操作到背景
  it('新增專案對話框開著時，Tab 與焦點都留在對話框內；Esc 仍會詢問', async () => {
    await mountProjects('/projects', MANAGER)
    await click(byText('＋ 新增專案'))
    await type(nameInput(), '春季展會')
    const box = dialog()!
    const focusable = [...box.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled)')]
    const last = focusable[focusable.length - 1]
    await act(async () => last.focus())
    await press(last, 'Tab')
    expect(box.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(last)

    // 焦點被移到背景的專案卡時，會被拉回對話框
    const card = visible<HTMLAnchorElement>('a').find((link) => link.textContent?.startsWith('官網改版'))!
    await act(async () => card.focus())
    expect(box.contains(document.activeElement)).toBe(true)

    await press(document.activeElement!, 'Escape')
    expect(dialog()?.getAttribute('aria-label')).toBe('確定放棄？')
  })
})

describe('專案頁的權限', () => {
  // spectra-scenario: project-management / 沒有管理權限的成員
  it('一般成員打開設定頁：轉到成員分頁，沒有「設定」頁籤', async () => {
    const app = await mountProjects('/projects/website-refresh/settings', EMPLOYEE)
    expect(app.router.state.location.pathname).toBe('/projects/website-refresh/members')
    expect(contentTabs()).toEqual(['任務', '檔案', '成員'])
  })

  // spectra-scenario: project-management / 管理員檢視已封存的專案
  it('管理員打開已封存的專案：有「已封存」，沒有設定頁籤，也不能新增任務', async () => {
    const first = await mountProjects('/projects', MANAGER)
    expect(first.projects.archive(user(MANAGER), 'website-refresh').ok).toBe(true)
    await mountProjects('/projects/website-refresh/tasks', ADMIN, { keep: first })
    await settle()
    expect(visible('section[aria-label="官網改版"] header')[0].textContent).toContain('已封存')
    expect(contentTabs()).toEqual(['任務', '檔案', '成員'])
    expect(hasButton('＋ 新增任務')).toBe(false)
  })

  // spectra-scenario: project-management / 主管看不到已封存的專案
  it('擁有者封存後再打開：找不到這個專案', async () => {
    const first = await mountProjects('/projects', MANAGER)
    expect(first.projects.archive(user(MANAGER), 'website-refresh').ok).toBe(true)
    await mountProjects('/projects/website-refresh/tasks', MANAGER, { keep: first })
    expect(pageText()).toContain('找不到這個專案')
  })

  // spectra-scenario: project-management / 員工只能查看成員
  it('員工在成員分頁只能查看：沒有邀請與移除', async () => {
    await mountProjects('/projects/website-refresh/members', EMPLOYEE)
    expect(visible('[role="table"][aria-label="專案成員"] [role="row"]').length).toBeGreaterThan(1)
    expect(hasButton('＋ 邀請成員')).toBe(false)
    expect(hasButton('移除')).toBe(false)
  })
})

describe('專案設定', () => {
  // spectra-scenario: project-management / 有未儲存的修改時離開設定頁
  it('有未儲存的修改時切到成員分頁：先詢問，返回編輯後內容還在', async () => {
    const app = await mountProjects('/projects/website-refresh/settings', MANAGER)
    await type(nameInput(), '改到一半')
    await click(byText('成員'))
    expect(dialog()?.getAttribute('aria-label')).toBe('確定放棄？')
    await click(byText('返回編輯'))
    expect(app.router.state.location.pathname).toBe('/projects/website-refresh/settings')
    expect(nameInput().value).toBe('改到一半')
  })

  // spectra-scenario: project-management / 關閉頁籤時選擇留下
  it('有未儲存的修改時按頂部列頁籤的 ✕ 再選返回編輯：頁籤還在，修改保留', async () => {
    const app = await mountProjects('/projects/website-refresh/settings', MANAGER)
    await type(nameInput(), '改到一半')
    await click(byLabel('關閉「官網改版」'))
    expect(dialog()?.getAttribute('aria-label')).toBe('確定放棄？')
    await click(byText('返回編輯'))
    expect(app.router.state.location.pathname).toBe('/projects/website-refresh/settings')
    expect(visible('[aria-label="關閉「官網改版」"]')).toHaveLength(1)
    expect(nameInput().value).toBe('改到一半')
  })

  // spectra-scenario: project-management / 兩個分頁修改不同欄位
  it('另一個分頁存了描述之後，這個分頁只改名稱：兩邊的修改都在', async () => {
    let saved: string | null = null
    const storage = { available: () => true, read: () => saved, write: (value: string) => ((saved = value), true) }
    const first = await mountProjects('/projects', MANAGER)
    const tabA = createProjectStore(storage)
    const tabB = createProjectStore(storage)
    await mountProjects('/projects/website-refresh/settings', MANAGER, { keep: { ...first, projects: tabB } })
    expect(tabA.update(user(MANAGER), 'website-refresh', { description: 'A 改的描述' }).ok).toBe(true)

    await type(nameInput(), 'B 改名')
    await click(byText('儲存'))
    await wait(500)
    expect(dialog()?.getAttribute('aria-label')).toBe('✓ 變更已儲存')
    expect(parseSnapshot(saved)!.find((project) => project.id === 'website-refresh')).toMatchObject({
      name: 'B 改名',
      description: 'A 改的描述',
    })
  })

  // spectra-scenario: project-management / 沒有修改就按儲存
  it('沒有修改就按儲存：顯示已儲存，更新時間不變', async () => {
    const app = await mountProjects('/projects/sales-materials/settings', MANAGER)
    const before = app.projects.getAll().find((project) => project.id === 'sales-materials')!.updatedAt
    const order = app.projects.getAll().map((project) => project.id)
    await click(byText('儲存'))
    expect(dialog()?.getAttribute('aria-label')).toBe('✓ 變更已儲存')
    expect(app.projects.getAll().find((project) => project.id === 'sales-materials')!.updatedAt).toBe(before)
    expect(app.projects.getAll().map((project) => project.id)).toEqual(order)
  })
})

describe('成員', () => {
  // spectra-scenario: project-management / 從部門下拉邀請管理員
  it('部門選「管理員」後勾選張雅婷並送出：以成員角色加入', async () => {
    const app = await mountProjects('/projects/website-refresh/members', MANAGER)
    await click(byText('＋ 邀請成員'))
    const box = dialog()!
    await click(box.querySelector('[aria-haspopup="listbox"]')!)
    await click(byText('管理員', box))
    const row = [...box.querySelectorAll('[aria-label="部門成員"] li')].find((item) => item.textContent?.includes('張雅婷'))!
    await click(row.querySelector('input[type="checkbox"], [role="checkbox"]')!)
    await click(byText('送出邀請'))
    await wait(500)
    expect(dialog()?.getAttribute('aria-label')).toBe('✓ 已邀請 1 位成員')
    const members = app.projects.getAll().find((project) => project.id === 'website-refresh')!.members
    expect(members.find((member) => member.userId === ADMIN)).toEqual({ userId: ADMIN, role: 'member' })
  })
})

describe('歷史專案', () => {
  const rows = () => visible<HTMLElement>('[role="table"][aria-label="已封存的專案"] [role="row"]').slice(1)

  // spectra-scenario: project-management / 搜尋不改變總數
  it('搜尋後清單變少，總數不變', async () => {
    await mountProjects('/projects/history', ADMIN)
    expect(rows()).toHaveLength(2)
    await type(byLabel<HTMLInputElement>('搜尋專案名稱'), '官網')
    expect(rows().map((row) => row.querySelector('a')?.textContent)).toEqual(['舊官網維護'])
    expect(pageText()).toContain('共 2 個已封存專案')
  })

  // spectra-scenario: project-management / 封存日期以本地日期顯示
  it('封存日期用這台電腦的本地日期顯示', async () => {
    // 本地時間 2026/12/10 早上 7:00（在台灣是 UTC 12/09 23:00）
    const archivedAt = new Date(2026, 11, 10, 7, 0).toISOString()
    let saved: string | null = null
    const storage = { available: () => true, read: () => saved, write: (value: string) => ((saved = value), true) }
    const first = await mountProjects('/projects', ADMIN)
    const projects = createProjectStore(storage, { now: () => archivedAt })
    expect(projects.archive(user(ADMIN), 'website-refresh').ok).toBe(true)
    await mountProjects('/projects/history', ADMIN, { keep: { ...first, projects } })
    const row = rows().find((candidate) => candidate.textContent?.includes('官網改版'))!
    expect(row.textContent).toContain('2026/12/10')
  })

  // spectra-scenario: project-management / 從歷史專案打開已封存的專案
  it('點專案名稱打開已封存專案的任務分頁', async () => {
    const app = await mountProjects('/projects/history', ADMIN)
    await click(byText('舊官網維護'))
    await settle()
    expect(app.router.state.location.pathname).toBe('/projects/old-website/tasks')
    expect(visible('section[aria-label="舊官網維護"] header')[0].textContent).toContain('已封存')
  })
})

describe('字數上限', () => {
  // spectra-scenario: project-management / 名稱太長
  it('新增專案的名稱 101 個字：欄位顯示錯誤，專案沒有建立', async () => {
    const app = await mountProjects('/projects', MANAGER)
    const before = app.projects.getAll().length
    await click(byText('＋ 新增專案'))
    await type(nameInput(), '名'.repeat(101))
    const [start, end] = [...dialog()!.querySelectorAll<HTMLInputElement>('input[type="date"]')]
    await type(start, '2027-03-01')
    await type(end, '2027-03-31')
    await click(byText('建立'))
    await wait(500)
    expect(dialog()!.textContent).toContain('專案名稱最多 100 個字')
    expect(app.projects.getAll()).toHaveLength(before)
  })

  // spectra-scenario: project-management / 說明太長
  it('專案說明改成 2001 個字：欄位顯示錯誤，說明沒有改變', async () => {
    const app = await mountProjects('/projects/website-refresh/settings', MANAGER)
    const before = app.projects.getAll().find((project) => project.id === 'website-refresh')!.description
    await type(visible<HTMLTextAreaElement>('textarea')[0], '說'.repeat(2001))
    await click(byText('儲存'))
    await wait(500)
    expect(pageText()).toContain('專案說明最多 2000 個字')
    expect(dialog()).toBeNull()
    expect(app.projects.getAll().find((project) => project.id === 'website-refresh')!.description).toBe(before)
  })
})
