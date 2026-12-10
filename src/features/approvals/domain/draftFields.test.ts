import { describe, expect, it } from 'vitest'
import { buildDemoRequests } from '../mocks/demoRequests'
import { createApprovalStore, createMemoryRequestsBackend, requestVersion } from '../store/approvalStore'
import { initialFields, STALE_DRAFT_MESSAGE, staleDraftState } from './draftFields'
import type { ApprovalRequest } from './types'

const find = (store: { getSnapshot(): readonly ApprovalRequest[] }, id: string) => store.getSnapshot().find((request) => request.id === id)!

describe('Saving a draft that another tab already changed', () => {
  // andy 複查 09d683a 的 P2：衝突後再按一次存草稿，不能用舊欄位蓋掉另一個分頁存的主旨
  it('the form switches to the latest fields, so saving again keeps the other tab’s subject', async () => {
    const backend = createMemoryRequestsBackend()
    const tabA = createApprovalStore(null, buildDemoRequests, backend)
    const tabB = createApprovalStore(null, buildDemoRequests, backend)
    await Promise.all([tabA.ready, tabB.ready])
    const seenA = requestVersion(find(tabA, 'demo-07'))
    const fieldsA = { ...initialFields(find(tabA, 'demo-07')), description: 'A 改的內容說明' }

    const savedB = await tabB.dispatch(
      'demo-07',
      { type: 'saveDraft', fields: { ...initialFields(find(tabB, 'demo-07')), subject: 'B 改的主旨' } },
      9,
    )
    expect(savedB.ok).toBe(true)

    const stale = await tabA.dispatch('demo-07', { type: 'saveDraft', fields: fieldsA }, 9, seenA)
    expect(stale.ok).toBe(false)
    if (stale.ok || !stale.latest) throw new Error('expected a stale result with the latest request')

    // 表單換成最新內容並提示，A 的修改沒有保留
    const shown = staleDraftState(stale.latest)
    expect(shown.error).toBe(STALE_DRAFT_MESSAGE)
    expect(shown.fields).toMatchObject({ subject: 'B 改的主旨', description: find(tabB, 'demo-07').description })

    // A 在最新內容上重新修改後再存，兩邊的修改都留下
    const retried = await tabA.dispatch(
      'demo-07',
      { type: 'saveDraft', fields: { ...shown.fields, description: 'A 改的內容說明' } },
      9,
      requestVersion(stale.latest),
    )
    expect(retried.ok).toBe(true)
    const reopened = createApprovalStore(null, buildDemoRequests, backend)
    await reopened.ready
    expect(find(reopened, 'demo-07')).toMatchObject({ subject: 'B 改的主旨', description: 'A 改的內容說明' })
  })

  it('a legacy leave request does not bring the retired form type back into the form', () => {
    const leave = { ...buildDemoRequests()[0], formType: 'leave' as const }
    expect(staleDraftState(leave).fields.formType).toBeNull()
  })
})
