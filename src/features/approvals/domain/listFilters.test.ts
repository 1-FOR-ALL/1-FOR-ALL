import { describe, expect, it } from 'vitest'
import { mockUsers } from '../../../mocks/users'
import { buildDemoRequests } from '../mocks/demoRequests'
import { filterRequests } from './listFilters'

const requests = buildDemoRequests()
const applicantName = (request: { applicantId: number }) => mockUsers.find((user) => user.id === request.applicantId)?.name ?? ''

describe('Pending list page: search and type filter combine', () => {
  it('spec example: 筆記型電腦 + 採購申請 lists only the matching purchase request', () => {
    const rows = filterRequests(requests, { query: '筆記型電腦', formType: 'purchase', applicantName })
    expect(rows.map((row) => row.id)).toEqual(['demo-01'])
    expect(filterRequests(requests, { query: '筆記型電腦', formType: 'leave', applicantName })).toEqual([])
  })

  it('keeps only rows matching both the text and the form type', () => {
    const rows = filterRequests(requests, { query: '平板', formType: 'purchase', applicantName })
    expect(rows.map((row) => row.id)).toEqual(['demo-10'])
    expect(filterRequests(requests, { query: '平板', formType: 'leave', applicantName })).toEqual([])
  })

  it('matches request number and applicant name', () => {
    expect(filterRequests(requests, { query: 'sf-20261115', applicantName }).map((row) => row.id)).toEqual(['demo-14'])
    expect(
      filterRequests(requests, { query: '林冠宇', applicantName })
        .map((row) => row.id)
        .sort(),
    ).toEqual(['demo-10', 'demo-11'])
  })
})

describe('My requests page: filter by status', () => {
  it('returns only returned requests of the user', () => {
    const mine = requests.filter((request) => request.applicantId === 9)
    const rows = filterRequests(mine, { status: 'returned', applicantName })
    expect(rows.map((row) => row.id)).toEqual(['demo-03'])
  })

  it('sorts newest first', () => {
    const rows = filterRequests(requests, { applicantName })
    const times = rows.map((row) => row.submittedAt ?? row.updatedAt)
    expect([...times].sort().reverse()).toEqual(times)
  })
})
