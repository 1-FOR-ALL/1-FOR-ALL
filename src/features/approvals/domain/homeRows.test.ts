import { describe, expect, it } from 'vitest'
import { buildDemoRequests } from '../mocks/demoRequests'
import { progressText, recentActivity } from './homeRows'

const requests = buildDemoRequests()
const byId = (id: string) => requests.find((request) => request.id === id)!

describe('Approval home page: row progress text', () => {
  it.each([
    ['demo-15', 5, '申請人：陳志豪'], // 陳志豪的申請，等待劉建宏
    ['demo-02', 9, '我的申請・第 2 關'],
    ['demo-03', 9, '我的申請・請修改後重送'],
    ['demo-04', 9, '我的申請・已結案'],
    ['demo-06', 9, '我的申請・已撤銷'],
  ])('%s viewed by %i → %s', (id, viewer, expected) => {
    const request = byId(id)
    const applicantName = request.applicantId === 8 ? '陳志豪' : '王小明'
    expect(progressText(request, viewer, applicantName)).toBe(expected)
  })
})

describe('recentActivity', () => {
  it('lists at most 10 rows awaiting or owned by the viewer, newest first', () => {
    const rows = recentActivity(requests, 8)
    expect(rows.length).toBeLessThanOrEqual(10)
    for (const row of rows) {
      const awaiting = row.status === 'in_review' && row.stages[row.currentStageIndex!].approverId === 8
      expect(awaiting || row.applicantId === 8).toBe(true)
    }
    const times = rows.map((row) => row.updatedAt)
    expect([...times].sort().reverse()).toEqual(times)
  })
})
