import { describe, expect, it } from 'vitest'
import { mockUsers } from '../../../mocks/users'
import type { RequestStatus } from '../domain/types'
import { buildDemoRequests } from './demoRequests'

const userIds = new Set(mockUsers.map((user) => user.id))
const requests = buildDemoRequests()

function pendingFor(userId: number) {
  return requests.filter(
    (request) =>
      request.status === 'in_review' && request.stages[request.currentStageIndex!].approverId === userId,
  )
}

describe('demo requests', () => {
  it('contains 16 requests with unique ids and numbers', () => {
    expect(requests).toHaveLength(16)
    expect(new Set(requests.map((request) => request.id)).size).toBe(16)
    const numbers = requests.map((request) => request.number).filter(Boolean)
    expect(new Set(numbers).size).toBe(numbers.length)
  })

  it('only references existing mock users', () => {
    for (const request of requests) {
      expect(userIds.has(request.applicantId)).toBe(true)
      for (const stage of request.stages) expect(userIds.has(stage.approverId)).toBe(true)
      for (const entry of request.history) expect(userIds.has(entry.actorId)).toBe(true)
    }
  })

  it('keeps status and currentStageIndex consistent', () => {
    for (const request of requests) {
      if (request.status === 'in_review') {
        expect(request.currentStageIndex).not.toBeNull()
        expect(request.currentStageIndex!).toBeLessThan(request.stages.length)
        expect(request.number).toMatch(/^SF-\d{8}-\d{3}$/)
      } else {
        expect(request.currentStageIndex).toBeNull()
      }
      expect(request.number === null).toBe(request.status === 'draft')
    }
  })

  it('gives 王小明 every status', () => {
    const statuses = new Set(requests.filter((request) => request.applicantId === 9).map((request) => request.status))
    const all: RequestStatus[] = ['draft', 'in_review', 'returned', 'approved', 'rejected', 'withdrawn']
    expect([...statuses].sort()).toEqual([...all].sort())
  })

  it('gives 陳志豪 and 劉建宏 pending items', () => {
    expect(pendingFor(8).length).toBeGreaterThan(0)
    expect(pendingFor(5).length).toBeGreaterThan(0)
  })
})
