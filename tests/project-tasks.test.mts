import assert from 'node:assert/strict'
import test from 'node:test'
import { mockUsers } from '../src/mocks/users.ts'
import { getProjects } from '../src/features/projects/api.ts'
import { getProjectStore } from '../src/features/projects/projectStore.ts'
import {
  createTask,
  deleteTask,
  reviewTask,
  startTask,
  submitTask,
  updateTask,
  validateTaskDraft,
} from '../src/features/task-dispatch/actions.ts'
import { taskForActor, taskWorkspace } from '../src/features/task-dispatch/access.ts'
import { createsTasks, managesTask, pendingTaskReviews, projectWorkspace } from '../src/features/task-dispatch/projectScope.ts'
import {
  assignableEmployees,
  assigneeSuffix,
  canManageTask,
  departmentProjects,
  projectName,
} from '../src/features/task-dispatch/directory.ts'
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

// spectra-scenario: project-tasks / 候選包含其他部門的員工成員
// spectra-scenario: project-tasks / 候選包含主管成員
// spectra-scenario: project-tasks / 不是成員的其他部門同事不能選
// spectra-scenario: project-tasks / 一般任務只能選同部門員工
test('專案任務只列專案成員，包含跨部門員工和主管', () => {
  // 官網改版（業務部）的成員：擁有者陳志豪 8、王小明 9、林冠宇 10、許家豪 12（行銷部員工）
  assert.deepEqual(ids(assignableEmployees('sales', 'website-refresh')), [9, 10, 8, 12])
  assert.deepEqual(ids(assignableEmployees('sales', 'sales-materials')), [9, 10, 8], '不是成員的其他部門同事不能選，擁有者可以')
  assert.deepEqual(ids(assignableEmployees('sales', null)), [9, 10], '一般任務只能選部門員工')
  assert.ok(validateTaskDraft({ ...draft('website-refresh'), assigneeId: 12 }, 'sales').ok)
  const notMember = validateTaskDraft({ ...draft('sales-materials'), assigneeId: 12 }, 'sales')
  assert.ok(!notMember.ok && notMember.field === 'assigneeId')
  const general = validateTaskDraft({ ...draft(''), kind: 'general', assigneeId: 12 }, 'sales')
  assert.ok(!general.ok && general.field === 'assigneeId', '一般任務不能派給其他部門')
  const generalManager = validateTaskDraft({ ...draft(''), kind: 'general', assigneeId: 8 }, 'sales')
  assert.ok(!generalManager.ok && generalManager.message === '請選擇同部門的負責人。', '一般任務不能派給主管')
  // 不是成員的主管不能選；邀請進來後可以，移出後又不行；管理員不在候選
  const outsider = validateTaskDraft({ ...draft('website-refresh'), assigneeId: 11 }, 'sales')
  assert.ok(!outsider.ok && outsider.message === '請選擇專案成員中的負責人。')
  assert.ok(projects.addMembers(salesManager, 'website-refresh', [11]).ok)
  try {
    assert.deepEqual(ids(assignableEmployees('sales', 'website-refresh')), [9, 10, 8, 11, 12])
    assert.ok(validateTaskDraft({ ...draft('website-refresh'), assigneeId: 11 }, 'sales').ok)
  } finally {
    assert.ok(projects.removeMember(salesManager, 'website-refresh', 11).ok)
  }
  assert.deepEqual(ids(assignableEmployees('sales', 'website-refresh')), [9, 10, 8, 12])
  assert.ok(!assignableEmployees('sales', 'website-refresh').some((candidate) => candidate.role === 'admin'), '管理員不是成員時不在候選裡')
})

test('同部門負責人被移出專案後，既有任務仍可只改名稱', async () => {
  const store = await loadTasks(memoryStorage())
  const original = draft('website-refresh', '成員異動前')
  assert.ok((await createTask(store, 8, original)).ok)
  const task = store.getState().snapshot.tasks.find((item) => item.title === original.title)!
  assert.ok(projects.removeMember(salesManager, original.projectId, original.assigneeId).ok)
  try {
    assert.ok(!ids(assignableEmployees('sales', original.projectId)).includes(original.assigneeId))
    const renamed = { ...original, title: '成員異動後' }
    assert.ok((await updateTask(store, 8, task, renamed)).ok)
    const saved = store.getState().snapshot.tasks.find((item) => item.id === task.id)!
    assert.equal(saved.title, renamed.title)
    assert.equal(saved.assigneeId, original.assigneeId)
  } finally {
    assert.ok(projects.addMembers(salesManager, original.projectId, [original.assigneeId]).ok)
  }
})

/** 邀請楊淑芬（11，行銷部主管）進官網改版，跑完後移出 */
async function withMarketingManager(run: () => Promise<void>) {
  assert.ok(projects.addMembers(salesManager, 'website-refresh', [11]).ok)
  try {
    await run()
  } finally {
    assert.ok(projects.removeMember(salesManager, 'website-refresh', 11).ok)
  }
}

// spectra-scenario: project-tasks / 候選包含主管成員
// spectra-scenario: project-tasks / 主管成員開始並提交被指派的任務
// spectra-scenario: project-tasks / 被指派的主管不能管理這筆任務
// spectra-scenario: project-tasks / 其他部門的主管成員看到全部任務
// spectra-scenario: project-tasks / 擁有者審核通過主管成員的成果
// spectra-scenario: project-tasks / 擁有者退回主管成員的成果
test('指派給主管成員的任務：他在我的任務執行，擁有者審核，存檔可以重新載入', async () => {
  await withMarketingManager(async () => {
    const storage = memoryStorage()
    const store = await loadTasks(storage)
    const created = await createTask(store, 8, { ...draft('website-refresh', '行銷素材確認'), assigneeId: 11 })
    assert.ok(created.ok)
    const task = () => store.getState().snapshot.tasks.find((candidate) => candidate.title === '行銷素材確認')!
    assert.ok(isStoredTasks(storage.getSaved()), '負責人是主管的任務通過載入檢查')

    // 楊淑芬：任務管理（行銷部）沒有這筆，我的任務有；專案頁任務分頁看得到全部，其中自己的只有這一筆
    const hers = taskWorkspace(store.getState().snapshot, 11)
    assert.ok(hers.role === 'manager')
    assert.ok(!hers.tasks.some((candidate) => candidate.id === task().id), '不在她部門的任務管理')
    assert.deepEqual(
      hers.mine.map((candidate) => candidate.title),
      ['行銷素材確認'],
    )
    const herTab = projectWorkspace(store.getState().snapshot, 11, 'website-refresh')
    assert.equal(herTab.tasks.length, 10, '示範的 9 筆加上這一筆')
    assert.ok(herTab.role === 'manager')
    assert.deepEqual(
      herTab.mine.map((candidate) => candidate.title),
      ['行銷素材確認'],
    )
    // 別人的任務只能看：開始、編輯、刪除都被拒絕
    const others = herTab.tasks.find((candidate) => candidate.assigneeId === 9)!
    assert.ok(!(await startTask(store, 11, others)).ok)
    assert.ok(!(await updateTask(store, 11, others, { ...draft('website-refresh', '改名'), assigneeId: 9 })).ok)
    assert.ok(!(await deleteTask(store, 11, others)).ok)
    // 陳志豪沒有被指派任務：我的任務是空的，任務管理有這筆
    const his = taskWorkspace(store.getState().snapshot, 8)
    assert.ok(his.role === 'manager' && his.mine.length === 0)
    assert.ok(his.tasks.some((candidate) => candidate.id === task().id))
    // 員工看不到指派給主管的任務
    assert.ok(!taskWorkspace(store.getState().snapshot, 9).tasks.some((candidate) => candidate.id === task().id))

    // 她不能管理：編輯、刪除、審核都被拒絕
    assert.equal(canManageTask(11, task()), false)
    const edit = await updateTask(store, 11, task(), { ...draft('website-refresh', '改名'), assigneeId: 11 })
    assert.ok(!edit.ok && edit.code === 'permission')
    const removed = await deleteTask(store, 11, task())
    assert.ok(!removed.ok && removed.code === 'permission')

    // 她可以開始、提交；別人不能替她開始
    assert.ok(!(await startTask(store, 9, task())).ok)
    assert.ok((await startTask(store, 11, task())).ok)
    assert.ok((await submitTask(store, 11, task(), '素材已確認', null)).ok)
    assert.equal(task().status, 'pendingReview')
    const selfReview = await reviewTask(store, 11, { ...task(), submissionId: task().pendingSubmissionId! }, 'approved', '')
    assert.ok(!selfReview.ok && selfReview.code === 'permission', '負責人不能審自己')

    // 擁有者（陳志豪）退回，她重新提交，擁有者通過
    assert.ok((await reviewTask(store, 8, { ...task(), submissionId: task().pendingSubmissionId! }, 'returned', '請補上尺寸')).ok)
    assert.equal(task().status, 'returned')
    assert.equal(task().returnReason, '請補上尺寸')
    assert.ok((await submitTask(store, 11, task(), '已補上尺寸', null)).ok)
    assert.ok((await reviewTask(store, 8, { ...task(), submissionId: task().pendingSubmissionId! }, 'approved', '')).ok)
    assert.equal(task().status, 'completed')

    // 重新載入：不變成唯讀，任務還在
    const reloaded = await loadTasks(memoryStorage(storage.getSaved()))
    assert.equal(reloaded.getState().readOnly, false)
    assert.equal(reloaded.getState().snapshot.tasks.find((candidate) => candidate.title === '行銷素材確認')?.status, 'completed')
  })
})

// spectra-scenario: project-tasks / 擁有者指派任務給自己
// spectra-scenario: project-tasks / 擁有者把自己的任務改成已完成
test('擁有者指派任務給自己：出現在任務管理和我的任務，可以直接改成已完成', async () => {
  const storage = memoryStorage()
  const store = await loadTasks(storage)
  assert.ok((await createTask(store, 8, { ...draft('website-refresh', '確認上線時程'), assigneeId: 8 })).ok)
  const task = () => store.getState().snapshot.tasks.find((candidate) => candidate.title === '確認上線時程')!
  const workspace = taskWorkspace(store.getState().snapshot, 8)
  assert.ok(workspace.role === 'manager')
  assert.ok(
    workspace.tasks.some((candidate) => candidate.id === task().id),
    '任務管理',
  )
  assert.deepEqual(
    workspace.mine.map((candidate) => candidate.title),
    ['確認上線時程'],
    '我的任務',
  )
  assert.equal(canManageTask(8, task()), true)
  const done = await updateTask(
    store,
    8,
    task(),
    { ...draft('website-refresh', '確認上線時程'), assigneeId: 8 },
    { status: 'completed', reason: '' },
  )
  assert.ok(done.ok)
  assert.equal(task().status, 'completed')
  const reloaded = await loadTasks(memoryStorage(storage.getSaved()))
  assert.equal(reloaded.getState().readOnly, false)
})

// spectra-scenario: project-tasks / 不是擁有者的部門主管只能檢視
test('誰能管理任務：負責人是員工由部門主管，負責人是主管由專案擁有者', async () => {
  // 管理員建立業務部的專案（擁有者是管理員），成員有陳志豪 8、楊淑芬 11、王小明 9
  const made = projects.create(admin, values('管理員的業務專案'), [8, 9, 11])
  assert.ok(made.ok)
  const projectId = made.project.id
  try {
    const storage = memoryStorage()
    const store = await loadTasks(storage)
    assert.ok((await createTask(store, 8, { ...draft(projectId, '給員工'), assigneeId: 9 })).ok)
    assert.ok((await createTask(store, 8, { ...draft(projectId, '給主管成員'), assigneeId: 11 })).ok, '部門主管可以建立並指派給主管成員')
    const find = (title: string) => store.getState().snapshot.tasks.find((candidate) => candidate.title === title)!
    // 負責人是員工：部門主管管理，擁有者（管理員）不管
    assert.equal(canManageTask(8, find('給員工')), true)
    assert.equal(canManageTask(1, find('給員工')), false)
    // 負責人是主管：只有擁有者（管理員）能管理，部門主管只能檢視
    assert.equal(canManageTask(8, find('給主管成員')), false)
    assert.equal(canManageTask(1, find('給主管成員')), true)
    assert.equal(canManageTask(11, find('給主管成員')), false)
    const edit = await updateTask(store, 8, find('給主管成員'), { ...draft(projectId, '改名'), assigneeId: 11 })
    assert.ok(!edit.ok && edit.code === 'permission')
    const removed = await deleteTask(store, 8, find('給主管成員'))
    assert.ok(!removed.ok && removed.code === 'permission')
    assert.ok(
      taskWorkspace(store.getState().snapshot, 8).tasks.some((candidate) => candidate.title === '給主管成員'),
      '部門主管仍看得到',
    )
    // 擁有者是管理員時由他審核；審核紀錄通過載入檢查
    assert.ok((await startTask(store, 11, find('給主管成員'))).ok)
    assert.ok((await submitTask(store, 11, find('給主管成員'), '完成', null)).ok)
    const review = { ...find('給主管成員'), submissionId: find('給主管成員').pendingSubmissionId! }
    assert.ok(!(await reviewTask(store, 8, review, 'approved', '')).ok, '不是擁有者的部門主管不能審核')
    assert.ok((await reviewTask(store, 1, review, 'approved', '')).ok)
    assert.ok(isStoredTasks(storage.getSaved()))
    // 示範專案：擁有者就是部門主管，兩條規則是同一個人
    assert.ok(projects.addMembers(salesManager, 'website-refresh', [11]).ok)
    try {
      assert.ok((await createTask(store, 8, { ...draft('website-refresh', '擁有者是部門主管'), assigneeId: 11 })).ok)
      assert.equal(canManageTask(8, find('擁有者是部門主管')), true)
    } finally {
      assert.ok(projects.removeMember(salesManager, 'website-refresh', 11).ok)
    }
    // 專案永久刪除後查不到擁有者：回到部門主管管理
    assert.ok(projects.archive(admin, projectId).ok)
    assert.ok(projects.remove(admin, projectId).ok)
    assert.equal(canManageTask(8, find('給主管成員')), true)
  } finally {
    if (
      getProjectStore()
        .getAll()
        .some((project) => project.id === projectId)
    ) {
      projects.archive(admin, projectId)
      projects.remove(admin, projectId)
    }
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
  assert.deepEqual(
    mine.tasks.map((task) => task.title),
    ['跨部門任務'],
  )
  assert.ok(
    taskWorkspace(store.getState().snapshot, 8).tasks.some((task) => task.title === '跨部門任務'),
    '業務部主管也看得到',
  )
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

// 回歸測試（PR #33 審查意見）：專案換部門後，既有任務保留原專案和負責人時仍可更新其他欄位
test('專案換部門後，既有任務只改標題可以儲存，原部門、專案、負責人和審核權限都保留；換專案、改派、新增仍檢查資格', async () => {
  const store = await loadTasks(memoryStorage())
  assert.ok((await createTask(store, 8, draft('website-refresh', '換部門前的任務'))).ok)
  const current = () => store.getState().snapshot.tasks.find((task) => task.title.startsWith('換部門前的任務'))!
  const original = getProjects().find((project) => project.id === 'website-refresh')!
  const form = {
    name: original.name,
    description: original.description,
    department: original.department,
    startDate: original.startDate,
    endDate: original.endDate,
  }
  // 管理員把專案從業務部移到人資部
  assert.ok(projects.update(admin, 'website-refresh', { ...form, department: 'hr' }).ok)
  try {
    assert.ok(!ids(departmentProjects('sales')).includes('website-refresh'))
    const kept = { ...draft('website-refresh', '換部門前的任務'), description: '補上說明' }

    // 只改標題和說明：原業務主管可以儲存
    const saved = await updateTask(store, 8, current(), { ...kept, title: '換部門前的任務（改標題）' })
    assert.deepEqual(saved.ok ? null : [saved.field, saved.message], null)
    const after = current()
    assert.deepEqual(
      [after.title, after.description, after.department, after.kind, after.projectId, after.assigneeId, after.status],
      ['換部門前的任務（改標題）', '補上說明', 'sales', 'project', 'website-refresh', 9, 'todo'],
    )
    // 審核權限不變：原部門（業務）主管管理，人資主管不能
    assert.equal(canManageTask(8, after), true)
    assert.equal(canManageTask(2, after), false)

    // 換專案：仍檢查，其他部門的專案被拒絕
    const otherProject = await updateTask(store, 8, current(), { ...kept, projectId: 'onboarding' })
    assert.deepEqual(otherProject.ok ? null : otherProject.field, 'projectId')
    // 改派時仍檢查專案成員資格
    const outsider = await updateTask(store, 8, current(), { ...kept, assigneeId: 3 })
    assert.deepEqual(outsider.ok ? null : outsider.field, 'assigneeId')
    assert.ok((await updateTask(store, 8, current(), { ...kept, assigneeId: 10 })).ok)
    assert.equal(current().assigneeId, 10)
    // 新增：專案已不屬於業務部，不能再替它建立任務
    const created = await createTask(store, 8, draft('website-refresh', '換部門後新增'))
    assert.deepEqual(created.ok ? null : created.field, 'projectId')
    assert.equal(validateTaskDraft(draft('website-refresh'), 'sales').ok, false)
  } finally {
    assert.ok(projects.update(admin, 'website-refresh', form).ok)
  }
})

// 回歸測試（PR #33 審查意見）：專案換部門後，擁有者在專案頁仍能管理既有任務
test('專案換部門後，擁有者在專案頁仍可編輯、審核既有任務，看得到成果；不能新增；/tasks 不變', async () => {
  const store = await loadTasks(memoryStorage())
  assert.ok(projects.addMembers(salesManager, 'website-refresh', [11]).ok)
  assert.ok((await createTask(store, 8, draft('website-refresh', '換部門前給員工'))).ok)
  assert.ok((await createTask(store, 8, { ...draft('website-refresh', '換部門前給主管成員'), assigneeId: 11 })).ok)
  const find = (title: string) => store.getState().snapshot.tasks.find((task) => task.title === title)!
  // 主管成員開始並提交成果，等擁有者審核
  assert.ok((await startTask(store, 11, find('換部門前給主管成員'))).ok)
  assert.ok((await submitTask(store, 11, find('換部門前給主管成員'), '成果說明', null)).ok)
  const original = getProjects().find((project) => project.id === 'website-refresh')!
  const form = {
    name: original.name,
    description: original.description,
    department: original.department,
    startDate: original.startDate,
    endDate: original.endDate,
  }
  assert.ok(projects.update(admin, 'website-refresh', { ...form, department: 'hr' }).ok)
  try {
    const page = { projectId: 'website-refresh', myTasks: false }
    const workspace = projectWorkspace(store.getState().snapshot, 8, 'website-refresh')
    const shown = (title: string) => workspace.tasks.find((task) => task.title === title)!
    // 擁有者（業務主管）在專案頁：兩筆都能管理，待審的成果看得到
    assert.equal(managesTask(workspace, 8, shown('換部門前給員工'), page), true)
    assert.equal(managesTask(workspace, 8, shown('換部門前給主管成員'), page), true)
    assert.equal(shown('換部門前給主管成員').submissions.length, 1)
    // 專案已不屬於業務部：沒有「新增任務」
    assert.equal(createsTasks(workspace, page), false)
    // 實際審核可以完成
    const pending = shown('換部門前給主管成員')
    const reviewed = await reviewTask(store, 8, { ...pending, submissionId: pending.pendingSubmissionId! }, 'approved', '')
    assert.deepEqual(reviewed.ok ? null : reviewed.message, null)

    // 換部門後由人資主管在 /tasks 建立、指派給主管成員的任務（任務部門是人資）：擁有者能管理，也看得到成果
    assert.ok((await createTask(store, 2, { ...draft('website-refresh', '換部門後給主管成員'), assigneeId: 11 })).ok)
    assert.ok((await startTask(store, 11, find('換部門後給主管成員'))).ok)
    assert.ok((await submitTask(store, 11, find('換部門後給主管成員'), '成果說明', null)).ok)
    const later = projectWorkspace(store.getState().snapshot, 8, 'website-refresh')
    const crossDepartment = later.tasks.find((task) => task.title === '換部門後給主管成員')!
    assert.equal(managesTask(later, 8, crossDepartment, page), true)
    assert.equal(crossDepartment.submissions.length, 1)

    const crossDepartmentId = crossDepartment.id
    const hasPendingReview = (actorId: number) =>
      pendingTaskReviews(store.getState().snapshot.tasks, actorId).some((task) => task.id === crossDepartmentId)
    assert.equal(hasPendingReview(8), true)
    assert.equal(hasPendingReview(2), false)
    assert.equal(hasPendingReview(11), false)
    assert.equal(ids(projectWorkspace(store.getState().snapshot, 8).tasks).includes(crossDepartmentId), false)
    assert.ok(projects.archive(admin, 'website-refresh').ok)
    try {
      assert.equal(hasPendingReview(8), false)
    } finally {
      assert.ok(projects.restore(admin, 'website-refresh').ok)
    }
    assert.equal(hasPendingReview(8), true)

    // 人資主管（新部門、不是成員）和被指派的主管成員都不能管理
    const hr = projectWorkspace(store.getState().snapshot, 2, 'website-refresh')
    assert.ok(hr.tasks.every((task) => !managesTask(hr, 2, task, page)))
    const member = projectWorkspace(store.getState().snapshot, 11, 'website-refresh')
    assert.ok(member.tasks.every((task) => !managesTask(member, 11, task, page)))

    // /tasks：「任務管理」可以管理，「我的任務」只能做負責人的操作
    const tasksPage = projectWorkspace(store.getState().snapshot, 8)
    const listed = tasksPage.tasks.find((task) => task.title === '換部門前給員工')!
    assert.equal(managesTask(tasksPage, 8, listed, { myTasks: false }), true)
    assert.equal(managesTask(tasksPage, 8, listed, { myTasks: true }), false)
  } finally {
    assert.ok(projects.update(admin, 'website-refresh', form).ok)
    assert.ok(projects.removeMember(salesManager, 'website-refresh', 11).ok)
  }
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

// spectra-scenario: project-management / 邀請管理員
// spectra-scenario: project-tasks / 管理員看到全部任務
// spectra-scenario: project-tasks / 管理員點開任務只能檢視
test('管理員：可以當專案任務的負責人，/tasks 看得到全公司的任務但只能檢視，被指派的任務可以開始和提交', async () => {
  const storage = memoryStorage()
  const store = await loadTasks(storage)
  const demo = store.getState().snapshot
  // 所有任務：示範資料全部 16 筆（業務部 15 筆＋資訊部 1 筆），沒有指派給管理員的
  const before = taskWorkspace(demo, 1)
  assert.equal(before.role, 'admin')
  assert.equal(before.tasks.length, 16)
  assert.deepEqual([...new Set(before.tasks.map((candidate) => candidate.department))], ['sales', 'it'])
  assert.equal(before.mine.length, 0)
  // 只能檢視：別人的任務不能開始、編輯、刪除，也不能新增
  const other = demo.tasks.find((candidate) => candidate.title === '響應式切版')!
  assert.equal(taskForActor(demo, 1, other.id)?.title, '響應式切版')
  for (const result of [
    await startTask(store, 1, other),
    await updateTask(store, 1, other, { ...draft('website-refresh', '改名'), assigneeId: 9 }),
    await deleteTask(store, 1, other),
    await createTask(store, 1, draft('website-refresh')),
  ]) {
    assert.ok(!result.ok && result.code === 'permission')
  }
  assert.equal(store.getState().snapshot, demo)

  // 邀請管理員進官網改版後才出現在候選裡，排最後、標示「（管理員）」；一般任務不能選
  assert.ok(projects.addMembers(salesManager, 'website-refresh', [1]).ok)
  try {
    const candidates = assignableEmployees('sales', 'website-refresh')
    assert.deepEqual(ids(candidates), [9, 10, 8, 12, 1])
    assert.deepEqual(
      candidates.map((candidate) => assigneeSuffix(candidate, 'sales')),
      ['', '', '', '（行銷部）', '（管理員）'],
    )
    assert.ok(!assignableEmployees('sales', null).some((candidate) => candidate.id === 1))
    const general = validateTaskDraft({ ...draft(''), kind: 'general', assigneeId: 1 }, 'sales')
    assert.ok(!general.ok && general.message === '請選擇同部門的負責人。')

    const made = await createTask(store, 8, { ...draft('website-refresh', '給管理員'), assigneeId: 1 })
    assert.ok(made.ok)
    const task = () => store.getState().snapshot.tasks.find((candidate) => candidate.title === '給管理員')!
    // 存檔重新載入不會變唯讀
    assert.equal((await loadTasks(memoryStorage(storage.getSaved()))).getState().readOnly, false)
    // 出現在管理員的「我的任務」和專案頁；由擁有者（陳志豪）管理，管理員自己不能編輯
    const workspace = taskWorkspace(store.getState().snapshot, 1)
    assert.equal(workspace.tasks.length, 17)
    assert.deepEqual(
      workspace.mine.map((mine) => mine.title),
      ['給管理員'],
    )
    const inProject = projectWorkspace(store.getState().snapshot, 1, 'website-refresh')
    assert.equal(inProject.tasks.length, 10)
    assert.equal(inProject.mine.length, 1)
    assert.equal(canManageTask(8, task()), true)
    assert.equal(canManageTask(1, task()), false)
    const edit = await updateTask(store, 1, task(), { ...draft('website-refresh', '改名'), assigneeId: 1 })
    assert.ok(!edit.ok && edit.code === 'permission')
    // 負責人的操作：開始、提交；擁有者審核
    assert.ok((await startTask(store, 1, task())).ok)
    assert.ok((await submitTask(store, 1, task(), '完成', null)).ok)
    assert.equal(task().status, 'pendingReview')
    assert.ok((await reviewTask(store, 8, { ...task(), submissionId: task().pendingSubmissionId! }, 'approved', '')).ok)
    assert.equal(task().status, 'completed')
    assert.ok(isStoredTasks(storage.getSaved()))
  } finally {
    assert.ok(projects.removeMember(salesManager, 'website-refresh', 1).ok)
  }
})

// spectra-scenario: project-tasks / 不是擁有者的部門主管只能檢視
test('擁有者是管理員：他管理指派給主管或管理員的任務，也可以直接把自己的任務改成已完成', async () => {
  const made = projects.create(admin, values('管理員擁有的業務專案'), [8, 11])
  assert.ok(made.ok)
  const projectId = made.project.id
  try {
    const store = await loadTasks(memoryStorage())
    // 同部門的員工未加入專案，只有主管成員和擁有者可選
    assert.deepEqual(ids(assignableEmployees('sales', projectId)), [8, 11, 1])
    const rejected = validateTaskDraft(draft(projectId), 'sales')
    assert.ok(!rejected.ok && rejected.field === 'assigneeId' && rejected.message === '請選擇專案成員中的負責人。')
    assert.ok((await createTask(store, 8, { ...draft(projectId, '給擁有者'), assigneeId: 1 })).ok)
    const task = () => store.getState().snapshot.tasks.find((candidate) => candidate.title === '給擁有者')!
    assert.equal(canManageTask(1, task()), true)
    assert.equal(canManageTask(8, task()), false)
    // 部門主管建立後只能檢視；擁有者改派給主管成員、再改回自己並直接完成
    const blocked = await updateTask(store, 8, task(), { ...draft(projectId, '給擁有者'), assigneeId: 11 })
    assert.ok(!blocked.ok && blocked.code === 'permission')
    assert.ok((await updateTask(store, 1, task(), { ...draft(projectId, '給擁有者'), assigneeId: 11 })).ok)
    assert.equal(task().assigneeId, 11)
    assert.ok((await updateTask(store, 1, task(), { ...draft(projectId, '給擁有者'), assigneeId: 1 })).ok)
    const done = await updateTask(store, 1, task(), { ...draft(projectId, '給擁有者'), assigneeId: 1 }, { status: 'completed', reason: '' })
    assert.ok(done.ok)
    assert.equal(task().status, 'completed')
    assert.ok((await deleteTask(store, 1, task())).ok)
  } finally {
    projects.archive(admin, projectId)
    projects.remove(admin, projectId)
  }
})
