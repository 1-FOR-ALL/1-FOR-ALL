import { describe, expect, it } from 'vitest'
import { ApiError } from '../../../lib/api/client'
import { toApprovalRequest, type ApprovalRequestDto } from './approvalDto'

/** 後端 GET /api/approvals/:id 的回應（第二關簽核中），欄位與型別照後端 COLUMNS 的輸出 */
function dto(overrides: Partial<Record<keyof ApprovalRequestDto, unknown>> = {}): ApprovalRequestDto {
  return {
    id: '12',
    revision: 4,
    number: 'SF-20261229-001',
    form_type: 'purchase',
    subject: '採購筆記型電腦 2 台',
    description: '新進人員使用',
    status: 'in_review',
    applicant_id: '5',
    applicant_name: '王小明',
    current_stage_index: 1,
    stages: [
      { id: '31', name: '部門主管', approver_id: '8', approver_name: '陳志豪' },
      { id: '32', name: '財務審核', approver_id: '3', approver_name: '劉建宏' },
    ],
    attachments: [{ id: '41', file_name: '報價單.pdf', mime_type: 'application/pdf', file_size: 1229 }],
    history: [
      {
        id: '51',
        action: 'submit',
        actor_id: '5',
        actor_name: '王小明',
        at: '2026-12-29T09:00:00.123456+08:00',
        stage_index: null,
        stage_name: null,
        comment: '',
        notify_applicant: false,
      },
      {
        id: '52',
        action: 'approve',
        actor_id: '8',
        actor_name: '陳志豪',
        at: '2026-12-29T10:30:00+08:00',
        stage_index: 0,
        stage_name: '部門主管',
        comment: '同意',
        notify_applicant: false,
      },
    ],
    can_review: false,
    submitted_at: '2026-12-29T01:00:00.123Z',
    finished_at: null,
    created_at: '2026-12-28T08:00:00.000Z',
    updated_at: '2026-12-29T02:30:00.000Z',
    ...overrides,
  } as ApprovalRequestDto
}

function formatError(run: () => unknown): ApiError {
  try {
    run()
  } catch (error) {
    if (error instanceof ApiError) return error
    throw error
  }
  throw new Error('預期丟出 ApiError')
}

describe('Mapping backend requests', () => {
  // spectra-scenario: approval-backend / Backend request is converted
  it('converts a request in review at its second stage', () => {
    const { request } = toApprovalRequest(dto())
    expect(request).toEqual({
      id: '12',
      revision: 4,
      number: 'SF-20261229-001',
      applicantId: 5,
      formType: 'purchase',
      subject: '採購筆記型電腦 2 台',
      description: '新進人員使用',
      attachments: [{ id: '41', name: '報價單.pdf', mimeType: 'application/pdf', size: 1229 }],
      stages: [
        { id: '31', name: '部門主管', approverId: 8 },
        { id: '32', name: '財務審核', approverId: 3 },
      ],
      status: 'in_review',
      currentStageIndex: 1,
      submittedAt: '2026-12-29T01:00:00.123Z',
      updatedAt: '2026-12-29T02:30:00.000Z',
      history: [
        { id: '51', action: 'submit', actorId: 5, at: '2026-12-29T01:00:00.123Z' },
        { id: '52', action: 'approve', actorId: 8, at: '2026-12-29T02:30:00.000Z', stageIndex: 0, stageName: '部門主管', comment: '同意' },
      ],
    })
  })

  // spectra-scenario: approval-backend / Backend request is converted / field conversion
  it.each([
    ['id', { id: '12' }, (r: ReturnType<typeof toApprovalRequest>['request']) => r.id, '12'],
    ['applicant_id', { applicant_id: '5' }, (r: ReturnType<typeof toApprovalRequest>['request']) => r.applicantId, 5],
    ['current_stage_index 1', { current_stage_index: 1 }, (r: ReturnType<typeof toApprovalRequest>['request']) => r.currentStageIndex, 1],
    [
      'current_stage_index null',
      { status: 'approved', current_stage_index: null },
      (r: ReturnType<typeof toApprovalRequest>['request']) => r.currentStageIndex,
      null,
    ],
    ['stages[0].approver_id', {}, (r: ReturnType<typeof toApprovalRequest>['request']) => r.stages[0].approverId, 8],
    ['attachments[0].file_size', {}, (r: ReturnType<typeof toApprovalRequest>['request']) => r.attachments[0].size, 1229],
    ['revision', { revision: 4 }, (r: ReturnType<typeof toApprovalRequest>['request']) => r.revision, 4],
  ] as const)('%s', (_label, overrides, read, expected) => {
    expect(read(toApprovalRequest(dto(overrides)).request)).toBe(expected)
  })

  it('a return entry keeps the comment and whether the applicant was notified', () => {
    const { request } = toApprovalRequest(
      dto({
        status: 'returned',
        current_stage_index: null,
        history: [
          {
            id: '53',
            action: 'return',
            actor_id: '8',
            actor_name: '陳志豪',
            at: '2026-12-29T03:00:00.000Z',
            stage_index: 0,
            stage_name: '部門主管',
            comment: '請補報價',
            notify_applicant: true,
          },
        ],
      }),
    )
    expect(request.history).toEqual([
      {
        id: '53',
        action: 'return',
        actorId: 8,
        at: '2026-12-29T03:00:00.000Z',
        stageIndex: 0,
        stageName: '部門主管',
        comment: '請補報價',
        notifyApplicant: true,
      },
    ])
  })

  it('keeps the applicant, approver and actor names from the response', () => {
    const { names } = toApprovalRequest(dto())
    expect(new Map(names)).toEqual(
      new Map([
        [5, '王小明'],
        [8, '陳志豪'],
        [3, '劉建宏'],
      ]),
    )
  })

  it.each([
    ['stages is missing', { stages: undefined }],
    ['revision is a string', { revision: '4' }],
    ['applicant_id is not a number', { applicant_id: 'abc' }],
    ['form_type is unknown', { form_type: 'leave' }],
    ['current stage points to no stage', { current_stage_index: 5 }],
    ['the response is not an object', null],
  ] as const)('%s → 伺服器回應的格式不正確', (_label, overrides) => {
    const input = overrides === null ? null : dto(overrides as Partial<Record<keyof ApprovalRequestDto, unknown>>)
    const error = formatError(() => toApprovalRequest(input as ApprovalRequestDto))
    expect(error.status).toBe(0)
    expect(error.message).toBe('伺服器回應的格式不正確')
  })
})
