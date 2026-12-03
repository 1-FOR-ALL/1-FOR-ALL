import { describe, expect, it } from 'vitest'
import { mockUsers } from '../../../mocks/users'
import { buildDefaultStages } from './defaultChain'
import type { FormType } from './types'

function userNamed(name: string) {
  const user = mockUsers.find((candidate) => candidate.name === name)
  if (!user) throw new Error(`mock user ${name} not found`)
  return user
}

function describeStages(applicant: string, formType: FormType): string[] {
  return buildDefaultStages(userNamed(applicant), formType, mockUsers).map((stage) => {
    const approver = mockUsers.find((user) => user.id === stage.approverId)!
    return `${stage.name} ${approver.name}`
  })
}

describe('Default approval chain (spec example table)', () => {
  it.each([
    ['王小明', 'purchase', ['部門主管 陳志豪', '財務審核 劉建宏']],
    ['王小明', 'leave', ['部門主管 陳志豪']],
    ['陳志豪', 'expense', ['財務審核 劉建宏']],
    ['蔡佩珊', 'purchase', ['部門主管 劉建宏']],
    ['劉建宏', 'purchase', []],
    ['張雅婷', 'seal', []],
  ] as const)('%s + %s', (applicant, formType, expected) => {
    expect(describeStages(applicant, formType)).toEqual(expected)
  })

  it('adds finance review for travel but not for seal', () => {
    expect(describeStages('許家豪', 'travel')).toEqual(['部門主管 楊淑芬', '財務審核 劉建宏'])
    expect(describeStages('許家豪', 'seal')).toEqual(['部門主管 楊淑芬'])
  })

  it('gives each stage its own id', () => {
    const stages = buildDefaultStages(userNamed('王小明'), 'purchase', mockUsers)
    expect(new Set(stages.map((stage) => stage.id)).size).toBe(2)
  })
})
