import { describe, expect, it } from 'vitest'
import type { Outcome } from '../domain/outcomes'
import { SAVE_FAILED_MESSAGE } from './approvalStore'
import { draftSaveFeedback, withSaveWarning } from './saveFeedback'

const outcome: Outcome = { title: '已核准', lines: ['申請編號：SF-20261201-001'], note: '系統已通知申請人（王小明）。' }

describe('save failure feedback', () => {
  it('result dialogs carry the save-failed warning only when writing failed', () => {
    expect(withSaveWarning(outcome, true)).toEqual(outcome)
    expect(withSaveWarning(outcome, false)).toEqual({ ...outcome, warning: SAVE_FAILED_MESSAGE })
  })

  it('save draft never shows 已儲存草稿 together with the failure message', () => {
    expect(draftSaveFeedback(true)).toEqual({ notice: '已儲存草稿', error: null })
    expect(draftSaveFeedback(false)).toEqual({ notice: null, error: SAVE_FAILED_MESSAGE })
  })
})
