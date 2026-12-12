import assert from 'node:assert/strict'
import test from 'node:test'
import { mockUsers } from '../../mocks/users.ts'
import { demoTaskSnapshot } from '../task-dispatch/demo.ts'
import { taskWorkspace } from '../task-dispatch/access.ts'
import { projectWorkspace, taskDraftFor } from '../task-dispatch/projectScope.ts'
import { canSeeProjectTasks } from './access.ts'
import { createSeedProjects } from './seed.ts'
import { projectTaskStats, readableTasks } from './taskStats.ts'

const user = (id) => mockUsers.find((candidate) => candidate.id === id)
const project = (id) => createSeedProjects().find((candidate) => candidate.id === id)
const STATUSES = ['todo', 'inProgress', 'pendingReview', 'returned', 'paused', 'completed', 'cancelled']

/** 依各狀態的數量產生某個專案的任務 */
function tasksOf(projectId, counts) {
  return STATUSES.flatMap((status, index) => Array.from({ length: counts[index] }, () => ({ projectId, status })))
}

// spectra-scenario: project-tasks / 專案卡顯示任務統計和進度條 / 各狀態怎麼計算
test('各狀態怎麼計算：進行中、已完成和進度條', () => {
  // 待執行、進行中、待審核、退回修改、暫停、已完成、已取消 → 進行中、已完成、進度條
  const rows = [
    [[2, 2, 1, 1, 1, 1, 1], 7, 1, 13],
    [[0, 0, 0, 0, 0, 0, 0], 0, 0, 0],
    [[0, 0, 0, 0, 0, 0, 3], 0, 0, 0],
    [[1, 0, 0, 0, 0, 2, 0], 1, 2, 67],
    [[0, 0, 0, 0, 0, 4, 1], 0, 4, 100],
  ]
  for (const [counts, active, completed, progress] of rows) {
    assert.deepEqual(projectTaskStats(tasksOf('p1', counts), 'p1'), { active, completed, progress }, counts.join(','))
  }
})

test('其他專案的任務和一般任務不計入', () => {
  const tasks = [...tasksOf('p1', [1, 0, 0, 0, 0, 1, 0]), ...tasksOf('p2', [5, 0, 0, 0, 0, 5, 0]), ...tasksOf(null, [3, 0, 0, 0, 0, 3, 0])]
  assert.deepEqual(projectTaskStats(tasks, 'p1'), { active: 1, completed: 1, progress: 50 })
  assert.deepEqual(projectTaskStats(tasks, 'p3'), { active: 0, completed: 0, progress: 0 })
})

// spectra-scenario: project-tasks / 示範資料的統計
// spectra-scenario: project-management / 卡片顯示任務統計
test('示範資料：官網改版是進行中 7、已完成 1、進度 13%', () => {
  const { tasks } = demoTaskSnapshot()
  assert.deepEqual(projectTaskStats(tasks, 'website-refresh'), { active: 7, completed: 1, progress: 13 })
  assert.deepEqual(projectTaskStats(tasks, 'sales-materials'), { active: 0, completed: 0, progress: 0 })
})

// spectra-scenario: project-tasks / 任務資料讀不到
test('任務資料還在讀取或讀不到時不拿來統計', () => {
  const snapshot = demoTaskSnapshot()
  assert.deepEqual(readableTasks({ readOnly: true, error: '無法讀取本機任務資料，目前顯示唯讀的示範任務。', snapshot }), [])
  assert.deepEqual(readableTasks({ readOnly: true, error: '', snapshot }), [])
  assert.equal(readableTasks({ readOnly: false, error: '', snapshot }), snapshot.tasks)
  assert.deepEqual(projectTaskStats(readableTasks({ readOnly: true, error: '', snapshot }), 'website-refresh'), {
    active: 0,
    completed: 0,
    progress: 0,
  })
})

// spectra-scenario: project-tasks / 主管看到這個專案的全部任務
// spectra-scenario: project-tasks / 員工看到全部任務，別人的只能檢視
// spectra-scenario: project-tasks / 員工的我的任務不變
// spectra-scenario: project-tasks / 沒有任務的專案
// spectra-scenario: project-management / 任務頁籤不再是提示
test('任務分頁只留下這個專案的任務', () => {
  const snapshot = demoTaskSnapshot()
  const manager = projectWorkspace(snapshot, 8, 'website-refresh')
  assert.equal(manager.tasks.length, 9)
  assert.ok(manager.tasks.every((task) => task.kind === 'project' && task.projectId === 'website-refresh'))
  assert.equal(manager.role, 'manager')

  // 員工：任務分頁看得到這個專案的全部任務，其中指派給自己的在 mine；/tasks 的我的任務仍只有自己的
  const employee = projectWorkspace(snapshot, 9, 'website-refresh')
  assert.equal(employee.tasks.length, 9)
  assert.ok(employee.role === 'employee' && employee.mine.length === 3)
  assert.ok(employee.mine.every((task) => task.assigneeId === 9))
  // 別人的任務看不到成果和退回原因；部門主管和管理員看得到完整內容
  const others = employee.tasks.filter((task) => task.assigneeId !== 9)
  assert.ok(others.every((task) => task.submissions.length === 0 && task.returnReason === null))
  assert.ok(manager.tasks.some((task) => task.submissions.length > 0))
  assert.ok(projectWorkspace(snapshot, 1, 'website-refresh').tasks.some((task) => task.submissions.length > 0))
  assert.equal(taskWorkspace(snapshot, 9).tasks.length, 5)
  assert.ok(taskWorkspace(snapshot, 9).tasks.every((task) => task.assigneeId === 9))

  assert.equal(projectWorkspace(snapshot, 8, 'sales-materials').tasks.length, 0)
  // 不帶 projectId 時原樣回傳（/tasks 不受影響）
  assert.deepEqual(projectWorkspace(snapshot, 8), taskWorkspace(snapshot, 8))
  assert.equal(projectWorkspace(snapshot, 8).tasks.length, 15)
  // 管理員在 /tasks 看得到全公司的任務（業務部 15 筆＋資訊部 1 筆）
  assert.equal(projectWorkspace(snapshot, 1).tasks.length, 16)
})

// spectra-scenario: project-tasks / 從專案頁新增任務
test('從專案頁新增任務時，草稿的類型和所屬專案已經固定', () => {
  assert.deepEqual(taskDraftFor(undefined, 'sales-materials'), {
    title: '',
    description: '',
    assigneeId: null,
    deadline: '',
    kind: 'project',
    projectId: 'sales-materials',
  })
  // /tasks 的新增表單不固定
  assert.deepEqual(taskDraftFor(), { title: '', description: '', assigneeId: null, deadline: '', kind: 'general', projectId: '' })
  // 編輯既有任務時照任務本身的值，不套用固定專案
  const general = demoTaskSnapshot().tasks.find((task) => task.kind === 'general')
  const draft = taskDraftFor(general, 'sales-materials')
  assert.equal(draft.kind, 'general')
  assert.equal(draft.projectId, '')
  assert.equal(draft.title, general.title)
})

// spectra-scenario: project-tasks / 管理員看到這個專案的全部任務
// spectra-scenario: project-tasks / 其他部門的成員看到全部任務但只能檢視
// spectra-scenario: project-tasks / 專案頁的任務分頁顯示這個專案的任務 / 示範資料下各使用者在「官網改版」任務分頁看到的內容
test('誰在任務分頁看到任務清單、誰看到說明', () => {
  const website = project('website-refresh')
  assert.equal(canSeeProjectTasks(user(8), website), true, '業務部主管')
  assert.equal(canSeeProjectTasks(user(9), website), true, '業務部員工')
  assert.equal(canSeeProjectTasks(user(1), website), true, '管理員看得到')
  assert.equal(canSeeProjectTasks(user(12), website), true, '行銷部員工成員看得到清單')
  assert.equal(canSeeProjectTasks(user(13), website), false, '不是成員的行銷部員工看到說明')
  assert.equal(canSeeProjectTasks(user(11), website), false, '不是成員的其他部門主管看到說明')
  assert.equal(
    canSeeProjectTasks(user(11), { ...website, members: [...website.members, { userId: 11, role: 'member' }] }),
    true,
    '其他部門的主管成員看得到清單',
  )
  // 能看清單的人實際拿到的任務數，和例子表格一致：成員和管理員都是這個專案的全部任務
  const snapshot = demoTaskSnapshot()
  assert.equal(projectWorkspace(snapshot, 8, 'website-refresh').tasks.length, 9)
  assert.equal(projectWorkspace(snapshot, 9, 'website-refresh').tasks.length, 9)
  // 管理員：這個專案的全部任務，角色仍是 admin（畫面上只能查看，沒有新增、編輯、刪除）
  const admin = projectWorkspace(snapshot, 1, 'website-refresh')
  assert.equal(admin.role, 'admin')
  assert.equal(admin.tasks.length, 9)
  assert.ok(admin.tasks.every((task) => task.projectId === 'website-refresh'))
  assert.equal(projectWorkspace(snapshot, 1, 'sales-materials').tasks.length, 0)
  assert.equal(taskWorkspace(snapshot, 1).tasks.length, 16, '/tasks 是全公司的任務')
  // 其他部門的員工成員：看得到全部 9 筆，沒有任何一筆是自己的；/tasks 仍是 0 筆
  const guest = projectWorkspace(snapshot, 12, 'website-refresh')
  assert.equal(guest.tasks.length, 9)
  assert.ok(guest.role === 'employee' && guest.mine.length === 0)
  assert.equal(taskWorkspace(snapshot, 12).tasks.length, 0)
})
