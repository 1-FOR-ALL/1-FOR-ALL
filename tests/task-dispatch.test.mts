import assert from 'node:assert/strict'
import test from 'node:test'
import { createTask, deleteTask, reviewTask, startTask, submitTask, updateTask } from '../src/features/task-dispatch/actions.ts'
import { readProof } from '../src/features/task-dispatch/proof.ts'
import { taskForActor, taskWorkspace } from '../src/features/task-dispatch/access.ts'
import { taskList } from '../src/features/task-dispatch/list.ts'
import { createTaskStore, isStoredTasks, type StoredTasks, type TaskPersistence } from '../src/features/task-dispatch/storage.ts'

function memoryStorage(initial: unknown = null) {
  let saved = initial
  let reject = false
  return {
    async read() {
      return saved
    },
    async write(expected: string | null, entry: StoredTasks) {
      if (reject) throw new Error('quota')
      if (saved === null ? expected !== null : !isStoredTasks(saved) || saved.revision !== expected) return false
      saved = entry
      return true
    },
    getSaved() {
      return saved
    },
    setSaved(entry: unknown) {
      saved = entry
    },
    rejectWrites() {
      reject = true
    },
  }
}

async function loadTaskStore(storage: TaskPersistence = memoryStorage()) {
  const store = createTaskStore(storage)
  await store.reload()
  return store
}

test('demo records populate all seven stages and reference the Sales project', async () => {
  const store = await loadTaskStore()
  const { tasks } = store.getState().snapshot
  assert.deepEqual([...new Set(tasks.map((task) => task.status))].sort(), [
    'cancelled',
    'completed',
    'inProgress',
    'paused',
    'pendingReview',
    'returned',
    'todo',
  ])
  assert.equal(tasks.find((task) => task.title === '首頁視覺設計')?.projectId, 'website-refresh')
})

// spectra-scenario: task-dispatch / Continue the workflow after reload
test('a reload retains the saved snapshot with a reviewable PDF', async () => {
  const storage = memoryStorage()
  const store = await loadTaskStore(storage)
  const pending = store.getState().snapshot.tasks.find((task) => task.title === '檢查行動版導覽')
  assert.ok(pending)
  assert.equal(pending.status, 'pendingReview')
  assert.equal(pending.submissions[0]?.attachment?.type, 'application/pdf')
  const snapshot = { version: 1 as const, tasks: [pending] }
  assert.equal(await store.commit(snapshot), true)
  assert.deepEqual((await loadTaskStore(storage)).getState(), { snapshot, error: '', readOnly: false })
})

// spectra-scenario: task-dispatch / Unreadable stored data is preserved
test('malformed and incompatible snapshots are preserved when a write is attempted', async () => {
  for (const persisted of ['{', '{"version":2,"tasks":[]}', '{"version":1,"tasks":[null]}']) {
    const storage = memoryStorage(persisted)
    const store = await loadTaskStore(storage)
    const state = store.getState()
    assert.match(state.error, /無法讀取/)
    assert.ok(state.snapshot.tasks.length > 0)
    assert.equal(await store.commit({ version: 1, tasks: [] }), false)
    assert.equal(store.getState(), state)
    assert.equal(storage.getSaved(), persisted)
    assert.equal(state.readOnly, true)
  }
  const state = (
    await loadTaskStore({
      ...memoryStorage(),
      async read() {
        throw new Error('storage unavailable')
      },
    })
  ).getState()
  assert.match(state.error, /無法讀取/)
  assert.equal(state.readOnly, true)
})

// spectra-scenario: task-dispatch / Storage write fails
test('a failed write leaves the prior snapshot in memory and in storage', async () => {
  const storage = memoryStorage()
  const store = await loadTaskStore(storage)
  const previous = store.getState().snapshot
  assert.equal(await store.commit(previous), true)
  storage.rejectWrites()
  assert.equal(await store.commit({ ...previous, tasks: [] }), false)
  assert.equal(store.getState().snapshot, previous)
  assert.match(store.getState().error, /無法儲存/)
  assert.deepEqual((await loadTaskStore(storage)).getState().snapshot, previous)
})

// spectra-scenario: task-dispatch / A stale tab cannot overwrite newer tasks
test('an older task store adopts newer data before allowing a write to be retried', async () => {
  const storage = memoryStorage()
  const firstTab = await loadTaskStore(storage)
  const secondTab = await loadTaskStore(storage)
  const firstDraft = { ...salesDraft, title: '第一筆任務' }
  const secondDraft = { ...salesDraft, title: '第二筆任務' }
  assert.equal((await createTask(firstTab, 8, firstDraft)).ok, true)
  const previousSave = storage.getSaved()
  const conflict = await createTask(secondTab, 8, secondDraft)
  assert.equal(conflict.ok, false)
  assert.equal(storage.getSaved(), previousSave)
  assert.match(secondTab.getState().error, /其他分頁/)
  assert.equal(
    secondTab.getState().snapshot.tasks.some((task) => task.title === firstDraft.title),
    true,
  )
  assert.equal((await createTask(secondTab, 8, secondDraft)).ok, true)
  const reloaded = (await loadTaskStore(storage)).getState()
  assert.deepEqual(
    reloaded.snapshot.tasks.slice(-2).map((task) => task.title),
    [firstDraft.title, secondDraft.title],
  )
})

test('an open task store never replaces data that became unreadable after load', async () => {
  const storage = memoryStorage()
  const store = await loadTaskStore(storage)
  assert.equal((await createTask(store, 8, salesDraft)).ok, true)
  const before = store.getState().snapshot
  const saved = storage.getSaved()
  assert.ok(saved)
  const invalid = '{資料暫時無法讀取'
  storage.setSaved(invalid)
  const failed = await createTask(store, 8, salesDraft)
  assert.equal(failed.ok ? undefined : failed.code, 'unreadable')
  assert.equal(storage.getSaved(), invalid)
  assert.equal(store.getState().readOnly, true)
  assert.equal(
    store.getState().snapshot.tasks.some((task) => task.title === salesDraft.title.trim()),
    false,
  )
  await store.reload()
  assert.equal(store.getState().readOnly, true)
  assert.equal(storage.getSaved(), invalid)
  storage.setSaved(saved)
  assert.equal((await createTask(store, 8, salesDraft)).ok, false)
  await store.reload()
  assert.deepEqual(store.getState(), { snapshot: before, error: '', readOnly: false })
  assert.equal((await createTask(store, 8, salesDraft)).ok, true)
})

// spectra-scenario: task-dispatch / Department and assignment boundaries
test('Sales managers and task assignees can read tasks within their own scope', async () => {
  const { snapshot } = (await loadTaskStore()).getState()
  const id = 'demo-07'
  assert.equal(taskForActor(snapshot, 8, id)?.title, '檢查行動版導覽')
  assert.equal(taskForActor(snapshot, 9, id)?.title, '檢查行動版導覽')
  assert.equal(taskForActor(snapshot, 10, id), undefined)
  assert.equal(taskForActor(snapshot, 14, id), undefined)
  // 管理員看得到全公司的任務（只能檢視），沒有指派給他的任務；查不到的使用者什麼都看不到
  assert.deepEqual(taskWorkspace(snapshot, 1), { role: 'admin', tasks: snapshot.tasks, mine: [] })
  assert.deepEqual(taskWorkspace(snapshot, 999), { role: 'admin', tasks: [], mine: [] })
  const sales = taskWorkspace(snapshot, 8)
  assert.equal(sales.role, 'manager')
  assert.deepEqual(sales.tasks.length, 15)
  if (sales.role === 'manager')
    assert.deepEqual(
      sales.employees.map((employee) => employee.id),
      [9, 10],
    )
  assert.ok(taskWorkspace(snapshot, 9).tasks.every((task) => task.assigneeId === 9))
})

// spectra-scenario: task-dispatch / Employee cannot create a self-assigned task
test('employees and administrators cannot create assignments through the action', async () => {
  const store = await loadTaskStore()
  const before = store.getState().snapshot
  const input = { title: '自派測試', description: '', assigneeId: 9, deadline: '', kind: 'general' as const, projectId: '' }
  for (const actorId of [9, 1, 999]) {
    const result = await createTask(store, actorId, input)
    assert.equal(result.ok, false)
    assert.equal(result.ok ? undefined : result.code, 'permission')
    assert.equal(store.getState().snapshot, before)
  }
})

// spectra-scenario: task-dispatch / Filter and sort tasks before pagination
// spectra-scenario: task-dispatch / Filter and sort tasks before pagination / Descending deadlines
test('filters before sorting and keeps no-date tasks last in both directions', async () => {
  const { snapshot } = (await loadTaskStore()).getState()
  const tasks = taskWorkspace(snapshot, 8).tasks
  const changed = tasks.map((task) => (task.title === '產品頁文案撰寫' ? { ...task, deadline: null } : task))
  const descending = taskList(changed, 'pendingReview', 'desc', 1)
  assert.deepEqual(
    descending.rows.map((task) => task.deadline),
    ['2026-12-30', '2026-12-21', null],
  )
  assert.equal(descending.total, 3)
  assert.equal(descending.counts.all, 15)
  assert.equal(descending.counts.todo, 5)
  const ascending = taskList(changed, 'pendingReview', 'asc', 1)
  assert.deepEqual(
    ascending.rows.map((task) => task.deadline),
    ['2026-12-21', '2026-12-30', null],
  )
})

// spectra-scenario: task-dispatch / Remove the final row on a later page
test('clamps the second page once its only row is removed', async () => {
  const storage = memoryStorage()
  const store = await loadTaskStore(storage)
  const { snapshot } = store.getState()
  const tasks = taskWorkspace(snapshot, 8).tasks.slice(0, 11)
  assert.equal(await store.commit({ version: 1, tasks }), true)
  const secondPage = taskList(tasks, 'all', 'desc', 2)
  assert.equal(secondPage.page, 2)
  assert.deepEqual(
    secondPage.rows.map((task) => task.title),
    ['舊版頁面備份'],
  )
  assert.equal((await deleteTask(store, 8, { id: 'demo-01', revision: 0 })).ok, true)
  const remaining = taskWorkspace(store.getState().snapshot, 8).tasks
  const view = taskList(remaining, 'all', 'desc', 2)
  assert.equal(view.page, 1)
  assert.equal(view.total, 10)
  assert.equal(view.rows[0]?.title, '驗證表單錯誤提示')
})

const salesDraft = {
  title: '  QA 驗收  ',
  description: '  驗證導覽選單  ',
  assigneeId: 9,
  deadline: '2026-12-31',
  kind: 'project' as const,
  projectId: 'website-refresh',
}

// spectra-scenario: task-dispatch / Create a project task
test('manager creates general and project tasks with trimmed fields and shared visibility', async () => {
  const store = await loadTaskStore()
  for (const kind of ['project', 'general'] as const) {
    const result = await createTask(store, 8, { ...salesDraft, kind })
    assert.ok(result.ok, JSON.stringify(result))
    const { snapshot } = store.getState()
    const task = taskForActor(snapshot, 8, result.taskId)
    assert.equal(task?.title, 'QA 驗收')
    assert.equal(task?.description, '驗證導覽選單')
    assert.equal(task?.status, 'todo')
    assert.equal(task?.projectId, kind === 'project' ? 'website-refresh' : null)
    assert.deepEqual(taskForActor(snapshot, 9, result.taskId), task)
  }
})

// spectra-scenario: task-dispatch / Project selection is required
test('invalid drafts never create tasks and identify the affected field', async () => {
  const store = await loadTaskStore()
  const before = store.getState().snapshot
  for (const [field, changes] of [
    ['projectId', { projectId: '' }],
    ['projectId', { projectId: 'system-upgrade' }],
    ['assigneeId', { assigneeId: 15 }],
    ['deadline', { deadline: '2026-02-30' }],
    ['title', { title: '  ' }],
  ] as const) {
    const result = await createTask(store, 8, { ...salesDraft, ...changes })
    assert.equal(result.ok ? undefined : result.field, field)
    assert.equal(store.getState().snapshot, before)
  }
})

test('an edit persists task fields, rejects stale or cross-department changes, and preserves the prior save on failure', async () => {
  const storage = memoryStorage()
  const store = await loadTaskStore(storage)
  const target = { id: 'demo-10', revision: 0 }
  assert.equal((await updateTask(store, 14, target, salesDraft)).ok, false)
  assert.equal((await updateTask(store, 8, target, salesDraft)).ok, true)
  const task = taskForActor(store.getState().snapshot, 9, target.id)
  assert.equal(task?.title, 'QA 驗收')
  assert.equal(task?.revision, 1)
  assert.equal((await updateTask(store, 8, target, { ...salesDraft, title: '已過期' })).ok, false)
  storage.rejectWrites()
  assert.equal((await updateTask(store, 8, { ...target, revision: 1 }, { ...salesDraft, title: '寫入失敗' })).ok, false)
  assert.deepEqual(taskForActor(store.getState().snapshot, 9, target.id), task)
})

test('manager status changes update counts and preserve result history without bypassing review', async () => {
  const store = await loadTaskStore()
  const target = { id: 'demo-07', revision: 0 }
  const draft = { ...salesDraft, title: '檢查行動版導覽' }
  for (const status of ['completed', 'returned'] as const) {
    assert.equal((await updateTask(store, 8, target, draft, { status, reason: '請修正' })).ok, false)
  }
  assert.equal((await updateTask(store, 8, target, draft, { status: 'paused', reason: '' })).ok, true)
  const state = store.getState().snapshot
  const view = taskList(taskWorkspace(state, 8).tasks, 'paused', 'asc', 1)
  assert.equal(view.counts.pendingReview, 2)
  assert.equal(view.counts.paused, 2)
  const task = taskForActor(state, 8, target.id)
  assert.equal(task?.pendingSubmissionId, null)
  assert.equal(task?.submissions[0]?.description.includes('手機版導覽'), true)
  assert.equal((await updateTask(store, 8, { ...target, revision: 1 }, draft, { status: 'pendingReview', reason: '' })).ok, false)
})

test('a manager may return a non-review task only with an employee-visible reason', async () => {
  const store = await loadTaskStore()
  const target = { id: 'demo-10', revision: 0 }
  assert.equal((await updateTask(store, 8, target, salesDraft, { status: 'returned', reason: '   ' })).ok, false)
  assert.equal((await updateTask(store, 8, target, salesDraft, { status: 'returned', reason: ' 請重測表單 ' })).ok, true)
  assert.equal(taskForActor(store.getState().snapshot, 9, target.id)?.returnReason, '請重測表單')
})

test('reassigning returned work starts the new employee at todo and retains prior reviews for the manager', async () => {
  const store = await loadTaskStore()
  const returned = taskForActor(store.getState().snapshot, 8, 'demo-05')
  assert.ok(returned?.returnReason)
  assert.ok((await updateTask(store, 8, returned, salesDraft)).ok)
  const { snapshot } = store.getState()
  assert.equal(taskForActor(snapshot, 10, returned.id), undefined)
  const assigned = taskForActor(snapshot, 9, returned.id)
  assert.equal(assigned?.status, 'todo')
  assert.equal(assigned?.returnReason, null)
  assert.deepEqual(assigned?.submissions, [])
  assert.deepEqual(taskForActor(snapshot, 8, returned.id)?.submissions, returned.submissions)
})

// spectra-scenario: task-dispatch / Cancel or confirm deletion
test('only the department manager can remove a task and its associated submission', async () => {
  const store = await loadTaskStore()
  const target = { id: 'demo-07', revision: 0 }
  for (const actorId of [9, 14]) assert.equal((await deleteTask(store, actorId, target)).ok, false)
  assert.ok(taskForActor(store.getState().snapshot, 9, target.id))
  assert.equal((await deleteTask(store, 8, target)).ok, true)
  assert.equal(taskForActor(store.getState().snapshot, 8, target.id), undefined)
  assert.equal(taskForActor(store.getState().snapshot, 9, target.id), undefined)
  assert.equal(
    store.getState().snapshot.tasks.some((task) => task.submissions.some((submission) => submission.id === 'demo-07-result')),
    false,
  )
})

// spectra-scenario: task-dispatch / Start and submit a result
test('only the assignee can start and submit, and a repeated submission changes nothing', async () => {
  const storage = memoryStorage()
  const store = await loadTaskStore(storage)
  const target = { id: 'demo-10', revision: 0 }
  const sample = taskForActor(store.getState().snapshot, 8, 'demo-07')?.submissions[0]?.attachment
  assert.ok(sample)
  const attachment = await readProof(
    new File([Uint8Array.from(atob(sample.data), (char) => char.charCodeAt(0))], 'record.pdf', { type: 'application/pdf' }),
  )
  assert.equal((await startTask(store, 10, target)).ok, false)
  assert.equal((await startTask(store, 8, target)).ok, false)
  assert.equal((await startTask(store, 9, target)).ok, true)
  assert.equal(taskForActor(store.getState().snapshot, 9, target.id)?.status, 'inProgress')
  const started = { ...target, revision: 1 }
  assert.equal((await submitTask(store, 10, started, '送審', attachment)).ok, false)
  assert.equal((await submitTask(store, 9, started, ' 確認所有測試通過 ', attachment)).ok, true)
  const { snapshot } = store.getState()
  const task = taskForActor(snapshot, 8, target.id)
  assert.equal(task?.status, 'pendingReview')
  assert.equal(task?.submissions.at(-1)?.description, '確認所有測試通過')
  assert.deepEqual(task?.submissions.at(-1)?.attachment, attachment)
  assert.equal((await submitTask(store, 9, started, '重複送出', null)).ok, false)
  assert.equal(store.getState().snapshot, snapshot)
  assert.deepEqual((await loadTaskStore(storage)).getState().snapshot, snapshot)
})

// spectra-scenario: task-dispatch / Reject an empty description or invalid attachment
test('blank results and invalid attachments keep the task in progress', async () => {
  const store = await loadTaskStore()
  const target = { id: 'demo-04', revision: 0 }
  const before = store.getState().snapshot
  const invalid = { name: 'invalid.pdf', type: 'application/pdf' as const, data: 'QUJDRA==' }
  const blank = await submitTask(store, 9, target, '  ', null)
  const badAttachment = await submitTask(store, 9, target, '有效說明', invalid)
  const truncated = { ...invalid, data: btoa('%PDF-1.4\n') }
  const incomplete = await submitTask(store, 9, target, '有效說明', truncated)
  await assert.rejects(readProof(new File([atob(truncated.data)], truncated.name, { type: truncated.type })), /內容不完整/)
  const structureWithoutPages = '%PDF-1.4\nxref\n0 1\n\nstartxref\n9\n%%EOF\n'
  const missingPages = { ...invalid, data: btoa(structureWithoutPages) }
  await assert.rejects(readProof(new File([structureWithoutPages], missingPages.name, { type: missingPages.type })), /無法讀取 PDF 頁面/)
  const corrupt = await submitTask(store, 9, target, '有效說明', missingPages)
  assert.equal(blank.ok ? undefined : blank.field, 'description')
  assert.equal(badAttachment.ok ? undefined : badAttachment.field, 'attachment')
  assert.equal(incomplete.ok ? undefined : incomplete.field, 'attachment')
  assert.equal(corrupt.ok ? undefined : corrupt.field, 'attachment')
  assert.equal(store.getState().snapshot, before)
  assert.equal(taskForActor(before, 9, target.id)?.status, 'inProgress')
})

// spectra-scenario: task-dispatch / Require a return reason
test('only a department manager can review, and a return requires an opinion', async () => {
  const store = await loadTaskStore()
  const target = { id: 'demo-07', revision: 0, submissionId: 'demo-07-result' }
  for (const actorId of [9, 14, 1]) assert.equal((await reviewTask(store, actorId, target, 'approved', '')).ok, false)
  const blank = await reviewTask(store, 8, target, 'returned', '   ')
  assert.equal(blank.ok ? undefined : blank.field, 'opinion')
  assert.equal(taskForActor(store.getState().snapshot, 8, target.id)?.status, 'pendingReview')
})

// spectra-scenario: task-dispatch / Return and approve a revised submission
test('returned work can be resubmitted and old review actions cannot resolve the newer result', async () => {
  const store = await loadTaskStore()
  const target = { id: 'demo-07', revision: 0, submissionId: 'demo-07-result' }
  assert.ok((await reviewTask(store, 8, target, 'returned', ' 請補上窄螢幕的驗收截圖 ')).ok)
  const returned = taskForActor(store.getState().snapshot, 9, target.id)
  assert.equal(returned?.status, 'returned')
  assert.equal(returned?.returnReason, '請補上窄螢幕的驗收截圖')
  assert.ok((await submitTask(store, 9, { ...target, revision: 1 }, '已補驗收截圖', null)).ok)
  const revised = taskForActor(store.getState().snapshot, 8, target.id)
  assert.equal(revised?.status, 'pendingReview')
  assert.ok(revised.pendingSubmissionId)
  assert.equal((await reviewTask(store, 8, { ...target, revision: 2 }, 'approved', '')).ok, false)
  const current = { id: target.id, revision: 2, submissionId: revised.pendingSubmissionId }
  assert.ok((await reviewTask(store, 8, current, 'approved', '')).ok)
  for (const actorId of [8, 9]) {
    const task = taskForActor(store.getState().snapshot, actorId, target.id)
    assert.equal(task?.status, 'completed')
    assert.equal(task?.submissions.length, 2)
    assert.equal(task?.submissions[0]?.review?.outcome, 'returned')
    assert.equal(task?.submissions[1]?.review?.outcome, 'approved')
  }
  assert.equal((await reviewTask(store, 8, current, 'approved', '')).ok, false)
})
