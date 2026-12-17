import { expect, it } from 'vitest'
import { demoTaskSnapshot } from './demo'
import { pendingTaskReviews } from './projectScope'

it('只列出主管仍能審核的成果', () => {
  const snapshot = demoTaskSnapshot()
  const results = () => pendingTaskReviews(snapshot.tasks, 8).map(({ id }) => id)

  expect(results()).toEqual(['demo-03', 'demo-07', 'demo-13'])
  expect(pendingTaskReviews(snapshot.tasks, 9)).toEqual([])
  expect(pendingTaskReviews(snapshot.tasks, 1)).toEqual([])

  const task = snapshot.tasks.find(({ id }) => id === 'demo-03')!
  task.pendingSubmissionId = null
  expect(results()).toEqual(['demo-07', 'demo-13'])
})
