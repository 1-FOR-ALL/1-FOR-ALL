import { describe, expect, it } from 'vitest'
import { buildDemoRequests } from '../mocks/demoRequests'
import { getTabTitle } from './tabTitles'

const requests = buildDemoRequests()
const findRequest = (id: string) => requests.find((request) => request.id === id)

describe('Approval sub-page tab titles', () => {
  it.each([
    ['/approvals/new', '建立申請'],
    ['/approvals/pending', '待簽核'],
    ['/approvals/mine', '我的申請'],
    ['/approvals/mine/', '我的申請'],
    ['/approvals/review/demo-10', 'SF-20261124-001'],
    ['/approvals/requests/demo-03', 'SF-20261120-003'],
    ['/approvals/requests/demo-07/edit', '草稿'],
    ['/approvals/requests/does-not-exist', '找不到此申請'],
    ['/approvals/unknown', '找不到頁面'],
  ])('%s → %s', (pathname, expected) => {
    expect(getTabTitle(pathname, findRequest)).toBe(expected)
  })
})
