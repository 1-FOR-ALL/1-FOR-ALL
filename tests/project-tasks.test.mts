import assert from 'node:assert/strict'
import test from 'node:test'
import { mockUsers } from '../src/mocks/users.ts'
import { getProjects } from '../src/features/projects/api.ts'
import { getProjectStore } from '../src/features/projects/projectStore.ts'
import { createTask, deleteTask, reviewTask, startTask, submitTask, updateTask, validateTaskDraft } from '../src/features/task-dispatch/actions.ts'
import { taskWorkspace } from '../src/features/task-dispatch/access.ts'
import { assignableEmployees, departmentProjects, projectName } from '../src/features/task-dispatch/directory.ts'
import { createTaskStore, isStoredTasks, type StoredTasks, type TaskPersistence } from '../src/features/task-dispatch/storage.ts'

// 專案管理 ↔ 任務派發的串接測試。Node 沒有 localStorage，專案 store 用記憶體裡的種子資料；
// 每個測試改動專案後都還原，避免互相影響。

const user = (id: number) => mockUsers.find((candidate) => candidate.id === id)!
const admin = user(1)
const salesManager = user(8)
const projects = getProjectStore()
const ids = (list: readonly { id: string }[]) => list.map((item) => item.id)

function memoryStorage(initial: unknown = null) {
  let saved = initial
  return {
    async read() {
      return saved
    },
    async write(expected: string | null, entry: StoredTasks) {
      if (saved === null ? expected !== null : !isStoredTasks(saved) || saved.revision !== expected) return false
      saved = entry
      return true
    },
    getSaved: () => saved,
  } satisfies TaskPersistence & { getSaved: () => unknown }
}

async function loadTasks(storage: TaskPersistence) {
  const store = createTaskStore(storage)
  await store.reload()
  return store
}

const draft = (projectId: string, title = '串接測試任務') => ({
  title,
  description: '',
  assigneeId: 9,
  deadline: '2027-01-31',
  kind: 'project' as const,
  projectId,
})

const values = (name: string) => ({
  name,
  description: '',
  department: 'sales' as const,
  startDate: '2026-12-01',
  endDate: '2027-06-30',
})

// spectra-scenario: project-tasks / 下拉只列出本部門未封存的專案
test('部門專案清單是專案管理裡該部門未封存的專案', () => {
  const sales = getProjects().filter((project) => project.department === 'sales')
  assert.deepEqual(ids(departmentProjects('sales')), ids(sales))
  assert.ok(ids(departmentProjects('sales')).includes('website-refresh'))
  assert.ok(ids(departmentProjects('sales')).includes('sales-materials'))
  assert.ok(!ids(departmentProjects('sales')).includes('old-website'), '已封存的不列出')
  assert.ok(!ids(departmentProjects('sales')).includes('onboarding'), '其他部門的不列出')
  const workspace = taskWorkspace({ version: 1, tasks: [] }, 8)
  assert.deepEqual(ids(workspace.role === 'manager' ? workspace.projects : []), ids(sales))
})

// spectra-scenario: project-tasks / 新增的專案可以選
test('在專案管理新增的專案可以選，建立的任務可以儲存', async () => {
  const created = projects.create(salesManager, values('春季展會'), [9])
  assert.ok(created.ok)
  const project = getProjects().find((candidate) => candidate.name === '春季展會')!
  try {
    assert.ok(ids(departmentProjects('sales')).includes(project.id))
    const storage = memoryStorage()
    const store = await loadTasks(storage)
    const result = await createTask(store, 8, draft(project.id))
    assert.ok(result.ok)
    assert.equal(store.getState().snapshot.tasks.find((task) => task.title === '串接測試任務')?.projectId, project.id)
  } finally {
    assert.ok(projects.archive(salesManager, project.id).ok)
    assert.ok(projects.remove(admin, project.id).ok)
  }
})

// spectra-scenario: project-tasks / 改名後顯示新名稱
test('專案改名後 projectName 回傳新名稱', () => {
  const original = getProjects().find((project) => project.id === 'website-refresh')!
  const form = {
    name: original.name,
    description: original.description,
    department: original.department,
    startDate: original.startDate,
    endDate: original.endDate,
  }
  assert.ok(projects.update(salesManager, 'website-refresh', { ...form, name: '官網改版 2.0' }).ok)
  try {
    assert.equal(projectName('website-refresh'), '官網改版 2.0')
    assert.equal(departmentProjects('sales').find((project) => project.id === 'website-refresh')?.name, '官網改版 2.0')
  } finally {
    assert.ok(projects.update(salesManager, 'website-refresh', form).ok)
  }
  assert.equal(projectName('website-refresh'), '官網改版')
})

// spectra-scenario: project-tasks / 不能替已封存的專案建立任務
test('已封存、其他部門、不存在的專案都被拒絕', () => {
  for (const projectId of ['old-website', 'onboarding', 'no-such-project', '']) {
    const result = validateTaskDraft(draft(projectId), 'sales')
    assert.equal(result.ok, false, projectId)
    assert.deepEqual(result.ok ? null : [result.field, result.message], ['projectId', '請選擇所屬專案。'], projectId)
  }
  assert.equal(validateTaskDraft(draft('website-refresh'), 'sales').ok, true)
})

/** 任務派發已經存過資料（一筆引用 projectId 的專案任務），之後重新載入 */
async function storedWithTask(projectId: string) {
  const storage = memoryStorage()
  const store = await loadTasks(storage)
  assert.ok((await createTask(store, 8, draft(projectId, '封存前建立的任務'))).ok)
  return storage
}

// spectra-scenario: project-tasks / 封存有任務的專案
// spectra-scenario: project-tasks / 復原後恢復名稱
// spectra-scenario: project-tasks / 專案狀態和任務派發的反應
test('封存專案後任務資料仍可讀寫，任務保留；復原後名稱回來', async () => {
  const storage = await storedWithTask('sales-materials')
  assert.ok(projects.archive(salesManager, 'sales-materials').ok)
  try {
    const store = await loadTasks(storage)
    const state = store.getState()
    assert.equal(state.readOnly, false, '不變成唯讀')
    assert.equal(state.error, '')
    const kept = state.snapshot.tasks.find((task) => task.title === '封存前建立的任務')
    assert.equal(kept?.projectId, 'sales-materials', '任務保留')
    assert.equal(projectName('sales-materials'), undefined, '清單顯示「—」')
    // 其他任務照常可以新增
    assert.ok((await createTask(store, 8, draft('website-refresh', '封存後新增的任務'))).ok)
    // 不能再替已封存的專案新增任務
    const rejected = await createTask(store, 8, draft('sales-materials', '不該建立'))
    assert.equal(rejected.ok, false)
    assert.equal(rejected.ok ? '' : rejected.message, '請選擇所屬專案。')
  } finally {
    assert.ok(projects.restore(admin, 'sales-materials').ok)
  }
  assert.equal(projectName('sales-materials'), '銷售資料整理')
  const restored = await loadTasks(storage)
  assert.equal(restored.getState().readOnly, false)
  assert.ok((await createTask(restored, 8, draft('sales-materials', '復原後新增的任務'))).ok)
})

// spectra-scenario: project-tasks / 永久刪除有任務的專案
// spectra-scenario: project-tasks / 專案狀態和任務派發的反應
test('永久刪除專案後任務資料仍可讀寫，任務保留', async () => {
  assert.ok(projects.create(salesManager, values('即將刪除的專案'), [9]).ok)
  const project = getProjects().find((candidate) => candidate.name === '即將刪除的專案')!
  const storage = await storedWithTask(project.id)
  assert.ok(projects.archive(salesManager, project.id).ok)
  assert.ok(projects.remove(admin, project.id).ok)
  const store = await loadTasks(storage)
  const state = store.getState()
  assert.equal(state.readOnly, false)
  assert.equal(state.error, '')
  assert.equal(state.snapshot.tasks.find((task) => task.title === '封存前建立的任務')?.projectId, project.id)
  assert.equal(projectName(project.id), undefined)
  assert.ok((await createTask(store, 8, draft('website-refresh', '刪除後新增的任務'))).ok)
  assert.equal((await createTask(store, 8, draft(project.id, '不該建立'))).ok, false)
})

test('載入檢查仍然拒絕格式不對的專案欄位', () => {
  const base = { revision: 'r1', snapshot: { version: 1, tasks: [] as unknown[] } }
  const task = {
    id: 't1',
    revision: 0,
    department: 'sales',
    title: '測試',
    description: '',
    assigneeId: 9,
    deadline: null,
    kind: 'project',
    projectId: 'gone-project',
    status: 'todo',
    pendingSubmissionId: null,
    returnReason: null,
    submissions: [],
  }
  const stored = (patch: object) => ({ ...base, snapshot: { version: 1, tasks: [{ ...task, ...patch }] } })
  assert.equal(isStoredTasks(stored({})), true, '專案不存在的專案任務可以載入')
  assert.equal(isStoredTasks(stored({ projectId: '' })), false, '專案任務的 projectId 不能是空字串')
  assert.equal(isStoredTasks(stored({ projectId: null })), false, '專案任務的 projectId 不能是 null')
  assert.equal(isStoredTasks(stored({ kind: 'general' })), false, '一般任務的 projectId 必須是 null')
  assert.equal(isStoredTasks(stored({ kind: 'general', projectId: null })), true)
  assert.equal(isStoredTasks(stored({ kind: 'other' })), false)
})

// spectra-scenario: project-tasks / 負責人可以選專案裡其他部門的員工成員
test('專案任務的負責人候選是部門員工加上專案裡其他部門的員工成員', () => {
  // 官網改版（業務部）的成員：王小明 9、林冠宇 10、許家豪 12（行銷部員工）
  assert.deepEqual(ids(assignableEmployees('sales', 'website-refresh')), [9, 10, 12])
  assert.deepEqual(ids(assignableEmployees('sales', 'sales-materials')), [9, 10], '不是成員的其他部門員工不能選')
  assert.deepEqual(ids(assignableEmployees('sales', null)), [9, 10], '一般任務只能選部門員工')
  assert.ok(validateTaskDraft({ ...draft('website-refresh'), assigneeId: 12 }, 'sales').ok)
  const notMember = validateTaskDraft({ ...draft('sales-materials'), assigneeId: 12 }, 'sales')
  assert.ok(!notMember.ok && notMember.field === 'assigneeId')
  const general = validateTaskDraft({ ...draft(''), kind: 'general', assigneeId: 12 }, 'sales')
  assert.ok(!general.ok && general.field === 'assigneeId', '一般任務不能派給其他部門')
  // 主管成員不能當負責人
  assert.ok(projects.addMembers(salesManager, 'website-refresh', [11]).ok)
  try {
    assert.deepEqual(ids(assignableEmployees('sales', 'website-refresh')), [9, 10, 12])
  } finally {
    assert.ok(projects.removeMember(salesManager, 'website-refresh', 11).ok)
  }
})

// spectra-scenario: project-tasks / 其他部門的成員被指派後看得到自己的任務
test('指派給其他部門成員的任務：對方看得到、資料可重新載入，移除成員後仍可載入', async () => {
  const storage = memoryStorage()
  const store = await loadTasks(storage)
  const result = await createTask(store, 8, { ...draft('website-refresh', '跨部門任務'), assigneeId: 12 })
  assert.ok(result.ok)
  const mine = taskWorkspace(store.getState().snapshot, 12)
  assert.equal(mine.role, 'employee')
  assert.deepEqual(mine.tasks.map((task) => task.title), ['跨部門任務'])
  assert.ok(taskWorkspace(store.getState().snapshot, 8).tasks.some((task) => task.title === '跨部門任務'), '業務部主管也看得到')
  assert.ok(!taskWorkspace(store.getState().snapshot, 13).tasks.length, '行銷部其他員工看不到')
  assert.ok(isStoredTasks(storage.getSaved()), '存檔通過載入檢查')
  assert.ok(projects.removeMember(salesManager, 'website-refresh', 12).ok)
  try {
    const reloaded = await loadTasks(memoryStorage(storage.getSaved()))
    assert.equal(reloaded.getState().readOnly, false)
    assert.ok(reloaded.getState().snapshot.tasks.some((task) => task.title === '跨部門任務'))
  } finally {
    assert.ok(projects.addMembers(salesManager, 'website-refresh', [12]).ok)
  }
})

// spectra-scenario: project-tasks / 封存專案的任務主管只能檢視
// spectra-scenario: project-tasks / 封存專案的任務負責人不能開始或提交
// spectra-scenario: project-tasks / 復原後可以異動
test('專案封存後它的任務不能做任何異動，復原後可以；其他任務不受影響', async () => {
  const ARCHIVED = '專案已封存，任務只能檢視；復原專案後才能異動。'
  const store = await loadTasks(memoryStorage())
  // 官網改版的示範任務：待執行（王小明 9）、待審核（林冠宇 10）
  const find = (status: string, projectId: string | null = 'website-refresh') =>
    store.getState().snapshot.tasks.find((task) => task.projectId === projectId && task.status === status)!
  const todo = find('todo')
  const pending = find('pendingReview')
  const general = find('todo', null)
  const edit = (task: typeof todo) => ({
    title: task.title + ' 改',
    description: task.description,
    assigneeId: task.assigneeId,
    deadline: task.deadline ?? '',
    kind: task.kind,
    projectId: task.projectId ?? '',
  })
  assert.ok(projects.archive(salesManager, 'website-refresh').ok)
  try {
    const before = JSON.stringify(store.getState().snapshot)
    const results = [
      await updateTask(store, 8, todo, edit(todo)),
      await updateTask(store, 8, todo, edit(todo), { status: 'cancelled', reason: '' }),
      await updateTask(store, 8, todo, { ...edit(todo), kind: 'general', projectId: '' }),
      await deleteTask(store, 8, todo),
      await reviewTask(store, 8, { ...pending, submissionId: pending.pendingSubmissionId! }, 'approved', ''),
      await startTask(store, todo.assigneeId, todo),
      await submitTask(store, todo.assigneeId, todo, '成果', null),
    ]
    for (const [index, result] of results.entries()) {
      assert.equal(result.ok, false, `第 ${index + 1} 個動作應該被拒絕`)
      assert.equal(result.ok ? '' : result.message, ARCHIVED)
    }
    assert.equal(JSON.stringify(store.getState().snapshot), before, '資料沒變')
    // 一般任務照常
    assert.ok((await startTask(store, general.assigneeId, general)).ok)
  } finally {
    assert.ok(projects.restore(admin, 'website-refresh').ok)
  }
  assert.ok((await startTask(store, todo.assigneeId, todo)).ok, '復原後可以開始')
})

// spectra-scenario: project-tasks / 專案狀態和任務派發的反應
test('永久刪除的專案不套用封存的唯讀規則', async () => {
  assert.ok(projects.create(salesManager, values('刪除後的任務'), [9]).ok)
  const project = getProjects().find((candidate) => candidate.name === '刪除後的任務')!
  const store = await loadTasks(memoryStorage())
  assert.ok((await createTask(store, 8, draft(project.id, '孤兒任務'))).ok)
  assert.ok(projects.archive(salesManager, project.id).ok)
  assert.ok(projects.remove(admin, project.id).ok)
  const task = store.getState().snapshot.tasks.find((candidate) => candidate.title === '孤兒任務')!
  assert.ok((await startTask(store, 9, task)).ok)
})
