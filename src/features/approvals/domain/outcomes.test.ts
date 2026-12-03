import { describe, expect, it } from 'vitest'
import { mockUsers } from '../../../mocks/users'
import { buildDemoRequests } from '../mocks/demoRequests'
import { approveOutcome, decisionDialog, decisionOutcome, submitConfirmation } from './outcomes'
import type { ApprovalRequest } from './types'
import { applyAction } from './workflow'

const nameOf = (id: number) => mockUsers.find((user) => user.id === id)?.name ?? ''
const ctx = { now: new Date('2026-12-01T09:00:00'), existingNumbers: [], makeId: () => 'id' }
const demo = (id: string) => buildDemoRequests().find((request) => request.id === id)!

function act(request: ApprovalRequest, action: Parameters<typeof applyAction>[1], actor: number) {
  const result = applyAction(request, action, actor, ctx)
  if (!result.ok) throw new Error(result.error.message)
  return result.request
}

describe('Review detail page: approve dialog', () => {
  it('approving a stage that is not the last names the next stage and its approver', () => {
    // demo-10：林冠宇的採購申請，第 1 關陳志豪 → 第 2 關劉建宏
    const approved = act(demo('demo-10'), { type: 'approve', comment: '' }, 8)
    const outcome = approveOutcome(approved, nameOf)
    expect(outcome.title).toBe('已核准')
    expect(outcome.lines).toContain('已送至下一關：第 2 關・財務審核（劉建宏）')
    expect(outcome.lines).toContain('申請狀態：簽核中')
    expect(outcome.note).toBe('系統已通知第 2 關簽核人（劉建宏）。')
  })

  it('final approval shows 已核准 and notifies the applicant', () => {
    // demo-15：陳志豪的請款，等待劉建宏（最後一關）
    const approved = act(demo('demo-15'), { type: 'approve', comment: '' }, 5)
    const outcome = approveOutcome(approved, nameOf)
    expect(outcome.lines).toContain('申請狀態：已核准')
    expect(outcome.note).toBe('系統已通知申請人（陳志豪）。')
  })
})

describe('Review detail page: return and reject dialogs', () => {
  it('return outcome reports 已退回 and whether the applicant was notified', () => {
    const returned = act(demo('demo-10'), { type: 'return', comment: '請補報價', notifyApplicant: true }, 8)
    expect(decisionOutcome(returned, 'return', true, nameOf)).toEqual({
      title: '已退回',
      lines: [`申請編號：${returned.number}`, '申請狀態：已退回'],
      note: '系統已通知申請人（林冠宇）。',
    })
  })

  it('reject outcome without notification', () => {
    const rejected = act(demo('demo-10'), { type: 'reject', comment: '預算不足', notifyApplicant: false }, 8)
    expect(decisionOutcome(rejected, 'reject', false, nameOf)).toMatchObject({
      title: '已駁回',
      lines: [`申請編號：${rejected.number}`, '申請狀態：已駁回'],
      note: '未通知申請人。',
    })
  })
})

describe('Create and edit request form: submit shows confirmation dialog', () => {
  it('shows the request number and the first stage with its approver', () => {
    const request = demo('demo-10')
    const confirmation = submitConfirmation(request, false, nameOf)
    expect(confirmation.title).toBe('申請已送出')
    expect(confirmation.lines).toEqual([`申請編號：${request.number}`, '目前關卡：第 1 關・部門主管（陳志豪）'])
  })

  it('uses the resubmitted title for a returned request', () => {
    expect(submitConfirmation(demo('demo-10'), true, nameOf).title).toBe('申請已重新送出')
  })
})

describe('Review detail page: return and reject dialog contents', () => {
  it('return dialog: reason prefilled from 簽核意見 and the notify checkbox names the applicant', () => {
    expect(decisionDialog('return', '請補報價單', '林冠宇')).toEqual({
      title: '退回申請',
      description: '退回後將通知申請人修改並重新送出',
      reasonLabel: '退回原因',
      confirm: '確認退回',
      danger: false,
      initialReason: '請補報價單',
      notifyLabel: '以 Email 及系統通知申請人（林冠宇）',
    })
  })

  it('reject dialog: closing text and a red 確認駁回 button', () => {
    const dialog = decisionDialog('reject', '', '林冠宇')
    expect(dialog.title).toBe('駁回申請')
    expect(dialog.reasonLabel).toBe('駁回原因')
    expect(dialog.description).toBe('駁回後申請將結案，申請人無法再修改重送。')
    expect(dialog.confirm).toBe('確認駁回')
    expect(dialog.danger).toBe(true)
    expect(dialog.initialReason).toBe('')
  })
})

