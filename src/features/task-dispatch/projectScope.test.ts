import { expect, it } from 'vitest'
import { taskWorkspace } from './access'
import { demoTaskSnapshot } from './demo'
import { pendingTaskReviews } from './projectScope'

it('只列出任務管理中主管仍能審核的成果', () => {
  const snapshot = demoTaskSnapshot()
  const results = () => pendingTaskReviews(taskWorkspace(snapshot, 8), 8).map(({ id }) => id)

  expect(results()).toEqual(['demo-03', 'demo-07', 'demo-13'])
  expect(pendingTaskReviews(taskWorkspace(snapshot, 9), 9)).toEqual([])
  expect(pendingTaskReviews(taskWorkspace(snapshot, 1), 1)).toEqual([])

  const task = snapshot.tasks.find(({ id }) => id === 'demo-03')!
  task.pendingSubmissionId = null
  expect(results()).toEqual(['demo-07', 'demo-13'])
})
