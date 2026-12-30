import { describe, expect, it } from 'vitest'
import { ATTACHMENT_RULE_MESSAGE, MAX_ATTACHMENT_BYTES, validateAttachmentFile, withinAttachmentLimit } from './attachments'
import { buildTimeline } from './timeline'
import type { ApprovalRequest, DraftFields, RequestStatus, WorkflowAction } from './types'
import { applyAction, messages, type WorkflowContext } from './workflow'

const APPLICANT = 9 // 王小明
const STAGE1 = 8 // 陳志豪
const STAGE2 = 5 // 劉建宏
const STAGE3 = 14 // 郭俊傑
const OTHER = 12

function ctx(now = new Date(2026, 11, 4, 9, 30)): WorkflowContext {
  let n = 0
  return { now, existingNumbers: [], makeId: () => `id-${++n}` }
}

function fields(overrides: Partial<DraftFields> = {}): DraftFields {
  return {
    formType: 'purchase',
    subject: '採購筆記型電腦 2 台',
    description: '因新進人員到職，預算約 NT$ 80,000。',
    attachments: [],
    stages: [
      { id: 's1', name: '部門主管', approverId: STAGE1 },
      { id: 's2', name: '財務審核', approverId: STAGE2 },
      { id: 's3', name: '法務審核', approverId: STAGE3 },
    ],
    ...overrides,
  }
}

function ok(result: ReturnType<typeof applyAction>): ApprovalRequest {
  if (!result.ok) throw new Error(`expected ok, got ${result.error.message}`)
  return result.request
}

function submitted(): ApprovalRequest {
  return ok(applyAction(null, { type: 'submit', fields: fields() }, APPLICANT, ctx()))
}

function inState(status: RequestStatus): ApprovalRequest {
  const base = submitted()
  switch (status) {
    case 'draft':
      return ok(applyAction(null, { type: 'saveDraft', fields: fields() }, APPLICANT, ctx()))
    case 'in_review':
      return base
    case 'returned':
      return ok(applyAction(base, { type: 'return', comment: '請補件', notifyApplicant: true }, STAGE1, ctx()))
    case 'rejected':
      return ok(applyAction(base, { type: 'reject', comment: '不同意', notifyApplicant: true }, STAGE1, ctx()))
    case 'withdrawn':
      return ok(applyAction(base, { type: 'withdraw' }, APPLICANT, ctx()))
    case 'approved': {
      let r = base
      for (const approver of [STAGE1, STAGE2, STAGE3]) {
        r = ok(applyAction(r, { type: 'approve', comment: '' }, approver, ctx()))
      }
      return r
    }
  }
}

describe('Request status model: transition table', () => {
  it('(new) save draft → draft', () => {
    const r = ok(applyAction(null, { type: 'saveDraft', fields: fields() }, APPLICANT, ctx()))
    expect(r.status).toBe('draft')
    expect(r.number).toBeNull()
    expect(r.applicantId).toBe(APPLICANT)
  })

  it('(new) submit → in_review stage 1', () => {
    const r = submitted()
    expect(r.status).toBe('in_review')
    expect(r.currentStageIndex).toBe(0)
    expect(r.number).toBe('SF-20261204-001')
  })

  it('draft submit → in_review stage 1', () => {
    const r = ok(applyAction(inState('draft'), { type: 'submit', fields: fields() }, APPLICANT, ctx()))
    expect(r.status).toBe('in_review')
    expect(r.currentStageIndex).toBe(0)
  })

  it('draft edit and save draft → draft', () => {
    const draft = inState('draft')
    const r = ok(applyAction(draft, { type: 'saveDraft', fields: fields({ subject: '改過的主旨' }) }, APPLICANT, ctx()))
    expect(r.status).toBe('draft')
    expect(r.id).toBe(draft.id)
    expect(r.subject).toBe('改過的主旨')
  })

  it('in_review stage N < last approve → stage N+1', () => {
    const r = ok(applyAction(submitted(), { type: 'approve', comment: '' }, STAGE1, ctx()))
    expect(r.status).toBe('in_review')
    expect(r.currentStageIndex).toBe(1)
  })

  it('in_review last stage approve → approved', () => {
    const r = inState('approved')
    expect(r.status).toBe('approved')
    expect(r.currentStageIndex).toBeNull()
  })

  it('in_review return → returned; reject → rejected', () => {
    expect(inState('returned').status).toBe('returned')
    expect(inState('rejected').status).toBe('rejected')
  })

  it('returned resubmit → in_review stage 1', () => {
    const r = ok(applyAction(inState('returned'), { type: 'resubmit', fields: fields() }, APPLICANT, ctx()))
    expect(r.status).toBe('in_review')
    expect(r.currentStageIndex).toBe(0)
  })

  it('in_review or returned withdraw → withdrawn', () => {
    for (const status of ['in_review', 'returned'] as const) {
      const r = ok(applyAction(inState(status), { type: 'withdraw' }, APPLICANT, ctx()))
      expect(r.status).toBe('withdrawn')
    }
  })

  it.each(['approved', 'rejected', 'withdrawn'] as const)('%s refuses every action', (status) => {
    const request = inState(status)
    const actions: [WorkflowAction, number][] = [
      [{ type: 'saveDraft', fields: fields() }, APPLICANT],
      [{ type: 'submit', fields: fields() }, APPLICANT],
      [{ type: 'resubmit', fields: fields() }, APPLICANT],
      [{ type: 'withdraw' }, APPLICANT],
      [{ type: 'approve', comment: '' }, STAGE1],
      [{ type: 'return', comment: 'x', notifyApplicant: false }, STAGE1],
      [{ type: 'reject', comment: 'x', notifyApplicant: false }, STAGE1],
    ]
    for (const [action, actor] of actions) {
      const result = applyAction(request, action, actor, ctx())
      expect(result).toEqual({ ok: false, error: { message: messages.notAllowed } })
    }
  })

  it('refuses actions not listed for the status', () => {
    expect(applyAction(inState('draft'), { type: 'withdraw' }, APPLICANT, ctx()).ok).toBe(false)
    expect(applyAction(inState('draft'), { type: 'approve', comment: '' }, STAGE1, ctx()).ok).toBe(false)
    expect(applyAction(submitted(), { type: 'resubmit', fields: fields() }, APPLICANT, ctx()).ok).toBe(false)
    expect(applyAction(inState('returned'), { type: 'approve', comment: '' }, STAGE1, ctx()).ok).toBe(false)
    expect(applyAction(null, { type: 'approve', comment: '' }, STAGE1, ctx()).ok).toBe(false)
  })

  it('does not mutate the input request', () => {
    const request = submitted()
    const snapshot = structuredClone(request)
    applyAction(request, { type: 'approve', comment: '' }, STAGE1, ctx())
    expect(request).toEqual(snapshot)
  })
})

describe('Only the current stage approver can act', () => {
  it('approver of a later stage cannot act early', () => {
    const request = submitted()
    const result = applyAction(request, { type: 'approve', comment: '' }, STAGE2, ctx())
    expect(result).toEqual({ ok: false, error: { message: messages.notAuthorized } })
  })

  it('applicant cannot approve their own request', () => {
    expect(applyAction(submitted(), { type: 'approve', comment: '' }, APPLICANT, ctx()).ok).toBe(false)
  })

  it('another user cannot withdraw a request', () => {
    const result = applyAction(inState('returned'), { type: 'withdraw' }, OTHER, ctx())
    expect(result).toEqual({ ok: false, error: { message: messages.notAuthorized } })
  })

  it('another user cannot edit a draft or resubmit', () => {
    expect(applyAction(inState('draft'), { type: 'saveDraft', fields: fields() }, OTHER, ctx()).ok).toBe(false)
    expect(applyAction(inState('returned'), { type: 'resubmit', fields: fields() }, OTHER, ctx()).ok).toBe(false)
  })
})

describe('Comment is required for return and reject', () => {
  it('blank return reason is refused and the request stays in_review', () => {
    const request = submitted()
    const result = applyAction(request, { type: 'return', comment: '   ', notifyApplicant: true }, STAGE1, ctx())
    expect(result).toEqual({ ok: false, error: { message: messages.returnReasonRequired, field: 'comment' } })
    expect(request.status).toBe('in_review')
  })

  it('blank reject reason is refused', () => {
    const result = applyAction(submitted(), { type: 'reject', comment: '', notifyApplicant: false }, STAGE1, ctx())
    expect(result).toEqual({ ok: false, error: { message: messages.rejectReasonRequired, field: 'comment' } })
  })

  it('approve without comment succeeds and stores no comment', () => {
    const r = ok(applyAction(submitted(), { type: 'approve', comment: '' }, STAGE1, ctx()))
    expect(r.history.at(-1)).toMatchObject({ action: 'approve', stageIndex: 0 })
    expect(r.history.at(-1)?.comment).toBeUndefined()
  })
})

describe('Resubmit restarts approval', () => {
  it('a request returned at stage 2 goes back to stage 1 and keeps history and number', () => {
    let r = ok(applyAction(submitted(), { type: 'approve', comment: '' }, STAGE1, ctx()))
    r = ok(applyAction(r, { type: 'return', comment: '請補件', notifyApplicant: true }, STAGE2, ctx()))
    const number = r.number
    const edited = fields({ description: '已補上明細', stages: fields().stages.slice(0, 2) })
    const resubmitted = ok(applyAction(r, { type: 'resubmit', fields: edited }, APPLICANT, ctx()))
    expect(resubmitted.status).toBe('in_review')
    expect(resubmitted.currentStageIndex).toBe(0)
    expect(resubmitted.number).toBe(number)
    expect(resubmitted.description).toBe('已補上明細')
    expect(resubmitted.stages).toHaveLength(2)
    expect(resubmitted.history.map((e) => e.action)).toEqual(['submit', 'approve', 'return', 'resubmit'])
  })
})

describe('Approval history', () => {
  it('records actor, action, time, stage and comment for each action', () => {
    const later = new Date(2026, 11, 5, 10, 32)
    const r = ok(applyAction(submitted(), { type: 'return', comment: '請補件', notifyApplicant: true }, STAGE1, ctx(later)))
    expect(r.history).toHaveLength(2)
    expect(r.history[1]).toMatchObject({
      action: 'return',
      actorId: STAGE1,
      at: later.toISOString(),
      stageIndex: 0,
      comment: '請補件',
      notifyApplicant: true,
    })
  })

  it('never changes earlier entries', () => {
    const first = submitted()
    const second = ok(applyAction(first, { type: 'approve', comment: 'ok' }, STAGE1, ctx()))
    expect(second.history[0]).toEqual(first.history[0])
  })

  it('timeline after one approval of a three-stage request', () => {
    const r = ok(applyAction(submitted(), { type: 'approve', comment: '' }, STAGE1, ctx()))
    expect(buildTimeline(r).map((item) => [item.title, item.statusText])).toEqual([
      ['申請送出', ''],
      ['第 1 關・部門主管', '已核准'],
      ['第 2 關・財務審核', '待簽核'],
      ['第 3 關・法務審核', '未開始（尚未通知）'],
    ])
  })

  it('timeline of a returned request ends at the return', () => {
    const timeline = buildTimeline(inState('returned'))
    expect(timeline.map((item) => item.state)).toEqual(['done', 'returned'])
    expect(timeline[1].comment).toBe('請補件')
  })

  it('earlier entries keep the stage name of their time after stages change on resubmit', () => {
    let r = ok(applyAction(submitted(), { type: 'approve', comment: '' }, STAGE1, ctx()))
    r = ok(applyAction(r, { type: 'return', comment: '請補件', notifyApplicant: true }, STAGE2, ctx()))
    const stages = [{ id: 's0', name: '行政覆核', approverId: OTHER }, ...fields().stages]
    r = ok(applyAction(r, { type: 'resubmit', fields: fields({ stages }) }, APPLICANT, ctx()))
    expect(buildTimeline(r).map((item) => [item.title, item.statusText])).toEqual([
      ['申請送出', ''],
      ['第 1 關・部門主管', '已核准'],
      ['第 2 關・財務審核', '已退回'],
      ['修改後重送', ''],
      ['第 1 關・行政覆核', '待簽核'],
      ['第 2 關・部門主管', '未開始（尚未通知）'],
      ['第 3 關・財務審核', '未開始（尚未通知）'],
      ['第 4 關・法務審核', '未開始（尚未通知）'],
    ])
  })

  it('entries saved before stage names were recorded fall back to the current stage list', () => {
    const r = ok(applyAction(submitted(), { type: 'approve', comment: '' }, STAGE1, ctx()))
    const legacy = {
      ...r,
      history: r.history.map((entry) => {
        const copy = { ...entry }
        delete copy.stageName
        return copy
      }),
    }
    expect(buildTimeline(legacy)[1].title).toBe('第 1 關・部門主管')
  })
})

describe('Submit requires at least one stage', () => {
  it('empty chain blocks submit', () => {
    const result = applyAction(null, { type: 'submit', fields: fields({ stages: [] }) }, STAGE2, ctx())
    expect(result).toEqual({ ok: false, error: { message: messages.stagesRequired, field: 'stages' } })
  })

  it('empty chain blocks resubmit', () => {
    const result = applyAction(inState('returned'), { type: 'resubmit', fields: fields({ stages: [] }) }, APPLICANT, ctx())
    expect(result).toEqual({ ok: false, error: { message: messages.stagesRequired, field: 'stages' } })
  })

  it('save draft is allowed with no stages', () => {
    const r = ok(applyAction(null, { type: 'saveDraft', fields: fields({ stages: [] }) }, STAGE2, ctx()))
    expect(r.status).toBe('draft')
  })
})

describe('Request fields and validation', () => {
  // spectra-scenario: approval-workflow / Missing subject blocks submit
  it('missing subject blocks submit', () => {
    const result = applyAction(null, { type: 'submit', fields: fields({ subject: '  ' }) }, APPLICANT, ctx())
    expect(result).toEqual({ ok: false, error: { message: messages.subjectRequired, field: 'subject' } })
  })

  it('missing description or form type blocks submit', () => {
    expect(applyAction(null, { type: 'submit', fields: fields({ description: '' }) }, APPLICANT, ctx())).toEqual({
      ok: false,
      error: { message: messages.descriptionRequired, field: 'description' },
    })
    expect(applyAction(null, { type: 'submit', fields: fields({ formType: null }) }, APPLICANT, ctx())).toEqual({
      ok: false,
      error: { message: messages.formTypeRequired, field: 'formType' },
    })
  })

  it('save draft only requires form type', () => {
    const draft = fields({ subject: '', description: '', stages: [] })
    expect(applyAction(null, { type: 'saveDraft', fields: draft }, APPLICANT, ctx()).ok).toBe(true)
    expect(applyAction(null, { type: 'saveDraft', fields: { ...draft, formType: null } }, APPLICANT, ctx())).toEqual({
      ok: false,
      error: { message: messages.formTypeRequired, field: 'formType' },
    })
  })

  // spectra-scenario: approval-workflow / Oversized or wrong-type attachment is rejected
  it('oversized or wrong-type attachment is rejected', () => {
    expect(validateAttachmentFile({ name: '報價單.pdf', type: 'application/pdf', size: 12 * 1024 * 1024 })).toBe(ATTACHMENT_RULE_MESSAGE)
    expect(
      validateAttachmentFile({
        name: '說明.docx',
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size: 1000,
      }),
    ).toBe(ATTACHMENT_RULE_MESSAGE)
    expect(validateAttachmentFile({ name: '報價單.pdf', type: 'application/pdf', size: MAX_ATTACHMENT_BYTES })).toBeNull()
    expect(validateAttachmentFile({ name: 'photo.JPG', type: '', size: 1000 })).toBeNull()

    const badAttachment = { id: 'a1', name: '說明.docx', mimeType: 'application/msword', size: 1000 }
    expect(applyAction(null, { type: 'submit', fields: fields({ attachments: [badAttachment] }) }, APPLICANT, ctx())).toEqual({
      ok: false,
      error: { message: ATTACHMENT_RULE_MESSAGE },
    })
  })
})

describe('Request fields and validation: field limits', () => {
  const chars = (count: number) => '字'.repeat(count)

  // spectra-scenario: approval-workflow / Field limits / limit boundaries
  it.each([
    ['subject 100 characters', { subject: chars(100) }, null],
    ['subject 100 characters plus 3 trailing spaces', { subject: `${chars(100)}   ` }, null],
    ['subject 101 characters', { subject: chars(101) }, { field: 'subject', message: '主旨最多 100 字' }],
    ['description 2001 characters', { description: chars(2001) }, { field: 'description', message: '內容說明最多 2000 字' }],
    [
      'stage name 51 characters',
      { stages: [{ id: 's1', name: chars(51), approverId: STAGE1 }] },
      { field: 'stages', message: '關卡名稱最多 50 字' },
    ],
    [
      '11 stages',
      { stages: Array.from({ length: 11 }, (_, index) => ({ id: `s${index}`, name: `第 ${index + 1} 關`, approverId: STAGE1 })) },
      { field: 'stages', message: '最多 10 個簽核關卡' },
    ],
    [
      '11 attachments',
      {
        attachments: Array.from({ length: 11 }, (_, index) => ({
          id: `a${index}`,
          name: `${index}.pdf`,
          mimeType: 'application/pdf',
          size: 1,
        })),
      },
      { field: 'attachments', message: '每筆申請最多 10 個附件' },
    ],
  ] as const)('%s: save draft and submit give the same result', (_label, overrides, expected) => {
    for (const type of ['saveDraft', 'submit'] as const) {
      const result = applyAction(null, { type, fields: fields(overrides as Partial<DraftFields>) }, APPLICANT, ctx())
      if (expected === null) expect(result.ok).toBe(true)
      else expect(result).toEqual({ ok: false, error: expected })
    }
  })

  // spectra-scenario: approval-workflow / Field limits / limit boundaries
  // spectra-scenario: approval-workflow / Field limits
  it('resubmit of a returned request is refused when the subject is over the limit', () => {
    const result = applyAction(inState('returned'), { type: 'resubmit', fields: fields({ subject: chars(101) }) }, APPLICANT, ctx())
    expect(result).toEqual({ ok: false, error: { field: 'subject', message: '主旨最多 100 字' } })
  })

  // spectra-scenario: approval-workflow / Field limits / limit boundaries
  it.each(['approve', 'return', 'reject'] as const)('%s with a 1001-character comment is refused; 1000 is accepted', (type) => {
    const action = (comment: string): WorkflowAction => (type === 'approve' ? { type, comment } : { type, comment, notifyApplicant: false })
    expect(applyAction(submitted(), action(chars(1001)), STAGE1, ctx())).toEqual({
      ok: false,
      error: { field: 'comment', message: '意見最多 1000 字' },
    })
    expect(applyAction(submitted(), action(chars(1000)), STAGE1, ctx()).ok).toBe(true)
  })
})

describe('Request fields and validation: adding attachments', () => {
  // spectra-scenario: approval-workflow / Field limits / limit boundaries
  it('with 9 attachments only 1 of 2 new files is added and the 11th is refused with 每筆申請最多 10 個附件', () => {
    expect(withinAttachmentLimit(9, ['a', 'b'])).toEqual({ accepted: ['a'], error: '每筆申請最多 10 個附件' })
    expect(withinAttachmentLimit(8, ['a', 'b'])).toEqual({ accepted: ['a', 'b'], error: null })
    expect(withinAttachmentLimit(10, ['a'])).toEqual({ accepted: [], error: '每筆申請最多 10 個附件' })
  })
})
