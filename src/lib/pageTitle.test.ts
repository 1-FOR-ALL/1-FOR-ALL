import { describe, expect, it } from 'vitest'
import { buildDemoRequests } from '../features/approvals/mocks/demoRequests'
import { getTabTitle, getTabs } from './pageTitle'

const requests = buildDemoRequests()
const findRequest = (id: string) => requests.find((request) => request.id === id)

describe('Open sub-page tabs per module: tab titles', () => {
  it.each([
    ['/approvals', '文件簽核'],
    ['/approvals/new', '建立申請'],
    ['/approvals/pending', '待簽核'],
    ['/approvals/mine', '我的申請'],
    ['/approvals/review/demo-10', 'SF-20261124-001'],
    ['/approvals/requests/demo-03', 'SF-20261120-003'],
    ['/approvals/requests/demo-07/edit', '草稿'],
    ['/approvals/requests/does-not-exist', '找不到此申請'],
    ['/calendar', '行事曆'],
    ['/nope', '找不到頁面'],
  ])('%s → %s', (pathname, expected) => {
    expect(getTabTitle(pathname, findRequest)).toBe(expected)
  })

  it('sub-pages belong to their module; pages outside the nav have no module', () => {
    expect(getTabs('/approvals/new').module).toEqual({ label: '文件簽核', path: '/approvals' })
    expect(getTabs('/approvals').module?.path).toBe('/approvals')
    expect(getTabs('/account').module).toBeUndefined()
    expect(getTabs('/nope').module).toBeUndefined()
  })

  it('keeps existing single-tab titles', () => {
    expect(getTabs('/announcements/manage').title).toBe('公告管理')
    expect(getTabs('/account').title).toBe('帳號資訊')
    expect(getTabs('/').title).toBe('首頁')
    expect(getTabs('/calendar/unknown').title).toBe('找不到頁面')
  })
})

describe('Tab accent color by nav group', () => {
  it.each([
    ['/approvals', 'yellow'],
    ['/approvals/review/r1', 'yellow'],
    ['/attendance', 'yellow'],
    ['/', 'teal'],
    ['/calendar', 'teal'],
    ['/account', 'teal'],
    ['/nope', 'teal'],
  ])('%s → %s', (pathname, accent) => {
    expect(getTabs(pathname).accent).toBe(accent)
  })
})
