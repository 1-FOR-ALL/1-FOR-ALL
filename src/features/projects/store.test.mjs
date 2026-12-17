import assert from 'node:assert/strict'
import test from 'node:test'
import { mockUsers } from '../../mocks/users.ts'
import { canCreateProject, canManageProject, canSeeHistory, canSeeProject, projectPhase } from './access.ts'
import { archivedProjects, formatLocalDate, workspaceView } from './listing.ts'
import { createSeedProjects } from './seed.ts'
import {
  addMembers,
  archiveProject,
  createProject,
  deleteProject,
  removeMember,
  restoreProject,
  updateProject,
  remainingErrors,
  validateProjectForm,
} from './store.ts'

const user = (id) => mockUsers.find((candidate) => candidate.id === id)
const admin = user(1)
const hrEmployee = user(3)
const salesManager = user(8)
const salesEmployee = user(9)
const NOW = '2026-12-09T02:00:00.000Z'
const TODAY = '2026-12-09'
const group = (view, phase) => view.groups.find((item) => item.phase === phase)

function project(id, department, members, extra = {}) {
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

const owner = (userId) => ({ userId, role: 'owner' })
const member = (userId) => ({ userId, role: 'member' })

function fixture() {
  return [
    project('website-refresh', 'sales', [owner(8), member(9), member(10), member(12)]),
    project('onboarding', 'hr', [owner(2), member(3)]),
    project('old-website', 'sales', [owner(8), member(9)], { archivedAt: '2026-10-01T00:00:00.000Z', archivedBy: 8 }),
  ]
}

const values = (extra = {}) => ({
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
  const rows = [
    [admin, true, true, false],
    [salesManager, true, false, false],
    [salesEmployee, true, false, false],
    [hrEmployee, false, true, false],
  ]
  for (const [actor, seesWebsite, seesOnboarding, seesArchived] of rows) {
    assert.equal(canSeeProject(actor, website), seesWebsite, `${actor.name} website-refresh`)
    assert.equal(canSeeProject(actor, onboarding), seesOnboarding, `${actor.name} onboarding`)
    assert.equal(canSeeProject(actor, oldWebsite), seesArchived, `${actor.name} old-website`)
  }
})

test('只有管理員和擁有者能管理；只有主管和管理員能建立', () => {
  const [website] = fixture()
  assert.equal(canManageProject(admin, website), true)
  assert.equal(canManageProject(salesManager, website), true)
  assert.equal(canManageProject(salesEmployee, website), false)
  assert.equal(canManageProject(user(11), website), false)
  assert.deepEqual([admin, salesManager, salesEmployee].map(canCreateProject), [true, true, false])
})

// spectra-scenario: project-management / 階段依結束日決定 / 階段的分界
test('結束日早於今天才算已結束', () => {
  assert.equal(projectPhase({ endDate: '2026-12-07' }, '2026-12-08'), 'ended')
  assert.equal(projectPhase({ endDate: '2026-12-08' }, '2026-12-08'), 'active')
  assert.equal(projectPhase({ endDate: '2027-01-15' }, '2026-12-08'), 'active')
  // spectra-scenario: project-management / 階段依結束日決定
  assert.equal(projectPhase({ endDate: '2026-09-30' }, '2026-12-08'), 'ended')
})

test('改了欄位後，改好的錯誤消失、還沒改好的留著、不冒出新的錯誤', () => {
  const shown = { name: '請輸入專案名稱', endDate: '結束日不能早於開始日' }
  // 把結束日改到開始日之後：結束日的錯誤消失，名稱還是空的所以留著
  assert.deepEqual(remainingErrors(shown, values({ name: '', startDate: '2026-12-12', endDate: '2026-12-25' })), { name: '請輸入專案名稱' })
  // 改開始日也能解掉結束日的錯誤
  assert.deepEqual(remainingErrors({ endDate: '結束日不能早於開始日' }, values({ startDate: '2026-11-01', endDate: '2026-11-20' })), {})
  // 原本沒顯示的欄位（部門）就算現在不合格，也等按下建立才顯示
  assert.deepEqual(remainingErrors({ name: '請輸入專案名稱' }, values({ name: '有名字', department: '' })), {})
  // 還沒改好的，訊息跟著現在的狀況更新
  assert.deepEqual(remainingErrors({ endDate: '結束日不能早於開始日' }, values({ endDate: '' })), { endDate: '請選擇結束日' })
})

// spectra-scenario: project-management / 驗證錯誤時不儲存
test('欄位驗證訊息，有錯誤時不新增專案', () => {
  const bad = { name: ' ', department: '', description: '', startDate: '2026-12-01', endDate: '2026-11-20' }
  assert.deepEqual(validateProjectForm(bad), {
    name: '請輸入專案名稱',
    department: '請選擇隸屬部門',
    endDate: '結束日不能早於開始日',
  })
  assert.deepEqual(validateProjectForm(values({ startDate: '', endDate: '' })), { startDate: '請選擇開始日', endDate: '請選擇結束日' })
  assert.deepEqual(validateProjectForm(values()), {})
  const projects = fixture()
  const result = createProject(projects, admin, { id: 'p-1', values: bad, memberIds: [], now: NOW })
  assert.equal(result.ok, false)
  assert.equal(projects.length, 3)
})

// spectra-scenario: project-management / 主管建立專案
test('主管建立專案：建立者是唯一擁有者，被邀請的人是成員', () => {
  const projects = fixture()
  const result = createProject(projects, salesManager, { id: 'p-1', values: values(), memberIds: [9, 9, 8, 1], now: NOW })
  assert.equal(result.ok, true)
  assert.equal(result.project.department, 'sales')
  // 重複的人和建立者本人被略過；管理員可以被邀請
  assert.deepEqual(result.project.members, [owner(8), member(9), member(1)])
  assert.equal(result.projects.length, 4)
  assert.equal(projects.length, 3, '原本的清單沒有被改動')
  const view = workspaceView(result.projects, salesManager, { filter: 'all', sort: 'updated', keyword: '' }, TODAY)
  assert.ok(
    group(view, 'active').projects.some((item) => item.id === 'p-1'),
    '新專案在「進行中」',
  )
})

// spectra-scenario: project-management / 員工不能建立專案
test('員工不能建立；主管不能建立或改到別的部門', () => {
  const projects = fixture()
  assert.equal(createProject(projects, salesEmployee, { id: 'p-1', values: values(), memberIds: [], now: NOW }).ok, false)
  assert.equal(
    createProject(projects, salesManager, { id: 'p-1', values: values({ department: 'it' }), memberIds: [], now: NOW }).ok,
    false,
  )
  assert.equal(updateProject(projects, salesManager, 'website-refresh', values({ department: 'it' }), NOW).ok, false)
  assert.equal(updateProject(projects, admin, 'website-refresh', values({ department: 'it' }), NOW).ok, true)
})

// spectra-scenario: project-management / 擁有者修改專案名稱
test('修改設定會更新 updatedAt，沒有權限的人不能改', () => {
  const projects = fixture()
  const result = updateProject(projects, salesManager, 'website-refresh', values({ name: '官網改版 2.0' }), NOW)
  assert.equal(result.ok, true)
  assert.equal(result.project.name, '官網改版 2.0')
  assert.equal(result.project.updatedAt, NOW)
  assert.equal(projects[0].name, 'website-refresh', '原本的清單沒有被改動')
  assert.equal(updateProject(projects, salesEmployee, 'website-refresh', values(), NOW).ok, false)
  assert.equal(updateProject(projects, salesManager, 'old-website', values(), NOW).ok, false, '已封存的專案不能改')
})

// spectra-scenario: project-management / 擁有者依部門邀請
// spectra-scenario: project-management / 邀請管理員
test('邀請成員：略過已加入的人，管理員也可以被邀請；一個都沒有時回傳錯誤', () => {
  const projects = fixture()
  const result = addMembers(projects, salesManager, 'website-refresh', [11, 13, 9, 1], NOW)
  assert.equal(result.ok, true)
  assert.deepEqual(result.project.members.slice(4), [member(11), member(13), member(1)])
  const none = addMembers(projects, salesManager, 'website-refresh', [], NOW)
  assert.deepEqual([none.ok, none.error], [false, '請至少選擇一位成員'])
  // 另一個分頁已經邀請過同一批人：訊息要說明原因，不是「沒選人」
  assert.equal(addMembers(projects, salesManager, 'website-refresh', [9, 10], NOW).error, '所選的人都已經是專案成員')
  assert.equal(addMembers(projects, salesEmployee, 'website-refresh', [11], NOW).ok, false)
})

// spectra-scenario: project-management / 擁有者不能被移除
// spectra-scenario: project-management / 被移除的成員失去存取權
test('移除成員：擁有者不能被移除；被移除的人看不到專案', () => {
  const projects = fixture()
  assert.equal(removeMember(projects, admin, 'website-refresh', 8, NOW).ok, false)
  assert.equal(removeMember(projects, salesEmployee, 'website-refresh', 10, NOW).ok, false)
  const result = removeMember(projects, salesManager, 'website-refresh', 9, NOW)
  assert.equal(result.ok, true)
  assert.equal(canSeeProject(salesEmployee, result.project), false)
  assert.equal(projects[0].members.length, 4, '原本的清單沒有被改動')
})

// spectra-scenario: project-management / 擁有者封存專案
// spectra-scenario: project-management / 復原後專案回到工作台
// spectra-scenario: project-management / 永久刪除
test('封存、復原、永久刪除', () => {
  const projects = fixture()
  const archived = archiveProject(projects, salesManager, 'website-refresh', NOW)
  assert.equal(archived.ok, true)
  assert.deepEqual([archived.project.archivedAt, archived.project.archivedBy], [NOW, 8])
  assert.equal(canSeeProject(salesEmployee, archived.project), false)
  assert.equal(archiveProject(projects, salesEmployee, 'website-refresh', NOW).ok, false)

  assert.equal(restoreProject(projects, salesManager, 'old-website').ok, false, '只有管理員能復原')
  assert.equal(restoreProject(projects, admin, 'website-refresh').ok, false, '沒封存的不能復原')
  const restored = restoreProject(projects, admin, 'old-website')
  assert.deepEqual([restored.project.archivedAt, restored.project.archivedBy], [null, null])
  assert.equal(canSeeProject(salesEmployee, restored.project), true)

  assert.equal(deleteProject(projects, admin, 'website-refresh').ok, false, '沒封存的不能永久刪除')
  assert.equal(deleteProject(projects, salesManager, 'old-website').ok, false)
  const deleted = deleteProject(projects, admin, 'old-website')
  assert.deepEqual(
    deleted.projects.map((item) => item.id),
    ['website-refresh', 'onboarding'],
  )
  assert.equal(projects.length, 3, '原本的清單沒有被改動')
})

// spectra-scenario: project-management / 員工只看到自己參與的專案
test('工作台：員工只看到 members 裡有自己的專案', () => {
  const seed = createSeedProjects()
  const view = workspaceView(seed, salesEmployee, { filter: 'all', sort: 'updated', keyword: '' }, TODAY)
  const shown = view.groups.flatMap((item) => item.projects)
  assert.ok(shown.length > 0)
  assert.ok(shown.every((item) => item.archivedAt === null && item.members.some((entry) => entry.userId === 9)))
  const expected = seed.filter((item) => item.archivedAt === null && item.members.some((entry) => entry.userId === 9))
  assert.equal(view.visibleCount, expected.length)
  assert.equal(view.shownCount, expected.length)
})

// spectra-scenario: project-management / 搜尋縮小卡片範圍
test('工作台：搜尋只留下名稱符合的專案，分組數量跟著更新', () => {
  const seed = createSeedProjects()
  const all = workspaceView(seed, admin, { filter: 'all', sort: 'updated', keyword: '' }, TODAY)
  const view = workspaceView(seed, admin, { filter: 'all', sort: 'updated', keyword: ' 官網 ' }, TODAY)
  const shown = view.groups.flatMap((item) => item.projects)
  assert.ok(shown.length > 0 && shown.length < all.shownCount)
  assert.ok(shown.every((item) => item.name.includes('官網')))
  assert.equal(view.visibleCount, all.visibleCount, '看得到的總數不受搜尋影響')
  for (const item of view.groups) {
    const label = item.phase === 'active' ? '進行中' : '已結束'
    assert.equal(item.title, `${label}（${item.projects.length}）`)
  }
  const onlyEnded = workspaceView(seed, admin, { filter: 'ended', sort: 'name', keyword: '' }, TODAY)
  assert.deepEqual(
    onlyEnded.groups.map((item) => item.phase),
    ['ended'],
  )
})

// spectra-scenario: project-management / 非管理員不能打開歷史專案
test('歷史專案：只有管理員能進；依封存時間新到舊，日期用本地日期', () => {
  assert.equal(canSeeHistory(admin), true)
  assert.equal(canSeeHistory(salesManager), false)
  assert.equal(canSeeHistory(salesEmployee), false)
  const projects = [...fixture(), project('q3-report', 'sales', [owner(8)], { archivedAt: '2026-11-01T00:00:00.000Z', archivedBy: 8 })]
  assert.deepEqual(
    archivedProjects(projects, '').map((item) => item.id),
    ['q3-report', 'old-website'],
  )
  assert.deepEqual(
    archivedProjects(projects, 'OLD').map((item) => item.id),
    ['old-website'],
  )
  // 本地早上 7 點封存：在台灣存成前一天的 UTC 時間，畫面仍要顯示本地那一天
  assert.equal(formatLocalDate(new Date(2026, 11, 10, 7, 0).toISOString()), '2026/12/10')
  assert.equal(formatLocalDate(new Date(2026, 11, 10, 23, 30).toISOString()), '2026/12/10')
  assert.equal(formatLocalDate(''), '')
})

// spectra-scenario: project-management / 日期超出合理範圍
test('日期必須在 2000 到 2100 年之間', () => {
  const message = '日期必須在 2000 到 2100 年之間'
  assert.deepEqual(validateProjectForm(values({ startDate: '0007-02-02', endDate: '9999-12-31' })), {
    startDate: message,
    endDate: message,
  })
  assert.deepEqual(validateProjectForm(values({ startDate: '1999-12-31' })), { startDate: message })
  assert.deepEqual(validateProjectForm(values({ startDate: '2000-01-01', endDate: '2100-12-31' })), {})
  assert.deepEqual(validateProjectForm(values({ endDate: '2101-01-01' })), { endDate: message })
  assert.equal(updateProject(fixture(), salesManager, 'website-refresh', values({ endDate: '9999-12-31' }), NOW).ok, false)
})
