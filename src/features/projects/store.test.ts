import { expect, test } from 'vitest'
import { mockUsers } from '../../mocks/users.ts'
import { canCreateProject, canManageProject, canSeeHistory, canSeeProject, projectPhase } from './access.ts'
import { archivedProjects, formatLocalDate, workspaceView } from './listing.ts'
import { createSeedProjects } from './seed.ts'
import * as raw from './store.ts'
import { remainingErrors, validateProjectForm, type ProjectChange } from './store.ts'
import type { Project, ProjectFormErrors, ProjectFormValues, ProjectMember, ProjectPhase } from './types.ts'
import type { Department, User } from '../../types.ts'

/** 寫入結果的寬鬆型別：這些測試直接讀成功或失敗兩邊的欄位（從 node:test 搬過來，斷言不變） */
type Loose = { ok: boolean; projects: Project[]; project: Project; error: string; fields: ProjectFormErrors }
const loose =
  <A extends unknown[]>(fn: (...args: A) => ProjectChange) =>
  (...args: A) =>
    fn(...args) as unknown as Loose
const addMembers = loose(raw.addMembers)
const archiveProject = loose(raw.archiveProject)
const createProject = loose(raw.createProject)
const deleteProject = loose(raw.deleteProject)
const removeMember = loose(raw.removeMember)
const restoreProject = loose(raw.restoreProject)
const updateProject = loose(raw.updateProject)

const user = (id: number) => mockUsers.find((candidate) => candidate.id === id)!
const admin = user(1)
const hrEmployee = user(3)
const salesManager = user(8)
const salesEmployee = user(9)
const NOW = '2026-12-09T02:00:00.000Z'
const TODAY = '2026-12-09'
const group = (view: ReturnType<typeof workspaceView>, phase: ProjectPhase) => view.groups.find((item) => item.phase === phase)!

function project(id: string, department: Department, members: ProjectMember[], extra: Partial<Project> = {}): Project {
  return {
    id,
    name: id,
    department,
    description: '',
    startDate: '2026-11-01',
    endDate: '2026-12-31',
    members,
    createdBy: members[0].userId,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    archivedAt: null,
    archivedBy: null,
    ...extra,
  }
}

const owner = (userId: number): ProjectMember => ({ userId, role: 'owner' })
const member = (userId: number): ProjectMember => ({ userId, role: 'member' })

function fixture() {
  return [
    project('website-refresh', 'sales', [owner(8), member(9), member(10), member(12)]),
    project('onboarding', 'hr', [owner(2), member(3)]),
    project('old-website', 'sales', [owner(8), member(9)], { archivedAt: '2026-10-01T00:00:00.000Z', archivedBy: 8 }),
  ]
}

const values = (extra: Partial<ProjectFormValues> = {}): ProjectFormValues => ({
  name: '春季展會',
  department: 'sales',
  description: '',
  startDate: '2027-03-01',
  endDate: '2027-03-31',
  ...extra,
})

// spectra-scenario: project-management / 員工只看到自己參與的專案 / 種子資料的可見範圍
test('誰看得到哪些專案', () => {
  const [website, onboarding, oldWebsite] = fixture()
  const rows: [User, boolean, boolean, boolean][] = [
    [admin, true, true, false],
    [salesManager, true, false, false],
    [salesEmployee, true, false, false],
    [hrEmployee, false, true, false],
  ]
  for (const [actor, seesWebsite, seesOnboarding, seesArchived] of rows) {
    expect(canSeeProject(actor, website), `${actor.name} website-refresh`).toBe(seesWebsite)
    expect(canSeeProject(actor, onboarding), `${actor.name} onboarding`).toBe(seesOnboarding)
    expect(canSeeProject(actor, oldWebsite), `${actor.name} old-website`).toBe(seesArchived)
  }
})

test('只有管理員和擁有者能管理；只有主管和管理員能建立', () => {
  const [website] = fixture()
  expect(canManageProject(admin, website)).toBe(true)
  expect(canManageProject(salesManager, website)).toBe(true)
  expect(canManageProject(salesEmployee, website)).toBe(false)
  expect(canManageProject(user(11), website)).toBe(false)
  expect([admin, salesManager, salesEmployee].map(canCreateProject)).toEqual([true, true, false])
})

// spectra-scenario: project-management / 階段依結束日決定 / 階段的分界
test('結束日早於今天才算已結束', () => {
  expect(projectPhase({ endDate: '2026-12-07' }, '2026-12-08')).toBe('ended')
  expect(projectPhase({ endDate: '2026-12-08' }, '2026-12-08')).toBe('active')
  expect(projectPhase({ endDate: '2027-01-15' }, '2026-12-08')).toBe('active')
  // spectra-scenario: project-management / 階段依結束日決定
  expect(projectPhase({ endDate: '2026-09-30' }, '2026-12-08')).toBe('ended')
})

test('改了欄位後，改好的錯誤消失、還沒改好的留著、不冒出新的錯誤', () => {
  const shown = { name: '請輸入專案名稱', endDate: '結束日不能早於開始日' }
  // 把結束日改到開始日之後：結束日的錯誤消失，名稱還是空的所以留著
  expect(remainingErrors(shown, values({ name: '', startDate: '2026-12-12', endDate: '2026-12-25' }))).toEqual({ name: '請輸入專案名稱' })
  // 改開始日也能解掉結束日的錯誤
  expect(remainingErrors({ endDate: '結束日不能早於開始日' }, values({ startDate: '2026-11-01', endDate: '2026-11-20' }))).toEqual({})
  // 原本沒顯示的欄位（部門）就算現在不合格，也等按下建立才顯示
  expect(remainingErrors({ name: '請輸入專案名稱' }, values({ name: '有名字', department: '' }))).toEqual({})
  // 還沒改好的，訊息跟著現在的狀況更新
  expect(remainingErrors({ endDate: '結束日不能早於開始日' }, values({ endDate: '' }))).toEqual({ endDate: '請選擇結束日' })
})

// spectra-scenario: project-management / 驗證錯誤時不儲存
test('欄位驗證訊息，有錯誤時不新增專案', () => {
  const bad: ProjectFormValues = { name: ' ', department: '', description: '', startDate: '2026-12-01', endDate: '2026-11-20' }
  expect(validateProjectForm(bad)).toEqual({
    name: '請輸入專案名稱',
    department: '請選擇隸屬部門',
    endDate: '結束日不能早於開始日',
  })
  expect(validateProjectForm(values({ startDate: '', endDate: '' }))).toEqual({ startDate: '請選擇開始日', endDate: '請選擇結束日' })
  expect(validateProjectForm(values())).toEqual({})
  const projects = fixture()
  const result = createProject(projects, admin, { id: 'p-1', values: bad, memberIds: [], now: NOW })
  expect(result.ok).toBe(false)
  expect(projects.length).toBe(3)
})

// spectra-scenario: project-management / 主管建立專案
test('主管建立專案：建立者是唯一擁有者，被邀請的人是成員', () => {
  const projects = fixture()
  const result = createProject(projects, salesManager, { id: 'p-1', values: values(), memberIds: [9, 9, 8, 1], now: NOW })
  expect(result.ok).toBe(true)
  expect(result.project.department).toBe('sales')
  // 重複的人和建立者本人被略過；管理員可以被邀請
  expect(result.project.members).toEqual([owner(8), member(9), member(1)])
  expect(result.projects.length).toBe(4)
  expect(projects.length, '原本的清單沒有被改動').toBe(3)
  const view = workspaceView(result.projects, salesManager, { filter: 'all', sort: 'updated', keyword: '' }, TODAY)
  expect(
    group(view, 'active').projects.some((item) => item.id === 'p-1'),
    '新專案在「進行中」',
  ).toBeTruthy()
})

// spectra-scenario: project-management / 員工不能建立專案
test('員工不能建立；主管不能建立或改到別的部門', () => {
  const projects = fixture()
  expect(createProject(projects, salesEmployee, { id: 'p-1', values: values(), memberIds: [], now: NOW }).ok).toBe(false)
  expect(createProject(projects, salesManager, { id: 'p-1', values: values({ department: 'it' }), memberIds: [], now: NOW }).ok).toBe(false)
  expect(updateProject(projects, salesManager, 'website-refresh', values({ department: 'it' }), NOW).ok).toBe(false)
  expect(updateProject(projects, admin, 'website-refresh', values({ department: 'it' }), NOW).ok).toBe(true)
})

// spectra-scenario: project-management / 擁有者修改專案名稱
test('修改設定會更新 updatedAt，沒有權限的人不能改', () => {
  const projects = fixture()
  const result = updateProject(projects, salesManager, 'website-refresh', values({ name: '官網改版 2.0' }), NOW)
  expect(result.ok).toBe(true)
  expect(result.project.name).toBe('官網改版 2.0')
  expect(result.project.updatedAt).toBe(NOW)
  expect(projects[0].name, '原本的清單沒有被改動').toBe('website-refresh')
  expect(updateProject(projects, salesEmployee, 'website-refresh', values(), NOW).ok).toBe(false)
  expect(updateProject(projects, salesManager, 'old-website', values(), NOW).ok, '已封存的專案不能改').toBe(false)
})

// spectra-scenario: project-management / 擁有者依部門邀請
// spectra-scenario: project-management / 邀請管理員
test('邀請成員：略過已加入的人，管理員也可以被邀請；一個都沒有時回傳錯誤', () => {
  const projects = fixture()
  const result = addMembers(projects, salesManager, 'website-refresh', [11, 13, 9, 1], NOW)
  expect(result.ok).toBe(true)
  expect(result.project.members.slice(4)).toEqual([member(11), member(13), member(1)])
  const none = addMembers(projects, salesManager, 'website-refresh', [], NOW)
  expect([none.ok, none.error]).toEqual([false, '請至少選擇一位成員'])
  // 另一個分頁已經邀請過同一批人：訊息要說明原因，不是「沒選人」
  expect(addMembers(projects, salesManager, 'website-refresh', [9, 10], NOW).error).toBe('所選的人都已經是專案成員')
  expect(addMembers(projects, salesEmployee, 'website-refresh', [11], NOW).ok).toBe(false)
})

// spectra-scenario: project-management / 擁有者不能被移除
// spectra-scenario: project-management / 被移除的成員失去存取權
test('移除成員：擁有者不能被移除；被移除的人看不到專案', () => {
  const projects = fixture()
  expect(removeMember(projects, admin, 'website-refresh', 8, NOW).ok).toBe(false)
  expect(removeMember(projects, salesEmployee, 'website-refresh', 10, NOW).ok).toBe(false)
  const result = removeMember(projects, salesManager, 'website-refresh', 9, NOW)
  expect(result.ok).toBe(true)
  expect(canSeeProject(salesEmployee, result.project)).toBe(false)
  expect(projects[0].members.length, '原本的清單沒有被改動').toBe(4)
})

// spectra-scenario: project-management / 擁有者封存專案
// spectra-scenario: project-management / 復原後專案回到工作台
// spectra-scenario: project-management / 永久刪除
test('封存、復原、永久刪除', () => {
  const projects = fixture()
  const archived = archiveProject(projects, salesManager, 'website-refresh', NOW)
  expect(archived.ok).toBe(true)
  expect([archived.project.archivedAt, archived.project.archivedBy]).toEqual([NOW, 8])
  expect(canSeeProject(salesEmployee, archived.project)).toBe(false)
  expect(archiveProject(projects, salesEmployee, 'website-refresh', NOW).ok).toBe(false)

  expect(restoreProject(projects, salesManager, 'old-website').ok, '只有管理員能復原').toBe(false)
  expect(restoreProject(projects, admin, 'website-refresh').ok, '沒封存的不能復原').toBe(false)
  const restored = restoreProject(projects, admin, 'old-website')
  expect([restored.project.archivedAt, restored.project.archivedBy]).toEqual([null, null])
  expect(canSeeProject(salesEmployee, restored.project)).toBe(true)

  expect(deleteProject(projects, admin, 'website-refresh').ok, '沒封存的不能永久刪除').toBe(false)
  expect(deleteProject(projects, salesManager, 'old-website').ok).toBe(false)
  const deleted = deleteProject(projects, admin, 'old-website')
  expect(deleted.projects.map((item) => item.id)).toEqual(['website-refresh', 'onboarding'])
  expect(projects.length, '原本的清單沒有被改動').toBe(3)
})

// spectra-scenario: project-management / 員工只看到自己參與的專案
test('工作台：員工只看到 members 裡有自己的專案', () => {
  const seed = createSeedProjects()
  const view = workspaceView(seed, salesEmployee, { filter: 'all', sort: 'updated', keyword: '' }, TODAY)
  const shown = view.groups.flatMap((item) => item.projects)
  expect(shown.length > 0).toBeTruthy()
  expect(shown.every((item) => item.archivedAt === null && item.members.some((entry) => entry.userId === 9))).toBeTruthy()
  const expected = seed.filter((item) => item.archivedAt === null && item.members.some((entry) => entry.userId === 9))
  expect(view.visibleCount).toBe(expected.length)
  expect(view.shownCount).toBe(expected.length)
})

// spectra-scenario: project-management / 搜尋縮小卡片範圍
test('工作台：搜尋只留下名稱符合的專案，分組數量跟著更新', () => {
  const seed = createSeedProjects()
  const all = workspaceView(seed, admin, { filter: 'all', sort: 'updated', keyword: '' }, TODAY)
  const view = workspaceView(seed, admin, { filter: 'all', sort: 'updated', keyword: ' 官網 ' }, TODAY)
  const shown = view.groups.flatMap((item) => item.projects)
  expect(shown.length > 0 && shown.length < all.shownCount).toBeTruthy()
  expect(shown.every((item) => item.name.includes('官網'))).toBeTruthy()
  expect(view.visibleCount, '看得到的總數不受搜尋影響').toBe(all.visibleCount)
  for (const item of view.groups) {
    const label = item.phase === 'active' ? '進行中' : '已結束'
    expect(item.title).toBe(`${label}（${item.projects.length}）`)
  }
  const onlyEnded = workspaceView(seed, admin, { filter: 'ended', sort: 'name', keyword: '' }, TODAY)
  expect(onlyEnded.groups.map((item) => item.phase)).toEqual(['ended'])
})

// spectra-scenario: project-management / 非管理員不能打開歷史專案
test('歷史專案：只有管理員能進；依封存時間新到舊，日期用本地日期', () => {
  expect(canSeeHistory(admin)).toBe(true)
  expect(canSeeHistory(salesManager)).toBe(false)
  expect(canSeeHistory(salesEmployee)).toBe(false)
  const projects = [...fixture(), project('q3-report', 'sales', [owner(8)], { archivedAt: '2026-11-01T00:00:00.000Z', archivedBy: 8 })]
  expect(archivedProjects(projects, '').map((item) => item.id)).toEqual(['q3-report', 'old-website'])
  expect(archivedProjects(projects, 'OLD').map((item) => item.id)).toEqual(['old-website'])
  // 本地早上 7 點封存：在台灣存成前一天的 UTC 時間，畫面仍要顯示本地那一天
  expect(formatLocalDate(new Date(2026, 11, 10, 7, 0).toISOString())).toBe('2026/12/10')
  expect(formatLocalDate(new Date(2026, 11, 10, 23, 30).toISOString())).toBe('2026/12/10')
  expect(formatLocalDate('')).toBe('')
})

// spectra-scenario: project-management / 日期超出合理範圍
test('日期必須在 2000 到 2100 年之間', () => {
  const message = '日期必須在 2000 到 2100 年之間'
  expect(validateProjectForm(values({ startDate: '0007-02-02', endDate: '9999-12-31' }))).toEqual({
    startDate: message,
    endDate: message,
  })
  expect(validateProjectForm(values({ startDate: '1999-12-31' }))).toEqual({ startDate: message })
  expect(validateProjectForm(values({ startDate: '2000-01-01', endDate: '2100-12-31' }))).toEqual({})
  expect(validateProjectForm(values({ endDate: '2101-01-01' }))).toEqual({ endDate: message })
  expect(updateProject(fixture(), salesManager, 'website-refresh', values({ endDate: '9999-12-31' }), NOW).ok).toBe(false)
})

// spectra-scenario: project-management / 說明太長 / 邊界
test('名稱與說明的字數上限：以去掉前後空白後的長度計算', () => {
  const form = (name: string, description = ''): ProjectFormValues => ({
    name,
    department: 'sales',
    description,
    startDate: '2027-03-01',
    endDate: '2027-03-31',
  })
  expect(raw.validateProjectForm(form('名'.repeat(100)))).toEqual({})
  expect(raw.validateProjectForm(form('名'.repeat(101)))).toEqual({ name: '專案名稱最多 100 個字' })
  expect(raw.validateProjectForm(form(`   ${'名'.repeat(100)}   `))).toEqual({})
  expect(raw.validateProjectForm(form('專案', '說'.repeat(2000)))).toEqual({})
  expect(raw.validateProjectForm(form('專案', '說'.repeat(2001)))).toEqual({ description: '專案說明最多 2000 個字' })
  expect(raw.validateProjectForm(form('專案', `  ${'說'.repeat(2000)}  `))).toEqual({})
})

test('太長的名稱或說明不會被存進去', () => {
  const projects = createSeedProjects()
  const tooLong = raw.updateProject(projects, user(8), 'website-refresh', { description: '說'.repeat(2001) }, '2027-01-01T00:00:00.000Z')
  expect(tooLong).toMatchObject({ ok: false, fields: { description: '專案說明最多 2000 個字' } })
})
