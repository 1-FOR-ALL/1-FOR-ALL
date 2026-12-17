import { describe, expect, it } from 'vitest'
import { buildDemoRequests } from '../mocks/demoRequests'
import { buildTopBarTabs } from './topBarTabs'

const requests = buildDemoRequests()
const findRequest = (id: string) => requests.find((request) => request.id === id)

const openTabs = [
  { key: '/approvals/pending', path: '/approvals/pending' },
  { key: '/approvals/mine', path: '/approvals/mine' },
]

const summary = (activeKey: string | null, tabs = openTabs) =>
  buildTopBarTabs('文件簽核', tabs, activeKey, findRequest).map(({ label, selected, closable }) => ({ label, selected, closable }))

describe('Open sub-page tabs: top bar tab list', () => {
  it('shows 文件簽核, 待簽核 ×, 我的申請 × with 我的申請 active', () => {
    expect(summary('/approvals/mine')).toEqual([
      { label: '文件簽核', selected: false, closable: false },
      { label: '待簽核', selected: false, closable: true },
      { label: '我的申請', selected: true, closable: true },
    ])
  })

  it('back on the module home the opened tabs stay and 文件簽核 is active', () => {
    expect(summary(null).map((tab) => [tab.label, tab.selected])).toEqual([
      ['文件簽核', true],
      ['待簽核', false],
      ['我的申請', false],
    ])
  })

  it('request tabs are titled with the request number and go to their last visited path', () => {
    const tabs = buildTopBarTabs(
      '文件簽核',
      [{ key: '/approvals/requests/demo-07', path: '/approvals/requests/demo-07/edit' }],
      '/approvals/requests/demo-07',
      findRequest,
    )
    expect(tabs[1]).toMatchObject({ label: '草稿', path: '/approvals/requests/demo-07/edit', selected: true })
  })
})
