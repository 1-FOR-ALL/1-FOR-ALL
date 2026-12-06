import { describe, expect, it } from 'vitest'
import { nextRequestNumber } from './numbering'
import type { DraftFields } from './types'
import { applyAction } from './workflow'

const dec4 = new Date(2026, 11, 4, 9, 30)

describe('Request numbering', () => {
  it('sequence continues within a day', () => {
    expect(nextRequestNumber(['SF-20261204-001', 'SF-20261204-002'], dec4)).toBe('SF-20261204-003')
  })

  it('starts at 001 on a new day and ignores other days and drafts', () => {
    expect(nextRequestNumber(['SF-20261203-007', null], dec4)).toBe('SF-20261204-001')
  })

  it('uses the highest sequence even when numbers are out of order', () => {
    expect(nextRequestNumber(['SF-20261204-009', 'SF-20261204-002'], dec4)).toBe('SF-20261204-010')
  })

  it('drafts have no number; resubmit keeps the first number', () => {
    let n = 0
    const makeId = () => `id-${++n}`
    const fields: DraftFields = {
      formType: 'leave',
      subject: '特休 1 天',
      description: '12/10 特休',
      attachments: [],
      stages: [{ id: 's1', name: '部門主管', approverId: 8 }],
    }
    const draftResult = applyAction(null, { type: 'saveDraft', fields }, 9, { now: dec4, existingNumbers: [], makeId })
    if (!draftResult.ok) throw new Error(draftResult.error.message)
    expect(draftResult.request.number).toBeNull()

    const submitResult = applyAction(draftResult.request, { type: 'submit', fields }, 9, {
      now: dec4,
      existingNumbers: ['SF-20261204-001'],
      makeId,
    })
    if (!submitResult.ok) throw new Error(submitResult.error.message)
    expect(submitResult.request.number).toBe('SF-20261204-002')

    const returned = applyAction(submitResult.request, { type: 'return', comment: '請補件', notifyApplicant: false }, 8, {
      now: dec4,
      existingNumbers: [],
      makeId,
    })
    if (!returned.ok) throw new Error(returned.error.message)
    const nextDay = new Date(2026, 11, 5, 8, 0)
    const resubmitted = applyAction(returned.request, { type: 'resubmit', fields }, 9, {
      now: nextDay,
      existingNumbers: ['SF-20261204-002'],
      makeId,
    })
    if (!resubmitted.ok) throw new Error(resubmitted.error.message)
    expect(resubmitted.request.number).toBe('SF-20261204-002')
    expect(resubmitted.request.submittedAt).toBe(dec4.toISOString())
  })
})
